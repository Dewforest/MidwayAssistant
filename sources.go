package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	brainHead = "https://api.github.com/repos/madonchik123/dc-build-brain/git/ref/heads/dc-brain-data"
	brainURL  = "https://raw.githubusercontent.com/madonchik123/dc-build-brain/"
	bookHead  = "https://api.github.com/repos/FinalWeaponX/MidwayGuidebook/git/ref/heads/main"
	bookURL   = "https://raw.githubusercontent.com/FinalWeaponX/MidwayGuidebook/"
	guideURL  = "https://dota2.tydesc.com/"
)

//go:embed codes.json
var codesFile []byte

type dictionary struct {
	Relics, Affixes, Owners map[string]string
	Skills                  map[string]map[string]string
	Pools                   map[string][]string
}

var codes dictionary

func init() {
	if err := json.Unmarshal(codesFile, &codes); err != nil {
		panic(err)
	}
}

var sourceClient = &http.Client{
	Timeout:       40 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}
var malformed = errors.New("数据格式已变化，未覆盖原数据")
var unavailable = errors.New("连接失败，保留上次可用数据")

func readLimited(reader io.Reader, n int64) ([]byte, error) {
	data, err := io.ReadAll(io.LimitReader(reader, n+1))
	if err != nil {
		return nil, unavailable
	}
	if len(data) == 0 || int64(len(data)) > n {
		return nil, malformed
	}
	return data, nil
}

// The app supplies no URL arguments. All hosts and path templates are fixed.
func download(ctx context.Context, url string, limit int64) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	if err != nil {
		return nil, malformed
	}
	req.Header.Set("User-Agent", "MidwaySkillAssistant/"+appVersion)
	if strings.HasSuffix(url, ".gz") {
		req.Header.Set("Accept-Encoding", "identity")
	}
	response, err := sourceClient.Do(req)
	if err != nil {
		return nil, unavailable
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("来源返回 HTTP %d", response.StatusCode)
	}
	return readLimited(response.Body, limit)
}

func getJSON(ctx context.Context, url string, limit int64, out any) error {
	body, err := download(ctx, url, limit)
	if err != nil {
		return err
	}
	if json.Unmarshal(body, out) != nil {
		return malformed
	}
	return nil
}

type update struct {
	Version   string `json:"version"`
	Published string `json:"published,omitempty"`
	Count     int    `json:"count,omitempty"`
	Data      any    `json:"data,omitempty"`
}
type source func(context.Context, string) (update, error)

var sources = map[string]source{"brain": fetchBrain, "book": fetchBook, "guide": fetchGuide}

func checkSources(ctx context.Context, known map[string]string, emit func(string, update, error)) {
	for id, load := range sources {
		go func() {
			timeout, stop := context.WithTimeout(ctx, 135*time.Second)
			defer stop()
			patch, err := load(timeout, known[id])
			if ctx.Err() == nil {
				emit(id, patch, err)
			}
		}()
	}
}

type buildOrder struct {
	Seq []string `json:"order"`
	N   int      `json:"n"`
}
type brainRow struct {
	Games  int
	Builds []buildOrder               `json:"skill_builds"`
	Order  []struct{ Ability string } `json:"skill_order"`
	Path   []struct {
		Item  string
		Round float64
	} `json:"build_path"`
	Augments []struct {
		Augment string
		N       int
	}
	Scrolls []struct {
		Augment         string
		Offered, Bought int
	}
	Dialogs map[string][]struct {
		Option          string
		Picked, Offered int
	}
}
type tactics struct {
	Games   int                          `json:"games"`
	Orders  []map[string]any             `json:"orders"`
	Common  map[string]int               `json:"common"`
	Scrolls map[string][2]int            `json:"scrolls"`
	Dialogs map[string]map[string][2]int `json:"dialogs"`
	Timing  map[string]float64           `json:"timing"`
	Follow  []string                     `json:"follow"`
}

func fetchBrain(ctx context.Context, known string) (update, error) {
	key, err := revision(ctx, brainHead)
	if err != nil {
		return update{}, err
	}
	if key == known {
		return update{Version: key}, nil
	}
	data, err := download(ctx, brainURL+key+"/meta.json", 56<<20)
	if err != nil {
		return update{}, err
	}
	return parseBrain(key, data)
}

func parseBrain(key string, data []byte) (update, error) {
	var file struct {
		Generated string
		Matches   int
		Heroes    map[string]map[string]brainRow
	}
	if json.Unmarshal(data, &file) != nil || file.Matches <= 0 {
		return update{}, malformed
	}
	result := map[string]map[string]tactics{}
	for hero, skills := range codes.Skills {
		all := file.Heroes["npc_dota_hero_"+hero]
		result[hero] = map[string]tactics{}
		tiers := []string{"1", "2", "3", "4", "5"}
		for key, r := range all {
			// Thin high-difficulty samples cannot replace the N5 reference.
			if n, err := strconv.Atoi(key); err == nil && n >= 6 && n <= 99 && r.Games >= 30 {
				tiers = append(tiers, key)
			}
		}
		for _, diff := range tiers {
			raw := all[diff]
			row := tactics{Games: raw.Games, Common: map[string]int{}, Scrolls: map[string][2]int{}, Dialogs: map[string]map[string][2]int{}, Timing: map[string]float64{}}
			// Later points are per-position modes, not a complete observed sequence.
			for i := 10; i < len(raw.Order) && i < 30; i++ {
				row.Follow = append(row.Follow, skills[raw.Order[i].Ability])
			}
			for _, p := range raw.Path {
				if p.Round >= 1 && p.Round <= 16 {
					row.Timing[p.Item] = p.Round
				}
			}
			for _, order := range raw.Builds {
				if len(order.Seq) != 10 || order.N <= 0 {
					continue
				}
				mapped := make([]string, 10)
				for i, code := range order.Seq {
					mapped[i] = skills[code]
				}
				if slices.Contains(mapped, "") {
					continue
				}
				row.Orders = append(row.Orders, map[string]any{"seq": mapped, "n": order.N})
			}
			for _, a := range raw.Augments {
				id := codes.Affixes["item_dark_carnival_affix_"+strings.ToLower(a.Augment)]
				if id != "" {
					row.Common[id] = a.N
				}
			}
			for _, a := range raw.Scrolls {
				id := codes.Affixes["item_dark_carnival_affix_"+strings.ToLower(a.Augment)]
				if id != "" {
					row.Scrolls[id] = [2]int{a.Bought, a.Offered}
				}
			}
			for _, npc := range []string{"Zappy", "Tubby", "Tonko", "Bashy", "Splashy", "SouvenirDealer"} {
				for _, v := range raw.Dialogs[npc] {
					if row.Dialogs[npc] == nil {
						row.Dialogs[npc] = map[string][2]int{}
					}
					row.Dialogs[npc][v.Option] = [2]int{v.Picked, v.Offered}
				}
			}
			if row.Games < 1 || len(row.Orders) == 0 || len(row.Common) == 0 || len(row.Dialogs) == 0 || len(row.Scrolls) == 0 {
				if n, _ := strconv.Atoi(diff); n > 5 {
					continue
				}
				return update{}, malformed
			}
			result[hero][diff] = row
		}
	}
	return update{key, file.Generated, file.Matches, result}, nil
}

type bookIndex struct {
	Snapshot                string
	ValidMatches            int
	AugmentIDs, SouvenirIDs []string
}
type bookPair struct {
	N                   int
	Terms               map[int]struct{ N int }
	Support, Companions [][2]int
	Core                []bookGear
}

// The guide represents an equipment ID and its observed count as [string, int].
type bookGear [2]json.RawMessage

func (g bookGear) id() string {
	var id string
	if json.Unmarshal(g[0], &id) != nil {
		return ""
	}
	return id
}

type bookRoute struct {
	N         int
	Terms     []struct{ I int }
	Equipment []string
	Optional  []bookGear
}
type route struct {
	N     int      `json:"n"`
	Terms []string `json:"terms"`
	Gear  []string `json:"gear"`
}
type buildHints struct {
	Routes []route                `json:"routes"`
	Core   map[string][]string    `json:"core"`
	Stages map[string][3][]string `json:"stages"`
}
type opening struct {
	Record [2]int   `json:"record"`
	Buys   [][2]any `json:"buys"`
}
type pair struct {
	Total int            `json:"total"`
	Terms map[string]int `json:"terms"`
	Withs map[string]int `json:"withs"`
}
type combinations struct {
	Opening map[string]opening `json:"opening"`
	Pairs   map[string]pair    `json:"pairs"`
	Builds  buildHints         `json:"builds"`
}

func codeAt(ids []string, index int) string {
	if index < 0 || index >= len(ids) {
		return ""
	}
	return ids[index]
}
func (b *bookIndex) prepare() error {
	if b.ValidMatches < 1 || len(b.SouvenirIDs) < len(codes.Relics) || len(b.AugmentIDs) < len(codes.Affixes) {
		return malformed
	}
	for i, key := range b.AugmentIDs {
		b.AugmentIDs[i] = codes.Affixes[strings.ToLower(key)]
	}
	for i, key := range b.SouvenirIDs {
		b.SouvenirIDs[i] = codes.Relics[key]
	}
	return nil
}

type purchase struct {
	id string
	n  int
}

func (b *bookIndex) purchases(items map[int][2]int, relic string, limit int) []purchase {
	var ranked []purchase
	for j, y := range items {
		id := codeAt(b.AugmentIDs, j)
		if id != "" && y[1] > 0 && (codes.Owners[id] == "" || codes.Owners[id] == relic) {
			ranked = append(ranked, purchase{id, y[1]})
		}
	}
	slices.SortFunc(ranked, func(a, b purchase) int {
		if a.n > b.n {
			return -1
		}
		if a.n < b.n {
			return 1
		}
		return strings.Compare(a.id, b.id)
	})
	return ranked[:min(len(ranked), limit)]
}

func (b *bookIndex) parse(hero string, data []byte) (map[string]combinations, error) {
	var raw map[string]json.RawMessage
	var builds map[string]struct {
		Mechanisms map[int]bookPair
		Routes     []bookRoute
	}
	if json.Unmarshal(data, &raw) != nil || json.Unmarshal(raw["builds"], &builds) != nil {
		return nil, malformed
	}
	pool := codes.Pools[hero]
	result := map[string]combinations{}
	for _, diff := range []string{"1", "2", "3", "4", "5"} {
		var starters map[int]struct {
			Opening          [2]int
			Bought           map[int][2]int
			Early, Mid, Late map[int][2]int
		}
		if json.Unmarshal(raw[diff], &starters) != nil {
			return nil, malformed
		}
		row := combinations{map[string]opening{}, map[string]pair{}, buildHints{[]route{}, map[string][]string{}, map[string][3][]string{}}}
		for _, source := range builds[diff].Routes {
			plan := route{N: source.N, Gear: source.Equipment}
			for _, t := range source.Terms {
				if id := codeAt(b.AugmentIDs, t.I); id != "" {
					plan.Terms = append(plan.Terms, id)
				}
			}
			for _, item := range source.Optional {
				plan.Gear = append(plan.Gear, item.id())
			}
			if len(plan.Terms) > 0 && len(plan.Gear) > 0 && plan.N > 0 {
				row.Builds.Routes = append(row.Builds.Routes, plan)
			}
		}
		for i, x := range starters {
			r := codeAt(b.SouvenirIDs, i)
			if !slices.Contains(pool, r) {
				continue
			}
			first := opening{x.Opening, [][2]any{}}
			for _, entry := range b.purchases(x.Bought, r, 10) {
				first.Buys = append(first.Buys, [2]any{entry.id, entry.n})
			}
			row.Opening[r] = first
			if x.Opening[1] >= 30 {
				var stages [3][]string
				for k, phase := range []map[int][2]int{x.Early, x.Mid, x.Late} {
					for _, t := range b.purchases(phase, r, 4) {
						if t.n >= 5 {
							stages[k] = append(stages[k], t.id)
						}
					}
				}
				if len(stages[0])+len(stages[1])+len(stages[2]) > 0 {
					row.Builds.Stages[r] = stages
				}
			}
		}
		for i, x := range builds[diff].Mechanisms {
			r := codeAt(b.SouvenirIDs, i)
			if !slices.Contains(pool, r) {
				continue
			}
			p := pair{x.N, map[string]int{}, map[string]int{}}
			for j, v := range x.Terms {
				if id := codeAt(b.AugmentIDs, j); id != "" {
					p.Terms[id] = v.N
				}
			}
			for _, v := range x.Support {
				if id := codeAt(b.AugmentIDs, v[0]); id != "" {
					p.Terms[id] = v[1]
				}
			}
			for _, v := range x.Companions {
				if id := codeAt(b.SouvenirIDs, v[0]); slices.Contains(pool, id) {
					p.Withs[id] = v[1]
				}
			}
			row.Pairs[r] = p
			if p.Total >= 30 {
				for _, item := range x.Core {
					row.Builds.Core[r] = append(row.Builds.Core[r], item.id())
				}
			}
		}
		if len(row.Opening) < len(pool)/2 {
			return nil, malformed
		}
		result[diff] = row
	}
	return result, nil
}

var commitID = regexp.MustCompile("^[a-f0-9]{40}$")

func revision(ctx context.Context, url string) (string, error) {
	var ref struct{ Object struct{ SHA, Type string } }
	if err := getJSON(ctx, url, 8192, &ref); err != nil {
		return "", err
	}
	if ref.Object.Type != "commit" || !commitID.MatchString(ref.Object.SHA) {
		return "", malformed
	}
	return ref.Object.SHA, nil
}

func fetchBook(ctx context.Context, known string) (update, error) {
	key, err := revision(ctx, bookHead)
	if err != nil {
		return update{}, err
	}
	if key == known {
		return update{Version: known}, nil
	}
	base := bookURL + key + "/app/src/main/assets/"
	var idx bookIndex
	if err := getJSON(ctx, base+"replays.json", 1<<20, &idx); err != nil {
		return update{}, err
	}
	if err := idx.prepare(); err != nil {
		return update{}, err
	}
	// Fetch the complete roster at a single commit, independent of the current hero.
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	var lock sync.Mutex
	var wg sync.WaitGroup
	var first error
	result := map[string]map[string]combinations{}
	jobs := make(chan string, len(codes.Skills))
	for hero := range codes.Skills {
		jobs <- hero
	}
	close(jobs)
	for range 3 {
		wg.Go(func() {
			for hero := range jobs {
				if ctx.Err() != nil {
					return
				}
				data, err := download(ctx, base+"profiles/"+hero+".json", 3<<20)
				var stats map[string]combinations
				if err == nil {
					stats, err = idx.parse(hero, data)
				}
				lock.Lock()
				if err != nil && first == nil {
					first = err
					cancel()
				}
				result[hero] = stats
				lock.Unlock()
			}
		})
	}
	wg.Wait()
	if first != nil {
		return update{}, first
	}
	if len(result) != len(codes.Skills) {
		return update{}, unavailable
	}
	return update{key, idx.Snapshot, idx.ValidMatches, result}, nil
}

type manifest struct {
	SchemaVersion, Bytes                                         int
	DataRevision, ClientBuildID, PublishedAt, BundlePath, SHA256 string
}

var revisionID = regexp.MustCompile("^[a-f0-9]{24}$")

func fetchGuide(ctx context.Context, known string) (update, error) {
	var m manifest
	if err := getJSON(ctx, guideURL+"data/latest.json", 8192, &m); err != nil {
		return update{}, err
	}
	if m.SchemaVersion != 2 || !revisionID.MatchString(m.DataRevision) || m.BundlePath != "data/guide-bundle."+m.DataRevision+".json.gz" || m.Bytes <= 0 || m.Bytes > 6<<20 {
		return update{}, malformed
	}
	if m.DataRevision == known {
		return update{Version: known}, nil
	}
	data, err := download(ctx, guideURL+m.BundlePath, int64(m.Bytes))
	if err != nil {
		return update{}, err
	}
	return parseGuide(m, data)
}

type ability struct {
	Key, Name, Description string
	Levels                 int
	CD, Mana               []string
	Params                 []struct {
		Label  string
		Pct    bool
		Values []string
	}
}
type guideRelic struct {
	Name, IconKey, Description string
	Attrs                      [][]string
}
type guideAffix struct {
	Target string
	Attrs  [][]string
}
type guideNumbers struct {
	Build   string
	Heroes  map[string]map[string]ability
	Relics  map[string]guideRelic
	Affixes map[string]guideAffix
}

func parseGuide(m manifest, data []byte) (update, error) {
	digest := sha256.Sum256(data)
	stamp, err := time.Parse("20060102T150405Z", m.PublishedAt)
	if err != nil || len(data) != m.Bytes || hex.EncodeToString(digest[:]) != m.SHA256 {
		return update{}, malformed
	}
	zip, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return update{}, malformed
	}
	defer zip.Close()
	body, err := readLimited(zip, 32<<20)
	if err != nil {
		return update{}, err
	}
	var guide struct {
		SchemaVersion               int
		SourceBuildID, DataRevision string
		Heroes                      []struct {
			Slug          string
			BaseAbilities []ability
		}
		Souvenirs []struct {
			ID, Name, IconKey, Description string
			Attrs                          [][]string
		}
		WebAffixes []struct {
			Target       string
			ActivityKeys []string
			Attrs        [][]string
		}
	}
	if json.Unmarshal(body, &guide) != nil || guide.SchemaVersion != 2 || guide.DataRevision != m.DataRevision || guide.SourceBuildID != m.ClientBuildID {
		return update{}, malformed
	}
	var g guideNumbers
	g.Build = guide.SourceBuildID
	g.Heroes = map[string]map[string]ability{}
	for _, h := range guide.Heroes {
		keys := codes.Skills[h.Slug]
		if keys == nil {
			continue
		}
		skills := map[string]ability{}
		for _, a := range h.BaseAbilities {
			if keys[a.Key] == a.Name && a.Name != "" {
				skills[a.Name] = a
			}
		}
		if len(skills) != len(keys) {
			return update{}, malformed
		}
		g.Heroes[h.Slug] = skills
	}
	g.Relics = make(map[string]guideRelic)
	for _, r := range guide.Souvenirs {
		key := "item_" + strings.TrimPrefix(r.IconKey, "souvenir:")
		if key == "item_dark_carnival_relic_sappers_blade" {
			key = "item_dark_carnival_relic_whirlwind_rig"
		}
		if id := codes.Relics[key]; id != "" {
			g.Relics[id] = guideRelic{r.Name, r.IconKey, r.Description, r.Attrs}
		}
	}
	g.Affixes = make(map[string]guideAffix)
	for _, a := range guide.WebAffixes {
		if len(a.ActivityKeys) == 0 {
			continue
		}
		if id := codes.Affixes[strings.ToLower(a.ActivityKeys[0])]; id != "" {
			g.Affixes[id] = guideAffix{a.Target, a.Attrs}
		}
	}
	if len(g.Heroes) != len(codes.Skills) || len(g.Relics) != len(codes.Relics) || len(g.Affixes) != len(codes.Affixes) {
		return update{}, malformed
	}
	return update{m.DataRevision, stamp.Format(time.RFC3339), len(g.Affixes), g}, nil
}
