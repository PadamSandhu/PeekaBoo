package com.peekaboo.bench;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class BenchController {

    record Item(int id, String name, double price, boolean active, List<String> tags) {}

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
        if (contentLength != null && contentLength > 10L * 1024 * 1024) {
            return ResponseEntity.status(413).body(Map.of("error", "payload too large"));
        }
        if (!(body.get("items") instanceof List<?> list)) {
            return ResponseEntity.badRequest().body(Map.of("error", "items must be an array"));
        }
        return ResponseEntity.ok(Map.of("count", list.size()));
    }

    @GetMapping("/compute")
    public Map<String, Object> compute(@RequestParam(name = "n", defaultValue = "") String n) throws Exception {
        int iterations = clampQuery(n, 1000, 10_000_000);
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] digest = "peekaboo".getBytes(StandardCharsets.UTF_8);
        for (int i = 0; i < iterations; i++) {
            digest = md.digest(digest);
        }
        return Map.of("n", iterations, "digest", HexFormat.of().formatHex(digest));
    }
}
