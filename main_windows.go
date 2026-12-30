//go:build windows

package main

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"sync/atomic"
	"unsafe"

	webview "github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
)

//go:embed index.html
var page []byte

const title = "迷乱奇境 · 技能助手"

var (
	user32   = windows.NewLazySystemDLL("user32.dll")
	common   = windows.NewLazySystemDLL("comctl32.dll")
	setPos   = user32.NewProc("SetWindowPos")
	show     = user32.NewProc("ShowWindow")
	nextProc = common.NewProc("DefSubclassProc")
)

type placement struct {
	length, flags, showCmd uint32
	minX, minY, maxX, maxY int32
	normal                 rect
}
type monitorInfo struct {
	size         uint32
	bounds, work rect
	flags        uint32
}
type windowState struct {
	Compact bool `json:"compact"`
	Pinned  bool `json:"pinned"`
	Hotkey  bool `json:"hotkey"`
}

func handleMessage(hwnd, msg, wp, lp, subID, ref uintptr) uintptr {
	const wmHotkey = 0x0312
	if msg == wmHotkey && wp == 1 {
		iconic, _, _ := user32.NewProc("IsIconic").Call(hwnd)
		if iconic != 0 {
			show.Call(hwnd, 9) // SW_RESTORE
			user32.NewProc("SetForegroundWindow").Call(hwnd)
		} else {
			show.Call(hwnd, 6) // SW_MINIMIZE
		}
		return 0
	}
	result, _, _ := nextProc.Call(hwnd, msg, wp, lp)
	return result
}

func workArea(hwnd uintptr) rect {
	display, _, _ := user32.NewProc("MonitorFromWindow").Call(hwnd, 2)
	info := monitorInfo{}
	info.size = uint32(unsafe.Sizeof(info))
	ok, _, _ := user32.NewProc("GetMonitorInfoW").Call(display, uintptr(unsafe.Pointer(&info)))
	if ok == 0 {
		var area rect
		user32.NewProc("SystemParametersInfoW").Call(0x30, 0, uintptr(unsafe.Pointer(&area)), 0)
		return area
	}
	return info.work
}

func start() error {
	base, err := os.UserCacheDir()
	if err != nil {
		return err
	}
	base = filepath.Join(base, "MidwaySkillAssistant")
	if err = os.MkdirAll(base, 0700); err != nil {
		return err
	}
	// WebView2 NavigateToString is limited to 2 MiB. A fixed file URL also gives the run a stable origin.
	file := filepath.Join(base, "index.html")
	current, err := os.ReadFile(file)
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	if !bytes.Equal(current, page) {
		if err = os.WriteFile(file, page, 0600); err != nil {
			return err
		}
	}
	version, err := webviewloader.GetInstalledVersion()
	if err != nil || version == "" {
		choice, _ := windows.MessageBox(0, windows.StringToUTF16Ptr("无法启动 Microsoft Edge WebView2。要用默认浏览器打开离线版吗？浏览器版可以查阅资料，自动识别、三选一提示与记账需要桌面版。"), windows.StringToUTF16Ptr(title), 0x34)
		if choice == 6 {
			return windows.ShellExecute(0, nil, windows.StringToUTF16Ptr(file), nil, nil, 1)
		}
		return nil
	}
	area := workArea(0)
	dpi, _, _ := user32.NewProc("GetDpiForSystem").Call()
	width := min(uintptr(area.right-area.left), 1240*dpi/96)
	height := min(uintptr(area.bottom-area.top), 930*dpi/96)
	w := webview.NewWithOptions(webview.WebViewOptions{
		DataPath: filepath.Join(base, "Profile"), AutoFocus: true,
		WindowOptions: webview.WindowOptions{Title: title, IconId: 1, Width: uint(width), Height: uint(height)},
	})
	if w == nil {
		return fmt.Errorf("窗口初始化失败。可用浏览器打开 %s", file)
	}
	defer w.Destroy()
	hwnd := uintptr(w.Window())
	setPos.Call(hwnd, 0, uintptr(area.left)+(uintptr(area.right-area.left)-width)/2, uintptr(area.top)+(uintptr(area.bottom-area.top)-height)/2, 0, 0, 0x0015)
	w.SetSize(int(min(width, 385*dpi/96)), int(min(height, 470*dpi/96)), webview.HintMin)
	var state windowState
	var enabled, boxes atomic.Bool
	var voice narrator
	defer voice.close()
	if err = w.Bind("mwSpeak", voice.speak); err != nil {
		return err
	}
	finishUpdates, err := bindUpdates(w)
	if err != nil {
		return err
	}
	if err = tip.init(); err != nil {
		return err
	}
	defer user32.NewProc("DestroyWindow").Call(tip.hwnd)
	if err = edge.init(); err != nil {
		return err
	}
	defer user32.NewProc("DestroyWindow").Call(edge.hwnd)
	if err = chests.init(); err != nil {
		return err
	}
	defer user32.NewProc("DestroyWindow").Call(chests.hwnd)
	if err = w.Bind("mwShuffle", func(on bool) {
		boxes.Store(on)
		if !on {
			chests.hide()
		}
	}); err != nil {
		return err
	}
	dock := &docking{hwnd: hwnd, prefs: &state}
	dock.enum = windows.NewCallback(dock.collect)
	if err = w.Bind("mwDock", dock.configure); err != nil {
		return err
	}
	var endSync context.CancelFunc
	defer func() {
		if endSync != nil {
			endSync()
		}
	}()
	err = w.Bind("mwSync", func(epoch int, known map[string]string) {
		if endSync != nil {
			endSync()
		}
		if epoch <= 0 {
			return
		}
		ctx, cancel := context.WithCancel(context.Background())
		endSync = cancel
		checkSources(ctx, known, func(id string, p update, err error) {
			message := ""
			if err != nil {
				message = err.Error()
			}
			body, e := json.Marshal([]any{epoch, id, p, message})
			if e != nil {
				return
			}
			// Pass data as JSON, never as an executable fragment from a feed.
			quoted, _ := json.Marshal(string(body))
			w.Dispatch(func() {
				if ctx.Err() == nil {
					w.Eval("window.mwFeed?.(...JSON.parse(" + string(quoted) + "))")
				}
			})
		})
	})
	if err != nil {
		return err
	}
	if err = w.Bind("mwTip", tip.display); err != nil {
		return err
	}
	if err = w.Bind("mwSkillTip", tip.skill); err != nil {
		return err
	}
	subclass := windows.NewCallback(handleMessage)
	installed, _, _ := common.NewProc("SetWindowSubclass").Call(hwnd, subclass, 1, 0)
	if installed != 0 {
		// Ctrl + Alt + M with MOD_NOREPEAT. Windows unregisters it when the window closes.
		ok, _, _ := user32.NewProc("RegisterHotKey").Call(hwnd, 1, 0x4003, 'M')
		state.Hotkey = ok != 0
	}
	var previous placement
	err = w.Bind("mwWindow", func(cmd string) (windowState, error) {
		switch cmd {
		case "scan":
			enabled.Store(true)
		case "pause":
			enabled.Store(false)
			tip.hide()
			chests.hide()
		case "pin":
			dock.release()
			after := ^uintptr(0) // HWND_TOPMOST
			if state.Pinned {
				after = ^uintptr(1)
			} // HWND_NOTOPMOST
			ok, _, e := setPos.Call(hwnd, after, 0, 0, 0, 0, 0x0013)
			if ok == 0 {
				return state, e
			}
			state.Pinned = !state.Pinned
		case "compact":
			dock.release()
			if state.Compact {
				ok, _, e := user32.NewProc("SetWindowPlacement").Call(hwnd, uintptr(unsafe.Pointer(&previous)))
				if ok == 0 {
					return state, e
				}
			} else {
				previous.length = uint32(unsafe.Sizeof(previous))
				ok, _, e := user32.NewProc("GetWindowPlacement").Call(hwnd, uintptr(unsafe.Pointer(&previous)))
				if ok == 0 {
					return state, e
				}
				if previous.showCmd == 3 {
					show.Call(hwnd, 9)
				}
				area := workArea(hwnd)
				scale, _, _ := user32.NewProc("GetDpiForWindow").Call(hwnd)
				cw := min(480*scale/96, uintptr(area.right-area.left))
				ch := min(860*scale/96, uintptr(area.bottom-area.top))
				x := max(area.left, area.right-int32(cw)-14)
				ok, _, e = setPos.Call(hwnd, 0, uintptr(x), uintptr(area.top)+(uintptr(area.bottom-area.top)-ch)/2, cw, ch, 0x0014)
				if ok == 0 {
					return state, e
				}
			}
			state.Compact = !state.Compact
		default:
			return state, fmt.Errorf("未知窗口操作")
		}
		return state, nil
	})
	if err != nil {
		return err
	}
	u := url.URL{Scheme: "file", Path: "/" + filepath.ToSlash(file)}
	stop := make(chan struct{})
	defer close(stop)
	go watchGame(w, &enabled, &boxes, stop)
	go dock.watch(w, stop)
	w.Navigate(u.String())
	w.Run()
	return finishUpdates()
}

func main() {
	runtime.LockOSThread()
	if err := start(); err != nil {
		windows.MessageBox(0, windows.StringToUTF16Ptr(err.Error()), windows.StringToUTF16Ptr(title), 0x10)
	}
}
