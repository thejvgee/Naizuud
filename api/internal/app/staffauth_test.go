package app

import (
	"testing"
	"time"
)

func TestTOTPRFC6238(t *testing.T) {
	// RFC 6238 SHA1 тестийн түлхүүр "12345678901234567890" (base32), 59 сек → 94287082 (сүүлийн 6 орон)
	secret := "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
	c, err := totpCode(secret, 59/30)
	if err != nil || c != "287082" {
		t.Fatalf("got %s %v", c, err)
	}
	step, ok := verifyTOTP(secret, "287082", time.Unix(59, 0))
	if !ok || step != 1 {
		t.Fatalf("verify failed: %d %v", step, ok)
	}
	if _, ok := verifyTOTP(secret, "287082", time.Unix(59+120, 0)); ok {
		t.Fatal("old code accepted")
	}
	if _, ok := verifyTOTP(secret, "28708", time.Unix(59, 0)); ok {
		t.Fatal("short code accepted")
	}
	if len(newTOTPSecret()) != 32 {
		t.Fatal("secret length")
	}
}

func TestPasswordPolicy(t *testing.T) {
	for pw, okWant := range map[string]bool{
		"short1":            false,
		"onlyletterslong":   false,
		"1234567890123":     false,
		"admin12345678":     false,
		"Naizuud2026abc":    false,
		"bat.erdene12345":   false, // нэвтрэх нэр агуулсан
		"Huvsgul-Nuur-2026": true,
	} {
		err := checkPasswordPolicy(pw, "bat.erdene")
		if (err == nil) != okWant {
			t.Errorf("%q: got err=%v want ok=%v", pw, err, okWant)
		}
	}
}

func TestRateLimiter(t *testing.T) {
	l := newRateLimiter()
	now := time.Unix(1000, 0)
	n := 0
	for i := 0; i < 20; i++ {
		if l.allow("k", 60, 5, now) {
			n++
		}
	}
	if n != 5 {
		t.Fatalf("burst: %d", n)
	}
	if !l.allow("k", 60, 5, now.Add(time.Second)) {
		t.Fatal("should refill 1/s")
	}
	if !l.allow("other", 60, 5, now) {
		t.Fatal("separate key")
	}
}

func TestPricingExtras(t *testing.T) {
	if v := finalPrice(10000, 10, 2500, false); v != 11500 {
		t.Fatalf("finalPrice: %v", v)
	}
	if v := finalPrice(10000, 0, 0, true); v != 0 {
		t.Fatalf("merged: %v", v)
	}
	if v := finalPrice(0, 0, 3000, false); v != 0 {
		t.Fatalf("unweighed: %v", v)
	}
	ops := OpsSettings{InsurancePct: 2, InsuranceMin: 2000}
	if v := insuranceFee(true, 50000, ops); v != 2000 {
		t.Fatalf("min: %v", v)
	}
	if v := insuranceFee(true, 500000, ops); v != 10000 {
		t.Fatalf("pct: %v", v)
	}
	if v := insuranceFee(false, 500000, ops); v != 0 {
		t.Fatalf("not insured: %v", v)
	}
	if v := promoDiscount("percent", 10, 45000); v != 4500 {
		t.Fatalf("percent: %v", v)
	}
	if v := promoDiscount("amount", 5000, 3000); v != 3000 {
		t.Fatalf("amount capped: %v", v)
	}
}

func TestLatinize(t *testing.T) {
	if latinize("Хаяг") != "hayag" || latinize("Ачаа") != "achaa" || latinize("Үнэ") != "une" {
		t.Fatal(latinize("Хаяг"), latinize("Ачаа"), latinize("Үнэ"))
	}
}
