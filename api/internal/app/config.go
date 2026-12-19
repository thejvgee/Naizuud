package app

import (
	"os"
	"strconv"
	"strings"
)

type Config struct {
	Env            string   // dev | prod
	Addr           string   // :8080
	DatabaseURL    string   // Supabase → Project Settings → Database → Connection string (URI)
	JWTSecret      string   // урт санамсаргүй мөр
	CORSOrigins    []string // http://localhost:3000,https://admin.naizuud.mn
	PublicURL      string   // QPay callback-д: https://api.naizuud.mn
	BootstrapAdmin string   // анхны админы утас (админ байхгүй үед л үүснэ)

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
	return Config{
		Env:             env("APP_ENV", "dev"),
		Addr:            env("ADDR", ":8080"),
		DatabaseURL:     env("DATABASE_URL", ""),
		JWTSecret:       env("JWT_SECRET", ""),
		CORSOrigins:     strings.Split(env("CORS_ORIGINS", "http://localhost:3000"), ","),
		PublicURL:       strings.TrimRight(env("PUBLIC_URL", "http://localhost:8080"), "/"),
		BootstrapAdmin:  env("BOOTSTRAP_ADMIN_PHONE", ""),
		SMSProvider:     env("SMS_PROVIDER", "console"),
		SMSURL:          env("SMS_URL", ""),
		SMSMethod:       strings.ToUpper(env("SMS_METHOD", "GET")),
		SMSBody:         os.Getenv("SMS_BODY"),
		SMSHeaders:      os.Getenv("SMS_HEADERS"),
		SMSOKMatch:      os.Getenv("SMS_OK_MATCH"),
		SMSOTPText:      env("SMS_OTP_TEXT", "Naizuud Cargo code: {code}"),
		SMSPhonePref:    env("SMS_PHONE_PREFIX", ""),
		OTPPerHour:      envInt("OTP_PER_HOUR", 5),
		OTPPerDay:       envInt("OTP_PER_DAY", 10),
		OTPPerIPHour:    envInt("OTP_PER_IP_HOUR", 20),
		TrustProxy:      env("TRUST_PROXY", ""),
		QPayURL:         strings.TrimRight(env("QPAY_URL", "https://merchant-sandbox.qpay.mn"), "/"),
		QPayUsername:    env("QPAY_USERNAME", ""),
		QPayPassword:    env("QPAY_PASSWORD", ""),
		QPayInvoice:     env("QPAY_INVOICE_CODE", ""),
		ExpoAccessToken: env("EXPO_ACCESS_TOKEN", ""),
		EbarimtURL:      strings.TrimRight(env("EBARIMT_URL", ""), "/"),
		EbarimtTIN:      env("EBARIMT_TIN", ""),
		EbarimtPosNo:    env("EBARIMT_POS_NO", ""),
		EbarimtBranchNo: env("EBARIMT_BRANCH_NO", "001"),
		EbarimtDistrict: env("EBARIMT_DISTRICT", ""),
		EbarimtClass:    env("EBARIMT_CLASS", ""),
		EbarimtVAT:      env("EBARIMT_VAT", "true") == "true",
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
