package app

import (
	"math"
	"regexp"
	"strings"
)

// web/src/lib/pricing.ts-тэй ижил дүрэм.

func volumetricKg(l, w, h *float64, divisor int) float64 {
	if l == nil || w == nil || h == nil || divisor <= 0 {
		return 0
	}
	return (*l) * (*w) * (*h) / float64(divisor)
}

// chargeableKg = max(бодит жин, эзэлхүүн жин), 3 оронтой.
func chargeableKg(p *Parcel, r *Route) float64 {
	v := math.Max(p.WeightKg, volumetricKg(p.LengthCm, p.WidthCm, p.HeightCm, r.VolumetricDivisor))
	return math.Round(v*1000) / 1000
}

// parcelPrice = max(доод төлбөр, тооцох жин × кг үнэ); жингүй бол 0.
func parcelPrice(ck float64, r *Route) float64 {
	if ck <= 0 {
		return 0
	}
	return math.Round(math.Max(r.MinFee, ck*r.PricePerKg))
}

// orderTotal = (барааны үнэ + дотоод хүргэлт) × ханш × (1 + шимтгэл%).
func orderTotal(o *Order) *float64 {
	if o.ItemTotal == nil || o.FxRate == nil || *o.FxRate == 0 {
		return nil
	}
	v := math.Round((*o.ItemTotal + o.LocalShipping) * *o.FxRate * (1 + o.ServiceFeePct/100))
	return &v
}

func reprice(p *Parcel, r *Route) {
	p.ChargeableKg = chargeableKg(p, r)
	p.Price = parcelPrice(p.ChargeableKg, r)
}

var nonAlnum = regexp.MustCompile(`[^A-Z0-9]`)
var nonDigit = regexp.MustCompile(`\D`)

func normCode(s string) string { return nonAlnum.ReplaceAllString(strings.ToUpper(s), "") }

// normPhone нь сүүлийн 8 оронг авна (+976 хасна).
func normPhone(s string) string {
	d := nonDigit.ReplaceAllString(s, "")
	if len(d) > 8 {
		d = d[len(d)-8:]
	}
	return d
}
