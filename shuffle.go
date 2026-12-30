package main

import (
	"math/bits"
	"time"
)

// Camera at rest. Coordinates are relative to a centred 384 x 176 crop
// starting 18 units down a 288-unit-high client. Each row has its own depth.
const (
	boardW        = 384
	boardH        = 176
	boardTop      = 18
	chestCount    = 24
	shuffleRounds = 7
)

type prize uint8

const (
	unknownPrize prize = iota
	bigGold
	smallGold
	tome
	heart
)

type chestGrid [chestCount]prize

type chestPoint struct{ x, y int }

func boardCrop(w, h int) (box, bool) {
	width := boardW * h / 288
	if w < width {
		return box{}, false
	}
	return box{(w - width) / 2, boardTop * h / 288, width, boardH * h / 288}, true
}

func chestRow(i int, pitch, y int) chestPoint {
	// pitch is twice the distance between neighbouring chests.
	return chestPoint{(boardW*2 + (2*(i%6)-5)*pitch + 2) / 4, y}
}

func lid(i int) chestPoint {
	row := i / 6
	return chestRow(i, [4]int{89, 99, 112, 129}[row], [4]int{18, 49, 88, 138}[row])
}

// The floating reward is above its plinth. Count the coloured top of the
// coins, the blue cover and pages, and the red heart across several spins.
func readPrizes(p patch) (chestGrid, bool) {
	var grid chestGrid
	plates, gold, rows, gaps := 0, 0, 0, 0
	for i := range grid {
		row := i / 6
		base := chestRow(i, [4]int{82, 90, 101, 114}[row], [4]int{39, 69, 106, 152}[row])
		plinth := 0
		for y := base.y - 4; y <= base.y+4; y++ {
			for x := base.x - 5; x <= base.x+5; x++ {
				r, g, b := p.pixel(x, y)
				if r >= 76 && r < 180 && r-g >= 5 && r-g < 55 && g-b >= 5 && r-b >= 28 {
					plinth++
				}
			}
		}
		if plinth >= 29 {
			plates++
			rows |= 1 << row
		}
		if i%6 != 5 {
			r, g, b := p.pixel(base.x+20+row*3, base.y)
			if max(r, g, b) < 75 {
				gaps++
			}
		}
		q := chestRow(i, [4]int{84, 94, 105, 118}[row], [4]int{32, 62, 98, 144}[row])
		yellow, red, blue, pages, coin := 0, 0, 0, 0, 0
		for y := q.y - 5; y <= q.y+5; y++ {
			for x := q.x - 7; x <= q.x+7; x++ {
				r, g, b := p.pixel(x, y)
				if r >= 144 && g >= 102 && r >= g && r-g <= 75 && g-b >= 36 && r-b >= 64 {
					yellow++
				}
				if r >= 114 && g >= 90 && r >= g && r-g < 65 && g-b >= 23 && r-b >= 45 {
					coin++
				}
				if r >= 130 && r-g >= 55 && r-b >= 48 && b >= 18 {
					red++
				}
				if b >= 65 && b-r >= 17 && b-g >= 9 && r >= 8 {
					blue++
				}
				if r >= 122 && g >= 119 && b >= 125 && b >= r-8 && r < 243 {
					pages++
				}
			}
		}
		switch {
		case red >= 20:
			grid[i] = heart
		case yellow >= [4]int{9, 14, 22, 33}[row]:
			grid[i] = bigGold
			gold++
		case blue >= 7 && (pages >= 3 || blue >= 16) && yellow <= 6+row*4 && blue < 85:
			grid[i] = tome
		case blue <= 4 && pages <= 3 && coin >= 2 && plinth >= 23:
			grid[i] = smallGold
		}
	}
	return grid, plates >= 10 && bits.OnesCount(uint(rows)) >= 3 && gold >= 4 && gaps >= 10
}

// Integral image of the warm metal lids. The supporting wires are much
// thinner than a lid, even where multiple chests overlap.
type lidMap [boardH + 1][boardW + 1]int32

func (m *lidMap) scan(p patch) {
	for y := 0; y < boardH; y++ {
		var n int32
		for x := 0; x < boardW; x++ {
			r, g, b := p.pixel(x, y)
			if r >= 80 && g >= 54 && r-g >= 5 && g-b >= 5 && r-b <= 88 && r-g <= 55 {
				n++
			}
			m[y+1][x+1] = m[y][x+1] + n
		}
	}
}

func (m *lidMap) density(x, y, row int) int {
	dx, dy := 5+row, 3+row
	x0, x1, y0, y1 := x-dx, x+dx+1, y-dy, y+dy+1
	n := m[y1][x1] - m[y1][x0] - m[y0][x1] + m[y0][x0]
	return 100 * int(n) / ((x1 - x0) * (y1 - y0))
}

type lidScores [chestCount]int

func (m *lidMap) atRest() (lidScores, int) {
	var s lidScores
	n := 0
	for i := range s {
		q := lid(i)
		s[i] = m.density(q.x, q.y, i/6)
		if s[i] >= 36 {
			n++
		}
	}
	return s, n
}

type moves [chestCount][chestCount]int

// The two lids in a swap occupy the same path in opposite directions.
// Score both sides of the midpoint together, before and after they overlap.
func (v *moves) observe(m *lidMap, home lidScores) {
	for i, a := range home {
		v[i][i] += a
		u := lid(i)
		for j := i + 1; j <= min(i+7, chestCount-1); j++ {
			if j%6-i%6 < -1 || j%6-i%6 > 1 || (a >= 36 && home[j] >= 36) {
				continue
			}
			b := home[j]
			w := lid(j)
			peak := 0
			for _, t := range [...]int{19, 26, 33, 40, 48} {
				dx, dy := (w.x-u.x)*t/100, (w.y-u.y)*t/100
				first := m.density(u.x+dx, u.y+dy, i/6)
				second := m.density(w.x-dx, w.y-dy, j/6)
				peak = max(peak, first+second)
			}
			v[i][j] += max(0, peak-a-b-30)
		}
	}
}

// Find the best disjoint set of swaps. An independent choice for each
// chest can duplicate rewards when both diagonals cross in the same square.
type pairing struct {
	score int
	to    [chestCount]uint8
}

func (v *moves) solve() pairing {
	memo := make(map[uint32]pairing)
	var match func(uint32) pairing
	match = func(left uint32) pairing {
		if left == 0 {
			return pairing{}
		}
		if p, ok := memo[left]; ok {
			return p
		}
		i := bits.TrailingZeros32(left)
		rest := left &^ (1 << i)
		best := match(rest)
		best.to[i] = uint8(i)
		for j := i + 1; j <= min(i+7, chestCount-1); j++ {
			if rest&(1<<j) == 0 || v[i][j] <= 0 {
				continue
			}
			p := match(rest &^ (1 << j))
			p.score += v[i][j]
			if p.score > best.score {
				p.to[i], p.to[j] = uint8(j), uint8(i)
				best = p
			}
		}
		memo[left] = best
		return best
	}
	return match(1<<chestCount - 1)
}

type shuffleView struct {
	round    int
	recorded int
	labels   chestGrid
	visible  uint32
}

type shuffleTracker struct {
	view                        shuffleView
	votes                       [chestCount][5]int
	last, seen, landed, settled time.Time
	paths                       moves
	samples                     int
	previousLids                uint32
	lids                        lidMap
}

// A bright pile may rotate out of view and briefly show just its blue bag.
// Give repeated sightings of the coins priority over the blue pixels.
func (s *shuffleTracker) remember(grid chestGrid) {
	s.view.recorded = 0
	for i, g := range grid {
		row := &s.votes[i]
		row[g]++
		winner := unknownPrize
		best, next := 0, 0
		for k := bigGold; k <= heart; k++ {
			n := row[k]
			if k == bigGold {
				n = n * 3 / 2
			}
			if n > best {
				winner, best, next = k, n, best
			} else if n > next {
				next = n
			}
		}
		if row[winner] < 3 || best*5 < next*6 {
			winner = unknownPrize
		}
		s.view.labels[i] = winner
		if winner != unknownPrize {
			s.view.recorded++
		}
	}
}

// When another disjoint assignment is nearly as good, suppress every
// disputed destination. Never fill a missing sighting from a reward quota.
func (v *moves) apply(labels *chestGrid, samples int) bool {
	best := v.solve()
	if best.score < 420*samples {
		return false
	}
	prior := *labels
	var doubtful uint32
	for i, dst := range best.to {
		j := int(dst)
		labels[i] = prior[j]
		if i == j && v[i][i] < 30*samples {
			doubtful |= 1 << i
		}
		if j <= i {
			continue
		}
		weight := v[i][j]
		v[i][j] = 0
		other := v.solve()
		v[i][j] = weight
		if best.score-other.score < 12*samples {
			for k, d := range other.to {
				if d != best.to[k] {
					doubtful |= 1 << k
				}
			}
		}
	}
	for i := range labels {
		if doubtful&(1<<i) != 0 {
			labels[i] = unknownPrize
		}
	}
	return true
}

func (s *shuffleTracker) active() bool { return !s.seen.IsZero() }

// Reject gaps long enough to miss a fast swap. A new run always has to
// start with visible rewards and a stable closed board.
func (s *shuffleTracker) step(p patch, now time.Time) {
	if s.active() && now.Sub(s.last) > 300*time.Millisecond {
		*s = shuffleTracker{}
	}
	s.last = now
	if s.settled.IsZero() {
		if grid, ok := readPrizes(p); ok {
			s.remember(grid)
			s.seen = now
			s.landed = time.Time{}
			return
		}
		if !s.active() {
			return
		}
		if now.Sub(s.seen) > 2*time.Second {
			*s = shuffleTracker{}
			return
		}
	}
	s.lids.scan(p)
	home, still := s.lids.atRest()
	if s.settled.IsZero() {
		// Lids briefly line up mid-air as the chests assemble.
		if still < 18 || s.view.recorded < 10 {
			s.landed = time.Time{}
		} else if s.landed.IsZero() {
			s.landed = now
		} else if now.Sub(s.landed) >= 140*time.Millisecond {
			s.settled = now
		}
		return
	}
	elapsed := now.Sub(s.settled)
	if s.view.round == shuffleRounds {
		if still < 8 || elapsed > 50*time.Second {
			*s = shuffleTracker{}
			return
		}
		if elapsed >= 300*time.Millisecond {
			var visible uint32
			for i, score := range home {
				if score >= 30 {
					visible |= 1 << i
				}
			}
			// One frame of cursor highlight can cover the lid completely.
			// Remove a marker only when the lid stays absent on the next scan.
			s.view.visible = visible | s.previousLids
			s.previousLids = visible
		}
		return
	}
	if elapsed > 3500*time.Millisecond {
		*s = shuffleTracker{}
		return
	}
	// Ignore the start and tail of a swap: short paths finish before
	// diagonal ones, so scoring those frames biases against short swaps.
	if still <= 8 {
		s.paths.observe(&s.lids, home)
		s.samples++
	}
	if still >= 17 && s.samples > 0 {
		if !s.paths.apply(&s.view.labels, s.samples) {
			*s = shuffleTracker{}
			return
		}
		s.samples = 0
		s.paths = moves{}
		s.settled = now
		s.view.round++
	}
}
