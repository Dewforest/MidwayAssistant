package main

import "math"

// The last patch is reserved for the result screen after the portraits disappear.
func hudAreas(w, h int) []patch {
	s := float64(h) / 1080
	area := func(x, y, dx, dy float64) patch {
		return patch{x: int(x), y: int(y * s), w: int(dx*s) + 2, h: int(dy*s) + 2}
	}
	return []patch{
		area(12*s, 54, 35, 39),
		area(float64(w)/2-140*s, 6, 280, 83),
		area(float64(w)/2-390*s, 7, 780, 264),
	}
}

type hudSlot struct {
	Name  string `json:"name,omitempty"`
	Three int    `json:"three"`
	Four  int    `json:"four"`
	Nine  int    `json:"nine"`
	Plus  bool   `json:"plus,omitempty"`
}
type hudData struct {
	inventoryShift int
	Team           []string  `json:"team,omitempty"`
	Bar            []hudSlot `json:"bar,omitempty"`
	Gear           []string  `json:"gear,omitempty"`
	Digit          []byte    `json:"digit,omitempty"`
	Stage          []byte    `json:"stage,omitempty"`
	Small          []byte    `json:"small,omitempty"`
	Title          []byte    `json:"title,omitempty"`
	Result         []byte    `json:"result,omitempty"`
}

// Each filled pip has a narrow bright core. An offered level has a hollow,
// taller outline, which must not count as a point already spent.
func hudPips(p patch, cx, s float64, cap int, plus bool) int {
	level := 0
	spacing := min(1., 4/float64(cap))
	for i := 0; i < cap; i++ {
		x := cx + 13*s*spacing*(float64(i)-float64(cap-1)/2)
		bright, empty, rim := 0, 0, 0
		for y := int(1004 * s); y <= int(1013*s); y++ {
			lit, dark := 0, 0
			for j := -3; j <= 3; j++ {
				r, g, b := p.pixel(int(x+float64(j)*s*spacing), y)
				if r > 155 && g > 125 && g+8 > b {
					lit++
				}
				if r+g+b < 175 {
					dark++
				}
			}
			if float64(y) < 1006.5*s || float64(y) >= 1011*s {
				rim = max(rim, lit)
			} else {
				bright = max(bright, lit)
				empty = max(empty, dark)
			}
		}
		if plus && rim >= 4 {
			break
		}
		if bright >= 4 {
			if i != level {
				return -1
			}
			level++
		} else if empty < 4 {
			return -1
		}
	}
	return level
}

func hudPlus(p patch, cx, s float64) bool {
	// Bright gold box, dark vertical and horizontal strokes, bright corners.
	for _, dy := range []float64{0, -2, 2} {
		col := func(x, y float64) (int, int, int) {
			return p.pixel(int(cx+x*s), int((918+dy+y)*s))
		}
		gold, dark := 0, 0
		for _, dx := range []float64{-22, -16, 16, 22} {
			for _, y := range []float64{-6, 1, 7} {
				r, g, b := col(dx, y)
				if r > 160 && g > 110 && r > b+22 && g+10 > b {
					gold++
				}
			}
		}
		for _, d := range []float64{-8, -6, 6, 8} {
			r, g, _ := col(d, 0)
			if r+g < 260 {
				dark++
			}
			r, g, _ = col(0, d)
			if r+g < 260 {
				dark++
			}
		}
		if gold >= 9 && dark >= 6 {
			return true
		}
	}
	return false
}
func hudGear(p patch, x, s float64) []string {
	blue := func(top, end int) int {
		n := 0
		for yy := top; yy < end; yy += 2 {
			for dx := -6; dx <= 6; dx += 2 {
				r, g, b := p.pixel(int(x+float64(dx)*s), int(float64(yy)*s))
				if b > 174 && b > r+78 && g > r+40 {
					n++
				}
			}
		}
		return n
	}
	var out []string
	if blue(951, 967) >= 24 {
		out = append(out, "神杖")
	}
	if blue(986, 997) >= 12 {
		out = append(out, "魔晶")
	}
	return out
}

func (a atlas) hudBar(hero string, f frame) ([]hudSlot, []string, int) {
	s := float64(f.height) / 1080
	best := 1
	var bar []hudSlot
	var gear []string
	shift := 0
	// Compact six-slot bars place the equipment grid further right. Use the
	// layout confirmed by the player's skills for both slots and hover tests.
	for _, layout := range []struct {
		length          int
		start, step     float64
		shift, pipRaise int
	}{
		{4, -143, 65.3, 0, 0}, {5, -175.65, 65.3, 33, 0}, {6, -208.3, 65.3, 65, 0}, {6, -191, 58, 46, 3},
	} {
		length := layout.length
		x0 := float64(f.width)/2 + layout.start*s
		slots := make([]hudSlot, length)
		seen := map[string]bool{}
		for i := range slots {
			x := x0 + layout.step*float64(i)*s
			name := f.bar.icon(x, 972*s, 54*s, a.skills[hero], .67)
			if name != "" && !seen[name] {
				slots[i].Name = name
				seen[name] = true
			}
		}
		if len(seen) <= best {
			continue
		}
		best = len(seen)
		shift = layout.shift
		pips := f.bar
		pips.y += int(math.Round(float64(layout.pipRaise) * s))
		for i := range slots {
			x := x0 + layout.step*float64(i)*s
			b := &slots[i]
			b.Plus = hudPlus(f.bar, x, s)
			b.Three = hudPips(pips, x, s, 3, b.Plus)
			b.Four = hudPips(pips, x, s, 4, b.Plus)
			if hero == "invoker" {
				b.Nine = hudPips(pips, x, s, 9, b.Plus)
			}
		}
		bar = slots
		gear = hudGear(f.bar, x0+layout.step*float64(length-1)*s+54*s, s)
	}
	return bar, gear, shift
}

type hudTone uint8

const (
	hudCaption hudTone = iota
	hudBadge
	hudHeading
)

// Resample into the OCR worker's fixed-width luminance buffer. Keep colored
// headings, but remove the red difficulty shield behind its white digits.
func hudStrip(p patch, cx, cy, w, h, zoom float64, tone hudTone) []byte {
	width := min(stripWidth-28, int(w*zoom))
	rows := int(h * zoom)
	data := make([]byte, stripWidth*rows)
	bright := 0
	for y := 0; y < rows; y++ {
		for x := 0; x < width; x++ {
			px := int(cx + (float64(x)+.5-float64(width)/2)/zoom)
			py := int(cy + (float64(y)+.5-float64(rows)/2)/zoom)
			r, g, b := p.pixel(px, py)
			val := (min(r, g) - 70) * 2
			switch tone {
			case hudHeading:
				val = (max(r, g) - 88) * 2
			case hudBadge:
				val = (min(g, b) - 60) * 2
			}
			if val >= 106 {
				bright++
			}
			data[y*stripWidth+x+(stripWidth-width)/2] = byte(min(255, max(0, val)))
		}
	}
	if bright < 25 || bright > width*rows/2 {
		return nil
	}
	return data
}
func hudDifficulty(p patch, cx, cy, s float64) []byte {
	red := 0
	for y := -4; y <= 7; y++ {
		for _, x := range []int{-10, -8, 8, 10} {
			r, g, b := p.pixel(int(cx+float64(x)*s), int(cy+float64(y)*s))
			if r > 65 && r > g+45 && r > b+26 {
				red++
			}
		}
	}
	if red < 16 {
		return nil
	}
	d := hudStrip(p, cx, cy, 18*s, 16*s, 2.1/s, hudBadge)
	if d == nil {
		return nil
	}
	// A single "1" can be narrower than the OCR worker's minimum text width.
	// Count only the interior of the shield, excluding decorative borders.
	first, last := stripWidth, 0
	for y := 7; y <= 28; y++ {
		for x := 136; x <= 164; x++ {
			if d[y*stripWidth+x] >= 106 {
				first = min(first, x)
				last = max(last, x)
			}
		}
	}
	if first <= last && last-first < 12 {
		wide := make([]byte, len(d))
		for y := 0; y < len(d); y += stripWidth {
			for x := -24; x <= 24; x++ {
				wide[y+150+x] = d[y+150+int(math.Round(float64(x)*.8))]
			}
		}
		return wide
	}
	return d
}

// Only large, centered, isolated headings are eligible for postgame OCR.
func hudResult(p patch, s float64) []byte {
	if len(p.bgra) == 0 {
		return nil
	}
	var out []byte
	start, prev, x0, x1 := 0, -100, p.w, 0
	finish := func() {
		h, w := prev-start+1, x1-x0+1
		if h < int(21*s) || h > int(120*s) || w < h || w > 10*h || math.Abs(float64(x0+x1-p.w)) > 95*s {
			return
		}
		z := min(22/float64(h), 242/float64(w))
		strip := hudStrip(p, float64(p.x+(x1+x0)/2), float64(p.y+(prev+start)/2), float64(w)*1.15, float64(h)*1.45, z, hudHeading)
		if strip != nil {
			out = append(out, strip...)
		}
	}
	for y := 0; y < p.h; y++ {
		lo, hi, count := p.w, 0, 0
		for x := 0; x < p.w; x += 2 {
			r, g, _ := p.pixel(p.x+x, p.y+y)
			if max(r, g) > 154 {
				lo = min(lo, x)
				hi = x
				count++
			}
		}
		if count < max(3, int(3*s)) {
			continue
		}
		if y-prev > max(2, int(2*s)) {
			finish()
			start, x0, x1 = y, p.w, 0
		}
		prev = y
		x0 = min(x0, lo)
		x1 = max(x1, hi)
	}
	finish()
	return out
}

func (a atlas) readHUD(f frame) (detection, hudData) {
	me, team := a.detectTeam(f, true)
	v := hudData{Team: team}
	if me.Hero != "" {
		v.Bar, v.Gear, v.inventoryShift = a.hudBar(me.Hero, f)
	}
	return me, v
}

func (v *hudData) readLabels(f frame, parts []patch) {
	s := float64(f.height) / 1080
	v.Result = hudResult(parts[2], s)
	if len(parts[0].bgra) == 0 || len(parts[1].bgra) == 0 {
		return
	}
	v.Digit = hudDifficulty(parts[0], 28*s, 72*s, s)
	v.Stage = hudStrip(parts[1], float64(f.width)/2, 79*s, 132*s, 16*s, 2.04/s, hudCaption)
	if len(v.Stage) > 0 && s <= 1 {
		// At lower resolution the frame's top rail can merge with the caption.
		v.Small = hudStrip(parts[1], float64(f.width)/2, 77.5*s, 132*s, 11*s, 2.04/s, hudCaption)
	}
	if len(v.Stage) == 0 {
		v.Title = hudStrip(parts[1], float64(f.width)/2, 33*s, 196*s, 40*s, .94/s, hudCaption)
	}
}
