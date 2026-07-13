package main

import (
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"strconv"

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

	r.Run(":3000")
}
