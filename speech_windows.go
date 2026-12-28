//go:build windows

package main

import (
	"errors"
	"strings"

	"github.com/go-ole/go-ole"
	"github.com/go-ole/go-ole/oleutil"
)

// The WebView and its bindings run on the same COM apartment. Only local SAPI
// voices are used. Keep the selected token for the duration of the game.
type narrator struct{ voice *ole.IDispatch }

func (n *narrator) close() {
	if n.voice != nil {
		n.voice.Release()
		n.voice = nil
	}
}

func (n *narrator) init() error {
	obj, err := oleutil.CreateObject("SAPI.SpVoice")
	if err != nil {
		return errors.New("Windows 语音服务不可用")
	}
	defer obj.Release()
	voice, err := obj.QueryInterface(ole.IID_IDispatch)
	if err != nil {
		return err
	}
	n.voice = voice
	tokens, err := oleutil.CallMethod(voice, "GetVoices", "Language=804", "")
	if err != nil {
		return err
	}
	defer tokens.Clear()
	list := tokens.ToIDispatch()
	if list == nil {
		return errors.New("无法读取 Windows 语音列表")
	}
	count, err := oleutil.GetProperty(list, "Count")
	if err != nil {
		return err
	}
	defer count.Clear()
	if count.Val == 0 {
		return errors.New("未找到普通话语音，请在 Windows 语言设置中安装简体中文语音包")
	}
	token, err := oleutil.CallMethod(list, "Item", 0)
	if err != nil {
		return err
	}
	defer token.Clear()
	if token.ToIDispatch() == nil {
		return errors.New("无法读取中文语音")
	}
	result, err := oleutil.PutPropertyRef(voice, "Voice", token.ToIDispatch())
	if err != nil {
		return err
	}
	return result.Clear()
}

func (n *narrator) speak(text string, preview bool) error {
	if len(text) > 390 || strings.ContainsRune(text, 0) {
		return errors.New("播报内容过长或无效")
	}
	if text == "" && n.voice == nil {
		return nil
	}
	if !preview && text != "" {
		hwnd, _, _ := foreground.Call()
		if hwnd == 0 || !isDota(hwnd) {
			return nil
		}
	}
	if n.voice == nil {
		if err := n.init(); err != nil {
			n.close()
			return err
		}
	}
	// Async, purge superseded announcements, and always interpret text literally.
	result, err := oleutil.CallMethod(n.voice, "Speak", text, 1|2|16)
	if err != nil {
		return errors.New("Windows 语音播报失败")
	}
	return result.Clear()
}
