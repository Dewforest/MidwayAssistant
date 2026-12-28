package main

import (
	_ "embed"
	"encoding/json"
	"math"
)

//go:embed market_features.json
var gearRGB []byte

var gearAtlas = func() map[string]descriptor {
	var rows map[string][]byte
	if err := json.Unmarshal(gearRGB, &rows); err != nil {
		panic(err)
	}
	refs := map[string]descriptor{}
	for id, row := range rows {
		var rgb [cells * 3]float32
		if len(row) != len(rgb) {
			panic("bad gear descriptor")
		}
		for i, b := range row {
			rgb[i] = float32(b)
		}
		refs[id] = describe(&rgb)
	}
	return refs
}()

func marketHover(w, h, x, y, shift int) int {
	s := float64(h) / 1080
	for i := range 6 {
		if math.Abs((float64(x)-float64(w)/2)/s-float64(177+shift+i%3*65)) < 30 && math.Abs(float64(y)/s-float64(966+i/3*49)) < 22 {
			return i
		}
	}
	return -1
}

func marketAreas(w, h int, sh shelf, hover int) []patch {
	scale := float64(h) / 1080
	area := func(x, y, width, height int) patch {
		left := max(0, w/2+int(float64(x)*scale))
		return patch{x: left, y: int(float64(y) * scale), w: min(w-left, int(float64(width)*scale)), h: int(float64(height) * scale)}
	}
	// The shop balance can be covered while the HUD still shows the same gold.
	gold := area(0, 1022, 167, 52)
	gold.x = w - gold.w
	parts := []patch{area(137, 932, 275, 115), gold}
	if sh.open {
		mirrored := gold
		mirrored.x = 0
		shop := area(-749, 107, 1498, 807)
		shop.x = max(0, min(shop.x+sh.shift, w-shop.w))
		parts = append(parts, shop, mirrored)
	} else if hover >= 0 {
		parts = append(parts, area(-260, 12, 1050, 962))
	}
	return parts
}

type marketOffer struct {
	ID       string     `json:"id"`
	Kind     string     `json:"kind"`
	Parent   string     `json:"parent,omitempty"`
	Title    []byte     `json:"title,omitempty"`
	Hint     string     `json:"hint,omitempty"`
	Discount []byte     `json:"discount,omitempty"`
	Price    []byte     `json:"price"`
	Check    []byte     `json:"check,omitempty"`
	Curse    bool       `json:"curse,omitempty"`
	Addon    *socketRow `json:"addon,omitempty"`
	Adjusted bool       `json:"adjusted,omitempty"`
}
type socketRow struct {
	Text   []byte `json:"text"`
	Tier   int    `json:"tier"`
	Target string `json:"target,omitempty"`
}
type marketFrame struct {
	Open    bool          `json:"open"`
	Slots   [6]*string    `json:"slots"`
	Gold    []byte        `json:"gold,omitempty"`
	HUDGold []byte        `json:"hudGold,omitempty"`
	Life    []byte        `json:"life,omitempty"`
	Lives   int           `json:"lives,omitempty"`
	Small   bool          `json:"small,omitempty"`
	Offers  []marketOffer `json:"offers,omitempty"`
	Hover   int           `json:"hover"`
	Rows    []socketRow   `json:"rows,omitempty"`
}
type marketView struct {
	patch
	center int
	s      float64
}

func (p marketView) at(x, y int) (int, int, int) {
	return p.pixel(p.center+int(math.Round(float64(x)*p.s)), int(math.Round(float64(y)*p.s)))
}

// Rectangular item art uses a different aspect ratio from skill icons.
func (p marketView) gear(x, y, w, h int, minimum float64) string {
	match := p.gearVariants(box{x, y, w, h})
	if match.score < minimum || match.gap < .085 {
		return ""
	}
	return match.hero
}
func (p marketView) gearVariants(regions ...box) hit {
	var best, runner hit
	for _, region := range regions {
		x, y, w, h := region.x, region.y, region.w, region.h
		for _, dy := range []int{0, -2, 2} {
			for _, dx := range []int{0, -2, 2} {
				sample := p.sample(float64(p.center)+float64(x+dx-w/2)*p.s, float64(y+dy-h/2)*p.s, float64(w)*p.s, float64(h)*p.s, false)
				for id, d := range gearAtlas {
					score := sample.score(&d)
					if score > best.score {
						if best.hero != id {
							runner = best
						}
						best = hit{hero: id, score: score}
					} else if id != best.hero && score > runner.score {
						runner = hit{hero: id, score: score}
					}
				}
			}
		}
	}
	best.gap = best.score - runner.score
	return best
}
func (p marketView) emptyGear(x, y int) bool {
	// Empty main slots show an almost uniform warm grey panel.
	lo, hi := 255, 0
	for i := -17; i <= 17; i += 4 {
		for j := -6; j <= 8; j += 4 {
			r, g, b := p.at(x+i, y+j)
			if r < 53 || r > 173 || r < g || r-b < 2 || r-b > 38 || g-b > 24 {
				return false
			}
			lo = min(lo, r)
			hi = max(hi, r)
		}
	}
	return hi-lo <= 46
}

func coinPixel(r, g, b int) bool { return r >= 169 && g >= 107 && r-b >= 54 && g >= b+15 }
func redPrice(r, g, b int) bool  { return r >= 145 && r*2 > max(g, b)*3 }

// Find a price via its coin pile rather than the grey crossed-out price.
// Coin piles are on the right for prices, on the left for gold balances.
func (p marketView) amount(x1, x2, cy int, balance bool) []byte {
	height, coinWidth, span := 10, 20, 53
	if balance {
		height, coinWidth, span = 14, 30, 99
	}
	left, right := p.center+int(float64(x1)*p.s), p.center+int(float64(x2)*p.s)
	top, bottom := int(float64(cy-height)*p.s), int(float64(cy+height)*p.s)
	coinStart, coinEnd, run := 0, 0, 0
	for x := left; x < right; x++ {
		total := 0
		for y := top; y < bottom; y++ {
			r, g, b := p.pixel(x, y)
			// A highlighted HUD button has a gold background below the brighter coin.
			if coinPixel(r, g, b) && (!balance || g >= 150) {
				total++
			}
		}
		if total >= max(1, int(2*p.s)) {
			run++
		} else {
			run = 0
		}
		if run > coinEnd-coinStart {
			coinStart, coinEnd = x+1-run, x+1
		}
	}
	if width := float64(coinEnd-coinStart) / p.s; width < float64(coinWidth)*.75 || width > float64(coinWidth)*1.25 {
		return nil
	}
	if balance {
		left = coinEnd + int(2*p.s)
		right = min(right, left+int(float64(span)*p.s))
	} else {
		right = coinStart - int(2*p.s)
		left = max(left, right-int(float64(span)*p.s))
	}
	if right-left < int(5*p.s) {
		return nil
	}
	// Only the price immediately beside the coin determines the ink color.
	// A red markup arrow may appear just before an affordable yellow price.
	red := false
	if !balance {
		n := 0
		for x := max(left, right-int(12*p.s)); x < right; x++ {
			for y := top; y < bottom; y++ {
				if redPrice(p.pixel(x, y)) {
					n++
				}
			}
		}
		red = float64(n) >= 6*p.s*p.s
		// The markup triangle is between the old price and the current one.
		// Its bright outline alone can look like a minus sign at 720p.
		if !red {
			for x := right - int(18*p.s); x >= left; x-- {
				colored := 0
				for y := top; y < bottom; y++ {
					r, g, b := p.pixel(x, y)
					if r >= 160 && r > 2*g && b*2 > g {
						colored++
					}
				}
				if float64(colored) >= 3*p.s {
					left = x + int(math.Ceil(3*p.s))
					break
				}
			}
		}
	}
	// OCR segments have a 28 px text height limit. Balance digits are larger.
	scale := min(1.5, p.s)
	if balance {
		scale = 1
	}
	step := p.s / scale
	out := make([]byte, stripWidth*int(float64(height*2)*scale))
	hits := 0
	for y := 0; y < len(out)/stripWidth; y++ {
		for i := 0; i < stripWidth-32 && left+int(float64(i)*step) < right; i++ {
			r, g, b := p.pixel(left+int(float64(i)*step), top+int(float64(y)*step))
			if balance && g < 145 {
				continue
			}
			yellow := r >= 135 && r >= g-8 && g*10 >= r*6 && (r-b >= 26 && g > b+10 || r >= 215 && g >= 192)
			if red && redPrice(r, g, b) || !red && yellow {
				out[y*stripWidth+16+i] = byte(min(255, (r-100)*2))
				hits++
			}
		}
	}
	if hits < 14 {
		return nil
	}
	// Exclude the crossed-out original amount beyond the gap.
	if !balance {
		gap := 0
		start := false
		for i := stripWidth - 1; i >= 16; i-- {
			has := false
			for j := i; j < len(out); j += stripWidth {
				if out[j] > 106 {
					has = true
					break
				}
			}
			if has {
				gap = 0
				start = true
			} else if start {
				gap++
			}
			if gap >= max(5, int(5*scale)) || red && float64(gap) > 4.5*scale {
				for j := 0; j < len(out); j += stripWidth {
					clear(out[j : j+i+gap])
				}
				break
			}
		}
	}
	return out
}

// Resample the same low-resolution digits for a second OCR pass.
func priceCheck(strip []byte) []byte {
	if len(strip) == 0 {
		return nil
	}
	height := len(strip) / stripWidth
	out := make([]byte, 2*len(strip))
	for y := 0; y < height-1; y++ {
		for x := 0; x < stripWidth/2-1; x++ {
			i, j := y*stripWidth+x, (2*y)*stripWidth+x*2
			a, b, c, d := int(strip[i]), int(strip[i+1]), int(strip[i+stripWidth]), int(strip[i+stripWidth+1])
			out[j] = byte(a)
			out[j+1] = byte((2*a + b) / 3)
			out[j+stripWidth] = byte((2*a + c) / 3)
			out[j+stripWidth+1] = byte((4*a + 2*b + 2*c + d) / 9)
		}
	}
	return out
}

// A component row contains either a price or an "owned" label, and can be
// followed by a variable number of enchantments. Locate the price band first.
func (p marketView) priceRows(left, right, y0, y1 int) []int {
	var rows []int
	start := -1
	for y := y0; y <= y1; y++ {
		n, gold := 0, 0
		for x := left; x < right; x += 2 {
			r, g, b := p.at(x, y)
			if coinPixel(r, g, b) {
				gold++
			} else if redPrice(r, g, b) {
				n++
			}
		}
		if gold >= 2 && n+gold >= 6 {
			if start < 0 {
				start = y
			}
		} else if start >= 0 {
			if y-start >= 6 && y-start <= 17 {
				rows = append(rows, (start+y)/2)
			}
			start = -1
		}
	}
	return rows
}
func (p marketView) curse(x, y int) bool {
	// The plain price-only row ends before the next component starts.
	r, g, b := p.at(x+14, y+29)
	if max(r, g, b) < 45 {
		return false
	}
	for _, j := range []int{y + 91, y + 95, y + 116, y + 123} {
		red := 0
		for i := x - 95; i < x+95; i += 8 {
			r, g, b := p.at(i, j)
			if j <= y+95 && b+10 < g {
				continue
			}
			if r > 49 && r > g+20 && r > b+11 && b >= g-5 {
				red++
			}
		}
		if red >= 15 {
			return true
		}
	}
	return false
}
func (p marketView) title(x, y, w, h int) []byte {
	return hudStrip(p.patch, float64(p.center)+float64(x)*p.s, float64(y)*p.s, float64(w)*p.s, float64(h)*p.s, 1.6/p.s, hudCaption)
}
func (p marketView) shelves(sh shelf, result *marketFrame, a atlas, hero string) {
	p.center += sh.shift
	right := int(math.Round(float64(sh.slot.x+sh.slot.w/2-p.center) / p.s))
	if sh.slot.w == 0 {
		// Scroll absent. The centered 3- and 4-column shops share the same border.
		right = 455
		if p.gear(-606, 213, 80, 58, .77) != "" {
			right = 606
		}
	}
	for col := -right; col < right-140; col += 303 {
		gear := p.gear(col, 213, 80, 58, .74)
		price := p.amount(col-30, col+87, 260, false)
		if gear != "" || price != nil {
			result.Offers = append(result.Offers, marketOffer{ID: gear, Kind: "target", Price: price, Title: p.title(col, 130, 166, 24)})
		}
		rows := p.priceRows(col-56, col+94, 306, 820)
		for i, y := range rows {
			id := p.gear(col-93, y-7, 62, 46, .76)
			price := p.amount(col-55, col+96, y, false)
			if id == "" && price == nil {
				continue
			}
			tall := i+1 == len(rows) || rows[i+1]-y > 130
			offer := marketOffer{ID: id, Kind: "part", Parent: gear, Price: price, Title: p.title(col+28, y-17, 160, 16), Curse: tall && p.curse(col, y)}
			// With a surcharge / discount the old left-aligned number turns grey.
			leftGold := 0
			for j := -5; j <= 5; j++ {
				for x := -53; x <= -36; x++ {
					r, g, b := p.at(col+x, y+j)
					if coinPixel(r, g, b) || redPrice(r, g, b) {
						leftGold++
					}
				}
			}
			offer.Adjusted = leftGold < 5
			if tier := p.socketTier(col-122, y+22); tier >= 1 && tier <= 4 {
				// Exclude the following item's title by requiring a colored footer.
				r, g, b := p.at(col-27, y+93)
				if max(r, g, b)-min(r, g, b) > 42 && max(r, g, b) > 72 {
					offer.Addon = p.socketLabel(col-122, y+22, tier, a, hero)
				}
			}
			result.Offers = append(result.Offers, offer)
		}
	}
	for _, y := range p.priceRows(right-63, right+95, 343, 680) {
		match := p.gearVariants(box{right - 93, y - 42, 48, 34}, box{right - 86, y - 49, 56, 40})
		price := p.amount(right-58, right+98, y, false)
		offer := marketOffer{Kind: "sale", Price: price, Title: p.title(right+24, y-44, 166, 24)}
		if match.score >= .75 && match.gap >= .085 {
			offer.ID = match.hero
		} else {
			offer.ID = p.icon(float64(p.center)+float64(right-94)*p.s, float64(y-49)*p.s, 47*p.s, a.relics[hero], .75)
			if offer.ID == "" && match.score >= .75 {
				offer.Hint = match.hero
				offer.Discount = p.title(right+93, y-74, 63, 16)
			}
		}
		if offer.ID != "" || price != nil {
			result.Offers = append(result.Offers, offer)
		}
	}
	if result.Small {
		for i, o := range result.Offers {
			result.Offers[i].Check = priceCheck(o.Price)
		}
	}
	result.Gold = p.amount(-210, -43, 890, true)
	for _, dx := range []int{-50, -24, 6} {
		r, g, b := p.at(right+dx, 782)
		if r > 100 && r > g*2 && r > b*2 {
			result.Lives++
		} else if r < 25 || r > 98 || r <= g || r <= b {
			result.Lives = 0
			break
		}
	}
	if result.Lives > 0 && result.Lives < 3 {
		result.Life = p.amount(right-52, right+58, 834, false)
	}
}

func (a atlas) readMarket(hero string, f frame, parts []patch, sh shelf, hover, shift int) marketFrame {
	out := marketFrame{Open: sh.open, Hover: hover, Small: f.height < 1080}
	view := func(i int) marketView { return marketView{parts[i], f.width / 2, float64(f.height) / 1080} }
	hud := view(0)
	for i := range 6 {
		x, y := 177+shift+i%3*65, 966+i/3*49
		if hud.emptyGear(x, y) {
			out.Slots[i] = new(string)
			continue
		}
		id := hud.gear(x, y, 60, 44, .75)
		if id != "" {
			out.Slots[i] = &id
		}
	}
	gold := view(1)
	edge := int(float64(f.width/2) / gold.s)
	// Keep the illuminated right border out of the number.
	out.HUDGold = gold.amount(edge-158, edge-18, 1046, true)
	if sh.open {
		if out.HUDGold == nil {
			out.HUDGold = view(3).amount(-edge+18, -edge+143, 1046, true)
		}
		view(2).shelves(sh, &out, a, hero)
	} else {
		if hover >= 0 && hover < 6 {
			id, rows := view(2).tooltip(a, hero)
			if id != "" && len(rows) > 0 && (out.Slots[hover] == nil || *out.Slots[hover] == id) {
				out.Slots[hover] = &id
				out.Rows = rows
			}
		}
	}
	return out
}

// A hovered main-inventory item has a two-column tooltip. Match the item in
// its header and read only its right-hand socket column, never shop previews.
func (p marketView) tooltip(a atlas, hero string) (string, []socketRow) {
	dark := func(x, y int) bool { r, g, b := p.pixel(x, y); return max(r, g, b) < 24 }
	for y := p.y; y < p.y+p.h-int(170*p.s); y++ {
		middle := p.center + int(178*p.s)
		if !dark(middle, y) || !dark(middle+int(146*p.s), y) {
			continue
		}
		right := middle
		for right < p.x+p.patch.w && dark(right, y) {
			right++
		}
		if right >= p.x+p.patch.w || right-middle < int(168*p.s) {
			continue
		}
		// The right border must continue down both the header and the item body.
		valid := true
		for _, dy := range []float64{8, 39, 59, 92, 155} {
			i := y + int(dy*p.s)
			if !dark(right-1, i) && !dark(right-2, i) {
				valid = false
				break
			}
		}
		if !valid {
			continue
		}
		x0 := int(math.Round(float64(right-p.center)/p.s)) - 608
		y0 := int(math.Round(float64(y) / p.s))
		id := p.gear(x0+47, y0+34, 66, 48, .78)
		if id == "" {
			continue
		}
		rows := p.enchantments(x0+358, y0+95, a, hero)
		if len(rows) > 0 {
			return id, rows
		}
	}
	return "", nil
}
func (p marketView) enchantments(x, y int, a atlas, hero string) []socketRow {
	var rows []socketRow
	for i := 0; i < 8 && y+87 <= 966; i++ {
		tier := p.socketTier(x, y)
		if tier < 0 {
			return nil
		}
		if tier == 0 {
			break
		}
		rows = append(rows, *p.socketLabel(x, y, tier, a, hero))
		y += 93
	}
	return rows
}
func (p marketView) socketLabel(x, y, tier int, a atlas, hero string) *socketRow {
	cx, cy := float64(p.center)+float64(x+212)*p.s, float64(y+29)*p.s
	target := p.icon(cx, cy, 31*p.s, a.skills[hero], .705)
	if target == "" {
		target = p.icon(cx, cy, 31*p.s, a.relics[hero], .745)
	}
	return &socketRow{Text: p.socketText(x, y), Tier: tier, Target: target}
}
func (p marketView) socketTier(x, y int) int {
	var r, g, b int
	for j := 0; j < 9; j++ {
		rr, gg, bb := p.at(x+12+j*8, y+57)
		r += rr
		g += gg
		b += bb
	}
	r /= 9
	g /= 9
	b /= 9
	if max(r, g, b) < 38 {
		return 0
	}
	var tier int
	switch {
	case g > r+8 && g > b+3:
		tier = 1
	case b > r+12 && b > g+8:
		tier = 2
	case b > g+12 && r > g+14:
		tier = 3
	case r > g+10 && g > b+7:
		// Orange/red ancient backgrounds are redder than golden legendary ones.
		if r*10 > g*14 {
			tier = 5
		} else {
			tier = 4
		}
	default:
		return -1
	}
	return tier
}
func (p marketView) socketText(x, y int) []byte {
	scale := max(1., min(1.5, p.s))
	text := make([]byte, stripWidth*int(63*scale))
	for j := 0; j < len(text)/stripWidth; j++ {
		for k := 0; k < int(171*scale); k++ {
			rr, gg, bb := p.pixel(p.center+int((float64(x+5)+float64(k)/scale)*p.s), int((float64(y+1)+float64(j)/scale)*p.s))
			text[j*stripWidth+16+k] = byte(min(255, max(0, (min(rr, gg, bb)-68)*2)))
		}
	}
	return text
}
