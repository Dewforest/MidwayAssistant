package main

type rect struct{ left, top, right, bottom int32 }

func (r rect) width() int32  { return r.right - r.left }
func (r rect) height() int32 { return r.bottom - r.top }
func (r rect) overlaps(other rect) bool {
	return r.left < other.right && other.left < r.right && r.top < other.bottom && other.top < r.bottom
}

type monitor struct {
	work rect
	dpi  int32
}
type target struct {
	area rect
	side string
}

// Fit the WebView outside the game. Prefer free space on its own monitor, then
// the nearest display on the same row. Negative desktop coordinates are valid.
func dockTarget(game rect, screens []monitor, mode string) target {
	if mode == "off" || game.height() < 320 || game.width() < 480 {
		return target{}
	}
	var best target
	bestCost := int32(1 << 30)
	for _, s := range screens {
		space := s.work
		dpi := s.dpi
		if dpi <= 0 {
			continue
		}
		height := min(space.height(), max(530*dpi/96, min(game.height(), 880*dpi/96)))
		if height < 470*dpi/96 || space.top >= game.bottom || space.bottom <= game.top {
			continue
		}
		top := max(space.top, min(game.top+(game.height()-height)/2, space.bottom-height))
		gap := 8 * dpi / 96
		for _, side := range []string{"right", "left"} {
			if mode != "auto" && mode != side {
				continue
			}
			left, right := space.left, space.right
			if side == "right" {
				left = max(left, game.right+gap)
			} else {
				right = min(right, game.left-gap)
			}
			width := min(right-left, 466*dpi/96)
			if width < 385*dpi/96 {
				continue
			}
			distance := left - game.right
			if side == "left" {
				left = right - width
				distance = game.left - right
			}
			label := side
			if !space.overlaps(game) {
				distance += 100000
				label = "other-" + side
			}
			if side == "left" {
				distance += 5
			}
			if distance < bestCost {
				bestCost = distance
				best = target{rect{left, top, left + width, top + height}, label}
			}
		}
	}
	if best.side != "" {
		return best
	}
	// Stay outside the three central choice cards at the standard HUD scale.
	height := max(int32(51), game.height()*64/1080)
	width := min(game.width()/3, max(int32(166), game.height()*222/1080))
	inset := max(int32(6), game.height()/110)
	x := game.right - inset - width
	if mode == "left" || game.width()/2-width-inset < game.height()*585/1080 {
		x = game.left + inset
	}
	y := game.top + (game.height()-height)/2
	return target{rect{x, y, x + width, y + height}, "strip"}
}
