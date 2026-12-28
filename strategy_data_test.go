package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"testing"
)

// The release includes strategy.json. A maintainer can regenerate it from the
// same two pinned upstream snapshots used in TestSourceFiles.
// MIDWAY_SNAPSHOTS=.. MIDWAY_STRATEGY=1 go test -count=1 -run TestStrategySnapshot .
func TestStrategySnapshot(t *testing.T) {
	root := os.Getenv("MIDWAY_SNAPSHOTS")
	if root == "" {
		t.Skip("optional source snapshots")
	}
	read := func(file string) []byte {
		t.Helper()
		b, err := os.ReadFile(filepath.Join(root, file))
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	base := "guide/app/src/main/assets/"
	var index bookIndex
	if json.Unmarshal(read(base+"replays.json"), &index) != nil || index.prepare() != nil {
		t.Fatal("bad replay index")
	}
	var atlas struct {
		Gear    map[string]struct{ Name string }
		Aliases map[string]string
	}
	if err := json.Unmarshal(read(base+"atlas.json"), &atlas); err != nil {
		t.Fatal(err)
	}
	gear := map[string]string{}
	for id, v := range atlas.Gear {
		gear[id] = v.Name
	}
	var game struct {
		Heroes map[string]struct {
			Name string
			Pool []string
		}
		Relics map[string]struct{ Early string }
	}
	raw, err := os.ReadFile("data.json")
	if err != nil || json.Unmarshal(raw, &game) != nil {
		t.Fatal("invalid game dictionary")
	}
	names := map[string]string{}
	early := map[string][]string{}
	for hero, h := range game.Heroes {
		names[hero] = h.Name
		for _, r := range h.Pool {
			if name := game.Relics[r].Early; name != "" {
				early[hero] = append(early[hero], name)
			}
		}
	}
	brain, err := parseBrain("snapshot", read("meta.json"))
	if err != nil {
		t.Fatal(err)
	}
	high := brain.Data.(map[string]map[string]tactics)
	rows := map[string]map[string]any{}
	allBook := map[string]map[string]combinations{}
	builds := map[string]map[string]buildHints{}
	stages, plans, exact := 0, 0, 0
	for hero := range codes.Skills {
		rows[hero] = map[string]any{}
		for k, stats := range high[hero] {
			n, _ := strconv.Atoi(k)
			if n <= 5 {
				rows[hero][k] = map[string]any{"timing": stats.Timing, "follow": stats.Follow}
				continue
			}
			if stats.Games < 30 || len(stats.Orders) == 0 {
				t.Fatalf("bad difficulty %s %s", hero, k)
			}
			exact++
			rows[hero][k] = stats
		}
		profile, err := index.parse(hero, read(base+"profiles/"+hero+".json"))
		if err != nil {
			t.Fatal(hero, err)
		}
		allBook[hero] = profile
		builds[hero] = map[string]buildHints{}
		for k, row := range profile {
			if len(row.Builds.Routes) == 0 {
				t.Fatalf("no routes for %s %s", hero, k)
			}
			builds[hero][k] = row.Builds
			plans += len(row.Builds.Routes)
			stages += len(row.Builds.Stages)
		}
	}
	if exact < 31 || stages < 155 {
		t.Fatal("missing per-tier samples")
	}
	encode := func(v any) []byte {
		b, err := json.Marshal(v)
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	b := encode(map[string]any{"high": rows, "builds": builds, "gear": gear, "aliases": atlas.Aliases, "names": names, "early": early})
	t.Logf("%d high-difficulty samples, %d skill routes, %d staged openings, %d bytes bundled, %d bytes brain and %d bytes book updates", exact, plans, stages, len(b), len(encode(high)), len(encode(allBook)))
	if os.Getenv("MIDWAY_STRATEGY") == "1" {
		if err := os.WriteFile("strategy.json", b, 0644); err != nil {
			t.Fatal(err)
		}
	}
}

func TestStageRanks(t *testing.T) {
	index := bookIndex{AugmentIDs: []string{"hs-165", "hs-167", "sa-121", "hs-178"}}
	items := map[int][2]int{0: {10, 20}, 1: {12, 20}, 2: {70, 75}, 3: {12, 18}, 4: {22, 44}}
	r := index.purchases(items, "se-76", 2)
	if len(r) != 2 || r[0].id != "sa-121" || r[1].id != "hs-165" {
		t.Fatal(r)
	}
	r = index.purchases(items, "se-1", 3)
	if len(r) != 3 || r[0].id != "hs-165" || r[1].id != "hs-167" || r[2].id != "hs-178" {
		t.Fatal(r)
	}
}
