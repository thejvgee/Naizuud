package app

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"math/big"
	"net/http"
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
	var recent int
	_ = a.db.QueryRow(r.Context(), `select count(*) from otp_requests where phone = $1 and created_at > now() - $2::interval`,
		phone, fmt.Sprintf("%d seconds", int(otpResendAfter.Seconds()))).Scan(&recent)
	if recent > 0 {
		return errf(http.StatusTooManyRequests, "Түр хүлээгээд дахин оролдоно уу")
	}
	n, _ := rand.Int(rand.Reader, big.NewInt(1_000_000))
	code := fmt.Sprintf("%06d", n.Int64())
	if _, err := a.db.Exec(r.Context(), `insert into otp_requests (phone, code_hash, expires_at) values ($1, $2, $3)`,
		phone, a.hashOTP(phone, code), time.Now().Add(otpTTL)); err != nil {
		return err
	}
	if err := a.sms.Send(r.Context(), phone, "Найзууд Карго нэвтрэх код: "+code); err != nil {
		return errf(http.StatusBadGateway, "SMS илгээж чадсангүй")
	}
	return noContent(w)
}

func (a *App) verifyOTP(w http.ResponseWriter, r *http.Request) error {
	var in struct{ Phone, Code string }
	if err := readJSON(r, &in); err != nil {
		return err
	}
	phone := normPhone(in.Phone)
	var id int64
	var hash string
	var attempts int
	err := a.db.QueryRow(r.Context(), `select id, code_hash, attempts from otp_requests
		where phone = $1 and expires_at > now() order by created_at desc limit 1`, phone).Scan(&id, &hash, &attempts)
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
	_, _ = a.db.Exec(r.Context(), `delete from otp_requests where phone = $1`, phone)

	// Шинэ дугаар бол харилцагч болж бүртгэгдэнэ.
	p, err := a.findOrCreateCustomer(r.Context(), a.db, phone)
	if err != nil {
		return err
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
