package main

import "testing"

func TestDock(t *testing.T) {
	primary := monitor{rect{0, 0, 1920, 1040}, 96}
	right := monitor{rect{1920, -120, 4480, 1280}, 144}
	left := monitor{rect{-1920, 0, 0, 1040}, 96}
	full := rect{0, 0, 1920, 1080}
	for _, tc := range []struct {
		name       string
		game       rect
		screens    []monitor
		mode, side string
	}{
		{"room on right", rect{22, 60, 1390, 910}, []monitor{primary}, "auto", "right"},
		{"moved to right edge", rect{490, 0, 1900, 980}, []monitor{primary}, "auto", "left"},
		{"primary fullscreen", full, []monitor{primary}, "auto", "strip"},
		{"secondary high DPI", full, []monitor{primary, right}, "auto", "other-right"},
		{"negative origin", full, []monitor{left, primary}, "auto", "other-left"},
		{"prefer free area on current screen", rect{500, 30, 1870, 990}, []monitor{right, primary}, "auto", "left"},
		{"force left", full, []monitor{left, primary, right}, "left", "other-left"},
		{"force right", full, []monitor{left, primary}, "right", "strip"},
		{"single screen 720p", rect{0, 0, 1280, 720}, []monitor{{rect{0, 0, 1280, 680}, 120}}, "auto", "strip"},
		{"scaled strip", rect{0, 0, 2560, 1440}, []monitor{{rect{0, 0, 2560, 1380}, 144}}, "auto", "strip"},
		{"disabled", full, []monitor{primary}, "off", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			d := dockTarget(tc.game, tc.screens, tc.mode)
			if d.side != tc.side {
				t.Fatalf("got %+v, want %s", d, tc.side)
			}
			if d.side == "" {
				return
			}
			if d.side == "strip" {
				if !d.area.overlaps(tc.game) {
					t.Fatal(d)
				}
				center := (tc.game.left + tc.game.right) / 2
				c := rect{center - 320*tc.game.height()/1080, 0, center + 550*tc.game.height()/1080, tc.game.bottom}
				if d.area.overlaps(c) {
					t.Fatalf("strip over cards %+v", d)
				}
				return
			}
			if d.area.overlaps(tc.game) {
				t.Fatal("window overlaps game", d)
			}
			for _, s := range tc.screens {
				if d.area.left >= s.work.left && d.area.right <= s.work.right && d.area.top >= s.work.top && d.area.bottom <= s.work.bottom && d.area.width() >= 385*s.dpi/96 {
					return
				}
			}
			t.Fatal("outside display", d)
		})
	}
}
