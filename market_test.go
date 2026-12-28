package main

import (
	"encoding/json"
	"fmt"
	"image"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestMarketFrames(t *testing.T) {
	path := os.Getenv("MIDWAY_FIXTURES")
	if path == "" {
		t.Skip("requires HUD screenshot references")
	}
	exports := map[string]marketFrame{}
	a := loadAtlas()
	for _, name := range []string{"054033", "182128", "183253", "054136", "182344", "found_04"} {
		files, _ := filepath.Glob(filepath.Join(path, "*"+name+"*"))
		if len(files) != 1 {
			t.Fatal(name)
		}
		file, err := os.Open(files[0])
		if err != nil {
			t.Fatal(err)
		}
		img, _, err := image.Decode(file)
		file.Close()
		if err != nil {
			t.Fatal(err)
		}
		for _, size := range [][2]int{{img.Bounds().Dx(), img.Bounds().Dy()}, {1920, 1080}, {1600, 900}, {1280, 720}} {
			w, h := size[0], size[1]
			key := fmt.Sprintf("%s-%d", name, h)
			sh := shopScroll(imagePatch(img, shopArea(w, h), w, h), w, h)
			hover := -1
			if name == "found_04" {
				hover = 3
			}
			parts := marketAreas(w, h, sh, hover)
			for i, p := range parts {
				parts[i] = imagePatch(img, p, w, h)
			}
			hero := map[string]string{"054033": "void_spirit", "054136": "void_spirit", "182128": "hoodwink", "183253": "venomancer", "182344": "hoodwink", "found_04": "arc_warden"}[name]
			f := frameFromImage(img, w, h)
			_, hud := a.readHUD(f)
			out := a.readMarket(hero, f, parts, sh, hover, hud.inventoryShift)
			var slots, ids []string
			for _, v := range out.Slots {
				if v == nil {
					slots = append(slots, "?")
				} else {
					slots = append(slots, *v)
				}
			}
			for _, v := range out.Offers {
				ids = append(ids, strings.TrimPrefix(v.ID, "item_"))
			}
			t.Log(key, slots, ids, len(out.Gold), len(out.Life), len(out.Rows))
			if sh.open != (name == "054033" || name == "182128" || name == "183253") {
				t.Errorf("%s shop detection", key)
			}
			if sh.open && (len(ids) < 5 || len(out.Gold) == 0 || out.Lives != 2 || len(out.Life) == 0) {
				t.Errorf("%s incomplete shop", key)
			}
			if !sh.open && len(out.Offers) > 0 {
				t.Errorf("%s phantom offer", key)
			}
			if name == "found_04" {
				if h >= 1079 && (len(out.Rows) != 3 || slots[3] != "item_greater_crit" || out.Rows[0].Tier != 5 || out.Rows[1].Tier != 2 || out.Rows[2].Tier != 3) {
					t.Errorf("%s incorrect socket panel", key)
				}
			} else if len(out.Rows) != 0 {
				t.Errorf("%s false socket panel", key)
			}
			if name == "054033" && h >= 1080 && (slots[0] != "item_boots" || slots[1] != "item_voodoo_mask" || slots[3] != "") {
				t.Errorf("%s inventory", key)
			}
			exports[key] = out
		}
	}
	if os.Getenv("MIDWAY_EXPORT") == "1" {
		data, err := json.Marshal(exports)
		if err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile("sample-market.json", data, 0600); err != nil {
			t.Fatal(err)
		}
	}
}
func TestMarketBounds(t *testing.T) {
	if len(gearAtlas) != 216 {
		t.Fatal("incomplete gear dictionary")
	}
	for _, size := range [][2]int{{720, 720}, {1920, 1080}, {2560, 1440}, {3440, 1440}} {
		w, h := size[0], size[1]
		if marketHover(w, h, w/2, h/2, 0) != -1 {
			t.Fatal("not an inventory slot")
		}
		for i := range 6 {
			x := w/2 + (177+i%3*65)*h/1080
			y := (966 + i/3*49) * h / 1080
			for _, shift := range []int{0, 33, 46, 65} {
				if marketHover(w, h, x+shift*h/1080, y, shift) != i {
					t.Fatalf("%dx%d shift %d slot %d", w, h, shift, i)
				}
			}
		}
		for _, open := range []bool{false, true} {
			for _, p := range marketAreas(w, h, shelf{open: open}, 1) {
				if p.x < 0 || p.y < 0 || p.x+p.w > w || p.y+p.h > h {
					t.Fatal("outside client area")
				}
			}
		}
	}
}

func TestShiftedShop(t *testing.T) {
	const w, h = 1920, 1200
	for _, shift := range []int{0, 39, -31} {
		p := shopArea(w, h)
		p.bgra = make([]byte, p.w*p.h*4)
		draw := func(cx, y, half int, b, g, r byte) {
			for x := cx - half; x < cx+half; x++ {
				i := ((y-p.y)*p.w + x - p.x) * 4
				copy(p.bgra[i:], []byte{b, g, r, 255})
			}
		}
		cx := w/2 + 455*h/1080 + shift
		draw(w/2+470*h/1080, 101, 145, 72, 122, 160)
		draw(cx, 162, 150, 87, 182, 247)
		draw(cx, 260, 111, 155, 88, 52)
		sh := shopScroll(p, w, h)
		if !sh.open || sh.shift != shift || sh.tier != 2 || sh.slot.x+sh.slot.w/2 != cx {
			t.Fatalf("shift %d: %+v", shift, sh)
		}
	}
}
