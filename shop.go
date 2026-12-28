package main

// The right-hand scroll moves half a column when the shop expands to four columns.
func shopArea(w, h int) patch {
	s := float64(h) / 1080
	left := w/2 + int(274*s)
	return patch{x: left, y: int(77 * s), w: min(w-left, int(528*s)), h: int(252 * s)}
}

type shelf struct {
	open  bool
	slot  box
	tier  int
	shift int
}

// Measure the scroll's horizontal border. The three/four-column pitch is
// unchanged when the game moves the entire shop sideways on a narrow screen.
func shopShift(p patch, cx, y, dy int, s float64) int {
	left, right := cx, cx
	for x := cx - int(180*s); x <= cx+int(180*s); x++ {
		if p.railPixel(x, y, dy) {
			left = min(left, x)
			right = max(right, x)
		}
	}
	width := float64(right-left+1) / s
	if width < 258 || width > 280 {
		return 0
	}
	shift := (left+right+1)/2 - cx
	if shift >= -3 && shift <= 3 {
		return 0
	}
	return shift
}

func shopScroll(p patch, w, h int) shelf {
	s := float64(h) / 1080
	if len(p.bgra) == 0 {
		return shelf{}
	}
	_, header := p.rail(w/2+int(470*s), int(91*s), int(117*s), max(5, int(7*s)))
	if header < 18 {
		return shelf{}
	}
	for _, offset := range []float64{606, 455} {
		cx := w/2 + int(offset*s)
		dy := max(5, int(7*s))
		y, top := p.rail(cx, int(145*s), int(118*s), dy)
		if top < 20 {
			continue
		}
		shift := shopShift(p, cx, y, dy, s)
		cx += shift
		var r, g, b int
		for _, dx := range []int{-91, -79, -59, 59, 79, 91} {
			u, v, k := p.pixel(cx+int(float64(dx)*s), int(234*s))
			r += u
			g += v
			b += k
		}
		tier := 0
		switch {
		case g > r+115 && g > b+75:
			tier = 1
		case b > r+105 && b > g+65 && g > r:
			tier = 2
		case b > g+90 && r > g+30:
			tier = 3
		case r > b+180 && g > b+150 && r > g:
			tier = 4
		default:
			return shelf{open: true, shift: shift}
		}
		return shelf{open: true, shift: shift, slot: box{cx - int(131*s), int(155 * s), int(262 * s), int(122 * s)}, tier: tier}
	}
	return shelf{open: true}
}

func (a atlas) scrollCard(hero string, p patch, sh shelf, h int) card {
	s := float64(h) / 1080
	cx := sh.slot.x + sh.slot.w/2
	c := card{Tier: sh.tier}
	for _, center := range [][2]float64{{94.5, 185}, {97.5, 188}} {
		c.Skill = p.icon(float64(cx)+center[0]*s, center[1]*s, 32*s, a.skills[hero], .665)
		if c.Skill != "" {
			break
		}
	}
	if c.Skill == "" {
		c.Relic = p.icon(float64(cx)+94.5*s, 186*s, 32*s, a.relics[hero], .72)
	}
	// Preserve the native resolution of small print up to 1.5x. Remove
	// the green/blue/purple/gold surface using the local background value.
	scale := max(1., s/1.48)
	width := int(181 * s / scale)
	c.Text = make([]byte, stripWidth*int(72*s/scale))
	for y := 0; y < len(c.Text)/stripWidth; y++ {
		pixelY := int(157*s + float64(y)*scale)
		for x := 0; x < width; x++ {
			px := cx - int(120*s) + int(float64(x)*scale)
			r, g, b := p.pixel(px, pixelY)
			minC := min(r, g, b)
			c.Text[y*stripWidth+16+x] = byte(min(255, max(0, 2*(minC-85))))
		}
	}
	return c
}
