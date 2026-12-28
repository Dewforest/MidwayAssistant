package main

import (
	"encoding/json"
	"fmt"
	"image"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

func imagePatch(img image.Image, p patch, w, h int) patch {
	dx, dy := img.Bounds().Dx(), img.Bounds().Dy()
	p.bgra = make([]byte, p.w*p.h*4)
	for y := 0; y < p.h; y++ {
		for x := 0; x < p.w; x++ {
			r, g, b, _ := img.At((p.x+x)*dx/w, (p.y+y)*dy/h).RGBA()
			i := (p.w*y + x) * 4
			p.bgra[i] = byte(b >> 8)
			p.bgra[i+1] = byte(g >> 8)
			p.bgra[i+2] = byte(r >> 8)
		}
	}
	return p
}

func TestGameChoices(t *testing.T) {
	path := os.Getenv("MIDWAY_FIXTURES")
	if path == "" {
		t.Skip("set MIDWAY_FIXTURES as described in SOURCES.md")
	}
	atlas := loadAtlas()
	examples := map[string]panel{}
	want := map[string][3]string{"054136": {"se-101", "se-6", "pack3"}, "182421": {"se-46", "se-4", "pack4"}, "found": {"se-3", "se-96", "se-28"}}
	bags := map[string][]string{"054136": {"se-4"}, "054033": {"se-4"}, "054435": {"se-4", "se-6"}, "182128": {"se-40"}, "182344": {"se-40", "se-38"}, "182421": {"se-40", "se-38"}, "183253": {"se-25", "se-58"}}
	for _, s := range [][2]string{{"054136", "void_spirit"}, {"182421", "hoodwink"}, {"182344", "hoodwink"}, {"found", "sniper"}, {"054033", "void_spirit"}, {"054435", "void_spirit"}, {"182128", "hoodwink"}, {"182339", "hoodwink"}, {"183253", "venomancer"}, {"182536", "hoodwink"}} {
		name, hero := s[0], s[1]
		file := "Screenshot 2026-12-22 " + name + ".png"
		if name == "found" {
			file = "found_02_souvenir3_BV1gNUPzKEjs.jpg"
		}
		f, err := os.Open(filepath.Join(path, file))
		if err != nil {
			t.Fatal(err)
		}
		img, _, err := image.Decode(f)
		f.Close()
		if err != nil {
			t.Fatal(err)
		}
		for _, size := range [][2]int{{img.Bounds().Dx(), img.Bounds().Dy()}, {1920, 1080}, {1600, 900}, {1280, 720}} {
			w, h := size[0], size[1]
			shelfImage := imagePatch(img, shopArea(w, h), w, h)
			sh := shopScroll(shelfImage, w, h)
			shopWant := map[string]int{"054033": 1, "182128": 1, "183253": 4}
			if sh.tier != shopWant[name] || sh.open != (shopWant[name] != 0) {
				t.Errorf("%s %d shop %v", name, h, sh)
			}
			if sh.tier > 0 {
				c := atlas.scrollCard(hero, shelfImage, sh, h)
				t.Logf("scroll %s %d %v %s %s", name, h, sh, c.Skill, c.Relic)
				if sh.tier != 0 {
					examples[fmt.Sprintf("scroll-%s-%d", name, h)] = panel{Cards: [3]card{c}}
				}
			}
			p := imagePatch(img, panelArea(w, h), w, h)
			l := findCards(p, w, h)
			bag := atlas.bag(hero, imagePatch(img, bagArea(w, h), w, h), w, h)
			if w == img.Bounds().Dx() && !slices.Equal(bag, bags[name]) {
				t.Errorf("%s bag %v; want %v", name, bag, bags[name])
			}
			hasCards := name == "054136" || name == "182421" || name == "182344" || name == "found"
			if (l != layout{}) != hasCards {
				t.Errorf("%s %d unexpected card geometry %v", name, h, l)
			}
			if l == (layout{}) {
				if w == img.Bounds().Dx() {
					t.Logf("%s bag %v", name, bag)
				}
				continue
			}
			result := atlas.readPanel(hero, p, l)
			key := name
			if w != img.Bounds().Dx() {
				key += fmt.Sprintf("-%d", h)
			}
			examples[key] = result
			for j, c := range result.Cards {
				if (len(c.Cost) > 0) != (name == "found" || name == "054136") {
					t.Errorf("%s/%d penalty region", key, j)
				}
				id := c.Relic
				if c.Pack != 0 {
					id = fmt.Sprintf("pack%d", c.Pack)
				}
				if id != want[name][j] {
					t.Errorf("%s/%d read %q, want %q", key, j, id, want[name][j])
				}
			}
			labels := result.Cards
			for i := range labels {
				labels[i].Text = nil
				labels[i].Cost = nil
			}
			t.Logf("%s %d %v %v bag %v", name, h, l, labels, bag)
		}
	}
	if os.Getenv("MIDWAY_EXPORT") == "1" {
		data, _ := json.Marshal(examples)
		if e := os.WriteFile("sample-panels.json", data, 0600); e != nil {
			t.Fatal(e)
		}
	}
}

func TestRealPickOnly(t *testing.T) {
	now := time.Unix(10, 0)
	l := layout{{10, 50, 90, 150}, {110, 50, 90, 150}, {210, 50, 90, 150}}
	for _, tc := range []struct {
		name    string
		x       int
		pressed bool
		delay   time.Duration
		want    int
	}{
		{"middle", 160, true, time.Second, 2}, {"right", 266, true, time.Second, 3}, {"left", 32, true, time.Second, 1},
		{"no press", 260, false, time.Second, 0}, {"expired", 260, true, 2 * time.Second, 0}, {"gap", 101, true, time.Second, 0}} {
		s := table{hero: "void_spirit"}
		if ev := s.observe(l, nil, now); len(ev) != 0 {
			t.Fatal("first frame")
		}
		events := s.observe(l, nil, now)
		if len(events) != 1 || events[0].Type != "offer" {
			t.Fatal(tc.name, events)
		}
		s.mouse(tc.x, 67, tc.pressed, now)
		s.mouse(20, 67, false, now)
		if len(s.observe(layout{}, nil, now)) != 0 || len(s.observe(l, nil, now)) != 0 {
			t.Fatal("flicker")
		}
		s.observe(layout{}, nil, now)
		ev := s.observe(layout{}, nil, now.Add(tc.delay))
		if len(ev) != 1 || ev[0].Pick != tc.want || ev[0].Type != "close" || ev[0].Seq != 1 {
			t.Fatal(tc, ev)
		}
		if len(s.observe(layout{}, nil, now)) != 0 {
			t.Fatal("duplicate receipt")
		}
	}
	s := table{hero: "lina"}
	s.observe(l, nil, now)
	s.observe(l, nil, now)
	s.mouse(34, 82, true, now)
	s.cancel()
	if len(s.observe(layout{}, nil, now))+len(s.observe(layout{}, nil, now)) != 0 {
		t.Error("alt-tab saved a pick")
	}
	s.hero = "lina"
	if len(s.observe(layout{}, []string{"se-76"}, now)) != 0 {
		t.Fatal("one-frame inventory")
	}
	if len(s.observe(layout{}, []string{"se-76"}, now)) != 1 {
		t.Fatal("inventory update")
	}
	if len(s.observe(layout{}, []string{"se-76"}, now)) != 0 {
		t.Fatal("duplicate bag")
	}
}

func TestScrollPurchase(t *testing.T) {
	now := time.Unix(100, 0)
	item := shelf{open: true, slot: box{100, 150, 200, 110}, tier: 3}
	raw := &card{Skill: "龙破斩", Tier: 3}
	for _, action := range []string{"buy", "browse", "refresh", "leave"} {
		st := table{hero: "lina"}
		st.update(layout{}, item, raw, nil, now)
		offer := st.update(layout{}, item, raw, nil, now)
		if len(offer) != 1 || offer[0].Scroll == nil || offer[0].Type != "offer" {
			t.Fatal(action, offer)
		}
		st.mouse(200, 185, action != "browse", now)
		if action == "refresh" {
			ev := st.update(layout{}, item, &card{Skill: "光击阵", Tier: 3}, nil, now)
			if len(ev) != 1 || ev[0].Type != "cancel" || ev[0].Pick != 0 {
				t.Fatal("refresh", ev)
			}
			continue
		}
		shop := shelf{open: action != "leave"}
		st.update(layout{}, shop, nil, nil, now)
		ev := st.update(layout{}, shop, nil, nil, now.Add(time.Second))
		if len(ev) != 1 || ev[0].Type != "close" || (ev[0].Pick == 1) != (action == "buy") {
			t.Fatalf("%s %+v", action, ev)
		}
	}
}

func TestPickBeforeSecondVisibleFrame(t *testing.T) {
	now := time.Unix(10, 0)
	slots := layout{{10, 10, 50, 100}, {80, 10, 50, 100}, {150, 10, 50, 100}}
	for _, click := range []bool{true, false} {
		st := table{hero: "lina"}
		st.observe(slots, nil, now)
		st.first = &panel{Cards: [3]card{{Relic: "se-73"}, {Relic: "se-74"}, {Relic: "se-76"}}}
		st.mouse(90, 38, click, now.Add(70*time.Millisecond))
		if len(st.observe(layout{}, nil, now.Add(220*time.Millisecond))) != 0 {
			t.Fatal("flicker")
		}
		events := st.observe(layout{}, nil, now.Add(450*time.Millisecond))
		if !click && len(events) > 0 {
			t.Fatal("missing press")
		}
		if click && (len(events) != 1 || events[0].Type != "receipt" || events[0].Pick != 2 || events[0].Cards[1].Relic != "se-74") {
			t.Fatal("lost quick pick", events)
		}
	}
}
