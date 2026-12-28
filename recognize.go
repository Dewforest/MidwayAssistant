package main

import (
	_ "embed"
	"encoding/json"
	"math"
)

//go:embed features.json
var references []byte

const cells = 10 * 8

type descriptor struct {
	colors             [cells * 3]float32
	luma               [cells]float32
	energy, brightness float32
}

type frame struct {
	width, height  int
	portraits, bar patch
}
type patch struct {
	x, y, w, h int
	bgra       []byte
}

func regions(w, h int) frame {
	scale := float64(h) / 1080
	top := patch{x: int(112 * scale), y: 0, w: int(506*scale) + 1, h: int(78*scale) + 1}
	bottom := patch{x: w/2 - int(244*scale), y: h - int(191*scale), w: int(459*scale) + 1, h: int(127*scale) + 1}
	return frame{w, h, top, bottom}
}
func describe(rgb *[cells * 3]float32) descriptor {
	var d descriptor
	var mean [3]float32
	for i, v := range rgb {
		mean[i%3] += v
	}
	for c := range mean {
		mean[c] /= cells
	}
	for i, v := range rgb {
		delta := v - mean[i%3]
		d.colors[i] = delta
		d.energy += delta * delta
		d.luma[i/3] += delta * [3]float32{.30, .58, .12}[i%3]
	}
	for _, v := range d.luma {
		d.brightness += v * v
	}
	return d
}
func (d *descriptor) score(ref *descriptor) float64 {
	if d.brightness < cells*10 || ref.brightness == 0 {
		return 0
	}
	var a, b float32
	for i := range d.colors {
		a += d.colors[i] * ref.colors[i]
	}
	for i := range d.luma {
		b += d.luma[i] * ref.luma[i]
	}
	chroma := float64(a) / math.Sqrt(float64(d.energy)*float64(ref.energy))
	mono := float64(b) / math.Sqrt(float64(d.brightness)*float64(ref.brightness))
	return max(.64*mono+.36*chroma, mono*.91)
}

type atlas struct {
	faces  map[string]descriptor
	spells map[string][]descriptor
	relics map[string]map[string]descriptor
	skills map[string]map[string]descriptor
}

func loadAtlas() atlas {
	var list []struct {
		Hero         string
		RGB          []byte
		Face         bool
		Bar          bool
		Relic, Skill string
		Pool         []string
	}
	if err := json.Unmarshal(references, &list); err != nil {
		panic(err)
	}
	a := atlas{make(map[string]descriptor), make(map[string][]descriptor), make(map[string]map[string]descriptor), make(map[string]map[string]descriptor)}
	for _, r := range list {
		var p [cells * 3]float32
		if len(r.RGB) != len(p) {
			panic("invalid HUD feature size")
		}
		for i, b := range r.RGB {
			p[i] = float32(b)
		}
		if r.Face {
			a.faces[r.Hero] = describe(&p)
			a.relics[r.Hero] = map[string]descriptor{}
			a.skills[r.Hero] = map[string]descriptor{}
		} else if r.Relic != "" {
			for _, hero := range r.Pool {
				a.relics[hero][r.Relic] = describe(&p)
			}
		} else {
			a.skills[r.Hero][r.Skill] = describe(&p)
			if r.Bar {
				a.spells[r.Hero] = append(a.spells[r.Hero], describe(&p))
			}
		}
	}
	return a
}

// Sample only the artwork, ignoring health strips, borders and hotkey corners.
func (p patch) sample(x, y, w, h float64, face bool) descriptor {
	top, bottom := .16, .90
	if face {
		top, bottom = .14, .74
	}
	var xx [30]int
	for j := range xx {
		xx[j] = int(x+(.12+.76*(float64(j)+.5)/30)*w) - p.x
		if xx[j] < 0 || xx[j] >= p.w {
			return descriptor{}
		}
	}
	var rgb [cells * 3]float32
	for i := 0; i < 24; i++ {
		yy := int(y+(top+(bottom-top)*(float64(i)+.5)/24)*h) - p.y
		if yy < 0 || yy >= p.h {
			return descriptor{}
		}
		for j, px := range xx {
			k := (yy*p.w + px) * 4
			d := ((i/3)*10 + j/3) * 3
			rgb[d] += float32(p.bgra[k+2])
			rgb[d+1] += float32(p.bgra[k+1])
			rgb[d+2] += float32(p.bgra[k])
		}
	}
	for i := range rgb {
		rgb[i] /= 9
	}
	return describe(&rgb)
}

type hit struct {
	hero       string
	score, gap float64
}

func (a atlas) portrait(p patch, x, y, width, scale float64) hit {
	best := hit{}
	values := make(map[string]float64, len(a.faces))
	for _, dx := range []float64{0, -2, 2} {
		for _, dy := range []float64{0, -1.7, 1.7} {
			d := p.sample((x+dx)*scale, (y+dy)*scale, width*scale, width*9/16*scale, true)
			for hero, ref := range a.faces {
				v := d.score(&ref)
				if v > values[hero] {
					values[hero] = v
				}
				if v > best.score {
					best.hero, best.score = hero, v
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
func (a atlas) verifyBar(f frame, hero string) int {
	defs := a.spells[hero]
	scale := float64(f.height) / 1080
	count := 0
	// 4, 5 and 6 slot HUDs. Never count the same artwork twice.
	for _, left := range []float64{-168, -200, -232} {
		seen := make(map[int]bool)
		for i := 0; i < 4; i++ {
			best, idx := 0., 0
			for _, dx := range []float64{0, 2, -2} {
				for _, dy := range []float64{0, 2, -2} {
					d := f.bar.sample(float64(f.width)/2+(left+float64(i)*64+dx)*scale, (945+dy)*scale, 54*scale, 54*scale, false)
					for j := range defs {
						if v := d.score(&defs[j]); v > best {
							best, idx = v, j
						}
					}
				}
			}
			if best > .76 {
				seen[idx] = true
			}
		}
		count = max(count, len(seen))
		if count >= 2 {
			return count
		}
	}
	return count
}

type detection struct {
	Hero   string `json:"hero"`
	Spells int    `json:"spells"`
}

func (a atlas) detect(f frame) detection {
	me, _ := a.detectTeam(f, false)
	return me
}
func (a atlas) detectTeam(f frame, includeTeam bool) (detection, []string) {
	if f.height < 480 || f.width < f.height || len(f.portraits.bgra) != f.portraits.w*f.portraits.h*4 || len(f.bar.bgra) != f.bar.w*f.bar.h*4 {
		return detection{}, nil
	}
	scale := float64(f.height) / 1080
	var large, small, after [4]hit
	// A 1080-high client uses 96 x 54 portrait art. The user's slot is 108%, allies are 80%.
	for i := range large {
		x := 160 + float64(i)*74.8
		large[i] = a.portrait(f.portraits, x, 7, 103.68, scale)
		small[i] = a.portrait(f.portraits, x, 7, 76.8, scale)
		if i > 0 {
			after[i] = a.portrait(f.portraits, x+26.88, 7, 76.8, scale)
		}
	}
	// Compare each possible local slot to an equal-size spectator layout.
	best, runner, me, support := 0., 0., -1, 0
	for own := -1; own < 4; own++ {
		quality, valid := 0., 0
		for pos := 0; pos < 4; pos++ {
			candidate := small[pos]
			if pos == own {
				candidate = large[pos]
			} else if own >= 0 && pos > own {
				candidate = after[pos]
			}
			if candidate.gap > .065 && candidate.score > .725 {
				quality += candidate.score - .67
				valid++
			}
		}
		if quality > best {
			runner, best, me, support = best, quality, own, valid
		} else if quality > runner {
			runner = quality
		}
	}
	if me < 0 || best-runner < .085 {
		return detection{}, nil
	}
	h := large[me]
	if h.gap < .105 || h.score < .77 {
		return detection{}, nil
	}
	skills := a.verifyBar(f, h.hero)
	// The bottom bar can temporarily show a selected ally or summon.
	if skills >= 2 || (h.score >= .85 && support >= 2 && best-runner > .14) {
		var team []string
		if includeTeam {
			for pos, member := range small {
				if pos == me {
					continue
				}
				if pos > me {
					member = after[pos]
				}
				if member.score > .74 && member.gap > .065 {
					team = append(team, member.hero)
				}
			}
		}
		return detection{Hero: h.hero, Spells: skills}, team
	}
	return detection{}, nil
}

// A stale, partial or single-frame match cannot replace an ongoing run.
type consensus struct {
	candidate string
	count     int
}

func (c *consensus) accept(d detection) bool {
	if d.Hero == "" || d.Hero != c.candidate {
		c.candidate = d.Hero
		c.count = 0
	}
	if d.Hero == "" {
		return false
	}
	c.count++
	return c.count >= 2
}
