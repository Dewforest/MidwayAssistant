package main

import (
	"encoding/json"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"os"
	"path/filepath"
	"testing"
)

func frameFromImage(img image.Image, w, h int) frame {
	f := regions(w, h)
	dx, dy := img.Bounds().Dx(), img.Bounds().Dy()
	for _, p := range []*patch{&f.portraits, &f.bar} {
		p.bgra = make([]byte, 4*p.h*p.w)
		for y := 0; y < p.h; y++ {
			for x := 0; x < p.w; x++ {
				r, g, b, _ := img.At((p.x+x)*dx/w, (p.y+y)*dy/h).RGBA()
				dst := 4 * (y*p.w + x)
				p.bgra[dst] = byte(b >> 8)
				p.bgra[dst+1] = byte(g >> 8)
				p.bgra[dst+2] = byte(r >> 8)
			}
		}
	}
	return f
}

func TestRealHUD(t *testing.T) {
	path := os.Getenv("MIDWAY_FIXTURES")
	if path == "" {
		t.Skip("Set MIDWAY_FIXTURES to the 1440p reference directory in SOURCES.md")
	}
	a := loadAtlas()
	for _, entry := range [][2]string{
		{"054033", "void_spirit"}, {"054136", "void_spirit"}, {"054435", "void_spirit"},
		{"182128", "hoodwink"}, {"182339", "hoodwink"}, {"182344", "hoodwink"}, {"182421", "hoodwink"},
		{"182536", ""}, {"183253", "venomancer"},
	} {
		file, err := os.Open(filepath.Join(path, "Screenshot 2026-12-22 "+entry[0]+".png"))
		if err != nil {
			t.Fatal(err)
		}
		img, _, err := image.Decode(file)
		file.Close()
		if err != nil {
			t.Fatal(err)
		}
		w, h := img.Bounds().Dx(), img.Bounds().Dy()
		full := frameFromImage(img, w, h)
		got := a.detect(full)
		t.Logf("%s %dx%d %q · %d skill matches", entry[0], w, h, got.Hero, got.Spells)
		if got.Hero != entry[1] {
			t.Errorf("got %q want %q", got.Hero, entry[1])
		}
		for _, size := range [][2]int{{1920, 1080}, {1600, 900}, {1280, 720}} {
			f := frameFromImage(img, size[0], size[1])
			if d := a.detect(f); d.Hero != entry[1] {
				t.Errorf("%s at %d: got %q want %q", entry[0], size[1], d.Hero, entry[1])
			}
		}
		clear(full.portraits.bgra)
		if a.detect(full).Hero != "" {
			t.Error("should not use a selected unit's spells by themselves")
		}
	}
}

func TestConsensus(t *testing.T) {
	c := consensus{}
	for _, step := range []struct {
		name string
		ok   bool
	}{{"axe", false}, {"", false}, {"lina", false}, {"axe", false}, {"axe", true}, {"lina", false}, {"lina", true}} {
		if c.accept(detection{Hero: step.name}) != step.ok {
			t.Fatal(step)
		}
	}
}
func TestBlackAndEmpty(t *testing.T) {
	a := loadAtlas()
	if len(a.faces) != 31 {
		t.Fatal(len(a.faces))
	}
	for hero := range a.faces {
		if len(a.spells[hero]) < 4 {
			t.Error(hero)
		}
	}
	for _, res := range [][2]int{{0, 0}, {1920, 1080}, {3440, 1440}} {
		f := regions(res[0], res[1])
		if a.detect(f).Hero != "" {
			t.Fatal("empty frame")
		}
		for _, p := range []*patch{&f.portraits, &f.bar} {
			p.bgra = make([]byte, p.w*p.h*4)
		}
		if a.detect(f).Hero != "" {
			t.Fatal("black frame")
		}
	}
}

func TestTeamLayouts(t *testing.T) {
	path := os.Getenv("MIDWAY_PORTRAITS")
	if path == "" {
		t.Skip("Set MIDWAY_PORTRAITS to the temporary reference RGB file")
	}
	pixels, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var list []struct {
		Hero string
		Face bool
	}
	if err := json.Unmarshal(references, &list); err != nil {
		t.Fatal(err)
	}
	var heroes []string
	for _, r := range list {
		if r.Face {
			heroes = append(heroes, r.Hero)
		}
	}
	const size = 256 * 144 * 3
	if len(pixels) != size*len(heroes) {
		t.Fatal(len(pixels))
	}
	a := loadAtlas()
	for _, wh := range [][2]int{{1280, 720}, {1920, 1080}, {2560, 1440}, {3440, 1440}, {3840, 2160}} {
		w, h := wh[0], wh[1]
		scale := float64(h) / 1080
		for k := range heroes {
			for own := -1; own < 4; own++ {
				f := regions(w, h)
				p := &f.portraits
				p.bgra = make([]byte, p.w*p.h*4)
				f.bar.bgra = make([]byte, f.bar.w*f.bar.h*4)
				left := 160.0
				for i := 0; i < 4; i++ {
					width := 76.8
					if i == own {
						width = 103.68
					}
					x0 := int(left*scale+.5) - p.x
					y0 := int(7*scale + .5)
					dx, dy := int(width*scale+.5), int(.5625*width*scale+.5)
					img := pixels[size*((k+i)%len(heroes)):]
					for y := 0; y < dy; y++ {
						for x := 0; x < dx; x++ {
							at := (((y*2+1)*144/(dy*2))*256 + ((x*2 + 1) * 256 / (dx * 2))) * 3
							to := ((y0+y)*p.w + x0 + x) * 4
							p.bgra[to] = img[at+2]
							p.bgra[to+1] = img[at+1]
							p.bgra[to+2] = img[at]
						}
					}
					left += width - 2
				}
				expected := ""
				if own >= 0 {
					expected = heroes[(k+own)%len(heroes)]
				}
				if found := a.detect(f).Hero; found != expected {
					t.Errorf("%dx%d team=%d slot=%d got %q want %q", w, h, k, own, found, expected)
				}
			}
		}
	}
}
