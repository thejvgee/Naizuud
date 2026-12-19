package app

// Ажилтны нэвтрэлт: нэвтрэх нэр + нууц үг (bcrypt), анхны admin/admin, 2FA (TOTP), түгжээ, хүсэлтийн хязгаар.

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"
)

const (
	staffTokenTTL   = 12 * time.Hour
	pwChangeTTL     = 15 * time.Minute
	maxFailedLogins = 5
	lockDuration    = 15 * time.Minute
	audPwChange     = "pwchange"
)

// bcrypt-ийн хугацааг тэнцүүлэхийн тулд хэрэглэгч олдоогүй үед ч хэш шалгана.
var dummyHash, _ = bcrypt.GenerateFromPassword([]byte("naizuud-dummy-password"), bcrypt.DefaultCost)

var usernameRe = regexp.MustCompile(`^[a-z0-9._-]{3,32}$`)

func hashPassword(pw string) (string, error) {
	b, err := bcrypt.GenerateFromPassword([]byte(pw), 12)
	return string(b), err
}

// checkPasswordPolicy: дор хаяж 10 тэмдэгт, үсэг ба тоо агуулсан, нэвтрэх нэр/admin биш.
func checkPasswordPolicy(pw, username string) error {
	if len([]rune(pw)) < 10 {
		return errf(http.StatusBadRequest, "Нууц үг дор хаяж 10 тэмдэгт байна")
	}
	var letter, digit bool
	for _, c := range pw {
		switch {
		case unicode.IsLetter(c):
			letter = true
		case unicode.IsDigit(c):
			digit = true
		}
	}
	if !letter || !digit {
		return errf(http.StatusBadRequest, "Нууц үгэнд үсэг болон тоо хоёулаа орно")
	}
	low := strings.ToLower(pw)
	if strings.Contains(low, "admin") || (username != "" && strings.Contains(low, strings.ToLower(username))) || strings.Contains(low, "naizuud") {
		return errf(http.StatusBadRequest, "Нууц үгэнд нэвтрэх нэр, admin, naizuud зэрэг амархан таах үг бүү оруулаарай")
	}
	return nil
}

// ---------- JWT ----------

func (a *App) signToken(profileID string, ttl time.Duration, aud string) (string, error) {
	c := jwt.RegisteredClaims{
		Subject:   profileID,
		IssuedAt:  jwt.NewNumericDate(time.Now()),
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(ttl)),
		Issuer:    "naizuud",
	}
	if aud != "" {
		c.Audience = jwt.ClaimStrings{aud}
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, c).SignedString([]byte(a.cfg.JWTSecret))
}

func (a *App) issueToken(profileID string) (string, error) {
	return a.signToken(profileID, tokenTTL, "")
}

// parseToken нь ердийн (audience-гүй) токеныг л зөвшөөрнө: нууц үг солих түр токеноор API ашиглахгүй.
func (a *App) parseToken(s string) (string, error) { return a.parseTokenAud(s, "") }

func (a *App) parseTokenAud(s, aud string) (string, error) {
	t, err := jwt.ParseWithClaims(s, &jwt.RegisteredClaims{}, func(*jwt.Token) (any, error) {
		return []byte(a.cfg.JWTSecret), nil
	}, jwt.WithValidMethods([]string{"HS256"}), jwt.WithIssuer("naizuud"))
	if err != nil {
		return "", err
	}
	c := t.Claims.(*jwt.RegisteredClaims)
	switch {
	case aud == "" && len(c.Audience) > 0:
		return "", fmt.Errorf("token audience")
	case aud != "" && !contains(c.Audience, aud):
		return "", fmt.Errorf("token audience")
	}
	return c.Subject, nil
}

// ---------- TOTP (RFC 6238, 30 сек, 6 орон) ----------

func newTOTPSecret() string {
	b := make([]byte, 20)
	_, _ = rand.Read(b)
	return base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(b)
}

func totpCode(secret string, step int64) (string, error) {
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(strings.ToUpper(strings.TrimRight(secret, "=")))
	if err != nil {
		return "", err
	}
	var msg [8]byte
	binary.BigEndian.PutUint64(msg[:], uint64(step))
	m := hmac.New(sha1.New, key)
	m.Write(msg[:])
	sum := m.Sum(nil)
	off := sum[len(sum)-1] & 0x0f
	v := binary.BigEndian.Uint32(sum[off:off+4]) & 0x7fffffff
	return fmt.Sprintf("%06d", v%1_000_000), nil
}

// verifyTOTP нь ±1 алхмын зөрүүтэй кодыг шалгаж, таарсан алхмыг буцаана.
func verifyTOTP(secret, code string, now time.Time) (int64, bool) {
	code = strings.ReplaceAll(strings.TrimSpace(code), " ", "")
	if len(code) != 6 {
		return 0, false
	}
	cur := now.Unix() / 30
	for _, d := range []int64{0, -1, 1} {
		c, err := totpCode(secret, cur+d)
		if err == nil && hmac.Equal([]byte(c), []byte(code)) {
			return cur + d, true
		}
	}
	return 0, false
}

// ---------- Анхны админ ----------

// bootstrapPassword: анхны нэвтрэлтийн нууц үг (BOOTSTRAP_ADMIN_PASSWORD, анхдагч "admin").
func (a *App) bootstrapPassword() string {
	if a.cfg.BootstrapPassword != "" {
		return a.cfg.BootstrapPassword
	}
	return "admin"
}

// ensureBootstrapAdmin: нууц үгтэй админ огт байхгүй үед л "admin" хэрэглэгчийг (нууц үгээ заавал солих) бэлтгэнэ.
func (a *App) ensureBootstrapAdmin(ctx context.Context) error {
	return a.tx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `lock table profiles in share row exclusive mode`); err != nil {
			return err
		}
		var n int
		if err := tx.QueryRow(ctx, `select count(*) from profiles where role = 'admin' and password_hash is not null and not must_change_password`).Scan(&n); err != nil {
			return err
		}
		if n > 0 {
			return nil
		}
		h, err := hashPassword(a.bootstrapPassword())
		if err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `update profiles set username = 'admin', password_hash = $1, must_change_password = true, active = true,
				failed_logins = 0, locked_until = null
			where id = (select id from profiles where role = 'admin' order by (lower(coalesce(username, '')) = 'admin') desc, created_at limit 1)`, h)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			if _, err := tx.Exec(ctx, `insert into profiles (name, role, username, password_hash, must_change_password)
				values ('Админ', 'admin', 'admin', $1, true)`, h); err != nil {
				return err
			}
		}
		slog.Warn("анхны админ бэлэн: /admin/login → admin хэрэглэгчээр нэвтэрч шинэ нууц үг тохируулна уу")
		return nil
	})
}

// ---------- Нэвтрэх ----------

type staffRow struct {
	ID, Role, Hash, Username string
	Active, TOTPOn, Must     bool
	Locked                   *time.Time
	Secret                   *string
	LastStep                 int64
}

func (a *App) loadStaff(ctx context.Context, q querier, where string, arg any) (*staffRow, error) {
	var s staffRow
	err := q.QueryRow(ctx, `select id::text, role::text, coalesce(password_hash, ''), coalesce(username, ''), active, totp_enabled,
			must_change_password, locked_until, totp_secret, totp_last_step
		from profiles where role <> 'customer' and `+where, arg).
		Scan(&s.ID, &s.Role, &s.Hash, &s.Username, &s.Active, &s.TOTPOn, &s.Must, &s.Locked, &s.Secret, &s.LastStep)
	return &s, err
}

func (a *App) loginFailed(ctx context.Context, id, reason string, ip string) {
	_, _ = a.db.Exec(ctx, `update profiles set
		locked_until = case when failed_logins + 1 >= $2 then now() + $3::interval else locked_until end,
		failed_logins = case when failed_logins + 1 >= $2 then 0 else failed_logins + 1 end
		where id = $1`, id, maxFailedLogins, fmt.Sprintf("%d seconds", int(lockDuration.Seconds())))
	a.audit(ctx, a.db, actor{ID: id}, "login.failed", "profile", id, map[string]string{"reason": reason, "ip": ip})
}

func (a *App) staffLogin(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Username string `json:"username"`
		Password string `json:"password"`
		TOTP     string `json:"totp"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	ctx := r.Context()
	username := strings.ToLower(strings.TrimSpace(in.Username))
	if username == "" || in.Password == "" {
		return errf(http.StatusBadRequest, "Нэвтрэх нэр, нууц үгээ оруулна уу")
	}
	if username == "admin" && in.Password == a.bootstrapPassword() {
		if err := a.ensureBootstrapAdmin(ctx); err != nil {
			return err
		}
	}
	bad := errf(http.StatusUnauthorized, "Нэвтрэх нэр эсвэл нууц үг буруу")
	s, err := a.loadStaff(ctx, a.db, `lower(username) = $1`, username)
	if err != nil {
		_ = bcrypt.CompareHashAndPassword(dummyHash, []byte(in.Password))
		return bad
	}
	ip := a.clientIP(r)
	if s.Locked != nil && s.Locked.After(time.Now()) {
		mins := int(time.Until(*s.Locked).Minutes()) + 1
		return errf(http.StatusTooManyRequests, fmt.Sprintf("Олон удаа буруу оролдсон тул %d минут түгжигдсэн", mins))
	}
	if s.Hash == "" || bcrypt.CompareHashAndPassword([]byte(s.Hash), []byte(in.Password)) != nil {
		a.loginFailed(ctx, s.ID, "password", ip)
		return bad
	}
	if !s.Active {
		return errf(http.StatusForbidden, "Бүртгэл хаагдсан байна")
	}
	if s.TOTPOn && s.Secret != nil {
		if strings.TrimSpace(in.TOTP) == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "Баталгаажуулах апп дахь 6 оронтой кодоо оруулна уу", "totp_required": true})
			return nil
		}
		step, okCode := verifyTOTP(*s.Secret, in.TOTP, time.Now())
		if !okCode || step <= s.LastStep {
			a.loginFailed(ctx, s.ID, "totp", ip)
			writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "2FA код буруу эсвэл хугацаа дууссан", "totp_required": true})
			return nil
		}
		_, _ = a.db.Exec(ctx, `update profiles set totp_last_step = $2 where id = $1`, s.ID, step)
	}
	_, _ = a.db.Exec(ctx, `update profiles set failed_logins = 0, locked_until = null, last_login_at = now() where id = $1`, s.ID)
	a.audit(ctx, a.db, actor{ID: s.ID, Role: s.Role}, "login.ok", "profile", s.ID, map[string]string{"ip": ip})
	if s.Must {
		tok, err := a.signToken(s.ID, pwChangeTTL, audPwChange)
		if err != nil {
			return err
		}
		return ok(w, map[string]any{"password_change_required": true, "change_token": tok, "username": s.Username})
	}
	return a.staffSession(w, ctx, s.ID)
}

func (a *App) staffSession(w http.ResponseWriter, ctx context.Context, id string) error {
	tok, err := a.signToken(id, staffTokenTTL, "")
	if err != nil {
		return err
	}
	p, err := a.getProfile(ctx, id)
	if err != nil {
		return err
	}
	return ok(w, map[string]any{"token": tok, "profile": p})
}

// staffPassword: (1) анхны нэвтрэлтийн change_token-оор, эсвэл (2) нэвтэрсэн ажилтан хуучин нууц үгээрээ нууц үгээ солино.
func (a *App) staffPassword(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		ChangeToken string `json:"change_token"`
		Old         string `json:"old_password"`
		New         string `json:"new_password"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	ctx := r.Context()
	var id string
	var err error
	viaChange := in.ChangeToken != ""
	if viaChange {
		if id, err = a.parseTokenAud(in.ChangeToken, audPwChange); err != nil {
			return errf(http.StatusUnauthorized, "Хугацаа дууссан. Дахин нэвтэрнэ үү")
		}
	} else if id, err = a.parseToken(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")); err != nil {
		return errf(http.StatusUnauthorized, "Нэвтрэх шаардлагатай")
	}
	s, err := a.loadStaff(ctx, a.db, `id = $1`, id)
	if err != nil || !s.Active {
		return errf(http.StatusUnauthorized, "Хэрэглэгч идэвхгүй байна")
	}
	if !viaChange && (s.Hash == "" || bcrypt.CompareHashAndPassword([]byte(s.Hash), []byte(in.Old)) != nil) {
		a.loginFailed(ctx, s.ID, "password_change", a.clientIP(r))
		return errf(http.StatusBadRequest, "Одоогийн нууц үг буруу")
	}
	if err := checkPasswordPolicy(in.New, s.Username); err != nil {
		return err
	}
	if bcrypt.CompareHashAndPassword([]byte(s.Hash), []byte(in.New)) == nil {
		return errf(http.StatusBadRequest, "Шинэ нууц үг хуучнаасаа өөр байх ёстой")
	}
	h, err := hashPassword(in.New)
	if err != nil {
		return err
	}
	if _, err := a.db.Exec(ctx, `update profiles set password_hash = $2, must_change_password = false, failed_logins = 0, locked_until = null
		where id = $1`, s.ID, h); err != nil {
		return err
	}
	a.audit(ctx, a.db, actor{ID: s.ID, Role: s.Role}, "password.change", "profile", s.ID, nil)
	return a.staffSession(w, ctx, s.ID)
}

// ---------- 2FA тохиргоо (нэвтэрсэн ажилтан) ----------

func (a *App) totpSetup(w http.ResponseWriter, r *http.Request) error {
	ac := actorOf(r)
	s, err := a.loadStaff(r.Context(), a.db, `id = $1`, ac.ID)
	if err != nil {
		return errForbidden
	}
	if s.TOTPOn {
		return errf(http.StatusBadRequest, "2FA аль хэдийн идэвхтэй байна")
	}
	secret := newTOTPSecret()
	if _, err := a.db.Exec(r.Context(), `update profiles set totp_secret = $2, totp_enabled = false where id = $1`, ac.ID, secret); err != nil {
		return err
	}
	label := url.PathEscape("Naizuud:" + s.Username)
	uri := fmt.Sprintf("otpauth://totp/%s?secret=%s&issuer=Naizuud&digits=6&period=30", label, secret)
	return ok(w, map[string]string{"secret": secret, "uri": uri})
}

func (a *App) totpEnable(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Code string `json:"code"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	ac := actorOf(r)
	s, err := a.loadStaff(r.Context(), a.db, `id = $1`, ac.ID)
	if err != nil || s.Secret == nil {
		return errf(http.StatusBadRequest, "Эхлээд 2FA тохиргоог эхлүүлнэ үү")
	}
	step, okCode := verifyTOTP(*s.Secret, in.Code, time.Now())
	if !okCode {
		return errf(http.StatusBadRequest, "Код буруу. Утасныхаа цагийг шалгаад дахин оролдоно уу")
	}
	if _, err := a.db.Exec(r.Context(), `update profiles set totp_enabled = true, totp_last_step = $2 where id = $1`, ac.ID, step); err != nil {
		return err
	}
	a.audit(r.Context(), a.db, ac, "totp.enable", "profile", ac.ID, nil)
	p, err := a.getProfile(r.Context(), ac.ID)
	if err != nil {
		return err
	}
	return ok(w, p)
}

func (a *App) totpDisable(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Password string `json:"password"`
	}
	if err := readJSON(r, &in); err != nil {
		return err
	}
	ac := actorOf(r)
	s, err := a.loadStaff(r.Context(), a.db, `id = $1`, ac.ID)
	if err != nil || s.Hash == "" || bcrypt.CompareHashAndPassword([]byte(s.Hash), []byte(in.Password)) != nil {
		return errf(http.StatusBadRequest, "Нууц үг буруу")
	}
	if _, err := a.db.Exec(r.Context(), `update profiles set totp_enabled = false, totp_secret = null where id = $1`, ac.ID); err != nil {
		return err
	}
	a.audit(r.Context(), a.db, ac, "totp.disable", "profile", ac.ID, nil)
	p, err := a.getProfile(r.Context(), ac.ID)
	if err != nil {
		return err
	}
	return ok(w, p)
}

// ---------- Хүсэлтийн хязгаар (санах ойд, IP тус бүр) ----------

type rateLimiter struct {
	mu sync.Mutex
	m  map[string]*bucket
}

type bucket struct {
	tokens float64
	last   time.Time
}

func newRateLimiter() *rateLimiter { return &rateLimiter{m: map[string]*bucket{}} }

// allow: perMin хүсэлт/минут, burst хүртэл түр хуримтлагдана.
func (l *rateLimiter) allow(key string, perMin, burst float64, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if len(l.m) > 20000 {
		for k, b := range l.m {
			if now.Sub(b.last) > 10*time.Minute {
				delete(l.m, k)
			}
		}
	}
	b, found := l.m[key]
	if !found {
		b = &bucket{tokens: burst, last: now}
		l.m[key] = b
	}
	b.tokens += now.Sub(b.last).Minutes() * perMin
	if b.tokens > burst {
		b.tokens = burst
	}
	b.last = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}

// limitFor нь замаас хамаарсан хязгаарыг буцаана (0 = хязгааргүй).
func limitFor(path string) (group string, perMin, burst float64) {
	switch {
	case strings.HasPrefix(path, "/auth/"):
		return "auth", 20, 10
	case strings.HasPrefix(path, "/public/"), strings.HasPrefix(path, "/photos/"):
		return "public", 120, 60
	case strings.HasPrefix(path, "/webhooks/"), strings.HasPrefix(path, "/qpay/"):
		return "hook", 300, 100
	case strings.HasPrefix(path, "/partner/"):
		return "partner", 600, 200
	}
	return "", 0, 0
}
