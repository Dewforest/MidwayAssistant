//go:build windows

package main

import (
	"fmt"
	"unsafe"
)

// A single colour-keyed, click-through window spans the board. Only the
// little badges and the status strip below the board are opaque.
type chestOverlay struct {
	tooltip
	view   shuffleView
	height int
}

var chests chestOverlay

func (c *chestOverlay) hide() {
	c.view = shuffleView{}
	c.tooltip.hide()
}

func (c *chestOverlay) present(hwnd uintptr, pos point, width, height int, view shuffleView) {
	top, _, _ := foreground.Call()
	var at point
	var area rect
	a, _, _ := clientBounds.Call(hwnd, uintptr(unsafe.Pointer(&area)))
	b, _, _ := toDesktop.Call(hwnd, uintptr(unsafe.Pointer(&at)))
	if top != hwnd || a == 0 || b == 0 || at != pos || int(area.right) != width || int(area.bottom) != height {
		c.hide()
		return
	}
	tip.hide()
	c.view, c.height = view, height
	board, _ := boardCrop(width, height)
	ok, _, _ := setPos.Call(c.hwnd, ^uintptr(0), uintptr(int(pos.x)+board.x), uintptr(int(pos.y)+board.y), uintptr(board.w), uintptr(198*height/288), 0x0050)
	if ok == 0 {
		c.hide()
		return
	}
	user32.NewProc("InvalidateRect").Call(c.hwnd, 0, 1)
}

func (c *chestOverlay) paint(dc uintptr, bounds rect) {
	fill(dc, bounds, 0)
	scale := func(n int) int32 { return int32((n*c.height + 144) / 288) }
	v := c.view
	line := fmt.Sprintf("神秘洗牌    已记住 %d / 24 格    请保持镜头不动", v.recorded)
	if v.round > 0 {
		line = fmt.Sprintf("神秘洗牌    已追踪 %d / %d 轮    请保持镜头不动", v.round, shuffleRounds)
	}
	if v.visible != 0 {
		gold, unknown := 0, 0
		for i, item := range v.labels {
			if v.visible&(1<<i) == 0 {
				continue
			}
			if item == bigGold {
				gold++
			}
			if item == unknownPrize {
				unknown++
			}
			label := [...]string{"?", "500", "150", "属性书", "+1 命"}[item]
			text := [...]uintptr{0xd5d1ca, 0x09192e, 0xb9d9e3, 0xffddb0, 0xe1e3ff}[item]
			bg := [...]uintptr{0x231f1c, 0x52ceff, 0x222123, 0x542c17, 0x342179}[item]
			rim := [...]uintptr{0x5c5249, 0xa2f1ff, 0x626b81, 0xf2a361, 0x7968ff}[item]
			q := lid(i)
			y := q.y + 12
			r := rect{scale(q.x - 11), scale(y - 5), scale(q.x + 11), scale(y + 5)}
			fill(dc, r, bg)
			fill(dc, rect{r.left, r.top, r.right, r.top + max(1, scale(1))}, rim)
			drawLine(dc, r, label, max(11, int(scale(6))), 700, text)
		}
		line = fmt.Sprintf("神秘洗牌    500 金 × %d    按标记开箱", gold)
		if unknown > 0 {
			line = fmt.Sprintf("神秘洗牌    500 金 × %d    问号表示未确认", gold)
		}
	}
	strip := rect{scale(120), scale(180), scale(264), scale(194)}
	fill(dc, strip, 0x221910)
	fill(dc, rect{strip.left, strip.top, strip.left + scale(1), strip.bottom}, 0xb7db70)
	drawLine(dc, strip, line, max(11, int(scale(5))), 600, 0xd7e9f7)
}
