package main

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestSourcesOnline(t *testing.T) {
	if os.Getenv("MIDWAY_ONLINE") != "1" {
		t.Skip("set MIDWAY_ONLINE=1 to read the public feeds")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 160*time.Second)
	defer cancel()
	type result struct {
		key   string
		patch update
		err   error
	}
	done := make(chan result, 3)
	checkSources(ctx, nil, func(id string, patch update, err error) { done <- result{id, patch, err} })
	for range sources {
		select {
		case <-ctx.Done():
			t.Fatal("timeout")
		case v := <-done:
			if v.err != nil {
				t.Error(v.key, v.err)
				continue
			}
			raw, err := json.Marshal(v.patch)
			if err != nil {
				t.Fatal(err)
			}
			if v.patch.Count < 1 || v.patch.Data == nil {
				t.Fatal(v.key, "empty")
			}
			t.Logf("%s %s %s %d records %d bytes", v.key, v.patch.Version, v.patch.Published, v.patch.Count, len(raw))
			if os.Getenv("MIDWAY_EXPORT") == "1" {
				if err = os.WriteFile("test-"+v.key+".json", raw, 0600); err != nil {
					t.Fatal(err)
				}
			}
			unchanged, e := sources[v.key](ctx, v.patch.Version)
			if e != nil || unchanged.Version != v.patch.Version || unchanged.Data != nil {
				t.Error(v.key, "same-version check", e)
			}
		}
	}
}

func TestSourceFiles(t *testing.T) {
	path := os.Getenv("MIDWAY_SNAPSHOTS")
	if path == "" {
		t.Skip("optional original source snapshots")
	}
	read := func(file string) []byte {
		data, e := os.ReadFile(filepath.Join(path, file))
		if e != nil {
			t.Fatal(e)
		}
		return data
	}
	save := func(key string, v update) {
		if os.Getenv("MIDWAY_EXPORT") != "1" {
			return
		}
		body, e := json.Marshal(v)
		if e != nil {
			t.Fatal(e)
		}
		if e = os.WriteFile("test-"+key+".json", body, 0600); e != nil {
			t.Fatal(e)
		}
	}
	brain, err := parseBrain("0169546d7532413862759d5cc15bcc8f030f4898", read("meta.json"))
	if err != nil {
		t.Fatal(err)
	}
	save("brain", brain)
	var idx bookIndex
	base := "guide/app/src/main/assets/"
	if json.Unmarshal(read(base+"replays.json"), &idx) != nil || idx.prepare() != nil {
		t.Fatal("invalid book index")
	}
	all := map[string]map[string]combinations{}
	for hero := range codes.Skills {
		rows, err := idx.parse(hero, read(base+"profiles/"+hero+".json"))
		if err != nil {
			t.Error(hero, err)
		}
		all[hero] = rows
	}
	save("book", update{"e71a8975851fee919ca0d642ab39bf1d43e6681e", idx.Snapshot, idx.ValidMatches, all})
	var m manifest
	if json.Unmarshal(read("latest.json"), &m) != nil {
		t.Fatal("invalid manifest")
	}
	b := read("guide-bundle.json.gz")
	guide, err := parseGuide(m, b)
	if err != nil {
		t.Fatal(err)
	}
	save("guide", guide)
	b[45] ^= 1
	if _, err := parseGuide(m, b); err == nil {
		t.Fatal("accepted damaged guide")
	}
}
func TestFailClosed(t *testing.T) {
	if len(codes.Skills) != 31 || len(codes.Relics) != 184 || len(codes.Affixes) != 794 {
		t.Fatal("bad dictionary")
	}
	if _, e := readLimited(bytes.NewBufferString("abcde"), 4); e == nil {
		t.Error("unbounded download")
	}
	if _, e := parseBrain("123", []byte(`{"matches":1,"heroes":{}}`)); e == nil {
		t.Error("incomplete dataset")
	}
	var b bookIndex
	if b.prepare() == nil {
		t.Error("empty mapping")
	}
	if _, e := b.parse("lina", []byte("{}")); e == nil {
		t.Error("invalid profile")
	}
}
