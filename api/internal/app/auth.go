package app

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"log/slog"
	"math/big"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const (
	otpTTL         = 5 * time.Minute
	otpResendAfter = time.Minute
	otpMaxAttempts = 5
	tokenTTL       = 30 * 24 * time.Hour
)

func (a *App) hashOTP(phone, code string) string {
	m := hmac.New(sha256.New, []byte(a.cfg.JWTSecret))
	m.Write([]byte(phone + ":" + code))
	return hex.EncodeToString(m.Sum(nil))
}

func (a *App) requestOTP(w http.ResponseWriter, r *http.Request) error {
	var in struct{ Phone string }
	if err := readJSON(r, &in); err != nil {
		return err
	}
	phone := normPhone(in.Phone)
	if len(phone) != 8 {
		return errf(http.StatusBadRequest, "Утасны дугаар 8 оронтой байна")
	}
	ip := a.clientIP(r)
	var lastMin, hour, day, ipHour int
	_ = a.db.QueryRow(r.Context(), `select
			count(*) filter (where phone = $1 and created_at > now() - $3::interval),
			count(*) filter (where phone = $1 and created_at > now() - interval '1 hour'),
			count(*) filter (where phone = $1),
			count(*) filter (where ip = $2 and created_at > now() - interval '1 hour')
		from otp_requests where created_at > now() - interval '1 day' and (phone = $1 or ip = $2)`,
		phone, ip, fmt.Sprintf("%d seconds", int(otpResendAfter.Seconds()))).Scan(&lastMin, &hour, &day, &ipHour)
	switch {
	case lastMin > 0:
		return errf(http.StatusTooManyRequests, "Түр хүлээгээд дахин оролдоно уу")
	case hour >= a.cfg.OTPPerHour || day >= a.cfg.OTPPerDay:
		return errf(http.StatusTooManyRequests, "Энэ дугаарт хэт олон код илгээсэн байна. Дараа дахин оролдоно уу")
	case ipHour >= a.cfg.OTPPerIPHour:
		return errf(http.StatusTooManyRequests, "Хэт олон хүсэлт. Дараа дахин оролдоно уу")
	}
	n, _ := rand.Int(rand.Reader, big.NewInt(1_000_000))
	code := fmt.Sprintf("%06d", n.Int64())
	if _, err := a.db.Exec(r.Context(), `insert into otp_requests (phone, code_hash, expires_at, ip) values ($1, $2, $3, $4)`,
		phone, a.hashOTP(phone, code), time.Now().Add(otpTTL), ip); err != nil {
		return err
	}
	_, _ = a.db.Exec(r.Context(), `delete from otp_requests where created_at < now() - interval '2 days'`)
	if err := a.sms.Send(r.Context(), phone, strings.ReplaceAll(a.cfg.SMSOTPText, "{code}", code)); err != nil {
		slog.Error("sms send", "err", err)
		return errf(http.StatusBadGateway, "SMS илгээж чадсангүй")
	}
	return noContent(w)
}

func (a *App) verifyOTP(w http.ResponseWriter, r *http.Request) error {
	var in struct{ Phone, Code, Ref string }
	if err := readJSON(r, &in); err != nil {
		return err
	}
	phone := normPhone(in.Phone)
	var id int64
	var hash string
	var attempts int
	err := a.db.QueryRow(r.Context(), `select id, code_hash, attempts from otp_requests
		where phone = $1 and expires_at > now() and used_at is null order by created_at desc limit 1`, phone).Scan(&id, &hash, &attempts)
	if err != nil {
		return errf(http.StatusBadRequest, "Код хүчингүй эсвэл хугацаа дууссан")
	}
	if attempts >= otpMaxAttempts {
		return errf(http.StatusTooManyRequests, "Хэт олон оролдлого. Шинэ код авна уу")
	}
	if !hmac.Equal([]byte(hash), []byte(a.hashOTP(phone, in.Code))) {
		_, _ = a.db.Exec(r.Context(), `update otp_requests set attempts = attempts + 1 where id = $1`, id)
		return errf(http.StatusBadRequest, "Код буруу байна")
	}
	_, _ = a.db.Exec(r.Context(), `update otp_requests set used_at = now() where phone = $1 and used_at is null`, phone)

	// Шинэ дугаар бол харилцагч болж бүртгэгдэнэ.
	var existed bool
	_ = a.db.QueryRow(r.Context(), `select exists(select 1 from profiles where phone = $1)`, phone).Scan(&existed)
	p, err := a.findOrCreateCustomer(r.Context(), a.db, phone)
	if err != nil {
		return err
	}
	// Урилгын код (NZ1001) — зөвхөн шинэ харилцагчид, өөрийгөө урихгүй
	if ref := strings.ToUpper(strings.TrimSpace(in.Ref)); !existed && ref != "" && p.Role == "customer" {
		_, _ = a.db.Exec(r.Context(), `update profiles set referred_by = (select id from profiles where customer_code = $2 and role = 'customer' and id <> $1)
			where id = $1 and referred_by is null`, p.ID, ref)
	}
	if !p.Active {
		return errf(http.StatusForbidden, "Бүртгэл хаагдсан байна")
	}
	tok, err := a.issueToken(p.ID)
	if err != nil {
		return err
	}
	return ok(w, map[string]any{"token": tok, "profile": p})
}

func (a *App) me(w http.ResponseWriter, r *http.Request) error {
	p, err := a.getProfile(r.Context(), actorOf(r).ID)
	if err != nil {
		return err
	}
	return ok(w, p)
}

func (a *App) issueToken(profileID string) (string, error) {
	return jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.RegisteredClaims{
		Subject:   profileID,
		IssuedAt:  jwt.NewNumericDate(time.Now()),
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(tokenTTL)),
		Issuer:    "naizuud",
	}).SignedString([]byte(a.cfg.JWTSecret))
}

func (a *App) parseToken(s string) (string, error) {
	t, err := jwt.ParseWithClaims(s, &jwt.RegisteredClaims{}, func(*jwt.Token) (any, error) {
		return []byte(a.cfg.JWTSecret), nil
	}, jwt.WithValidMethods([]string{"HS256"}), jwt.WithIssuer("naizuud"))
	if err != nil {
		return "", err
	}
	return t.Claims.(*jwt.RegisteredClaims).Subject, nil
}

// clientIP: Cloudflare/прокси ард ажиллах үед бодит IP-г TRUST_PROXY-оор заасан толгойноос авна.
// Тохируулаагүй бол толгойд итгэхгүй (хуурамчаар илгээж хязгаараас зугтахаас сэргийлнэ).
func (a *App) clientIP(r *http.Request) string {
	switch a.cfg.TrustProxy {
	case "cloudflare":
		if v := r.Header.Get("CF-Connecting-IP"); v != "" {
			return v
		}
	case "xff":
		if v := r.Header.Get("X-Forwarded-For"); v != "" {
			first, _, _ := strings.Cut(v, ",")
			return strings.TrimSpace(first)
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
