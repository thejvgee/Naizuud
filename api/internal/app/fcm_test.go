package app

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestFCMSend(t *testing.T) {
	k, _ := rsa.GenerateKey(rand.Reader, 2048)
	pemKey := pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: must(x509.MarshalPKCS8PrivateKey(k))})
	var got map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/token":
			_ = r.ParseForm()
			if r.Form.Get("assertion") == "" {
				w.WriteHeader(400)
				return
			}
			_, _ = io.WriteString(w, `{"access_token":"AT","expires_in":3600}`)
		case strings.HasSuffix(r.URL.Path, "/messages:send"):
			if r.Header.Get("Authorization") != "Bearer AT" || !strings.Contains(r.URL.Path, "/projects/demo/") {
				w.WriteHeader(401)
				return
			}
			_ = json.NewDecoder(r.Body).Decode(&got)
			tok := got["message"].(map[string]any)["token"]
			if tok == "dead" {
				w.WriteHeader(404)
				_, _ = io.WriteString(w, `{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}`)
				return
			}
			_, _ = io.WriteString(w, `{"name":"x"}`)
		}
	}))
	defer srv.Close()
	sa, _ := json.Marshal(map[string]string{"project_id": "demo", "client_email": "a@b", "private_key": string(pemKey), "token_uri": srv.URL + "/token"})
	f, err := newFCM(base64.StdEncoding.EncodeToString(sa))
	if err != nil || f == nil {
		t.Fatal(err)
	}
	f.api = srv.URL
	gone, err := f.send(context.Background(), "tok1", "Ачаа ирлээ", "NZ1", map[string]any{"type": "parcel", "n": 3})
	if err != nil || gone {
		t.Fatalf("send: %v %v", gone, err)
	}
	m := got["message"].(map[string]any)
	if m["notification"].(map[string]any)["title"] != "Ачаа ирлээ" || m["data"].(map[string]any)["n"] != "3" {
		t.Fatalf("payload: %v", m)
	}
	if gone, err = f.send(context.Background(), "dead", "t", "b", nil); !gone || err != nil {
		t.Fatalf("dead token: %v %v", gone, err)
	}
	if f, err := newFCM(""); f != nil || err != nil {
		t.Fatal("empty should be nil")
	}
}

func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}
