use std::collections::HashMap;

use axum::{
    body::Body,
    extract::{DefaultBodyLimit, Query},
    http::StatusCode,
    response::{Html, Response},
    routing::{get, post},
    Json, Router,
};
use serde::Serialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tokio::task::JoinSet;
use tokio_stream::wrappers::ReceiverStream;

// Fairness parity: this is the only target built against musl libc, whose default
// malloc is far slower under allocation churn (e.g. parsing 1000-item JSON bodies).
// Go, Node (V8), and the JVM all use their own allocators; mimalloc gives Rust a
// comparable one instead of musl's, without changing the base image.
#[global_allocator]
static GLOBAL: mimalloc::MiMalloc = mimalloc::MiMalloc;

#[derive(Serialize)]
struct Item {
    id: usize,
    name: String,
    price: f64,
    active: bool,
    tags: Vec<&'static str>,
}

#[derive(Serialize)]
struct ItemsResponse {
    count: usize,
    items: Vec<Item>,
}

fn make_items(n: usize) -> Vec<Item> {
    (0..n)
        .map(|i| Item {
            id: i,
            name: format!("item-{i}"),
            price: i as f64 * 1.5,
            active: i % 2 == 0,
            tags: vec!["alpha", "beta"],
        })
        .collect()
}

fn clamp_query(params: &HashMap<String, String>, key: &str, def: usize, max: usize) -> usize {
    params
        .get(key)
        .and_then(|v| v.parse::<usize>().ok())
        .unwrap_or(def)
        .min(max)
}

fn env_or(key: &str, def: &str) -> String {
    std::env::var(key)
        .ok()
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| def.to_string())
}

fn body_limit() -> usize {
    std::env::var("BODY_LIMIT_BYTES")
        .ok()
        .and_then(|v| v.parse::<usize>().ok())
        .unwrap_or(10 * 1024 * 1024)
}

async fn health() -> Json<Value> {
    Json(json!({"status": "ok"}))
}

async fn ping() -> Json<Value> {
    Json(json!({"ok": true}))
}

async fn json_items(Query(params): Query<HashMap<String, String>>) -> Json<ItemsResponse> {
    let items = make_items(clamp_query(&params, "items", 100, 100_000));
    Json(ItemsResponse { count: items.len(), items })
}

async fn parse(Json(body): Json<Value>) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    match body.get("items").and_then(|v| v.as_array()) {
        Some(items) => Ok(Json(json!({"count": items.len()}))),
        None => Err((
            StatusCode::BAD_REQUEST,
            Json(json!({"error": "items must be an array"})),
        )),
    }
}

async fn compute(Query(params): Query<HashMap<String, String>>) -> Json<Value> {
    let n = clamp_query(&params, "n", 1000, 10_000_000);
    let mut digest: Vec<u8> = b"peekaboo".to_vec();
    if n > 0 {
        let mut d = Sha256::digest(&digest);
        for _ in 1..n {
            d = Sha256::digest(&d);
        }
        digest = d.to_vec();
    }
    Json(json!({"n": n, "digest": hex::encode(digest)}))
}

// Serialization via string building (not the JSON encoder): assemble an HTML table.
async fn render(Query(params): Query<HashMap<String, String>>) -> Html<String> {
    use std::fmt::Write;
    let rows = clamp_query(&params, "rows", 50, 5000);
    let mut s = String::with_capacity(rows * 48 + 128);
    s.push_str("<!doctype html><html><head><title>PeekaBoo</title></head><body><table>");
    for i in 0..rows {
        let _ = write!(s, "<tr><td>{i}</td><td>item-{i}</td><td>{}</td></tr>", i as f64 * 1.5);
    }
    let _ = write!(s, "</table><!--rows:{rows}--></body></html>");
    Html(s)
}

// Chunked streaming: feed ~1 KiB lines through a channel-backed body.
async fn stream(Query(params): Query<HashMap<String, String>>) -> Response {
    let chunks = clamp_query(&params, "chunks", 100, 10_000);
    let (tx, rx) = tokio::sync::mpsc::channel::<Result<String, std::io::Error>>(16);
    tokio::spawn(async move {
        let pad = "x".repeat(1000);
        for i in 0..chunks {
            if tx.send(Ok(format!("{{\"seq\":{i},\"pad\":\"{pad}\"}}\n"))).await.is_err() {
                break;
            }
        }
    });
    Response::builder()
        .header("content-type", "application/x-ndjson")
        .body(Body::from_stream(ReceiverStream::new(rx)))
        .expect("build stream response")
}

// Async fan-out: launch M concurrent sleeping tasks and await them all.
async fn fanout(Query(params): Query<HashMap<String, String>>) -> Json<Value> {
    let tasks = clamp_query(&params, "tasks", 10, 1000);
    let delay = clamp_query(&params, "delay", 5, 100) as u64;
    let mut set = JoinSet::new();
    for i in 0..tasks {
        set.spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(delay)).await;
            i
        });
    }
    let mut sum: usize = 0;
    while let Some(res) = set.join_next().await {
        sum += res.unwrap_or(0);
    }
    Json(json!({"tasks": tasks, "delay": delay, "sum": sum}))
}

async fn shutdown_signal() {
    let ctrl_c = async {
        tokio::signal::ctrl_c().await.expect("install ctrl_c handler");
    };

    #[cfg(unix)]
    let terminate = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("install SIGTERM handler")
            .recv()
            .await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}

#[tokio::main]
async fn main() {
    let app = Router::new()
        .route("/health", get(health))
        .route("/ping", get(ping))
        .route("/json", get(json_items))
        .route("/parse", post(parse))
        .route("/compute", get(compute))
        .route("/render", get(render))
        .route("/stream", get(stream))
        .route("/fanout", get(fanout))
        .layer(DefaultBodyLimit::max(body_limit()));

    let addr = format!("{}:{}", env_or("HOST", "0.0.0.0"), env_or("PORT", "3000"));
    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .expect("failed to bind listener");
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .expect("server error");
}
