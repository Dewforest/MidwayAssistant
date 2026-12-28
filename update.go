package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"debug/pe"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

//go:embed VERSION
var versionText string

//go:embed update.pub
var releasePublicKey string

var appVersion = strings.TrimSpace(versionText)

const (
	releasesURL = "https://github.com/Dewforest/MidwayAssistant/releases/"
	windowsZip  = "MidwayAssistant-Windows-x64.zip"
	clientName  = "MidwayAssistant.exe"
)

type releaseManifest struct {
	Version   string `json:"version"`
	ZipHash   string `json:"zipSHA256"`
	ExeHash   string `json:"exeSHA256"`
	Signature []byte `json:"signature"`
}

var stableVersion = regexp.MustCompile(`^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$`)
var digestFormat = regexp.MustCompile(`^[a-f0-9]{64}$`)
var badUpdate = errors.New("新版文件校验失败，已保留当前版本")

func newerVersion(candidate, installed string) bool {
	if !stableVersion.MatchString(candidate) || !stableVersion.MatchString(installed) {
		return false
	}
	old := strings.Split(installed, ".")
	for i, v := range strings.Split(candidate, ".") {
		a, _ := strconv.Atoi(v)
		b, _ := strconv.Atoi(old[i])
		if a != b {
			return a > b
		}
	}
	return false
}

func checksum(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func (r releaseManifest) signedBytes() []byte {
	return []byte("MidwayAssistant/windows-amd64\n" + r.Version + "\n" + r.ZipHash + "\n" + r.ExeHash + "\n")
}

func (r releaseManifest) valid(key ed25519.PublicKey) bool {
	return len(key) == ed25519.PublicKeySize && stableVersion.MatchString(r.Version) &&
		digestFormat.MatchString(r.ZipHash) && digestFormat.MatchString(r.ExeHash) &&
		ed25519.Verify(key, r.signedBytes(), r.Signature)
}

func releaseKey() ed25519.PublicKey {
	key, _ := base64.StdEncoding.DecodeString(strings.TrimSpace(releasePublicKey))
	return key
}

func allowedReleaseURL(u *url.URL) bool {
	if u.Scheme != "https" || u.User != nil || u.Port() != "" {
		return false
	}
	switch u.Hostname() {
	case "github.com":
		return strings.HasPrefix(u.Path, "/Dewforest/MidwayAssistant/releases/")
	case "release-assets.githubusercontent.com", "objects.githubusercontent.com", "github-releases.githubusercontent.com":
		return true
	}
	return false
}

var releaseHTTP = &http.Client{
	Timeout: 3 * time.Minute,
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) > 5 || !allowedReleaseURL(req.URL) {
			return http.ErrUseLastResponse
		}
		return nil
	},
}

func releaseDownload(ctx context.Context, address string, limit int64) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil || !allowedReleaseURL(req.URL) {
		return nil, badUpdate
	}
	req.Header.Set("User-Agent", "MidwaySkillAssistant/"+appVersion)
	req.Header.Set("Accept-Encoding", "identity")
	res, err := releaseHTTP.Do(req)
	if err != nil {
		return nil, errors.New("无法连接 GitHub，已保留当前版本")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GitHub 返回 HTTP %d，已保留当前版本", res.StatusCode)
	}
	if res.ContentLength > limit {
		return nil, badUpdate
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil {
		return nil, errors.New("下载中断，已保留当前版本")
	}
	if len(data) == 0 || int64(len(data)) > limit {
		return nil, badUpdate
	}
	return data, nil
}

// A ZIP is authenticated before opening. No path from the archive is used for writing.
func (r releaseManifest) executable(data []byte) ([]byte, error) {
	if checksum(data) != r.ZipHash {
		return nil, badUpdate
	}
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, badUpdate
	}
	var exe []byte
	const maxSize = 128 << 20
	for _, file := range reader.File {
		if file.Name != clientName {
			continue
		}
		if exe != nil || !file.Mode().IsRegular() || file.UncompressedSize64 > maxSize {
			return nil, badUpdate
		}
		rc, err := file.Open()
		if err != nil {
			return nil, badUpdate
		}
		exe, err = io.ReadAll(io.LimitReader(rc, maxSize+1))
		rc.Close()
		if err != nil || len(exe) > maxSize || checksum(exe) != r.ExeHash {
			return nil, badUpdate
		}
	}
	binary, err := pe.NewFile(bytes.NewReader(exe))
	if err != nil {
		return nil, badUpdate
	}
	defer binary.Close()
	h, ok := binary.OptionalHeader.(*pe.OptionalHeader64)
	if binary.Machine != pe.IMAGE_FILE_MACHINE_AMD64 || !ok || h.Subsystem != pe.IMAGE_SUBSYSTEM_WINDOWS_GUI {
		return nil, badUpdate
	}
	return exe, nil
}

type appUpgrade struct {
	release releaseManifest
	exe     []byte
}

type fetchAsset func(context.Context, string, int64) ([]byte, error)

func fetchUpgrade(ctx context.Context, current string, key ed25519.PublicKey, fetch fetchAsset, downloading func(string)) (*appUpgrade, error) {
	raw, err := fetch(ctx, releasesURL+"latest/download/update.json", 4096)
	if err != nil {
		return nil, err
	}
	var r releaseManifest
	if json.Unmarshal(raw, &r) != nil || !r.valid(key) {
		return nil, badUpdate
	}
	if !newerVersion(r.Version, current) {
		return nil, nil
	}
	downloading(r.Version)
	data, err := fetch(ctx, releasesURL+"download/v"+r.Version+"/"+windowsZip, 64<<20)
	if err != nil {
		return nil, err
	}
	exe, err := r.executable(data)
	if err != nil {
		return nil, err
	}
	return &appUpgrade{r, exe}, nil
}

// Keep the verified bytes in this process until normal exit. Write in the same
// directory, then move the running image aside and keep it as the last backup.
func (u *appUpgrade) install(target string, original os.FileInfo) error {
	if !u.release.valid(releaseKey()) || !newerVersion(u.release.Version, appVersion) || checksum(u.exe) != u.release.ExeHash {
		return badUpdate
	}
	file, err := os.CreateTemp(filepath.Dir(target), ".midway-*.tmp")
	if err != nil {
		return fmt.Errorf("没有权限写入助手目录，请将助手放到可写文件夹。%w", err)
	}
	staged := file.Name()
	defer os.Remove(staged)
	_, err = file.Write(u.exe)
	if err == nil {
		err = file.Sync()
	}
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	if err = os.Chmod(staged, 0755); err != nil {
		return err
	}
	return replaceApp(target, staged, original)
}

// A handle records the original Windows file ID even when the path changes later.
func appIdentity(path string) (os.FileInfo, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return f.Stat()
}

func replaceApp(target, staged string, original os.FileInfo) error {
	current, err := os.Stat(target)
	if err != nil {
		return err
	}
	if !os.SameFile(current, original) {
		return errors.New("助手文件已由其他进程更新，已跳过替换")
	}
	backup := target + ".previous"
	if err = os.Rename(target, backup); err != nil {
		return err
	}
	if err = os.Rename(staged, target); err != nil {
		if undo := os.Rename(backup, target); undo != nil {
			return fmt.Errorf("替换失败，原程序保存在 %s。%w", backup, undo)
		}
		return fmt.Errorf("更新未完成，已恢复原程序。%w", err)
	}
	return nil
}
