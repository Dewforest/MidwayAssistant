package main

import "time"

// The selection panel and the in-game HUD use different layouts. A hovered
// card in the bottom carousel may show a different hero than the selected one.
func selectionPanel(h int) patch {
	s := float64(h) / 1080
	return patch{x: int(10 * s), y: int(402 * s), w: int(328*s) + 1, h: int(122*s) + 1}
}

func selectionNameArea(h int) patch {
	s := float64(h) / 1080
	return patch{x: int(48 * s), y: int(122 * s), w: int(290 * s), h: int(58 * s)}
}

func selectionNames(p patch, h int) *[2][]byte {
	s := float64(h) / 1080
	var names [2][]byte
	for i, zoom := range []float64{1, .92} {
		names[i] = hudStrip(p, 177*s, 154*s, 246*s, 36*s, zoom/s, hudCaption)
		if names[i] == nil {
			return nil
		}
	}
	return &names
}

func (a atlas) selectionHero(f frame, panel patch) string {
	if f.height < 480 || len(panel.bgra) == 0 || len(f.portraits.bgra) == 0 {
		return ""
	}
	s := float64(f.height) / 1080
	// Full green health and blue mana bars flank the numbers in the middle.
	bands := 0
	for _, x := range []float64{36, 60, 84, 108, 238, 262, 286, 310} {
		r, g, b := panel.pixel(int(x*s), int(476*s))
		u, v, w := panel.pixel(int(x*s), int(505*s))
		if g > 110 && g > r+45 && g > b+35 && w > 125 && w > u+55 && w > v+20 {
			bands++
		}
	}
	if bands < 6 {
		return ""
	}
	// Compare each icon against all candidates at once. Independently matching
	// each hero can count the same spell for two heroes with similar artwork.
	refs := map[string]descriptor{}
	owner := map[string]string{}
	for i := 0; i < 4; i++ {
		face := a.portrait(f.portraits, 123+123*float64(i), 3, 115, s)
		if face.score < .66 || face.gap < .055 {
			continue
		}
		for name, art := range a.skills[face.hero] {
			refs[name] = art
			owner[name] = face.hero
		}
	}
	if len(refs) == 0 {
		return ""
	}
	seen := map[string]bool{}
	votes := map[string]int{}
	for j := 1; j <= 12; j++ {
		best := panel.matchIcon(26.25*float64(j)*s, 424.5*s, 21.5*s, refs)
		// Similar round spells can have a close runner-up. Accept a narrower
		// margin only for very close matches, still requiring a second icon.
		name := best.hero
		if best.score >= .69 && (best.gap >= .084 || best.score >= .9 && best.gap >= .03) && !seen[name] {
			seen[name] = true
			votes[owner[name]]++
		}
	}
	selected := ""
	for hero, n := range votes {
		if n < 2 {
			continue
		}
		if selected != "" {
			return ""
		}
		selected = hero
	}
	return selected
}

type selection struct {
	hero    string
	names   *[2][]byte
	confirm box
	sampled time.Time
	down    bool
}

func (s *selection) observe(hero string, w, h int, now time.Time) {
	scale := float64(h) / 1080
	s.hero = hero
	s.confirm = box{w/2 - int(99*scale), int(967 * scale), int(198 * scale), int(59 * scale)}
	s.sampled = now
}

// A click in the lock button is independent of the hover/preview signals.
// The first in-game HUD still has the final say before any run is saved.
func (s *selection) press(x, y int, down bool, now time.Time) string {
	clicked := down && !s.down
	s.down = down
	if !clicked || s.hero == "" || now.Sub(s.sampled) > 300*time.Millisecond || !s.confirm.contains(x, y) {
		return ""
	}
	return s.hero
}
