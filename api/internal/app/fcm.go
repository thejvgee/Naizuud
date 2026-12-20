package app

// Firebase Cloud Messaging (HTTP v1) — Android апп руу шууд push илгээнэ (Expo бүртгэл шаардлагагүй).
// FCM_SERVICE_ACCOUNT: Firebase → Project settings → Service accounts → Generate new private key (JSON, эсвэл base64).

import (
	"bytes"
	"context"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

type fcmClient struct {
	projectID string
	email     string
	key       *rsa.PrivateKey
	tokenURI  string
	api       string

	mu     sync.Mutex
	access string
	exp    time.Time
}

func newFCM(raw string) (*fcmClient, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, nil
	}
	if !strings.HasPrefix(raw, "{") {
		b, err := base64.StdEncoding.DecodeString(raw)
		if err != nil {
			return nil, fmt.Errorf("FCM_SERVICE_ACCOUNT: JSON эсвэл base64 биш")
		}
		raw = string(b)
	}
	var sa struct {
		ProjectID   string `json:"project_id"`
		ClientEmail string `json:"client_email"`
		PrivateKey  string `json:"private_key"`
		TokenURI    string `json:"token_uri"`
	}
	if err := json.Unmarshal([]byte(raw), &sa); err != nil {
		return nil, fmt.Errorf("FCM_SERVICE_ACCOUNT JSON буруу: %w", err)
	}
	key, err := jwt.ParseRSAPrivateKeyFromPEM([]byte(sa.PrivateKey))
	if err != nil {
		return nil, fmt.Errorf("FCM_SERVICE_ACCOUNT private_key буруу: %w", err)
	}
	if sa.TokenURI == "" {
		sa.TokenURI = "https://oauth2.googleapis.com/token"
	}
	if sa.ProjectID == "" || sa.ClientEmail == "" {
		return nil, fmt.Errorf("FCM_SERVICE_ACCOUNT: project_id, client_email алга")
	}
	return &fcmClient{projectID: sa.ProjectID, email: sa.ClientEmail, key: key, tokenURI: sa.TokenURI, api: "https://fcm.googleapis.com"}, nil
}

func (f *fcmClient) token(ctx context.Context) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.access != "" && time.Until(f.exp) > time.Minute {
		return f.access, nil
	}
	now := time.Now()
	assertion, err := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{
		"iss": f.email, "scope": "https://www.googleapis.com/auth/firebase.messaging",
		"aud": f.tokenURI, "iat": now.Unix(), "exp": now.Add(time.Hour).Unix(),
	}).SignedString(f.key)
	if err != nil {
		return "", err
	}
	form := url.Values{"grant_type": {"urn:ietf:params:oauth:grant-type:jwt-bearer"}, "assertion": {assertion}}
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, f.tokenURI, strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	var out struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if err := json.NewDecoder(res.Body).Decode(&out); err != nil || out.AccessToken == "" {
		return "", fmt.Errorf("FCM OAuth: %d", res.StatusCode)
	}
	f.access, f.exp = out.AccessToken, now.Add(time.Duration(out.ExpiresIn)*time.Second)
	return f.access, nil
}

// send нь нэг төхөөрөмж рүү илгээнэ. gone=true бол токен хүчингүй (апп устгагдсан) — DB-ээс устгана.
func (f *fcmClient) send(ctx context.Context, devToken, title, body string, data map[string]any) (gone bool, err error) {
	at, err := f.token(ctx)
	if err != nil {
		return false, err
	}
	sdata := map[string]string{}
	for k, v := range data {
		if s, ok := v.(string); ok {
			sdata[k] = s
		} else if v != nil {
			b, _ := json.Marshal(v)
			sdata[k] = string(b)
		}
	}
	msg := map[string]any{"message": map[string]any{
		"token":        devToken,
		"notification": map[string]string{"title": title, "body": body},
		"data":         sdata,
		"android": map[string]any{
			"priority":     "HIGH",
			"notification": map[string]any{"channel_id": "default", "color": "#ff7a1a", "sound": "default"},
		},
	}}
	b, _ := json.Marshal(msg)
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, f.api+"/v1/projects/"+f.projectID+"/messages:send", bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+at)
	res, err := httpClient.Do(req)
	if err != nil {
		return false, err
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusOK {
		return false, nil
	}
	rb, _ := io.ReadAll(io.LimitReader(res.Body, 2048))
	s := string(rb)
	if res.StatusCode == http.StatusNotFound || strings.Contains(s, "UNREGISTERED") || (res.StatusCode == http.StatusBadRequest && strings.Contains(s, "registration token")) {
		return true, nil
	}
	return false, fmt.Errorf("fcm %d: %s", res.StatusCode, s)
}

func (a *App) sendFCM(ctx context.Context, tokens []string, title, body string, data map[string]any) {
	if a.fcm == nil {
		slog.Warn("FCM_SERVICE_ACCOUNT тохируулаагүй — утасны push илгээгдсэнгүй (апп доторх мэдэгдэл хадгалагдсан)", "devices", len(tokens))
		return
	}
	for _, t := range tokens {
		gone, err := a.fcm.send(ctx, t, title, body, data)
		if gone {
			_, _ = a.db.Exec(ctx, `delete from push_tokens where token = $1`, t)
		} else if err != nil {
			slog.Error("fcm send", "err", err)
		}
	}
}
