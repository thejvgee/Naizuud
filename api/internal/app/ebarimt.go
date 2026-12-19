package app

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
)

// И-баримт (НӨАТ-ын баримт). Татварын ерөнхий газрын PosAPI 3.0 нь байгууллагын дотоод
// сүлжээнд ажилладаг локал сервис (жишээ нь http://localhost:7080). Гэрээ, бүртгэл хийсний
// дараа EBARIMT_URL, EBARIMT_TIN, EBARIMT_POS_NO, EBARIMT_BRANCH_NO, EBARIMT_DISTRICT-ийг тохируулна.
// Тохируулаагүй бол баримт гаргахгүй (ebarimt_status = skipped) — хуурамч баримт хэзээ ч үүсгэхгүй.
//
// АНХААР: Хүсэлтийн бүтцийг PosAPI 3.0-ийн баримт бичигтэй тулгаж, бодит орчинд туршина уу.

type EbarimtResult struct {
	ID      string
	Lottery string
	QRData  string
}

type Ebarimt interface {
	Issue(ctx context.Context, payID string, amount float64, items []payItem, method string) (*EbarimtResult, error)
}

type posAPI struct{ cfg Config }

func (e posAPI) Issue(ctx context.Context, payID string, amount float64, items []payItem, method string) (*EbarimtResult, error) {
	vat := func(v float64) float64 {
		if !e.cfg.EbarimtVAT {
			return 0
		}
		return math.Round(v/11*100) / 100 // үнэд НӨАТ багтсан (10%)
	}
	type item struct {
		Name               string  `json:"name"`
		BarCode            string  `json:"barCode"`
		BarCodeType        string  `json:"barCodeType"`
		ClassificationCode string  `json:"classificationCode"`
		MeasureUnit        string  `json:"measureUnit"`
		Qty                float64 `json:"qty"`
		UnitPrice          float64 `json:"unitPrice"`
		TotalAmount        float64 `json:"totalAmount"`
		TotalVAT           float64 `json:"totalVAT"`
		TotalCityTax       float64 `json:"totalCityTax"`
	}
	var lines []item
	add := func(name string, v float64) {
		if v > 0 {
			lines = append(lines, item{name, "", "UNDEFINED", e.cfg.EbarimtClass, "ш", 1, v, v, vat(v), 0})
		}
	}
	if len(items) == 0 {
		add("Карго үйлчилгээ", amount)
	}
	for _, it := range items {
		add("Тээврийн үйлчилгээ "+it.TrackCode, it.Price)
		add("Хадгалалтын төлбөр "+it.TrackCode, it.Storage)
	}
	payCode := "PAYMENT_CARD" // QPay, шилжүүлэг
	if method == "cash" {
		payCode = "CASH"
	}
	taxType := "VAT_ABLE"
	if !e.cfg.EbarimtVAT {
		taxType = "VAT_FREE"
	}
	body := map[string]any{
		"branchNo":     e.cfg.EbarimtBranchNo,
		"posNo":        e.cfg.EbarimtPosNo,
		"merchantTin":  e.cfg.EbarimtTIN,
		"districtCode": e.cfg.EbarimtDistrict,
		"type":         "B2C_RECEIPT",
		"billIdSuffix": payID[:8],
		"totalAmount":  amount,
		"totalVAT":     vat(amount),
		"totalCityTax": 0,
		"receipts": []map[string]any{{
			"totalAmount": amount, "totalVAT": vat(amount), "totalCityTax": 0,
			"taxType": taxType, "merchantTin": e.cfg.EbarimtTIN, "items": lines,
		}},
		"payments": []map[string]any{{"code": payCode, "status": "PAID", "paidAmount": amount}},
	}
	b, _ := json.Marshal(body)
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, e.cfg.EbarimtURL+"/rest/receipt", bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	var out struct {
		ID      string `json:"id"`
		Lottery string `json:"lottery"`
		QRData  string `json:"qrData"`
		Status  string `json:"status"`
		Message string `json:"message"`
	}
	if err := doJSON(req, &out); err != nil {
		return nil, err
	}
	if out.Status != "SUCCESS" || out.ID == "" {
		return nil, fmt.Errorf("ebarimt: %s %s", out.Status, out.Message)
	}
	return &EbarimtResult{out.ID, out.Lottery, out.QRData}, nil
}

func newEbarimt(cfg Config) Ebarimt {
	if cfg.EbarimtURL == "" {
		return nil
	}
	return posAPI{cfg}
}

// issueEbarimt нь төлөгдсөн төлбөрт баримт гаргаж хадгална. Давтан дуудахад аюулгүй.
func (a *App) issueEbarimt(ctx context.Context, payID string) {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	if a.ebarimt == nil {
		_, _ = a.db.Exec(ctx, `update payments set ebarimt_status = 'skipped' where id = $1 and ebarimt_status = 'none'`, payID)
		return
	}
	var amount float64
	var method string
	var itemsJSON []byte
	// pending болгож "түгжинэ" — зэрэг хоёр удаа гаргахаас сэргийлнэ
	err := a.db.QueryRow(ctx, `update payments set ebarimt_status = 'pending'
		where id = $1 and status = 'paid' and ebarimt_status in ('none','failed','skipped')
		returning amount::float8, method::text, items`, payID).Scan(&amount, &method, &itemsJSON)
	if err != nil {
		return
	}
	var items []payItem
	_ = json.Unmarshal(itemsJSON, &items)
	res, err := a.ebarimt.Issue(ctx, payID, amount, items, method)
	if err != nil {
		slog.Error("ebarimt", "payment", payID, "err", err)
		_, _ = a.db.Exec(ctx, `update payments set ebarimt_status = 'failed', ebarimt_error = $2 where id = $1`, payID, err.Error())
		return
	}
	_, _ = a.db.Exec(ctx, `update payments set ebarimt_status = 'issued', ebarimt_id = $2, ebarimt_lottery = $3, ebarimt_qr = $4, ebarimt_error = null where id = $1`,
		payID, res.ID, res.Lottery, res.QRData)
}

func collectOne(w http.ResponseWriter, rows pgx.Rows) error {
	p, err := pgx.CollectOneRow(rows, pgx.RowToStructByPos[Payment])
	if err != nil {
		return err
	}
	return ok(w, p)
}

func (a *App) retryEbarimt(w http.ResponseWriter, r *http.Request) error {
	a.issueEbarimt(r.Context(), r.PathValue("id"))
	rows, _ := a.db.Query(r.Context(), `select `+paymentCols+` from payments where id = $1`, r.PathValue("id"))
	return collectOne(w, rows)
}
