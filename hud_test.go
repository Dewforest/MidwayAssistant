package main

import (
	"encoding/json"
	"fmt"
	"image"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestHUDSuppression(t *testing.T) {
	a := loadAtlas()
	f := regions(1920, 1080)
	parts := hudAreas(f.width, f.height)
	for i := range parts {
		p := &parts[i]
		p.bgra = make([]byte, p.w*p.h*4)
	}
	_, hud := a.readHUD(f)
	hud.readLabels(f, parts)
	raw, err := json.Marshal(hud)
	if err != nil || string(raw) != "{}" {
		t.Fatalf("black screen %v %s", err, raw)
	}
	// White numbers without a red difficulty badge are not difficulty evidence.
	for i := range parts[0].bgra {
		parts[0].bgra[i] = 255
	}
	if hudDifficulty(parts[0], 28, 72, 1) != nil {
		t.Fatal("ignored shield color")
	}
	f.bar.bgra = make([]byte, f.bar.w*f.bar.h*4)
	if hudPlus(f.bar, 818, 1) {
		t.Fatal("invented a skill point")
	}
	if len(hudGear(f.bar, 1070, 1)) != 0 {
		t.Fatal("invented gear")
	}
}

func TestHUDNinePips(t *testing.T) {
	p := patch{x: 0, y: 1002, w: 100, h: 14, bgra: make([]byte, 100*14*4)}
	light := func(i int) {
		cx := 50 + float64(i-4)*52/9
		for dx := -1; dx <= 1; dx++ {
			for y := 1007; y <= 1009; y++ {
				offset := ((y-p.y)*p.w + int(cx) + dx) * 4
				copy(p.bgra[offset:], []byte{95, 208, 230, 255})
			}
		}
	}
	for i := 0; i < 9; i++ {
		light(i)
		if n := hudPips(p, 50, 1, 9, false); n != i+1 {
			t.Fatalf("expected %d points, got %d", i+1, n)
		}
	}
	clear(p.bgra)
	light(2)
	if hudPips(p, 50, 1, 9, false) != -1 {
		t.Error("accepted an isolated third pip")
	}
}

func TestHUDScenes(t *testing.T) {
	path := os.Getenv("MIDWAY_FIXTURES")
	if path == "" {
		t.Skip("set MIDWAY_FIXTURES as described in SOURCES.md")
	}
	voidTeam := []string{"techies", "snapfire"}
	hoodTeam := []string{"legion_commander", "crystal_maiden", "lina"}
	venoTeam := []string{"dazzle", "muerta", "axe"}
	a := loadAtlas()
	examples := map[string]hudData{}
	for _, tc := range []struct {
		name, hero    string
		team          []string
		ranks         [4]int
		upgrade, gear bool
	}{
		{"054033", "void_spirit", voidTeam, [4]int{2, 0, 2, 0}, false, false},
		{"054136", "void_spirit", voidTeam, [4]int{2, 1, 4, 1}, false, false},
		{"054435", "void_spirit", voidTeam, [4]int{4, 4, 4, 2}, false, true},
		{"182128", "hoodwink", hoodTeam, [4]int{1, 1, 1, 0}, false, false},
		{"182339", "hoodwink", hoodTeam, [4]int{4, 2, 4, 2}, true, false},
		{"182344", "hoodwink", hoodTeam, [4]int{4, 2, 4, 2}, true, false},
		{"182421", "hoodwink", hoodTeam, [4]int{4, 4, 4, 2}, false, false},
		{"183253", "venomancer", venoTeam, [4]int{4, 4, 4, 3}, false, true},
	} {
		f, err := os.Open(filepath.Join(path, "Screenshot 2026-12-22 "+tc.name+".png"))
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
			frame := frameFromImage(img, w, h)
			parts := hudAreas(w, h)
			for i := range parts[:len(parts)-1] {
				parts[i] = imagePatch(img, parts[i], w, h)
			}
			me, data := a.readHUD(frame)
			if me.Hero != tc.hero {
				t.Fatalf("wrong HUD owner: %+v", me)
			}
			data.readLabels(frame, parts)
			key := fmt.Sprintf("%s-%d", tc.name, h)
			examples[key] = data
			if len(data.Team) < 2 || len(data.Bar) != 4 || len(data.Digit) == 0 || len(data.Stage) == 0 {
				t.Fatalf("%s incomplete read: %v %v %d %d", key, data.Team, data.Bar, len(data.Digit), len(data.Stage))
			}
			if w == img.Bounds().Dx() && !slices.Equal(data.Team, tc.team) {
				t.Errorf("%s team %v", key, data.Team)
			}
			for _, member := range data.Team {
				if !slices.Contains(tc.team, member) {
					t.Errorf("%s wrong ally %s", key, member)
				}
			}
			for i, slot := range data.Bar {
				got := slot.Four
				if i == 3 {
					got = slot.Three
				}
				if got != tc.ranks[i] || slot.Plus != (i == 1 && tc.upgrade) {
					t.Errorf("%s slot %d expected %d, got %+v", key, i, tc.ranks[i], slot)
				}
			}
			if tc.gear && !slices.Equal(data.Gear, []string{"神杖", "魔晶"}) || !tc.gear && len(data.Gear) != 0 {
				t.Errorf("%s gear %v", key, data.Gear)
			}
			clear(frame.portraits.bgra)
			if _, other := a.readHUD(frame); len(other.Bar) > 0 || len(other.Gear) > 0 {
				t.Fatal("accepted a skill bar without the player's portrait")
			}
		}
	}
	// A cropped replay uses a different anchor. Test its six glyph in isolation
	// without ever inferring a player from an observer HUD.
	f, err := os.Open(filepath.Join(path, "found_02_souvenir3_BV1gNUPzKEjs.jpg"))
	if err != nil {
		t.Fatal(err)
	}
	img, _, err := image.Decode(f)
	f.Close()
	if err != nil {
		t.Fatal(err)
	}
	top := imagePatch(img, patch{w: 52, h: 47}, 1920, 1080)
	examples["badge-6"] = hudData{Digit: hudDifficulty(top, 31, 20, 1)}
	if len(examples["badge-6"].Digit) == 0 {
		t.Fatal("missing six glyph")
	}
	if os.Getenv("MIDWAY_EXPORT") == "1" {
		raw, err := json.Marshal(examples)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile("sample-hud.json", raw, 0600); err != nil {
			t.Fatal(err)
		}
	}
}
