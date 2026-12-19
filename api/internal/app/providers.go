package app

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

type pgconnCommandTag = pgconn.CommandTag

var httpClient = &http.Client{Timeout: 15 * time.Second}

// ---------- SMS ----------

type SMSSender interface {
	Send(ctx context.Context, phone, text string) error
}

type consoleSMS struct{}

func (consoleSMS) Send(_ context.Context, phone, text string) error {
	slog.Info("SMS (console горим — бодитоор илгээгдээгүй)", "phone", phone, "text", text)
	return nil
}

// httpSMS нь GET URL-д {phone}, {text}-ийг орлуулж дуудна.
// Жишээ: https://api.messagepro.mn/send?key=XXX&from=7700&to={phone}&text={text}
// Үйлчилгээ үзүүлэгчээ сонгосны дараа тусад нь хэрэгжүүлж болно.
type httpSMS struct{ tmpl string }

func (s httpSMS) Send(ctx context.Context, phone, text string) error {
	u := strings.NewReplacer("{phone}", url.QueryEscape(phone), "{text}", url.QueryEscape(text)).Replace(s.tmpl)
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	res, err := httpClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode >= 300 {
		b, _ := io.ReadAll(io.LimitReader(res.Body, 500))
		return fmt.Errorf("sms: %d %s", res.StatusCode, b)
	}
	return nil
}

func newSMS(cfg Config) SMSSender {
	if cfg.SMSProvider == "http" && cfg.SMSURL != "" {
		return httpSMS{cfg.SMSURL}
	}
	return consoleSMS{}
}

// ---------- Push (Expo) ----------

type PushMessage struct {
	To    string         `json:"to"`
	Title string         `json:"title"`
	Body  string         `json:"body"`
	Data  map[string]any `json:"data,omitempty"`
}

type PushSender interface {
	Send(ctx context.Context, msgs []PushMessage) error
}

type expoPush struct{ token string }

func (e expoPush) Send(ctx context.Context, msgs []PushMessage) error {
	for i := 0; i < len(msgs); i += 100 { // Expo нэг хүсэлтэд 100 хүртэл
		end := min(i+100, len(msgs))
		b, _ := json.Marshal(msgs[i:end])
		req, _ := http.NewRequestWithContext(ctx, http.MethodPost, "https://exp.host/--/api/v2/push/send", bytes.NewReader(b))
		req.Header.Set("Content-Type", "application/json")
		if e.token != "" {
			req.Header.Set("Authorization", "Bearer "+e.token)
		}
		res, err := httpClient.Do(req)
		if err != nil {
			return err
		}
		res.Body.Close()
		if res.StatusCode >= 300 {
			return fmt.Errorf("expo push: %d", res.StatusCode)
		}
	}
	return nil
}

func newPush(cfg Config) PushSender { return expoPush{cfg.ExpoAccessToken} }

// sendPushTo нь харилцагчдын бүх төхөөрөмж рүү push илгээнэ (арын горимд).
func (a *App) sendPushTo(customerIDs []string, title, body string, data map[string]any) {
	if len(customerIDs) == 0 {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
		defer cancel()
		rows, err := a.db.Query(ctx, `select token from push_tokens where profile_id = any($1::uuid[])`, customerIDs)
		if err != nil {
			slog.Error("push tokens", "err", err)
			return
		}
		var msgs []PushMessage
		for rows.Next() {
			var t string
			if rows.Scan(&t) == nil {
				msgs = append(msgs, PushMessage{To: t, Title: title, Body: body, Data: data})
			}
		}
		rows.Close()
		if len(msgs) == 0 {
			slog.Debug("push: төхөөрөмж бүртгэлгүй", "customers", len(customerIDs), "title", title)
			return
		}
		if err := a.push.Send(ctx, msgs); err != nil {
			slog.Error("push send", "err", err)
		}
	}()
}

// ---------- QPay v2 ----------

type QPayInvoice struct {
	InvoiceID string `json:"invoice_id"`
	QRText    string `json:"qr_text"`
	QRImage   string `json:"qr_image"`
	URLs      []struct {
		Name string `json:"name"`
		Link string `json:"link"`
	} `json:"urls"`
}

type QPayClient interface {
	CreateInvoice(ctx context.Context, senderNo, receiver, desc string, amount float64, callback string) (*QPayInvoice, error)
	IsPaid(ctx context.Context, invoiceID string) (bool, error)
}

// mockQPay: QPAY_USERNAME тохируулаагүй үед. Нэхэмжлэл үүсгэнэ, төлөгдөөгүй гэж хариулна.
type mockQPay struct{}

func (mockQPay) CreateInvoice(_ context.Context, senderNo, _, _ string, amount float64, _ string) (*QPayInvoice, error) {
	slog.Warn("QPay тохируулаагүй — туршилтын нэхэмжлэл", "no", senderNo, "amount", amount)
	return &QPayInvoice{InvoiceID: "MOCK-" + senderNo, QRText: fmt.Sprintf("MOCK QPAY %.0f", amount)}, nil
}
func (mockQPay) IsPaid(context.Context, string) (bool, error) { return false, nil }

// realQPay нь QPay merchant API v2. Баримт бичиг: https://developer.qpay.mn
// Гэрээ хийсний дараа QPay-ээс өгсөн username/password/invoice_code-ийг тохируулна.
type realQPay struct {
	cfg     Config
	mu      sync.Mutex
	token   string
	expires time.Time
}

func (q *realQPay) auth(ctx context.Context) (string, error) {
	q.mu.Lock()
	defer q.mu.Unlock()
	if q.token != "" && time.Now().Before(q.expires) {
		return q.token, nil
	}
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, q.cfg.QPayURL+"/v2/auth/token", nil)
	req.SetBasicAuth(q.cfg.QPayUsername, q.cfg.QPayPassword)
	var out struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int64  `json:"expires_in"`
	}
	if err := doJSON(req, &out); err != nil {
		return "", fmt.Errorf("qpay auth: %w", err)
	}
	q.token = out.AccessToken
	q.expires = time.Now().Add(50 * time.Minute) // токен ~1 цаг хүчинтэй
	return q.token, nil
}

func (q *realQPay) call(ctx context.Context, path string, body, out any) error {
	tok, err := q.auth(ctx)
	if err != nil {
		return err
	}
	b, _ := json.Marshal(body)
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, q.cfg.QPayURL+path, bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+tok)
	return doJSON(req, out)
}

func (q *realQPay) CreateInvoice(ctx context.Context, senderNo, receiver, desc string, amount float64, callback string) (*QPayInvoice, error) {
	var out QPayInvoice
	err := q.call(ctx, "/v2/invoice", map[string]any{
		"invoice_code":          q.cfg.QPayInvoice,
		"sender_invoice_no":     senderNo,
		"invoice_receiver_code": receiver,
		"invoice_description":   desc,
		"amount":                amount,
		"callback_url":          callback,
	}, &out)
	return &out, err
}

func (q *realQPay) IsPaid(ctx context.Context, invoiceID string) (bool, error) {
	var out struct {
		Count      int     `json:"count"`
		PaidAmount float64 `json:"paid_amount"`
	}
	err := q.call(ctx, "/v2/payment/check", map[string]any{
		"object_type": "INVOICE",
		"object_id":   invoiceID,
		"offset":      map[string]int{"page_number": 1, "page_limit": 100},
	}, &out)
	return err == nil && out.Count > 0 && out.PaidAmount > 0, err
}

func doJSON(req *http.Request, out any) error {
	res, err := httpClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if res.StatusCode >= 300 {
		return fmt.Errorf("%d: %s", res.StatusCode, b)
	}
	return json.Unmarshal(b, out)
}

func newQPay(cfg Config) QPayClient {
	if cfg.QPayUsername == "" {
		return mockQPay{}
	}
	return &realQPay{cfg: cfg}
}
