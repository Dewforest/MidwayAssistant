//go:build windows

package main

import (
	"encoding/json"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"time"
	"unsafe"

	webview "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

var (
	foreground   = user32.NewProc("GetForegroundWindow")
	windowPID    = user32.NewProc("GetWindowThreadProcessId")
	imageName    = windows.NewLazySystemDLL("kernel32.dll").NewProc("QueryFullProcessImageNameW")
	clientBounds = user32.NewProc("GetClientRect")
	toDesktop    = user32.NewProc("ClientToScreen")
	getDC        = user32.NewProc("GetDC")
	releaseDC    = user32.NewProc("ReleaseDC")
	gdi          = windows.NewLazySystemDLL("gdi32.dll")
	createDC     = gdi.NewProc("CreateCompatibleDC")
	deleteDC     = gdi.NewProc("DeleteDC")
	createDIB    = gdi.NewProc("CreateDIBSection")
	selectObject = gdi.NewProc("SelectObject")
	deleteObject = gdi.NewProc("DeleteObject")
	blit         = gdi.NewProc("BitBlt")
	flush        = gdi.NewProc("GdiFlush")
	button       = user32.NewProc("GetAsyncKeyState")
	cursor       = user32.NewProc("GetCursorPos")
)

type point struct{ x, y int32 }
type bitmapHeader struct {
	size                   uint32
	width, height          int32
	planes, depth          uint16
	compression, imageSize uint32
	xppm, yppm             int32
	colors, important      uint32
}

func isDota(hwnd uintptr) bool {
	var pid uint32
	windowPID.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	if pid == 0 {
		return false
	}
	// Only query the executable name. No VM access rights are requested.
	proc, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return false
	}
	defer windows.CloseHandle(proc)
	buf := make([]uint16, 1024)
	n := uint32(len(buf))
	ok, _, _ := imageName.Call(uintptr(proc), 0, uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&n)))
	return ok != 0 && strings.EqualFold(filepath.Base(windows.UTF16ToString(buf[:n])), "dota2.exe")
}

// Copy exactly the requested HUD rectangles, never a full desktop bitmap.
func (p *patch) read(screen, dc uintptr, origin point) bool {
	header := bitmapHeader{width: int32(p.w), height: -int32(p.h), planes: 1, depth: 32}
	header.size = uint32(unsafe.Sizeof(header))
	var pixels unsafe.Pointer
	dib, _, _ := createDIB.Call(screen, uintptr(unsafe.Pointer(&header)), 0, uintptr(unsafe.Pointer(&pixels)), 0, 0)
	if dib == 0 {
		return false
	}
	defer deleteObject.Call(dib)
	if pixels == nil {
		return false
	}
	old, _, _ := selectObject.Call(dc, dib)
	if old == 0 {
		return false
	}
	defer selectObject.Call(dc, old)
	const srcCopy = 0x00CC0020
	ok, _, _ := blit.Call(dc, 0, 0, uintptr(p.w), uintptr(p.h), screen, uintptr(int(origin.x)+p.x), uintptr(int(origin.y)+p.y), srcCopy)
	if ok == 0 {
		return false
	}
	if ok, _, _ := flush.Call(); ok == 0 {
		return false
	}
	p.bgra = append([]byte(nil), unsafe.Slice((*byte)(pixels), p.w*p.h*4)...)
	return true
}

type gameFrame struct {
	frame
	center, inventory, shop patch
	origin                  point
	hwnd                    uintptr
}

func sampleDota() (gameFrame, string) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	hwnd, _, _ := foreground.Call()
	if hwnd == 0 || !isDota(hwnd) {
		return gameFrame{}, "waiting"
	}
	var origin point
	var area rect
	a, _, _ := clientBounds.Call(hwnd, uintptr(unsafe.Pointer(&area)))
	b, _, _ := toDesktop.Call(hwnd, uintptr(unsafe.Pointer(&origin)))
	if a == 0 || b == 0 || area.bottom < 480 || area.right < area.bottom || area.bottom > 8640 {
		return gameFrame{}, "unavailable"
	}
	f := gameFrame{frame: regions(int(area.right), int(area.bottom)), origin: origin, hwnd: hwnd}
	f.center = panelArea(f.width, f.height)
	f.inventory = bagArea(f.width, f.height)
	f.shop = shopArea(f.width, f.height)
	screen, _, _ := getDC.Call(0)
	if screen == 0 {
		return gameFrame{}, "unavailable"
	}
	defer releaseDC.Call(0, screen)
	dc, _, _ := createDC.Call(screen)
	if dc == 0 {
		return gameFrame{}, "unavailable"
	}
	defer deleteDC.Call(dc)
	if !f.portraits.read(screen, dc, origin) || !f.bar.read(screen, dc, origin) || !f.center.read(screen, dc, origin) || !f.inventory.read(screen, dc, origin) || !f.shop.read(screen, dc, origin) {
		return gameFrame{}, "unavailable"
	}
	current, _, _ := foreground.Call()
	if hwnd != current {
		return gameFrame{}, "waiting"
	}
	return f, "scanning"
}

type reading struct {
	detection
	Status string `json:"status"`
}

// Use the original frame's origin for all related strips. A moved window,
// changed focus or changed hover slot invalidates this sample.
func (sceneAtlas atlas) scenePayload(f gameFrame, hero string, sh shelf, ending bool) []byte {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	stillHere := func() bool {
		top, _, _ := foreground.Call()
		var pos point
		ok, _, _ := toDesktop.Call(top, uintptr(unsafe.Pointer(&pos)))
		return ok != 0 && top == f.hwnd && pos == f.origin
	}
	if !stillHere() {
		return nil
	}
	hoverSlot := func() int {
		var pos point
		ok, _, _ := cursor.Call(uintptr(unsafe.Pointer(&pos)))
		if ok == 0 {
			return -1
		}
		return marketHover(f.width, f.height, int(pos.x-f.origin.x), int(pos.y-f.origin.y))
	}
	hover := -1
	h := hudAreas(f.width, f.height)
	var m []patch
	if !ending {
		hover = hoverSlot()
		m = marketAreas(f.width, f.height, sh, hover)
	}
	screen, _, _ := getDC.Call(0)
	if screen == 0 {
		return nil
	}
	defer releaseDC.Call(0, screen)
	dc, _, _ := createDC.Call(screen)
	if dc == 0 {
		return nil
	}
	defer deleteDC.Call(dc)
	for i := range h {
		if ending != (i == len(h)-1) {
			continue
		}
		if !h[i].read(screen, dc, f.origin) {
			return nil
		}
	}
	for i := range m {
		if !m[i].read(screen, dc, f.origin) {
			return nil
		}
	}
	if !stillHere() {
		return nil
	}
	var market any
	if !ending && (hover < 0 || hoverSlot() == hover) {
		market = sceneAtlas.readMarket(hero, f.frame, m, sh, hover)
	}
	hud := sceneAtlas.readHUD(hero, f.frame, h)
	payload, _ := json.Marshal([]any{hero, hud, market, ending})
	return payload
}

func watchGame(w webview.WebView, enabled *atomic.Bool, stop <-chan struct{}) {
	atlas := loadAtlas()
	var stable consensus
	var previous reading
	var state table
	var game uintptr
	var origin point
	var lastGood time.Time
	var lastScene time.Time
	var lastHero string
	var mouse <-chan time.Time
	polls := time.NewTicker(10 * time.Millisecond)
	defer polls.Stop()
	polls.Stop()
	timer := time.NewTimer(0)
	defer timer.Stop()
	swapped, _, _ := user32.NewProc("GetSystemMetrics").Call(23)
	send := func(ev tableEvent) {
		payload, _ := json.Marshal(ev)
		hwnd := game
		w.Dispatch(func() {
			if !enabled.Load() {
				return
			}
			switch ev.Type {
			case "offer":
				tip.game = hwnd
				tip.seq = ev.Seq
				tip.shop = ev.Scroll != nil
			case "close", "cancel":
				tip.hide()
			}
			w.Eval("window.mwTable?.(" + string(payload) + ")")
		})
	}
	suspend := func() {
		if mouse != nil {
			polls.Stop()
			mouse = nil
		}
		if state.opened {
			send(tableEvent{Type: "cancel", Seq: state.seq, Hero: state.hero})
		}
		state.cancel()
		stable = consensus{}
	}
	for {
		select {
		case <-stop:
			return
		case <-mouse:
			if !enabled.Load() {
				suspend()
				continue
			}
			top, _, _ := foreground.Call()
			if top != game {
				suspend()
				continue
			}
			// Limit mouse sampling to reward panels and the shop scroll.
			pressed, _, _ := button.Call(1 + swapped)
			down := pressed&0x8000 != 0
			if down && !state.down {
				var pos point
				ok, _, _ := cursor.Call(uintptr(unsafe.Pointer(&pos)))
				if ok != 0 {
					state.mouse(int(pos.x-origin.x), int(pos.y-origin.y), true, time.Now())
				}
			} else if !down {
				state.down = false
			}
		case <-timer.C:
			if !enabled.Load() {
				suspend()
				previous = reading{}
				timer.Reset(450 * time.Millisecond)
				continue
			}
			f, status := sampleDota()
			out := reading{Status: status}
			if status != "scanning" {
				suspend()
				lastHero = ""
				timer.Reset(550 * time.Millisecond)
			} else {
				timer.Reset(215 * time.Millisecond)
				if game != f.hwnd {
					suspend()
				}
				game, origin = f.hwnd, f.origin
				out.detection = atlas.detect(f.frame)
				if stable.accept(out.detection) {
					if state.hero != "" && state.hero != out.Hero {
						suspend()
					}
					out.Status = "matched"
					state.hero = out.Hero
					lastHero = out.Hero
					lastGood = time.Now()
				} else if out.Hero != "" && state.hero != out.Hero {
					continue
				} else if time.Since(lastGood) > 4*time.Second {
					suspend()
				}
			}
			if out != previous {
				previous = out
				payload, _ := json.Marshal(out)
				w.Dispatch(func() {
					if enabled.Load() {
						w.Eval("window.mwDetected?.(" + string(payload) + ")")
					}
				})
			}
			if status == "scanning" && lastHero != "" && time.Since(lastScene) > 850*time.Millisecond && time.Since(lastGood) < 20*time.Second {
				lastScene = time.Now()
				ending := out.Status != "matched"
				var sh shelf
				if !ending {
					sh = shopScroll(f.shop, f.width, f.height)
				}
				if payload := atlas.scenePayload(f, lastHero, sh, ending); len(payload) > 0 {
					w.Dispatch(func() {
						if enabled.Load() {
							w.Eval("window.mwScene?.(..." + string(payload) + ")")
						}
					})
				}
			}
			if state.hero == "" {
				continue
			}
			l := findCards(f.center, f.width, f.height)
			var sh shelf
			var current *card
			if l == (layout{}) {
				sh = shopScroll(f.shop, f.width, f.height)
				if sh.tier > 0 {
					c := atlas.scrollCard(state.hero, f.shop, sh, f.height)
					current = &c
				}
			}
			if (l != (layout{}) || current != nil) && mouse == nil {
				polls.Reset(10 * time.Millisecond)
				mouse = polls.C
			}
			owned := atlas.bag(state.hero, f.inventory, f.width, f.height)
			events := state.update(l, sh, current, owned, time.Now())
			if l != (layout{}) && !state.opened {
				preview := atlas.readPanel(state.hero, f.center, l)
				state.first = &preview
			}
			for _, event := range events {
				if event.Type == "offer" && event.Scroll == nil {
					result := atlas.readPanel(state.hero, f.center, l)
					event.panel = &result
				}
				send(event)
			}
			if l == (layout{}) && current == nil && mouse != nil {
				polls.Stop()
				mouse = nil
			}
		}
	}
}
