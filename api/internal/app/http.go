package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"runtime/debug"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// HTTPError нь хэрэглэгчид харуулах алдаа.
type HTTPError struct {
	Status int
	Msg    string
}

func (e *HTTPError) Error() string { return e.Msg }

func errf(status int, msg string) error { return &HTTPError{status, msg} }

var (
	errNotFound  = errf(http.StatusNotFound, "Олдсонгүй")
	errForbidden = errf(http.StatusForbidden, "Эрх хүрэхгүй байна")
)

// handlerFunc нь алдаа буцаадаг handler.
type handlerFunc func(w http.ResponseWriter, r *http.Request) error

func (a *App) wrap(h handlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := h(w, r); err != nil {
			var he *HTTPError
			switch {
			case errors.As(err, &he):
				writeJSON(w, he.Status, map[string]string{"error": he.Msg})
			case errors.Is(err, pgx.ErrNoRows):
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "Олдсонгүй"})
			default:
				slog.Error("request failed", "method", r.Method, "path", r.URL.Path, "err", err)
				a.alert(fmt.Sprintf("500: %s %s — %v", r.Method, r.URL.Path, err))
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Серверийн алдаа"})
			}
		}
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func ok(w http.ResponseWriter, v any) error { writeJSON(w, http.StatusOK, v); return nil }

func noContent(w http.ResponseWriter) error { w.WriteHeader(http.StatusNoContent); return nil }

func readJSON(r *http.Request, v any) error {
	r.Body = http.MaxBytesReader(nil, r.Body, 10<<20)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		return errf(http.StatusBadRequest, "Буруу хүсэлт: "+err.Error())
	}
	return nil
}

// ---- Нэвтэрсэн хэрэглэгч ----

type actor struct {
	ID       string
	Role     string
	BranchID *string
}

type ctxKey struct{}

func actorOf(r *http.Request) actor {
	a, _ := r.Context().Value(ctxKey{}).(actor)
	return a
}

// auth нь JWT шалгаж, зөвшөөрөгдсөн эрхтэй эсэхийг шалгана.
func (a *App) auth(roles ...string) func(handlerFunc) http.HandlerFunc {
	return func(h handlerFunc) http.HandlerFunc {
		return a.wrap(func(w http.ResponseWriter, r *http.Request) error {
			tok := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
			if tok == "" {
				return errf(http.StatusUnauthorized, "Нэвтрэх шаардлагатай")
			}
			id, err := a.parseToken(tok)
			if err != nil {
				return errf(http.StatusUnauthorized, "Нэвтрэлт хүчингүй, дахин нэвтэрнэ үү")
			}
			// Эрхийг токеноос биш өгөгдлийн сангаас уншина: эрх хасагдвал шууд хүчингүй болно.
			var ac actor
			var active bool
			err = a.db.QueryRow(r.Context(), `select id::text, role::text, branch_id::text, active from profiles where id = $1`, id).
				Scan(&ac.ID, &ac.Role, &ac.BranchID, &active)
			if err != nil || !active {
				return errf(http.StatusUnauthorized, "Хэрэглэгч идэвхгүй байна")
			}
			if len(roles) > 0 && !contains(roles, ac.Role) {
				return errForbidden
			}
			return h(w, r.WithContext(context.WithValue(r.Context(), ctxKey{}, ac)))
		})
	}
}

func contains(s []string, v string) bool {
	for _, x := range s {
		if x == v {
			return true
		}
	}
	return false
}

// ---- Middleware ----

func (a *App) middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		defer func() {
			if rec := recover(); rec != nil {
				slog.Error("panic", "err", rec, "stack", string(debug.Stack()))
				a.alert(fmt.Sprintf("panic: %s %s — %v", r.Method, r.URL.Path, rec))
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Серверийн алдаа"})
			}
		}()
		origin := r.Header.Get("Origin")
		if origin != "" && (contains(a.cfg.CORSOrigins, origin) || contains(a.cfg.CORSOrigins, "*")) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Api-Key")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Max-Age", "600")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		if g, perMin, burst := limitFor(r.URL.Path); a.cfg.RateLimit && g != "" && !a.limiter.allow(g+":"+a.clientIP(r), perMin, burst, time.Now()) {
			w.Header().Set("Retry-After", "30")
			writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "Хэт олон хүсэлт. Түр хүлээгээд дахин оролдоно уу"})
			return
		}
		next.ServeHTTP(w, r)
		if a.cfg.Env == "dev" {
			slog.Debug("http", "method", r.Method, "path", r.URL.Path, "dur", time.Since(start))
		}
	})
}
