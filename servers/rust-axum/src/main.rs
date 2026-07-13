use std::collections::HashMap;

use axum::{
    extract::{DefaultBodyLimit, Query},
    http::StatusCode,
    routing::{get, post},
    Json, Router,
};
use serde::Serialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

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

#[tokio::main]
async fn main() {
    let app = Router::new()
        .route("/health", get(health))
        .route("/ping", get(ping))
        .route("/json", get(json_items))
        .route("/parse", post(parse))
        .route("/compute", get(compute))
        .layer(DefaultBodyLimit::max(10 * 1024 * 1024));

    let listener = tokio::net::TcpListener::bind("0.0.0.0:3000").await.unwrap();
    axum::serve(listener, app).await.unwrap();
}
