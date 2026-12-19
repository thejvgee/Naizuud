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
	p.BasePrice = parcelPrice(p.ChargeableKg, r)
	p.Price = p.BasePrice
}

// finalPrice = тээврийн үнэ × (1 − VIP хөнгөлөлт%) + даатгал/нэмэлт төлбөр. Жин ороогүй (үндсэн үнэ 0)
// эсвэл өөр ачаанд нэгтгэгдсэн бол 0.
func finalPrice(base, discountPct, extra float64, merged bool) float64 {
	if merged || base <= 0 {
		return 0
	}
	if discountPct < 0 {
		discountPct = 0
	}
	if discountPct > 100 {
		discountPct = 100
	}
	return math.Round(base*(1-discountPct/100)) + math.Round(extra)
}

// insuranceFee = max(доод төлбөр, мэдүүлсэн үнэ × хувь); даатгуулаагүй бол 0.
func insuranceFee(insured bool, declared float64, ops OpsSettings) float64 {
	if !insured || declared <= 0 || ops.InsurancePct <= 0 {
		return 0
	}
	return math.Round(math.Max(ops.InsuranceMin, declared*ops.InsurancePct/100))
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
