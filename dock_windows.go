//go:build windows

package main

import (
	"fmt"
	"time"
	"unsafe"

	webview "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

var (
	getRect        = user32.NewProc("GetWindowRect")
	iconic         = user32.NewProc("IsIconic")
	zoomed         = user32.NewProc("IsZoomed")
	monitorDpi     = windows.NewLazySystemDLL("shcore.dll").NewProc("GetDpiForMonitor")
	enumDisplays   = user32.NewProc("EnumDisplayMonitors")
	monitorDetails = user32.NewProc("GetMonitorInfoW")
	edge           tooltip
)

type docking struct {
	hwnd    uintptr
	prefs   *windowState
	mode    string
	saved   rect
	active  target
	game    uintptr
	screens []monitor
	changed bool
	enum    uintptr
}

func (d *docking) collect(hmon, dc, clip, data uintptr) uintptr {
	var info monitorInfo
	info.size = uint32(unsafe.Sizeof(info))
	ok, _, _ := monitorDetails.Call(hmon, uintptr(unsafe.Pointer(&info)))
	if ok != 0 {
		var x, y uint32
		hr, _, _ := monitorDpi.Call(hmon, 0, uintptr(unsafe.Pointer(&x)), uintptr(unsafe.Pointer(&y)))
		if hr != 0 || x == 0 {
			x = 96
		}
		d.screens = append(d.screens, monitor{info.work, int32(x)})
	}
	return 1
}

func (d *docking) configure(mode, line, note string) error {
	switch mode {
	case "off", "auto", "right", "left":
	default:
		return fmt.Errorf("未知吸附模式")
	}
	if d.mode != mode {
		d.release()
		d.mode = mode
	}
	if edge.line != line || edge.why != note {
		edge.line, edge.why = line, note
		user32.NewProc("InvalidateRect").Call(edge.hwnd, 0, 1)
	}
	return nil
}

func (d *docking) release() {
	if d.active.side == "" {
		return
	}
	edge.hide()
	z := ^uintptr(1) // HWND_NOTOPMOST
	if d.prefs.Pinned {
		z = ^uintptr(0)
	}
	r := d.saved
	minimized, _, _ := iconic.Call(d.hwnd)
	maximized, _, _ := zoomed.Call(d.hwnd)
	flags := uintptr(0x0210) // SWP_NOACTIVATE | SWP_NOOWNERZORDER
	if minimized != 0 || maximized != 0 || !d.changed {
		flags |= 3
	}
	setPos.Call(d.hwnd, z, uintptr(r.left), uintptr(r.top), uintptr(r.width()), uintptr(r.height()), flags)
	d.active = target{}
	d.changed = false
	d.game = 0
}

func (d *docking) tick(w webview.WebView) {
	if d.mode == "" || d.mode == "off" {
		return
	}
	prev := d.active.side
	defer func() {
		if prev != d.active.side {
			w.Eval("window.mwDocked?.('" + d.active.side + "')")
		}
	}()
	top, _, _ := foreground.Call()
	minimized, _, _ := iconic.Call(d.hwnd)
	if minimized != 0 {
		d.release()
		return
	}
	// While the user is reading the companion window keep it in place.
	if top == d.hwnd && d.active.side != "strip" && d.game != 0 {
		valid, _, _ := user32.NewProc("IsWindowVisible").Call(d.game)
		small, _, _ := iconic.Call(d.game)
		if valid != 0 && small == 0 {
			return
		}
	}
	if top == 0 || top == d.hwnd || !isDota(top) {
		d.release()
		return
	}
	var game, own rect
	ok, _, _ := getRect.Call(top, uintptr(unsafe.Pointer(&game)))
	got, _, _ := getRect.Call(d.hwnd, uintptr(unsafe.Pointer(&own)))
	if ok == 0 || got == 0 {
		d.release()
		return
	}
	d.screens = d.screens[:0]
	enumDisplays.Call(0, 0, d.enum, 0)
	screens := d.screens
	maximized, _, _ := zoomed.Call(d.hwnd)
	if maximized != 0 {
		screens = nil
	}
	next := dockTarget(game, screens, d.mode)
	if next.side == "" {
		d.release()
		return
	}
	if d.game == top && next == d.active && (next.side == "strip" || next.area == own) {
		return
	}
	if d.active.side == "" {
		d.saved = own
	}
	d.game = top
	r := next.area
	if next.side == "strip" {
		if d.active.side != "strip" {
			flags := uintptr(0x0210)
			if !d.changed || maximized != 0 {
				flags |= 3
			}
			b := d.saved
			setPos.Call(d.hwnd, ^uintptr(1), uintptr(b.left), uintptr(b.top), uintptr(b.width()), uintptr(b.height()), flags)
			setPos.Call(d.hwnd, top, 0, 0, 0, 0, 0x0213)
			d.changed = false
		}
		ok, _, _ = setPos.Call(edge.hwnd, ^uintptr(0), uintptr(r.left), uintptr(r.top), uintptr(r.width()), uintptr(r.height()), 0x0050)
	} else {
		edge.hide()
		ok, _, _ = setPos.Call(d.hwnd, ^uintptr(0), uintptr(r.left), uintptr(r.top), uintptr(r.width()), uintptr(r.height()), 0x0210)
		d.changed = ok != 0
	}
	if ok != 0 {
		d.active = next
	} else {
		d.release()
	}
}
func (d *docking) watch(w webview.WebView, stop <-chan struct{}) {
	timer := time.NewTicker(250 * time.Millisecond)
	defer timer.Stop()
	for {
		select {
		case <-stop:
			return
		case <-timer.C:
			w.Dispatch(func() { d.tick(w) })
		}
	}
}
