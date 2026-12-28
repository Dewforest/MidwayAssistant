package main

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/json"
	"errors"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestReleaseVersions(t *testing.T) {
	if !stableVersion.MatchString(appVersion) || len(releaseKey()) != ed25519.PublicKeySize {
		t.Fatal("invalid embedded release metadata")
	}
	for _, v := range []string{"2.5.1", "2.10.0", "3.0.0"} {
		if !newerVersion(v, "2.5.0") {
			t.Errorf("%s should be newer", v)
		}
	}
	for _, v := range []string{"2.5.0", "2.4.99", "1.99.99", "3", "3.1", "v3.0.0", "3.0.0-beta", "3.00.1", "3.1.1/other", "9999999.0.0"} {
		if newerVersion(v, "2.5.0") {
			t.Errorf("accepted %s", v)
		}
	}
	for _, s := range []string{"https://github.com/Other/App/releases/latest", "http://github.com/Dewforest/MidwayAssistant/releases/latest", "https://release-assets.githubusercontent.com.example.org/a", "https://github.com@other.org/file", "https://objects.githubusercontent.com:444/file"} {
		u, err := url.Parse(s)
		if err != nil || allowedReleaseURL(u) {
			t.Errorf("unsafe URL %q", s)
		}
	}
}

func TestUpdateVerification(t *testing.T) {
	key, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	manifest := releaseManifest{Version: "2.5.0", ZipHash: checksum([]byte("archive")), ExeHash: checksum([]byte("program"))}
	manifest.Signature = ed25519.Sign(priv, manifest.signedBytes())
	if !manifest.valid(key) || manifest.valid(releaseKey()) {
		t.Fatal("wrong key accepted or valid signature rejected")
	}
	downloads := 0
	fetch := func(_ context.Context, address string, limit int64) ([]byte, error) {
		switch address {
		case releasesURL + "latest/download/update.json":
			if limit != 4096 {
				t.Fatal(limit)
			}
			return json.Marshal(manifest)
		case releasesURL + "download/v2.5.0/" + windowsZip:
			downloads++
			return []byte("modified archive"), nil
		default:
			t.Fatal(address)
			return nil, nil
		}
	}
	check := func(current string) error {
		u, e := fetchUpgrade(t.Context(), current, key, fetch, func(version string) {
			if version != "2.5.0" {
				t.Fatal(version)
			}
		})
		if u != nil {
			t.Fatal("unexpected installation candidate")
		}
		return e
	}
	if check("2.5.0") != nil || check("3.0.0") != nil || downloads != 0 {
		t.Fatal("redundant download")
	}
	if !errors.Is(check("2.4.1"), badUpdate) || downloads != 1 {
		t.Fatal("modified ZIP accepted")
	}
	manifest.ExeHash = checksum([]byte("substituted"))
	if !errors.Is(check("2.4.1"), badUpdate) || downloads != 1 {
		t.Fatal("modified EXE digest accepted")
	}
	manifest.Version = "9.0.0"
	if !errors.Is(check("2.4.1"), badUpdate) || downloads != 1 {
		t.Fatal("modified version accepted")
	}
	offline := errors.New("interrupted")
	stopped := func(context.Context, string, int64) ([]byte, error) { return nil, offline }
	if u, e := fetchUpgrade(t.Context(), "2.4.1", key, stopped, func(string) { t.Fatal("unexpected download") }); u != nil || !errors.Is(e, offline) {
		t.Fatal("download error not propagated")
	}
}

func readUpdateFile(t *testing.T, name string) []byte {
	t.Helper()
	data, err := os.ReadFile(name)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func TestReplacementFailure(t *testing.T) {
	target := filepath.Join(t.TempDir(), clientName)
	if err := os.WriteFile(target, []byte("previous"), 0700); err != nil {
		t.Fatal(err)
	}
	original, err := appIdentity(target)
	if err != nil {
		t.Fatal(err)
	}
	if err = replaceApp(target, target+".missing", original); err == nil || string(readUpdateFile(t, target)) != "previous" {
		t.Fatal("failed replacement must restore the old file")
	}
	if err = os.Rename(target, target+".older"); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(target, []byte("updated elsewhere"), 0700); err != nil {
		t.Fatal(err)
	}
	if err = replaceApp(target, target+".older", original); err == nil || string(readUpdateFile(t, target)) != "updated elsewhere" {
		t.Fatal("stale process overwrote another installation")
	}
}

// Exercise the actual running-image rename on Windows, in an isolated copy of the test binary.
func TestRunningAppReplacement(t *testing.T) {
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	if child := os.Getenv("MIDWAY_TEST_COPY"); child != "" {
		if self != child || filepath.Base(self) != clientName || string(readUpdateFile(t, self+".next")) != "new version" {
			t.Fatal("invalid test copy")
		}
		original, e := appIdentity(self)
		if e != nil {
			t.Fatal(e)
		}
		if e = replaceApp(self, self+".next", original); e != nil {
			t.Fatal(e)
		}
		return
	}
	target := filepath.Join(t.TempDir(), clientName)
	data := readUpdateFile(t, self)
	if err = os.WriteFile(target, data, 0700); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(target+".next", []byte("new version"), 0700); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(target+".previous", []byte("oldest"), 0700); err != nil {
		t.Fatal(err)
	}
	cmd := exec.CommandContext(t.Context(), target, "-test.run=^TestRunningAppReplacement$")
	cmd.Env = append(os.Environ(), "MIDWAY_TEST_COPY="+target)
	if out, e := cmd.CombinedOutput(); e != nil {
		t.Fatalf("%v: %s", e, out)
	}
	if string(readUpdateFile(t, target)) != "new version" || !bytes.Equal(readUpdateFile(t, target+".previous"), data) {
		t.Fatal("new program or backup mismatch")
	}
}

// Read the exact published format through the same code path used by the client.
func TestSignedRelease(t *testing.T) {
	dir := os.Getenv("MIDWAY_RELEASE_DIR")
	online := os.Getenv("MIDWAY_RELEASE_ONLINE") == "1"
	if dir == "" && !online {
		t.Skip("set MIDWAY_RELEASE_DIR or MIDWAY_RELEASE_ONLINE=1")
	}
	fetch := func(ctx context.Context, address string, limit int64) ([]byte, error) {
		if online {
			return releaseDownload(ctx, address, limit)
		}
		data := readUpdateFile(t, filepath.Join(dir, filepath.Base(address)))
		if int64(len(data)) > limit {
			t.Fatal("release exceeds client size limit")
		}
		return data, nil
	}
	current := appVersion
	defer func() { appVersion = current }()
	appVersion = "2.5.0"
	next, err := fetchUpgrade(t.Context(), appVersion, releaseKey(), fetch, func(v string) { t.Log("downloading", v) })
	if err != nil || next == nil {
		t.Fatalf("release unavailable: %v", err)
	}
	if next.release.Version != current {
		t.Fatalf("wrong version %s, expected %s", next.release.Version, current)
	}
	if dir != "" && !bytes.Equal(next.exe, readUpdateFile(t, filepath.Join(dir, clientName))) {
		t.Fatal("executable does not match the build")
	}
	target := filepath.Join(t.TempDir(), clientName)
	if err = os.WriteFile(target, []byte("previous"), 0700); err != nil {
		t.Fatal(err)
	}
	original, err := appIdentity(target)
	if err != nil {
		t.Fatal(err)
	}
	if err = next.install(target, original); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(readUpdateFile(t, target), next.exe) || string(readUpdateFile(t, target+".previous")) != "previous" {
		t.Fatal("incorrect installation")
	}
	t.Log("verified", next.release.Version, "ZIP SHA256", next.release.ZipHash, "EXE SHA256", next.release.ExeHash)
	appVersion = current
	again, err := fetchUpgrade(t.Context(), appVersion, releaseKey(), fetch, func(string) { t.Fatal("redundant download") })
	if err != nil || again != nil {
		t.Fatalf("installed version not recognized: %v", err)
	}
}
