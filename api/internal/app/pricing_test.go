package app

import "testing"

func f(v float64) *float64 { return &v }

func TestPricing(t *testing.T) {
	r := &Route{PricePerKg: 2500, MinFee: 3000, VolumetricDivisor: 6000}
	cases := []struct {
		name      string
		p         Parcel
		ck, price float64
	}{
		{"жингүй", Parcel{}, 0, 0},
		{"доод төлбөр", Parcel{WeightKg: 0.5}, 0.5, 3000},
		{"жингээр", Parcel{WeightKg: 2.4}, 2.4, 6000},
		{"эзэлхүүнээр", Parcel{WeightKg: 0.73, LengthCm: f(40), WidthCm: f(30), HeightCm: f(25)}, 5, 12500},
		{"хэмжээ дутуу", Parcel{WeightKg: 1, LengthCm: f(40)}, 1, 3000},
	}
	for _, c := range cases {
		reprice(&c.p, r)
		if c.p.ChargeableKg != c.ck || c.p.Price != c.price {
			t.Errorf("%s: got %v кг %v₮, want %v кг %v₮", c.name, c.p.ChargeableKg, c.p.Price, c.ck, c.price)
		}
	}
}

func TestOrderTotal(t *testing.T) {
	o := &Order{ItemTotal: f(8900), LocalShipping: 600, FxRate: f(23), ServiceFeePct: 10}
	if got := orderTotal(o); got == nil || *got != 240350 {
		t.Fatalf("got %v", got)
	}
	if orderTotal(&Order{ItemTotal: f(1)}) != nil {
		t.Fatal("ханшгүй үед nil байх ёстой")
	}
}

func TestNorm(t *testing.T) {
	if normCode(" yt-741 2589630 ") != "YT7412589630" {
		t.Fatal("normCode")
	}
	if normPhone("+976 9911-2233") != "99112233" {
		t.Fatal("normPhone")
	}
}
