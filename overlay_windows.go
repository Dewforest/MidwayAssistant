//go:build windows

package main

import (
	"fmt"
	"unsafe"

	"golang.org/x/sys/windows"
)

// A separate no-activate topmost strip stays visible when the main window is minimized.
type tooltip struct {
	hwnd, game uintptr
	seq        uint64
	line, why  string
	hero       string
	shop       bool
}

var tip tooltip

type paintStruct struct {
	dc                 uintptr
	erase              int32
	area               rect
	restore, incUpdate int32
	reserved           [32]byte
}

func fill(dc uintptr, r rect, color uintptr) {
	brush, _, _ := gdi.NewProc("CreateSolidBrush").Call(color)
	user32.NewProc("FillRect").Call(dc, uintptr(unsafe.Pointer(&r)), brush)
	deleteObject.Call(brush)
}
func drawLine(dc uintptr, r rect, text string, size, weight int, color uintptr) {
	family := windows.StringToUTF16Ptr("Microsoft YaHei UI")
	font, _, _ := gdi.NewProc("CreateFontW").Call(uintptr(-size), 0, 0, 0, uintptr(weight), 0, 0, 0, 1, 0, 0, 5, 0, uintptr(unsafe.Pointer(family)))
	old, _, _ := selectObject.Call(dc, font)
	gdi.NewProc("SetTextColor").Call(dc, color)
	gdi.NewProc("SetBkMode").Call(dc, 1)
	label := windows.StringToUTF16Ptr(text)
	// Centered single line, ellipsis, no mnemonic processing.
	user32.NewProc("DrawTextW").Call(dc, uintptr(unsafe.Pointer(label)), 0xffffffff, uintptr(unsafe.Pointer(&r)), 0x8825)
	selectObject.Call(dc, old)
	deleteObject.Call(font)
}
func paintTip(hwnd, msg, wp, lp, subID, ref uintptr) uintptr {
	switch msg {
	case 0x14:
		return 1 // WM_ERASEBKGND
	case 0x84:
		return ^uintptr(0) // HTTRANSPARENT
	case 0x0f:
		var ps paintStruct
		var r rect
		dc, _, _ := user32.NewProc("BeginPaint").Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		clientBounds.Call(hwnd, uintptr(unsafe.Pointer(&r)))
		if hwnd == chests.hwnd {
			chests.paint(dc, r)
			user32.NewProc("EndPaint").Call(hwnd, uintptr(unsafe.Pointer(&ps)))
			return 0
		}
		fill(dc, r, 0x221910)
		fill(dc, rect{0, 0, 5, r.bottom}, 0xb7db70)
		h := int(r.bottom)
		content := &tip
		if hwnd == edge.hwnd {
			content = &edge
		}
		drawLine(dc, rect{12, 3, r.right - 12, r.bottom * 57 / 100}, content.line, h*30/100, 700, 0x8ecbed)
		drawLine(dc, rect{12, r.bottom * 53 / 100, r.right - 12, r.bottom - 3}, content.why, h*21/100, 400, 0xe1d4c9)
		user32.NewProc("EndPaint").Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		return 0
	}
	v, _, _ := nextProc.Call(hwnd, msg, wp, lp)
	return v
}
func (t *tooltip) init() error {
	// WS_EX_NOACTIVATE | WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_TRANSPARENT | WS_EX_TOPMOST
	class := windows.StringToUTF16Ptr("STATIC")
	hwnd, _, err := user32.NewProc("CreateWindowExW").Call(0x080800a8, uintptr(unsafe.Pointer(class)), 0, 0x80000000, 0, 0, 0, 0, 0, 0, 0, 0)
	if hwnd == 0 {
		return fmt.Errorf("无法创建游戏提示窗口 %w", err)
	}
	t.hwnd = hwnd
	ok, _, err := common.NewProc("SetWindowSubclass").Call(hwnd, windows.NewCallback(paintTip), 2, 0)
	if ok == 0 {
		return fmt.Errorf("游戏提示窗口初始化失败 %w", err)
	}
	flags := uintptr(2) // LWA_ALPHA
	if t == &chests.tooltip {
		flags = 1
	} // LWA_COLORKEY, transparent between labels
	ok, _, err = user32.NewProc("SetLayeredWindowAttributes").Call(hwnd, 0, 242, flags)
	if ok == 0 {
		return fmt.Errorf("无法设置游戏提示透明度 %w", err)
	}
	return nil
}
func (t *tooltip) hide() {
	t.seq = 0
	show.Call(t.hwnd, 0)
}
func (t *tooltip) display(seq uint64, line, why string) bool {
	if seq == 0 || seq != t.seq {
		return false
	}
	return t.present(line, why)
}
func (t *tooltip) skill(hero, line, why string) bool {
	// The same strip is owned by the current reward until its closing event.
	if t.seq != 0 || hero == "" || hero != t.hero {
		return false
	}
	if line == "" {
		t.hide()
		return true
	}
	t.shop = false
	return t.present(line, why)
}
func (t *tooltip) present(line, why string) bool {
	if chests.view.recorded > 0 {
		return false
	}
	hwnd, _, _ := foreground.Call()
	if hwnd == 0 || hwnd != t.game || !isDota(hwnd) {
		return false
	}
	var origin point
	var area rect
	a, _, _ := clientBounds.Call(hwnd, uintptr(unsafe.Pointer(&area)))
	b, _, _ := toDesktop.Call(hwnd, uintptr(unsafe.Pointer(&origin)))
	if a == 0 || b == 0 {
		return false
	}
	width := min(area.right-30, max(int32(414), area.bottom*57/100))
	height := max(int32(57), area.bottom*74/1080)
	t.line, t.why = line, why
	top := area.bottom * 105 / 1080
	if t.seq == 0 {
		top = area.bottom * 151 / 1080
	} else if t.shop {
		top = 6
	}
	ok, _, _ := setPos.Call(t.hwnd, ^uintptr(0), uintptr(origin.x+(area.right-width)/2), uintptr(origin.y+top), uintptr(width), uintptr(height), 0x0050)
	user32.NewProc("InvalidateRect").Call(t.hwnd, 0, 1)
	return ok != 0
}
