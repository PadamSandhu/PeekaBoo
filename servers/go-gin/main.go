package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"
)

type Item struct {
	ID     int      `json:"id"`
	Name   string   `json:"name"`
	Price  float64  `json:"price"`
	Active bool     `json:"active"`
	Tags   []string `json:"tags"`
}

func makeItems(n int) []Item {
	items := make([]Item, n)
	for i := 0; i < n; i++ {
		items[i] = Item{
			ID:     i,
			Name:   "item-" + strconv.Itoa(i),
			Price:  float64(i) * 1.5,
			Active: i%2 == 0,
			Tags:   []string{"alpha", "beta"},
		}
	}
	return items
}

func clampQuery(s string, def, max int) int {
	n, err := strconv.Atoi(s)
	if err != nil || n < 0 {
		return def
	}
	if n > max {
		return max
	}
	return n
}

func envOr(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func main() {
	gin.SetMode(gin.ReleaseMode)
	r := gin.New()

	r.GET("/health", func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"status": "ok"}) })
	r.GET("/ping", func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"ok": true}) })

	r.GET("/json", func(c *gin.Context) {
		items := makeItems(clampQuery(c.DefaultQuery("items", ""), 100, 100000))
		c.JSON(http.StatusOK, gin.H{"count": len(items), "items": items})
	})

	r.POST("/parse", func(c *gin.Context) {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 10<<20)
		var body struct {
			Items []any `json:"items"`
		}
		if err := c.ShouldBindJSON(&body); err != nil || body.Items == nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "items must be an array"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"count": len(body.Items)})
	})

	r.GET("/compute", func(c *gin.Context) {
		n := clampQuery(c.DefaultQuery("n", ""), 1000, 10000000)
		digest := []byte("peekaboo")
		for i := 0; i < n; i++ {
			h := sha256.Sum256(digest)
			digest = h[:]
		}
		c.JSON(http.StatusOK, gin.H{"n": n, "digest": hex.EncodeToString(digest)})
	})

	// Serialization via string building (not the JSON encoder): assemble an HTML table.
	r.GET("/render", func(c *gin.Context) {
		rows := clampQuery(c.DefaultQuery("rows", ""), 50, 5000)
		var b strings.Builder
		b.WriteString("<!doctype html><html><head><title>PeekaBoo</title></head><body><table>")
		for i := 0; i < rows; i++ {
			fmt.Fprintf(&b, "<tr><td>%d</td><td>item-%d</td><td>%v</td></tr>", i, i, float64(i)*1.5)
		}
		fmt.Fprintf(&b, "</table><!--rows:%d--></body></html>", rows)
		c.Data(http.StatusOK, "text/html; charset=utf-8", []byte(b.String()))
	})

	// Chunked streaming: flush one ~1 KiB line per step without buffering the whole body.
	r.GET("/stream", func(c *gin.Context) {
		chunks := clampQuery(c.DefaultQuery("chunks", ""), 100, 10000)
		pad := strings.Repeat("x", 1000)
		c.Header("Content-Type", "application/x-ndjson")
		i := 0
		c.Stream(func(w io.Writer) bool {
			if i >= chunks {
				return false
			}
			fmt.Fprintf(w, "{\"seq\":%d,\"pad\":\"%s\"}\n", i, pad)
			i++
			return true
		})
	})

	// Async fan-out: launch M concurrent sleeping goroutines and wait for all.
	r.GET("/fanout", func(c *gin.Context) {
		tasks := clampQuery(c.DefaultQuery("tasks", ""), 10, 1000)
		delay := clampQuery(c.DefaultQuery("delay", ""), 5, 100)
		results := make([]int, tasks)
		var wg sync.WaitGroup
		for i := 0; i < tasks; i++ {
			wg.Add(1)
			go func(idx int) {
				defer wg.Done()
				time.Sleep(time.Duration(delay) * time.Millisecond)
				results[idx] = idx
			}(i)
		}
		wg.Wait()
		sum := 0
		for _, v := range results {
			sum += v
		}
		c.JSON(http.StatusOK, gin.H{"tasks": tasks, "delay": delay, "sum": sum})
	})

	srv := &http.Server{Addr: fmt.Sprintf("%s:%s", envOr("HOST", ""), envOr("PORT", "3000")), Handler: r}
	go func() {
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("listen: %v", err)
		}
	}()

	// Drain in-flight requests on SIGTERM/SIGINT instead of being SIGKILLed.
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	<-ctx.Done()
	stop()

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Fatalf("shutdown: %v", err)
	}
}
