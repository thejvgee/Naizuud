package app

import (
	"os"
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

	SMSProvider string // console | http
	SMSURL      string // http үйлчилгээ үзүүлэгчийн URL ({phone}, {text} орлуулна)

	QPayURL      string // https://merchant.qpay.mn (sandbox: https://merchant-sandbox.qpay.mn)
	QPayUsername string
	QPayPassword string
	QPayInvoice  string // invoice_code

	ExpoAccessToken string // заавал биш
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
		QPayURL:         strings.TrimRight(env("QPAY_URL", "https://merchant-sandbox.qpay.mn"), "/"),
		QPayUsername:    env("QPAY_USERNAME", ""),
		QPayPassword:    env("QPAY_PASSWORD", ""),
		QPayInvoice:     env("QPAY_INVOICE_CODE", ""),
		ExpoAccessToken: env("EXPO_ACCESS_TOKEN", ""),
	}
}

func env(k, def string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return def
}
