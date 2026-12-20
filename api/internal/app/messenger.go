package app

// Facebook Messenger бот, Web Push (хөтчийн мэдэгдэл), серверийн алдааны дохио.
//
// Messenger: харилцагч вэб/апп-аас 6 оронтой холбох код аваад хуудас руу "холбох 123456" гэж бичнэ.
// Холбогдсон харилцагч "ачаа" гэж бичвэл өөрийн ачааны жагсаалт, трак код бичвэл тухайн ачааны төлөвийг авна.
// Холбогдоогүй хүнд хэн нэгний ачааны мэдээллийг харуулахгүй (зөвхөн ерөнхий заавар, хаяг, үнэ).

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ================= Алдааны дохио (webhook) =================

var alertMu sync.Mutex
var alertLast time.Time

// alert нь ALERT_WEBHOOK_URL руу богино мессеж илгээнэ (минутад 1-ээс илүүгүй).
func (a *App) alert(msg string) {
	if a.cfg.AlertWebhook == "" {
		return
	}
	alertMu.Lock()
	if time.Since(alertLast) < time.Minute {
		alertMu.Unlock()
		return
	}
	alertLast = time.Now()
	alertMu.Unlock()
	go func() {
		text := "[Naizuud API] " + msg
		b, _ := json.Marshal(map[string]string{"text": text, "content": text})
		res, err := httpClient.Post(a.cfg.AlertWebhook, "application/json", bytes.NewReader(b))
		if err != nil {
			slog.Error("alert webhook", "err", err)
			return
		}
		res.Body.Close()
	}()
}

// ================= Push: апп (Expo), хөтөч (Web Push), Messenger, хайрцаг =================

// deliverPush нь мэдэгдлийг хайрцагт хадгалж, бүртгэлтэй бүх сувгаар илгээнэ.
func (a *App) deliverPush(ctx context.Context, ids []string, title, body string, data map[string]any) {
	if err := a.inboxAdd(ctx, ids, title, body, data); err != nil {
		slog.Error("inbox add", "err", err)
	}
	rows, err := a.db.Query(ctx, `select token, platform from push_tokens where profile_id = any($1::uuid[])`, ids)
	if err != nil {
		slog.Error("push tokens", "err", err)
		return
	}
	var expo []PushMessage
	var web, fcm []string
	for rows.Next() {
		var t, pl string
		if rows.Scan(&t, &pl) == nil {
			if pl == "web" {
				web = append(web, t)
			} else if pl == "fcm" {
				fcm = append(fcm, t)
			} else {
				expo = append(expo, PushMessage{To: t, Title: title, Body: body, Data: data})
			}
		}
	}
	rows.Close()
	if len(expo) > 0 {
		if err := a.push.Send(ctx, expo); err != nil {
			slog.Error("push send", "err", err)
		}
	}
	if len(web) > 0 {
		a.sendWebPush(ctx, web, title, body, data)
	}
	if len(fcm) > 0 {
		a.sendFCM(ctx, fcm, title, body, data)
	}
	a.messengerNotify(ctx, ids, title+"\n"+body)
}

func (a *App) sendWebPush(ctx context.Context, subs []string, title, body string, data map[string]any) {
	if a.cfg.VAPIDPublic == "" || a.cfg.VAPIDPrivate == "" {
		return
	}
	url := a.cfg.SiteURL + "/my/?tab=inbox"
	payload, _ := json.Marshal(map[string]any{"title": title, "body": body, "url": url, "data": data})
	for _, s := range subs {
		var sub webpush.Subscription
		if json.Unmarshal([]byte(s), &sub) != nil || sub.Endpoint == "" {
			continue
		}
		res, err := webpush.SendNotificationWithContext(ctx, payload, &sub, &webpush.Options{
			Subscriber: a.cfg.VAPIDSubject, VAPIDPublicKey: a.cfg.VAPIDPublic, VAPIDPrivateKey: a.cfg.VAPIDPrivate,
			TTL: 86400, HTTPClient: httpClient,
		})
		if err != nil {
			slog.Error("web push", "err", err)
			continue
		}
		res.Body.Close()
		if res.StatusCode == http.StatusNotFound || res.StatusCode == http.StatusGone {
			_, _ = a.db.Exec(ctx, `delete from push_tokens where token = $1`, s)
		}
	}
}

// ================= Messenger =================

func (a *App) messengerEnabled() bool { return a.cfg.MessengerToken != "" }

func (a *App) messengerSend(ctx context.Context, psid, text string, tagged bool) error {
	if !a.messengerEnabled() {
		return nil
	}
	if r := []rune(text); len(r) > 1900 {
		text = string(r[:1900]) + "…"
	}
	msg := map[string]any{"recipient": map[string]string{"id": psid}, "message": map[string]string{"text": text}}
	if tagged {
		// 24 цагийн цонхноос гадуур илгээх мэдэгдэл: худалдан авалтын дараах мэдээлэл (ачааны төлөв).
		msg["messaging_type"] = "MESSAGE_TAG"
		msg["tag"] = "POST_PURCHASE_UPDATE"
	} else {
		msg["messaging_type"] = "RESPONSE"
	}
	b, _ := json.Marshal(msg)
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, a.cfg.MessengerGraph+"/me/messages", bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+a.cfg.MessengerToken)
	res, err := httpClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode >= 300 {
		rb, _ := io.ReadAll(io.LimitReader(res.Body, 500))
		return fmt.Errorf("messenger %d: %s", res.StatusCode, rb)
	}
	return nil
}

func (a *App) messengerNotify(ctx context.Context, ids []string, text string) {
	if !a.messengerEnabled() || len(ids) == 0 {
		return
	}
	rows, err := a.db.Query(ctx, `select messenger_psid from profiles where id = any($1::uuid[]) and messenger_psid is not null`, ids)
	if err != nil {
		return
	}
	var psids []string
	for rows.Next() {
		var p string
		if rows.Scan(&p) == nil {
			psids = append(psids, p)
		}
	}
	rows.Close()
	for _, p := range psids {
		if err := a.messengerSend(ctx, p, text, true); err != nil {
			slog.Error("messenger notify", "err", err)
		}
	}
}

// myMessengerCode: харилцагчид 15 минут хүчинтэй холбох код олгоно.
func (a *App) myMessengerCode(w http.ResponseWriter, r *http.Request) error {
	code := randomDigits(6)
	if _, err := a.db.Exec(r.Context(), `update profiles set messenger_code = $2, messenger_code_exp = now() + interval '15 minutes' where id = $1`,
		actorOf(r).ID, code); err != nil {
		return err
	}
	s, _ := a.loadSettings(r.Context())
	page := ""
	if s != nil {
		page = s.Company.Facebook
	}
	return ok(w, map[string]any{"code": code, "page": page, "enabled": a.messengerEnabled()})
}

func (a *App) myMessengerUnlink(w http.ResponseWriter, r *http.Request) error {
	if _, err := a.db.Exec(r.Context(), `update profiles set messenger_psid = null where id = $1`, actorOf(r).ID); err != nil {
		return err
	}
	return noContent(w)
}

// messengerVerify: Facebook webhook баталгаажуулалт (GET).
func (a *App) messengerVerify(w http.ResponseWriter, r *http.Request) error {
	q := r.URL.Query()
	if a.cfg.MessengerVerify == "" || q.Get("hub.mode") != "subscribe" ||
		!hmac.Equal([]byte(q.Get("hub.verify_token")), []byte(a.cfg.MessengerVerify)) {
		return errForbidden
	}
	w.Header().Set("Content-Type", "text/plain")
	_, _ = w.Write([]byte(q.Get("hub.challenge")))
	return nil
}

// messengerWebhook: Facebook-ээс ирсэн мессежийг (X-Hub-Signature-256 шалгаад) боловсруулна.
func (a *App) messengerWebhook(w http.ResponseWriter, r *http.Request) error {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
	if err != nil {
		return err
	}
	if a.cfg.MessengerSecret == "" {
		return errForbidden
	}
	m := hmac.New(sha256.New, []byte(a.cfg.MessengerSecret))
	m.Write(body)
	want := "sha256=" + hex.EncodeToString(m.Sum(nil))
	if !hmac.Equal([]byte(r.Header.Get("X-Hub-Signature-256")), []byte(want)) {
		return errForbidden
	}
	var ev struct {
		Object string `json:"object"`
		Entry  []struct {
			Messaging []struct {
				Sender  struct{ ID string } `json:"sender"`
				Message *struct {
					Text string `json:"text"`
					Echo bool   `json:"is_echo"`
				} `json:"message"`
				Postback *struct {
					Payload string `json:"payload"`
				} `json:"postback"`
			} `json:"messaging"`
		} `json:"entry"`
	}
	if err := json.Unmarshal(body, &ev); err != nil {
		return errf(http.StatusBadRequest, "bad json")
	}
	for _, e := range ev.Entry {
		for _, m := range e.Messaging {
			text := ""
			switch {
			case m.Message != nil && !m.Message.Echo:
				text = m.Message.Text
			case m.Postback != nil:
				text = m.Postback.Payload
			default:
				continue
			}
			psid := m.Sender.ID
			if psid == "" || !a.allowKey("msgr:"+psid, 30, 10) {
				continue
			}
			reply := a.botReply(r.Context(), psid, text)
			go func(psid, reply string) {
				ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
				defer cancel()
				if err := a.messengerSend(ctx, psid, reply, false); err != nil {
					slog.Error("messenger reply", "err", err)
				}
			}(psid, reply)
		}
	}
	return ok(w, map[string]string{"status": "ok"})
}

func latinize(s string) string {
	repl := strings.NewReplacer("а", "a", "ч", "ch", "х", "h", "ү", "u", "у", "u", "о", "o", "ө", "o", "л", "l", "б", "b", "г", "g", "э", "e", "н", "n", "я", "ya", "й", "i", "и", "i", "з", "z", "ц", "ts", "к", "k", "с", "s", "т", "t", "р", "r", "м", "m", "д", "d", "в", "v", "ж", "j", "ш", "sh", "ы", "ii", "ь", "", "ъ", "", "е", "e", "ё", "yo", "ю", "yu", "ф", "f", "п", "p")
	return repl.Replace(strings.ToLower(s))
}

// botReply нь мессежид хариулах текстийг гаргана.
func (a *App) botReply(ctx context.Context, psid, text string) string {
	t := strings.TrimSpace(text)
	low := latinize(t)
	site := a.cfg.SiteURL
	help := "Сайн байна уу! Найзууд Карго.\n" +
		"• «ачаа» — таны ачааны жагсаалт\n• трак код бичвэл төлөвийг харуулна\n• «хаяг» — агуулахын хаяг\n• «үнэ» — тээврийн үнэ\n\n" +
		"Эхлээд бүртгэлээ холбоно уу: " + site + "/my/?tab=profile хэсгээс 6 оронтой код аваад энд «холбох 123456» гэж бичнэ."
	var custID, code, phone string
	linked := a.db.QueryRow(ctx, `select id::text, coalesce(customer_code, ''), coalesce(phone, '') from profiles where messenger_psid = $1 and active`, psid).
		Scan(&custID, &code, &phone) == nil

	switch {
	case strings.HasPrefix(low, "holboh") || strings.HasPrefix(low, "link") || strings.HasPrefix(low, "kholbokh"):
		digits := nonDigit.ReplaceAllString(t, "")
		if len(digits) != 6 {
			return "Код 6 оронтой. Жишээ нь: холбох 123456"
		}
		var id string
		err := a.db.QueryRow(ctx, `update profiles set messenger_psid = $1, messenger_code = null
			where messenger_code = $2 and messenger_code_exp > now() and role = 'customer' returning id::text`, psid, digits).Scan(&id)
		if err != nil {
			return "Код буруу эсвэл хугацаа дууссан. Вэбээс шинэ код авна уу."
		}
		_, _ = a.db.Exec(ctx, `update profiles set messenger_psid = null where messenger_psid = $1 and id <> $2`, psid, id)
		return "Амжилттай холбогдлоо! Ачаа ирэх, төлөв өөрчлөгдөх бүрт энд мэдэгдэнэ. «ачаа» гэж бичээд жагсаалтаа харна уу."
	case low == "achaa" || strings.Contains(low, "minii achaa") || low == "parcels":
		if !linked {
			return help
		}
		return a.botParcels(ctx, custID)
	case strings.Contains(low, "hayag") || strings.Contains(low, "khayag") || strings.Contains(low, "address"):
		return a.botAddresses(ctx, code, phone)
	case strings.Contains(low, "une") || strings.Contains(low, "price"):
		return a.botPrices(ctx)
	}
	if c := normCode(t); len(c) >= 6 && len(c) <= 40 && nonDigit.ReplaceAllString(c, "") != "" {
		if !linked {
			return "Ачааны мэдээллийг зөвхөн эзэмшигч нь харна. Бүртгэлээ холбоно уу: " + site + "/my/?tab=profile"
		}
		var name, route string
		var updated time.Time
		var paid bool
		var price float64
		err := a.db.QueryRow(ctx, `select s.name, r.name, p.updated_at, p.paid, p.price::float8 from parcels p
			join route_statuses s on s.id = p.status_id join routes r on r.id = p.route_id
			where p.track_code = $1 and p.customer_id = $2`, c, custID).Scan(&name, &route, &updated, &paid, &price)
		if err != nil {
			return c + ": таны бүртгэлд олдсонгүй. Вэб эсвэл апп-аас трак кодоо бүртгэнэ үү."
		}
		pay := "төлөгдсөн"
		if !paid {
			pay = fmt.Sprintf("төлөх %s", money(price))
		}
		return fmt.Sprintf("%s (%s)\nТөлөв: %s\nШинэчилсэн: %s\nТөлбөр: %s", c, route, name, updated.In(ubTZ).Format("2006-01-02 15:04"), pay)
	}
	return help
}

func money(v float64) string {
	s := fmt.Sprintf("%.0f", v)
	var b strings.Builder
	for i, c := range s {
		if i > 0 && (len(s)-i)%3 == 0 && s[0] != '-' {
			b.WriteByte(' ')
		}
		b.WriteRune(c)
	}
	return b.String() + "₮"
}

func (a *App) botParcels(ctx context.Context, custID string) string {
	rows, err := a.db.Query(ctx, `select p.track_code, s.name, p.paid, p.price::float8 from parcels p
		join route_statuses s on s.id = p.status_id
		where p.customer_id = $1 and p.merged_into is null and not s.is_final order by p.updated_at desc limit 15`, custID)
	if err != nil {
		return "Түр алдаа гарлаа. Дараа дахин оролдоно уу."
	}
	defer rows.Close()
	var b strings.Builder
	var due float64
	n := 0
	for rows.Next() {
		var code, st string
		var paid bool
		var price float64
		_ = rows.Scan(&code, &st, &paid, &price)
		fmt.Fprintf(&b, "• %s — %s\n", code, st)
		if !paid {
			due += price
		}
		n++
	}
	if n == 0 {
		return "Идэвхтэй ачаа алга. Трак кодоо вэб эсвэл апп-аас бүртгэнэ үү."
	}
	if due > 0 {
		fmt.Fprintf(&b, "\nТөлөх дүн: %s (хадгалалтын төлбөр ороогүй)", money(due))
	}
	return strings.TrimSpace(b.String())
}

func (a *App) botAddresses(ctx context.Context, code, phone string) string {
	routes, err := a.loadRoutes(ctx, a.db, `where active`)
	if err != nil || len(routes) == 0 {
		return "Агуулахын хаяг удахгүй нэмэгдэнэ."
	}
	var b strings.Builder
	for _, r := range routes {
		addr := r.WarehouseAddress
		if code != "" {
			addr = strings.NewReplacer("{code}", code, "{phone}", phone).Replace(addr)
		}
		fmt.Fprintf(&b, "📦 %s\n%s\n\n", r.Name, addr)
	}
	if code == "" {
		b.WriteString("Бүртгэлээ холбовол таны хувийн кодтой хаягийг илгээнэ.")
	}
	return strings.TrimSpace(b.String())
}

func (a *App) botPrices(ctx context.Context) string {
	routes, err := a.loadRoutes(ctx, a.db, `where active`)
	if err != nil || len(routes) == 0 {
		return "Үнийн мэдээлэл удахгүй нэмэгдэнэ."
	}
	var b strings.Builder
	for _, r := range routes {
		fmt.Fprintf(&b, "• %s: 1 кг %s (доод %s), %d–%d хоног\n", r.Name, money(r.PricePerKg), money(r.MinFee), r.EtaDaysMin, r.EtaDaysMax)
	}
	return strings.TrimSpace(b.String())
}

// allowKey нь дурын түлхүүрээр хүсэлтийн хязгаар шалгана.
func (a *App) allowKey(key string, perMin, burst float64) bool {
	return a.limiter.allow(key, perMin, burst, time.Now())
}

// loadOrCreateVAPID: VAPID_* орчны хувьсагч өгөөгүй бол Web Push-ийн түлхүүрийг нэг удаа үүсгэж settings хүснэгтэд хадгална.
// Түлхүүр /admin/settings-ээр гадагш гардаггүй (loadSettings зөвхөн мэдэгдэж буй түлхүүрүүдийг уншина).
func loadOrCreateVAPID(ctx context.Context, db *pgxpool.Pool) (string, string, error) {
	type keys struct {
		Public  string `json:"public"`
		Private string `json:"private"`
	}
	read := func() (keys, error) {
		var k keys
		var raw []byte
		err := db.QueryRow(ctx, `select value from settings where key = 'vapid_keys'`).Scan(&raw)
		if err == nil {
			err = json.Unmarshal(raw, &k)
		}
		return k, err
	}
	k, err := read()
	if err == nil && k.Public != "" && k.Private != "" {
		return k.Public, k.Private, nil
	}
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", "", err
	}
	priv, pub, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		return "", "", err
	}
	b, _ := json.Marshal(keys{Public: pub, Private: priv})
	if _, err := db.Exec(ctx, `insert into settings (key, value) values ('vapid_keys', $1::jsonb) on conflict (key) do nothing`, string(b)); err != nil {
		return "", "", err
	}
	// Хоёр инстанц зэрэг асвал эхэлж бичсэнийх нь хэрэглэгдэнэ.
	if k, err = read(); err != nil {
		return "", "", err
	}
	return k.Public, k.Private, nil
}
