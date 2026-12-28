//go:build windows

package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"

	webview "github.com/jchv/go-webview2"
)

// The WebView owns the updater state. Workers only return validated programs
// to the UI thread. The bridge cannot supply paths, downloads or launch flags.
func bindUpdates(w webview.WebView) (func() error, error) {
	target, err := os.Executable()
	if err != nil {
		return nil, err
	}
	original, err := appIdentity(target)
	if err != nil {
		return nil, err
	}
	var pending *appUpgrade
	var cancel context.CancelFunc
	var restart bool
	w.Init(fmt.Sprintf("window.mwVersion=%q", appVersion))
	emit := func(state, version, message string) {
		payload, _ := json.Marshal([]string{state, version, message})
		w.Eval("window.mwAppStatus?.(..." + string(payload) + ")")
	}
	stop := func() {
		if cancel != nil {
			cancel()
			cancel = nil
		}
	}
	err = w.Bind("mwAppUpdate", func(action string) error {
		switch action {
		case "stop":
			stop()
			pending = nil
			emit("idle", "", "")
		case "restart":
			if pending == nil {
				return errors.New("新版尚未就绪")
			}
			restart = true
			w.Terminate()
		case "check":
			if pending != nil {
				emit("ready", pending.release.Version, "")
				return nil
			}
			if cancel != nil {
				return nil
			}
			ctx, cancelCheck := context.WithCancel(context.Background())
			cancel = cancelCheck
			emit("checking", "", "")
			go func() {
				next, err := fetchUpgrade(ctx, appVersion, releaseKey(), releaseDownload, func(version string) {
					w.Dispatch(func() {
						if ctx.Err() == nil {
							emit("downloading", version, "")
						}
					})
				})
				w.Dispatch(func() {
					if ctx.Err() != nil {
						return
					}
					stop()
					switch {
					case err != nil:
						emit("error", "", err.Error())
					case next == nil:
						emit("current", "", "")
					default:
						pending = next
						emit("ready", next.release.Version, "")
					}
				})
			}()
		default:
			return errors.New("未知更新操作")
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return func() error {
		stop()
		if pending == nil {
			return nil
		}
		if err := pending.install(target, original); err != nil {
			return fmt.Errorf("客户端更新失败。%w", err)
		}
		if !restart {
			return nil
		}
		cmd := exec.Command(target)
		cmd.Dir = filepath.Dir(target)
		if err := cmd.Start(); err != nil {
			if undo := os.Rename(target+".previous", target); undo != nil {
				return fmt.Errorf("新版未能启动，请从 %s.previous 恢复旧版。%w", target, err)
			}
			return fmt.Errorf("新版未能启动，已恢复旧版。%w", err)
		}
		return cmd.Process.Release()
	}, nil
}
