package app

import (
	"os"
	"strconv"
	"strings"
)

type Config struct {
	Env               string   // dev | prod
	Addr              string   // :8080
	DatabaseURL       string   // Supabase → Project Settings → Database → Connection string (URI)
	JWTSecret         string   // урт санамсаргүй мөр
	CORSOrigins       []string // http://localhost:3000,https://admin.naizuud.mn
	PublicURL         string   // QPay callback-д: https://api.naizuud.mn
	BootstrapPassword string   // анхны admin нэвтрэлтийн нууц үг (анхдагч "admin"; нэвтэрмэгц заавал солино)
	AlertWebhook      string   // серверийн алдааг илгээх webhook (Slack/Discord/Teams/Telegram прокси)
	RateLimit         bool     // RATE_LIMIT=off бол IP-ийн хязгаарлалт унтарна (зөвхөн тест)

	FCMServiceAccount string // Firebase service account JSON (Android push)
	VAPIDPublic       string // Web Push (хөтчийн мэдэгдэл)
	VAPIDPrivate      string
	VAPIDSubject      string // mailto:info@... эсвэл https://...

	MessengerVerify string // Facebook Messenger webhook verify token
	MessengerSecret string // App secret (X-Hub-Signature-256 шалгах)
	MessengerToken  string // Page access token
	MessengerGraph  string // https://graph.facebook.com/v21.0
	SiteURL         string // харилцагчийн вэб (Messenger хариултад холбоос)

	SMSProvider  string // console | http
	SMSURL       string // үйлчилгээ үзүүлэгчийн URL; {phone}, {text} орлуулна
	SMSMethod    string // GET | POST
	SMSBody      string // POST-ийн бие; {phone}, {text} орлуулна (JSON бол утгыг JSON-escape хийнэ)
	SMSHeaders   string // "Authorization: Bearer xxx; X-Api-Key: yyy"
	SMSOKMatch   string // хариунд энэ мөр байвал амжилттай (хоосон бол HTTP 2xx хангалттай)
	SMSOTPText   string // {code} орлуулна
	SMSPhonePref string // жишээ нь 976 (зарим үйлчилгээ олон улсын форматаар авдаг)
	OTPPerHour   int
	OTPPerDay    int
	OTPPerIPHour int
	TrustProxy   string // "" | cloudflare | xff — бодит IP-г аль толгойгоос авах

	QPayURL      string // https://merchant.qpay.mn (sandbox: https://merchant-sandbox.qpay.mn)
	QPayUsername string
	QPayPassword string
	QPayInvoice  string // invoice_code

	ExpoAccessToken string // заавал биш

	// И-баримт (PosAPI 3.0)
	EbarimtURL      string
	EbarimtTIN      string
	EbarimtPosNo    string
	EbarimtBranchNo string
	EbarimtDistrict string
	EbarimtClass    string // бүтээгдэхүүн, үйлчилгээний ангиллын код
	EbarimtVAT      bool   // НӨАТ төлөгч эсэх
}

func LoadConfig() Config {
	site := strings.TrimRight(env("SITE_URL", "http://localhost:3000"), "/")
	return Config{
		Env:         env("APP_ENV", "dev"),
		Addr:        env("ADDR", ":8080"),
		DatabaseURL: env("DATABASE_URL", ""),
		JWTSecret:   env("JWT_SECRET", ""),
		CORSOrigins: strings.Split(env("CORS_ORIGINS", site), ","),
		// Render.com нь RENDER_EXTERNAL_URL-ийг өөрөө өгдөг тул PUBLIC_URL-ийг заавал бөглөх шаардлагагүй.
		PublicURL:         strings.TrimRight(env("PUBLIC_URL", env("RENDER_EXTERNAL_URL", "http://localhost:8080")), "/"),
		BootstrapPassword: env("BOOTSTRAP_ADMIN_PASSWORD", ""),
		AlertWebhook:      env("ALERT_WEBHOOK_URL", ""),
		RateLimit:         env("RATE_LIMIT", "on") != "off",
		FCMServiceAccount: os.Getenv("FCM_SERVICE_ACCOUNT"),
		VAPIDPublic:       env("VAPID_PUBLIC_KEY", ""),
		VAPIDPrivate:      env("VAPID_PRIVATE_KEY", ""),
		VAPIDSubject:      env("VAPID_SUBJECT", "mailto:admin@example.com"),
		MessengerVerify:   env("MESSENGER_VERIFY_TOKEN", ""),
		MessengerSecret:   env("MESSENGER_APP_SECRET", ""),
		MessengerToken:    env("MESSENGER_PAGE_TOKEN", ""),
		MessengerGraph:    strings.TrimRight(env("MESSENGER_GRAPH_URL", "https://graph.facebook.com/v21.0"), "/"),
		SiteURL:           site,
		SMSProvider:       env("SMS_PROVIDER", "console"),
		SMSURL:            env("SMS_URL", ""),
		SMSMethod:         strings.ToUpper(env("SMS_METHOD", "GET")),
		SMSBody:           os.Getenv("SMS_BODY"),
		SMSHeaders:        os.Getenv("SMS_HEADERS"),
		SMSOKMatch:        os.Getenv("SMS_OK_MATCH"),
		SMSOTPText:        env("SMS_OTP_TEXT", "Naizuud Cargo code: {code}"),
		SMSPhonePref:      env("SMS_PHONE_PREFIX", ""),
		OTPPerHour:        envInt("OTP_PER_HOUR", 5),
		OTPPerDay:         envInt("OTP_PER_DAY", 10),
		OTPPerIPHour:      envInt("OTP_PER_IP_HOUR", 20),
		TrustProxy:        env("TRUST_PROXY", ""),
		QPayURL:           strings.TrimRight(env("QPAY_URL", "https://merchant-sandbox.qpay.mn"), "/"),
		QPayUsername:      env("QPAY_USERNAME", ""),
		QPayPassword:      env("QPAY_PASSWORD", ""),
		QPayInvoice:       env("QPAY_INVOICE_CODE", ""),
		ExpoAccessToken:   env("EXPO_ACCESS_TOKEN", ""),
		EbarimtURL:        strings.TrimRight(env("EBARIMT_URL", ""), "/"),
		EbarimtTIN:        env("EBARIMT_TIN", ""),
		EbarimtPosNo:      env("EBARIMT_POS_NO", ""),
		EbarimtBranchNo:   env("EBARIMT_BRANCH_NO", "001"),
		EbarimtDistrict:   env("EBARIMT_DISTRICT", ""),
		EbarimtClass:      env("EBARIMT_CLASS", ""),
		EbarimtVAT:        env("EBARIMT_VAT", "true") == "true",
	}
}

func env(k, def string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return def
}

func envInt(k string, def int) int {
	if n, err := strconv.Atoi(env(k, "")); err == nil && n > 0 {
		return n
	}
	return def
}
