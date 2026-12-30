package main

import (
	"image"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestShuffleGeometry(t *testing.T) {
	for _, size := range [][2]int{{1280, 720}, {1920, 1080}, {1920, 1200}, {2560, 1440}, {3440, 1440}, {3840, 2160}} {
		w, h := size[0], size[1]
		r, ok := boardCrop(w, h)
		if !ok || r.x < 0 || r.x+r.w > w || r.y+r.h > h || w/2-(r.x+r.w/2) > 1 {
			t.Fatal(size, r)
		}
		if r.y+r.h/2 < h/3 || r.y+r.h/2 > h/2 {
			t.Fatal(size, r)
		}
	}
	if _, ok := boardCrop(1000, 900); ok {
		t.Fatal("board exceeds game")
	}
}

func boardImage() patch {
	return patch{w: boardW, h: boardH, bgra: make([]byte, boardW*boardH*4)}
}

func blob(p patch, x, y, w, h int, r, g, b byte) {
	for j := y - h; j <= y+h; j++ {
		for k := x - w; k <= x+w; k++ {
			n := (j*p.w + k) * 4
			p.bgra[n], p.bgra[n+1], p.bgra[n+2] = b, g, r
		}
	}
}

func openBoard(labels chestGrid) patch {
	p := boardImage()
	for i, kind := range labels {
		row := i / 6
		b := chestRow(i, [4]int{82, 90, 101, 114}[row], [4]int{39, 69, 106, 152}[row])
		q := chestRow(i, [4]int{84, 94, 105, 118}[row], [4]int{32, 62, 98, 144}[row])
		blob(p, b.x, b.y, 5, 3, 105, 85, 57)
		switch kind {
		case bigGold:
			blob(p, q.x, q.y-1, 4, 2, 231, 190, 68)
		case smallGold:
			blob(p, q.x, q.y+1, 1, 0, 205, 161, 87)
		case tome:
			blob(p, q.x, q.y, 4, 3, 38, 52, 129)
		case heart:
			blob(p, q.x, q.y, 4, 3, 215, 54, 75)
		}
	}
	return p
}

type swaps [][2]int

func closedBoard(pairs swaps, progress int) patch {
	p := boardImage()
	for i := 0; i < 24; i++ {
		start, end := lid(i), lid(i)
		for _, ij := range pairs {
			if i == ij[0] {
				end = lid(ij[1])
			}
			if i == ij[1] {
				end = lid(ij[0])
			}
		}
		x, y := start.x+(end.x-start.x)*progress/100, start.y+(end.y-start.y)*progress/100
		blob(p, x, y, 5+i/6, 3+i/6, 153, 132, 107)
	}
	return p
}

func TestShuffleTracking(t *testing.T) {
	// Ten simultaneous swaps. The two bottom-right diagonals travel
	// through the same midpoint, then separate. Four lids stay still.
	turns := []swaps{
		{{1, 8}, {3, 10}, {4, 9}, {5, 11}, {6, 13}, {7, 14}, {15, 21}, {16, 23}, {17, 22}, {18, 19}},
		{{1, 8}, {3, 4}, {5, 10}, {6, 7}, {9, 15}, {11, 16}, {13, 20}, {14, 21}, {17, 22}, {18, 19}},
		{{0, 1}, {2, 3}, {5, 11}, {6, 7}, {8, 15}, {12, 18}, {13, 19}, {14, 20}, {16, 21}, {22, 23}},
		{{0, 1}, {2, 7}, {3, 4}, {5, 11}, {6, 12}, {8, 9}, {10, 17}, {13, 19}, {14, 20}, {15, 22}},
		{{0, 6}, {4, 9}, {5, 11}, {7, 8}, {10, 17}, {13, 18}, {14, 21}, {15, 22}, {16, 23}, {19, 20}},
		{{1, 6}, {2, 8}, {4, 5}, {9, 15}, {10, 11}, {12, 18}, {13, 20}, {14, 19}, {16, 23}, {21, 22}},
		{{0, 7}, {2, 8}, {3, 4}, {5, 10}, {6, 12}, {9, 15}, {13, 18}, {14, 20}, {16, 21}, {22, 23}},
	}
	want := chestGrid{smallGold, tome, smallGold, bigGold, bigGold, bigGold, tome, bigGold, bigGold, bigGold, bigGold, bigGold, heart, smallGold, bigGold, bigGold, smallGold, bigGold, tome, tome, smallGold, smallGold, unknownPrize, bigGold}
	now := time.Unix(100, 0)
	var s shuffleTracker
	tick := func(p patch, ms int) { now = now.Add(time.Duration(ms) * time.Millisecond); s.step(p, now) }
	empty, closed, open := boardImage(), closedBoard(nil, 0), openBoard(want)
	tick(closed, 50)
	if s.active() {
		t.Fatal("activated without a reveal")
	}
	for range 6 {
		tick(open, 90)
	}
	if s.view.labels != want || s.view.recorded != 23 {
		t.Fatal("reveal", s.view)
	}
	tick(closed, 60)
	tick(empty, 60)
	if !s.settled.IsZero() {
		t.Fatal("assembly was counted as a closed board")
	}
	for range 6 {
		tick(closed, 60)
	}
	for r, pairs := range turns {
		for _, frac := range []int{10, 23, 35, 48, 60, 74, 91} {
			tick(closedBoard(pairs, frac), 35)
			if s.view.visible != 0 {
				t.Fatal("early labels", r)
			}
		}
		tick(closed, 50)
		for _, edge := range pairs {
			a, b := edge[0], edge[1]
			want[a], want[b] = want[b], want[a]
		}
		if s.view.round != r+1 || s.view.labels != want {
			t.Fatalf("round %d: got %+v, want %v", r+1, s.view, want)
		}
	}
	for range 4 {
		tick(closed, 100)
	}
	if s.view.visible != (1<<24)-1 || s.view.labels[14] != heart {
		t.Fatal("result", s.view)
	}
	q := lid(14)
	blob(closed, q.x, q.y, 11, 9, 0, 0, 0)
	tick(closed, 90)
	if s.view.visible&(1<<14) == 0 {
		t.Fatal("single-frame occlusion removed a marker")
	}
	tick(closed, 90)
	if s.view.visible&(1<<14) != 0 || s.view.visible == 0 {
		t.Fatal("opened chest still marked")
	}
	tick(empty, 90)
	if s.active() || s.view != (shuffleView{}) {
		t.Fatal("left board", s.view)
	}
}

func TestShuffleLoss(t *testing.T) {
	var s shuffleTracker
	now := time.Unix(30, 0)
	closed := closedBoard(nil, 0)
	s.seen, s.last, s.settled = now, now, now
	s.view.round = 6
	s.step(closed, now.Add(550*time.Millisecond))
	if s.active() || s.view.visible != 0 {
		t.Fatal("gap could have hidden the last swap")
	}
	var tied moves
	for i := 0; i < 24; i += 2 {
		tied[i][i+1] = 85
	}
	tied[0][6], tied[1][7] = 85, 85
	g := chestGrid{bigGold, heart, smallGold, tome, smallGold, tome, smallGold, bigGold}
	if !tied.apply(&g, 1) || g[0] != 0 || g[1] != 0 || g[6] != 0 || g[7] != 0 || g[2] != tome {
		t.Fatalf("only ambiguous cells should be hidden: %v", g)
	}
}

func TestShuffleRejectsOtherScreens(t *testing.T) {
	dir := os.Getenv("MIDWAY_FIXTURES")
	if dir == "" {
		t.Skip("set MIDWAY_FIXTURES as described in SOURCES.md")
	}
	files, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range files {
		ext := filepath.Ext(entry.Name())
		if ext != ".png" && ext != ".jpg" {
			continue
		}
		f, err := os.Open(filepath.Join(dir, entry.Name()))
		if err != nil {
			t.Fatal(err)
		}
		img, _, err := image.Decode(f)
		f.Close()
		if err != nil {
			t.Fatal(err)
		}
		w, h := img.Bounds().Dx(), img.Bounds().Dy()
		p := imagePatch(img, patch{x: 144*w/h - boardW/2, y: boardTop, w: boardW, h: boardH}, 288*w/h, 288)
		p.x, p.y = 0, 0
		if grid, ok := readPrizes(p); ok {
			t.Fatal(entry.Name(), grid)
		}
	}
}
