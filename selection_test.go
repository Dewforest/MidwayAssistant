package main

import (
	"encoding/json"
	"image"
	"image/color"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Map one 630 x 210 test tile back into the two captured regions.
type selectionTile struct {
	image.Image
	x, y int
}

func (v selectionTile) At(x, y int) color.Color {
	if y >= 400 {
		y -= 320
	}
	return v.Image.At(x+v.x, y+v.y)
}
func (v selectionTile) Bounds() image.Rectangle { return image.Rect(0, 0, 1920, 1080) }

func TestSelectionLineups(t *testing.T) {
	path := os.Getenv("MIDWAY_SELECTION")
	if path == "" {
		t.Skip("set MIDWAY_SELECTION to the fixture from test-selection.cjs")
	}
	file, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	img, _, err := image.Decode(file)
	if err != nil {
		t.Fatal(err)
	}
	var rows []struct {
		Hero string
		Face bool
	}
	if err = json.Unmarshal(references, &rows); err != nil {
		t.Fatal(err)
	}
	a := loadAtlas()
	index := 0
	for _, row := range rows {
		if !row.Face {
			continue
		}
		for seat := range 4 {
			v := selectionTile{img, 630 * seat, 210 * index}
			for _, h := range []int{720, 900, 1080, 1440, 2160} {
				w := h * 16 / 9
				f := regions(w, h)
				f.portraits = imagePatch(v, f.portraits, w, h)
				panel := imagePatch(v, selectionPanel(h), w, h)
				if got := a.selectionHero(f, panel); got != row.Hero {
					t.Errorf("%s slot %d %dp got %q", row.Hero, seat, h, got)
				}
			}
		}
		index++
	}
	if index != 31 {
		t.Fatal("incomplete roster", index)
	}
}

func TestSelectionClick(t *testing.T) {
	now := time.Now()
	for _, size := range [][2]int{{1280, 720}, {1920, 1080}, {2560, 1440}, {3440, 1440}, {3840, 2160}} {
		w, h := size[0], size[1]
		var pick selection
		pick.observe("kez", w, h, now)
		x, y := w/2, h*996/1080
		if pick.press(x, y, false, now) != "" || pick.press(x, h*845/1080, true, now) != "" || pick.press(x, y, true, now) != "" {
			t.Fatal("preview or held mouse triggered a lock")
		}
		pick.press(x, y, false, now)
		if pick.press(x, y, true, now) != "kez" || pick.press(x, y, true, now) != "" {
			t.Fatal("expected a single lock", size)
		}
		pick.press(x, y, false, now)
		if pick.press(x, y, true, now.Add(time.Second)) != "" {
			t.Fatal("stale panel")
		}
		pick = selection{}
		if pick.press(x, y, true, now) != "" {
			t.Fatal("no hero evidence")
		}
	}
}

func TestSelectionFrame(t *testing.T) {
	root := os.Getenv("MIDWAY_FIXTURES")
	if root == "" {
		t.Skip("requires selection and game screenshots")
	}
	a := loadAtlas()
	for _, id := range []string{"182536", "054033", "054136", "054435", "182128", "182339", "182344", "182421", "183253"} {
		file, err := os.Open(filepath.Join(root, "Screenshot 2026-12-22 "+id+".png"))
		if err != nil {
			t.Fatal(err)
		}
		img, _, err := image.Decode(file)
		file.Close()
		if err != nil {
			t.Fatal(err)
		}
		for _, h := range []int{720, 900, 1080, 1440, 2160} {
			w := h * 16 / 9
			f := regions(w, h)
			f.portraits = imagePatch(img, f.portraits, w, h)
			panel := imagePatch(img, selectionPanel(h), w, h)
			got := a.selectionHero(f, panel)
			if id != "182536" {
				if got != "" {
					t.Errorf("gameplay triggered selection: %s %dp %s", id, h, got)
				}
				continue
			}
			if got != "kez" {
				t.Errorf("selection %dp: %q, want kez, not hovered crystal_maiden", h, got)
			}
			if selectionNames(imagePatch(img, selectionNameArea(h), w, h), h) == nil {
				t.Errorf("missing selection title at %dp", h)
			}
			clear(f.portraits.bgra)
			if a.selectionHero(f, panel) != "" {
				t.Fatal("accepted missing team portrait")
			}
		}
	}
}
