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
	stretchBlit  = gdi.NewProc("StretchBlt")
	stretchMode  = gdi.NewProc("SetStretchBltMode")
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
	return p.readScaled(screen, dc, origin, p.w, p.h)
}

func (p *patch) readScaled(screen, dc uintptr, origin point, width, height int) bool {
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
	x, y := uintptr(int(origin.x)+p.x), uintptr(int(origin.y)+p.y)
	var ok uintptr
	if width == p.w && height == p.h {
		ok, _, _ = blit.Call(dc, 0, 0, uintptr(p.w), uintptr(p.h), screen, x, y, srcCopy)
	} else {
		// COLORONCOLOR preserves small reward colours when shrinking the arena.
		if mode, _, _ := stretchMode.Call(dc, 3); mode == 0 {
			return false
		}
		ok, _, _ = stretchBlit.Call(dc, 0, 0, uintptr(p.w), uintptr(p.h), screen, x, y, uintptr(width), uintptr(height), srcCopy)
	}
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
	me                      detection
	hud                     hudData
	selection               string
	names                   *[2][]byte
	center, inventory, shop patch
	board                   patch
	origin                  point
	hwnd                    uintptr
}

func (a atlas) sampleDota(inGame, scanBoard, boardOnly bool) (gameFrame, string) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	hwnd, _, _ := foreground.Call()
	if hwnd == 0 || !isDota(hwnd) {
		return gameFrame{}, "waiting"
	}
	var origin point
	var area rect
	ok, _, _ := clientBounds.Call(hwnd, uintptr(unsafe.Pointer(&area)))
	b, _, _ := toDesktop.Call(hwnd, uintptr(unsafe.Pointer(&origin)))
	if ok == 0 || b == 0 || area.bottom < 480 || area.right < area.bottom || area.bottom > 8640 {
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
	if scanBoard {
		if r, ok := boardCrop(f.width, f.height); ok {
			f.board = patch{x: r.x, y: r.y, w: boardW, h: boardH}
			if !f.board.readScaled(screen, dc, origin, r.w, r.h) {
				return gameFrame{}, "unavailable"
			}
			f.board.x, f.board.y = 0, 0
		}
	}
	if !boardOnly && !a.sampleHUD(&f, screen, dc, inGame) {
		return gameFrame{}, "unavailable"
	}
	current, _, _ := foreground.Call()
	if hwnd != current {
		return gameFrame{}, "waiting"
	}
	return f, "scanning"
}

func (a atlas) sampleHUD(f *gameFrame, screen, dc uintptr, inGame bool) bool {
	origin := f.origin
	if !f.portraits.read(screen, dc, origin) || !f.bar.read(screen, dc, origin) {
		return false
	}
	f.me, f.hud = a.readHUD(f.frame)
	if f.me.Hero == "" {
		details := selectionPanel(f.height)
		if !details.read(screen, dc, origin) {
			return false
		}
		f.selection = a.selectionHero(f.frame, details)
		if f.selection != "" {
			name := selectionNameArea(f.height)
			if name.read(screen, dc, origin) {
				f.names = selectionNames(name, f.height)
			}
		}
	}
	// Do not copy the large card area on the selection or loading screens.
	if f.selection == "" && (inGame || f.me.Hero != "") && (!f.center.read(screen, dc, origin) || !f.inventory.read(screen, dc, origin) || !f.shop.read(screen, dc, origin)) {
		return false
	}
	return true
}

type reading struct {
	detection
	Status string     `json:"status"`
	Names  *[2][]byte `json:"names,omitempty"`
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
		return marketHover(f.width, f.height, int(pos.x-f.origin.x), int(pos.y-f.origin.y), f.hud.inventoryShift)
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
		market = sceneAtlas.readMarket(hero, f.frame, m, sh, hover, f.hud.inventoryShift)
	}
	// Skill slots go to the UI immediately, independently of text recognition.
	f.hud.Bar = nil
	f.hud.readLabels(f.frame, h)
	payload, _ := json.Marshal([]any{hero, f.hud, market, ending})
	return payload
}

func watchGame(w webview.WebView, enabled, boxes *atomic.Bool, stop <-chan struct{}) {
	atlas := loadAtlas()
	var shuffle shuffleTracker
	var displayed shuffleView
	var boardWidth, boardHeight int
	clearBoard := func() {
		if shuffle.active() {
			shuffle = shuffleTracker{}
		}
		if displayed.recorded > 0 {
			displayed = shuffleView{}
			w.Dispatch(chests.hide)
		}
	}
	var stable consensus
	var previous reading
	var state table
	var draft selection
	var pickedAt time.Time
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
	notify := func(out reading) {
		if previous == out {
			return
		}
		previous = out
		payload, _ := json.Marshal(out)
		hwnd := game
		w.Dispatch(func() {
			if !enabled.Load() {
				return
			}
			if tip.seq == 0 && (out.Hero == "" || out.Hero != tip.hero) {
				tip.hide()
			}
			tip.game, tip.hero = hwnd, out.Hero
			w.Eval("window.mwDetected?.(" + string(payload) + ")")
		})
	}
	trackClicks := func(active bool) {
		if active && mouse == nil {
			polls.Reset(10 * time.Millisecond)
			mouse = polls.C
		} else if !active && mouse != nil {
			polls.Stop()
			mouse = nil
		}
	}
	send := func(ev tableEvent) {
		payload, _ := json.Marshal(ev)
		hwnd := game
		w.Dispatch(func() {
			if !enabled.Load() {
				return
			}
			switch ev.Type {
			case "offer":
				tip.hide()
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
		trackClicks(false)
		draft = selection{}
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
			// Only the selection button, reward panel and scroll use pointer input.
			pressed, _, _ := button.Call(1 + swapped)
			down := pressed&0x8000 != 0
			if down && !state.down && !draft.down {
				var pos point
				ok, _, _ := cursor.Call(uintptr(unsafe.Pointer(&pos)))
				if ok != 0 {
					x, y := int(pos.x-origin.x), int(pos.y-origin.y)
					if draft.hero != "" {
						var current point
						at, _, _ := toDesktop.Call(game, uintptr(unsafe.Pointer(&current)))
						if at != 0 && current == origin {
							if pick := draft.press(x, y, true, time.Now()); pick != "" {
								pickedAt = time.Now()
								notify(reading{detection: detection{Hero: pick}, Status: "picked", Names: draft.names})
							}
						}
					} else {
						state.mouse(x, y, true, time.Now())
					}
				}
			} else if !down {
				state.down, draft.down = false, false
			}
		case <-timer.C:
			if !enabled.Load() {
				clearBoard()
				suspend()
				previous = reading{}
				timer.Reset(450 * time.Millisecond)
				continue
			}
			tracking := shuffle.active()
			f, status := atlas.sampleDota(state.hero != "", boxes.Load(), tracking)
			if tracking && (game != f.hwnd || origin != f.origin || boardWidth != f.width || boardHeight != f.height || f.board.bgra == nil) {
				clearBoard()
				timer.Reset(0)
				continue
			}
			out := reading{Status: status}
			if status != "scanning" {
				suspend()
				lastHero = ""
				timer.Reset(300 * time.Millisecond)
			} else {
				timer.Reset(215 * time.Millisecond)
				if game != f.hwnd {
					suspend()
					lastHero = ""
					previous = reading{}
				}
				game, origin = f.hwnd, f.origin
				if f.board.bgra != nil {
					shuffle.step(f.board, time.Now())
					if shuffle.active() {
						if !tracking {
							suspend()
							lastHero = ""
							boardWidth, boardHeight = f.width, f.height
						}
						v := shuffle.view
						if v.recorded >= 10 && displayed != v {
							displayed = v
							hwnd, pos, width, height := f.hwnd, f.origin, f.width, f.height
							w.Dispatch(func() {
								if enabled.Load() && boxes.Load() {
									chests.present(hwnd, pos, width, height, v)
								}
							})
						}
						interval := 35 * time.Millisecond
						if shuffle.settled.IsZero() || v.visible != 0 {
							interval = 85 * time.Millisecond
						}
						timer.Reset(interval)
						continue
					}
					if tracking {
						clearBoard()
						timer.Reset(0)
						continue
					}
				}
				if f.selection != "" {
					if state.hero != "" {
						suspend()
					}
					stable = consensus{}
					lastHero = ""
					draft.observe(f.selection, f.width, f.height, time.Now())
					draft.names = f.names
					trackClicks(true)
					if previous.Status != "picked" || time.Since(pickedAt) >= 2*time.Minute {
						notify(reading{Status: "selecting"})
					}
					timer.Reset(100 * time.Millisecond)
					continue
				}
				if draft.hero != "" {
					draft = selection{}
					trackClicks(false)
				}
				out.detection = f.me
				if stable.accept(out.detection) {
					if state.hero != "" && state.hero != out.Hero {
						suspend()
						stable = consensus{candidate: out.Hero, count: 2}
					}
					out.Status = "matched"
					state.hero = out.Hero
					lastHero = out.Hero
					lastGood = time.Now()
				} else if out.Hero != "" && state.hero != out.Hero {
					timer.Reset(75 * time.Millisecond)
					continue
				} else if previous.Status == "picked" && time.Since(pickedAt) < 2*time.Minute {
					continue
				} else if time.Since(lastGood) > 4*time.Second {
					suspend()
				}
			}
			notify(out)
			var l layout
			var sh shelf
			if state.hero != "" {
				l = findCards(f.center, f.width, f.height)
				if l == (layout{}) {
					sh = shopScroll(f.shop, f.width, f.height)
				}
			}
			if out.Status == "matched" {
				payload, _ := json.Marshal([]any{out.Hero, f.hud.Bar, sh.open || l != (layout{}) || state.opened})
				w.Dispatch(func() {
					if enabled.Load() {
						w.Eval("window.mwSkills?.(..." + string(payload) + ")")
					}
				})
			}
			if status == "scanning" && lastHero != "" && time.Since(lastScene) > 850*time.Millisecond && time.Since(lastGood) < 20*time.Second {
				lastScene = time.Now()
				ending := out.Status != "matched"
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
			var current *card
			if sh.tier > 0 {
				c := atlas.scrollCard(state.hero, f.shop, sh, f.height)
				current = &c
			}
			trackClicks(l != (layout{}) || current != nil)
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
		}
	}
}
