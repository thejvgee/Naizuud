package app

import (
	"testing"
	"time"
)

func TestStorageFee(t *testing.T) {
	ops := OpsSettings{StorageFreeDays: 14, StorageFeePerDay: 500}
	now := time.Date(2026, 3, 30, 10, 0, 0, 0, ubTZ)
	at := func(d int) *time.Time { x := now.AddDate(0, 0, -d); return &x }
	cases := []struct {
		name  string
		p     Parcel
		final bool
		want  float64
	}{
		{"not arrived", Parcel{}, false, 0},
		{"within free days", Parcel{ArrivedAt: at(14)}, false, 0},
		{"3 days over", Parcel{ArrivedAt: at(17)}, false, 1500},
		{"paid", Parcel{ArrivedAt: at(30), Paid: true}, false, 0},
		{"delivered", Parcel{ArrivedAt: at(30)}, true, 0},
	}
	for _, c := range cases {
		if got := storageFee(&c.p, c.final, ops, now); got != c.want {
			t.Errorf("%s: got %v want %v", c.name, got, c.want)
		}
	}
}

func TestPickupToken(t *testing.T) {
	a := &App{cfg: Config{JWTSecret: "x-secret-x-secret-x-secret-x-secret"}}
	tok := a.pickupToken("abc", 123)
	if tok != a.pickupToken("abc", 123) || tok == a.pickupToken("abd", 123) {
		t.Fatal("pickup token not deterministic per customer")
	}
}
