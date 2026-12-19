package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/naizuud/cargo/api/internal/app"
)

func main() {
	// Docker healthcheck (distroless image-д curl байхгүй)
	if len(os.Args) > 1 && os.Args[1] == "-healthcheck" {
		addr := os.Getenv("ADDR")
		if addr == "" || addr[0] == ':' {
			addr = "127.0.0.1" + addr
		}
		if addr == "127.0.0.1" {
			addr += ":8080"
		}
		c := http.Client{Timeout: 3 * time.Second}
		r, err := c.Get("http://" + addr + "/health")
		if err != nil || r.StatusCode != http.StatusOK {
			os.Exit(1)
		}
		os.Exit(0)
	}
	loadDotEnv(".env")
	cfg := app.LoadConfig()
	level := slog.LevelInfo
	if cfg.Env == "dev" {
		level = slog.LevelDebug
	}
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: level})))

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	a, err := app.New(ctx, cfg)
	if err != nil {
		slog.Error("эхлүүлж чадсангүй", "err", err)
		os.Exit(1)
	}
	defer a.Close()

	srv := &http.Server{Addr: cfg.Addr, Handler: a.Handler(), ReadHeaderTimeout: 10 * time.Second}
	go func() {
		slog.Info("Найзууд Карго API ажиллаж байна", "addr", cfg.Addr, "env", cfg.Env)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("server", "err", err)
			stop()
		}
	}()
	<-ctx.Done()
	shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdown)
}
