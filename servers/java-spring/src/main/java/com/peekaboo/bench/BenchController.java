package com.peekaboo.bench;

import java.io.BufferedWriter;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

@RestController
public class BenchController {

    record Item(int id, String name, double price, boolean active, List<String> tags) {}

    @Value("${body.limit.bytes:10485760}")
    private long bodyLimitBytes;

    private static int clampQuery(String value, int def, int max) {
        try {
            int n = Integer.parseInt(value);
            return n < 0 ? def : Math.min(n, max);
        } catch (NumberFormatException e) {
            return def;
        }
    }

    private static List<Item> makeItems(int n) {
        return IntStream.range(0, n)
            .mapToObj(i -> new Item(i, "item-" + i, i * 1.5, i % 2 == 0, List.of("alpha", "beta")))
            .toList();
    }

    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "ok");
    }

    @GetMapping("/ping")
    public Map<String, Boolean> ping() {
        return Map.of("ok", true);
    }

    @GetMapping("/json")
    public Map<String, Object> json(@RequestParam(name = "items", defaultValue = "") String items) {
        List<Item> list = makeItems(clampQuery(items, 100, 100_000));
        return Map.of("count", list.size(), "items", list);
    }

    @PostMapping("/parse")
    public ResponseEntity<Map<String, Object>> parse(
            @RequestHeader(name = "Content-Length", required = false) Long contentLength,
            @RequestBody Map<String, Object> body) {
        if (contentLength != null && contentLength > bodyLimitBytes) {
            return ResponseEntity.status(413).body(Map.of("error", "payload too large"));
        }
        if (!(body.get("items") instanceof List<?> list)) {
            return ResponseEntity.badRequest().body(Map.of("error", "items must be an array"));
        }
        return ResponseEntity.ok(Map.of("count", list.size()));
    }

    @GetMapping("/compute")
    public Map<String, Object> compute(@RequestParam(name = "n", defaultValue = "") String n)
            throws NoSuchAlgorithmException {
        int iterations = clampQuery(n, 1000, 10_000_000);
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] digest = "peekaboo".getBytes(StandardCharsets.UTF_8);
        for (int i = 0; i < iterations; i++) {
            digest = md.digest(digest);
        }
        return Map.of("n", iterations, "digest", HexFormat.of().formatHex(digest));
    }

    // Serialization via string building (not the JSON encoder): assemble an HTML table.
    @GetMapping(value = "/render", produces = "text/html; charset=utf-8")
    public String render(@RequestParam(name = "rows", defaultValue = "") String rows) {
        int r = clampQuery(rows, 50, 5000);
        StringBuilder sb = new StringBuilder(r * 48 + 128);
        sb.append("<!doctype html><html><head><title>PeekaBoo</title></head><body><table>");
        for (int i = 0; i < r; i++) {
            sb.append("<tr><td>").append(i).append("</td><td>item-").append(i)
                .append("</td><td>").append(i * 1.5).append("</td></tr>");
        }
        sb.append("</table><!--rows:").append(r).append("--></body></html>");
        return sb.toString();
    }

    // Chunked streaming: write ~1 KiB lines to the response stream and flush.
    @GetMapping("/stream")
    public ResponseEntity<StreamingResponseBody> stream(
            @RequestParam(name = "chunks", defaultValue = "") String chunks) {
        int c = clampQuery(chunks, 100, 10_000);
        String pad = "x".repeat(1000);
        StreamingResponseBody body = out -> {
            BufferedWriter w = new BufferedWriter(new OutputStreamWriter(out, StandardCharsets.UTF_8));
            for (int i = 0; i < c; i++) {
                w.write("{\"seq\":" + i + ",\"pad\":\"" + pad + "\"}\n");
            }
            w.flush();
        };
        return ResponseEntity.ok().header("Content-Type", "application/x-ndjson").body(body);
    }

    // Async fan-out: launch M concurrent sleeping virtual threads and await them all.
    @GetMapping("/fanout")
    public Map<String, Object> fanout(
            @RequestParam(name = "tasks", defaultValue = "") String tasks,
            @RequestParam(name = "delay", defaultValue = "") String delay)
            throws InterruptedException {
        int m = clampQuery(tasks, 10, 1000);
        int d = clampQuery(delay, 5, 100);
        List<Callable<Integer>> jobs = IntStream.range(0, m)
            .<Callable<Integer>>mapToObj(i -> () -> {
                Thread.sleep(d);
                return i;
            })
            .toList();
        int sum;
        try (ExecutorService exec = Executors.newVirtualThreadPerTaskExecutor()) {
            sum = exec.invokeAll(jobs).stream()
                .mapToInt(f -> {
                    try {
                        return f.get();
                    } catch (Exception e) {
                        return 0;
                    }
                })
                .sum();
        }
        return Map.of("tasks", m, "delay", d, "sum", sum);
    }
}
