package main

import (
	"math"
)

// Positions are client pixels. Dota scales Panorama elements by client height.
type box struct{ x, y, w, h int }
type layout [3]box

func (b box) contains(x, y int) bool {
	return x >= b.x && y >= b.y && x < b.x+b.w && y < b.y+b.h
}
func (l layout) slot(x, y int) int {
	for i, b := range l {
		if b.contains(x, y) {
			return i + 1
		}
	}
	return 0
}
func panelArea(w, h int) patch {
	s := float64(h) / 1080
	left := max(0, w/2-int(635*s))
	right := min(w, w/2+int(722*s))
	return patch{x: left, y: int(218 * s), w: right - left, h: int(601 * s)}
}
func bagArea(w, h int) patch {
	s := float64(h) / 1080
	return patch{x: w - int(575*s), y: h - int(86*s), w: int(450 * s), h: int(84 * s)}
}
func (p patch) pixel(x, y int) (int, int, int) {
	x -= p.x
	y -= p.y
	if x < 0 || y < 0 || x >= p.w || y >= p.h {
		return 0, 0, 0
	}
	i := (y*p.w + x) * 4
	return int(p.bgra[i+2]), int(p.bgra[i+1]), int(p.bgra[i])
}

func (p patch) railPixel(x, y, dy int) bool {
	r, g, b := p.pixel(x, y)
	if r < 58 || g < 35 || r+16 < g || r+19 < b {
		return false
	}
	above, _, _ := p.pixel(x, y-dy/2)
	below, _, _ := p.pixel(x, y+dy/2)
	return r*2 > above+below+40
}

// The dealer and the guest use different widths. Find each panel's two brass
// rails independently because the hovered panel grows from its centre.
func (p patch) rail(cx, cy, radius, dy int) (int, int) {
	best, row := 0, cy
	for y := cy - dy; y <= cy+dy; y++ {
		n := 0
		for i := -12; i <= 12; i++ {
			x := cx + radius*i/12
			if p.railPixel(x, y, dy) {
				n++
			}
		}
		if n > best {
			best = n
			row = y
		}
	}
	return row, best
}

func findCards(p patch, w, h int) layout {
	var best layout
	if len(p.bgra) == 0 {
		return best
	}
	high := 0
	for _, zoom := range []float64{1, 1 / .9} {
		s := float64(h) / 1080 * zoom
		middle := h/2 - int(20*s)
		for _, mode := range [][2]int{{300, 436}, {240, 360}} {
			width, height := mode[0], mode[1]
			var l layout
			score := 0
			for i := range l {
				cx := w/2 + int(float64(160+(i-1)*(width+16))*s)
				rad := int(float64(width) * .37 * s)
				half := int(float64(height) * s / 2)
				dy := max(6, int(13*s))
				t, a := p.rail(cx, middle-half, rad, dy)
				b, z := p.rail(cx, middle+half, rad, dy)
				if a < 14 || z < 14 {
					score = 0
					break
				}
				score += a + z
				bw := int(float64(width) * s)
				l[i] = box{cx - bw/2, t, bw, b - t}
			}
			if score > high {
				high = score
				best = l
			}
		}
	}
	return best
}

type card struct {
	Tier  int    `json:"tier,omitempty"`
	Relic string `json:"relic,omitempty"`
	Skill string `json:"skill,omitempty"`
	Pack  int    `json:"pack,omitempty"`
	Gold  bool   `json:"gold,omitempty"`
	Text  []byte `json:"text,omitempty"`
	Cost  []byte `json:"cost,omitempty"`
}

// Debuffs sit in a separate red band below the card description.
func (p patch) priceLine(b box) []byte {
	s := float64(b.h) / 436
	scale := min(1., s/1.35)
	rows := int(28 * s / scale)
	buf := make([]byte, stripWidth*rows)
	active := 0
	for y := 0; y < rows; y++ {
		count := 0
		for x := -133; x <= 133; x++ {
			r, g, blue := p.pixel(b.x+b.w/2+int(math.Round(float64(x)*scale)), b.y+b.h-int(math.Round(30*s))+int(math.Round(float64(y)*scale)))
			if r > 75 && r > g && r > blue-10 {
				value := byte(min(255, max(0, (r*2+g+blue)/3-35)))
				buf[stripWidth*y+x+stripWidth/2] = value
				if value >= 106 {
					count++
				}
			}
		}
		if count >= 3 {
			active++
		}
	}
	if active < 6 {
		return nil
	}
	return buf
}

type panel struct {
	Cards [3]card `json:"cards"`
	Intro []byte  `json:"intro,omitempty"`
}

func (p patch) icon(cx, cy, diam float64, refs map[string]descriptor, threshold float64) string {
	best := p.matchIcon(cx, cy, diam, refs)
	if best.score < threshold || best.gap < .084 {
		return ""
	}
	return best.hero
}

func (p patch) matchIcon(cx, cy, diam float64, refs map[string]descriptor) hit {
	best := hit{}
	values := make(map[string]float64, len(refs))
	for _, size := range []float64{1, .93, 1.08} {
		d := diam * size
		for _, dx := range []float64{0, -.045, .045} {
			for _, dy := range []float64{0, -.045, .045} {
				s := p.sample(cx+d*(dx-.5), cy+d*(dy-.5), d, d, false)
				for key, ref := range refs {
					sim := s.score(&ref)
					values[key] = max(values[key], sim)
					if sim > best.score {
						best = hit{hero: key, score: sim}
					}
				}
			}
		}
	}
	best.gap = best.score
	for id, v := range values {
		if id != best.hero {
			best.gap = min(best.gap, best.score-v)
		}
	}
	return best
}

// Question-mark packs have cyan punctuation on a saturated violet or gold seal.
func (p patch) seal(cx, cy int, scale float64) int {
	cyan, purple, gold := 0, 0, 0
	for y := -25; y <= 25; y += 2 {
		for x := -25; x <= 25; x += 2 {
			r, g, b := p.pixel(cx+int(float64(x)*scale), cy+int(float64(y)*scale))
			if x*x < 140 && b > 120 && b > r+32 && g > r+20 {
				cyan++
			}
			if b > 112 && r > 95 && g*3 < r*2 && b > g+38 {
				purple++
			}
			if r > 175 && g > 100 && b+66 < g && r+10 >= g {
				gold++
			}
		}
	}
	if cyan > 12 && purple > 155 {
		return 3
	}
	if cyan > 12 && gold > 155 {
		return 4
	}
	return 0
}

// Fixed width strips keep only the luminance needed for local Chinese OCR.
const stripWidth = 300

func (p patch) strip(cx, top int, scale float64, rows int) []byte {
	buf := make([]byte, stripWidth*rows)
	for y := 0; y < rows; y++ {
		for x := 0; x < stripWidth; x++ {
			r, g, b := p.pixel(cx+int(math.Round(float64(x-stripWidth/2)*scale)), top+int(float64(y)*scale))
			buf[y*stripWidth+x] = byte((r*3 + g*5 + b*2) / 10)
		}
	}
	return buf
}
func (a atlas) readPanel(hero string, p patch, l layout) panel {
	var result panel
	wide := float64(l[0].w)/float64(l[0].h) > 0.675
	for i, b := range l {
		cx := b.x + b.w/2
		s := float64(b.h) / 436
		iconY, textY := 55, 92
		if !wide {
			s = float64(b.h) / 360
			iconY = 60
			textY = 99
		}
		cy := b.y + int(float64(iconY)*s)
		c := &result.Cards[i]
		c.Relic = p.icon(float64(cx), float64(cy), 54*s, a.relics[hero], .785)
		if c.Relic == "" {
			c.Pack = p.seal(cx, cy, s)
			c.Skill = p.icon(float64(cx), float64(cy), 54*s, a.skills[hero], .765)
			if !wide {
				coins := 0
				for y := -32; y < -11; y++ {
					for x := -20; x <= 20; x += 2 {
						r, g, b := p.pixel(cx+int(float64(x)*s), cy+int(float64(y)*s))
						if r > 185 && g > 126 && g > b+70 {
							coins++
						}
					}
				}
				c.Gold = coins > 80
			}
		}
		c.Text = p.strip(cx, b.y+int(float64(textY)*s), s, 125)
		if wide {
			c.Cost = p.priceLine(b)
		}
		if !wide {
			for j := range c.Text {
				if j%stripWidth < 37 || j%stripWidth >= 263 {
					c.Text[j] = 0
				}
			}
		}
	}
	if wide {
		m := l[1]
		s := float64(m.w) / 300
		result.Intro = p.strip(m.x+m.w/2-int(635*s), m.y+int(20*s), s, 32)
	}
	return result
}

// Souvenirs form a centred row, including when the minimap is on the right.
func (a atlas) bag(hero string, p patch, w, h int) []string {
	if len(p.bgra) == 0 {
		return nil
	}
	s := float64(h) / 1080
	hits := map[int]string{}
	for _, q := range []int{0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -7, 7, -8, 8} {
		x := float64(w) + float64(-350+23*q)*s
		r := p.icon(x, float64(h)-45*s, 44*s, a.relics[hero], .795)
		if r != "" {
			hits[q] = r
		}
	}
	// A partial match between two positions can otherwise look like another item.
	for length := min(len(hits), 9); length > 0; length-- {
		var ids []string
		seen := map[string]bool{}
		for q := 1 - length; q < length; q += 2 {
			id := hits[q]
			if id == "" || seen[id] {
				break
			}
			seen[id] = true
			ids = append(ids, id)
		}
		if len(ids) == length {
			return ids
		}
	}
	return nil
}
