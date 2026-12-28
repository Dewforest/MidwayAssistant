package main

import (
	"slices"
	"time"
)

type tableEvent struct {
	Type   string   `json:"type"`
	Hero   string   `json:"hero"`
	Seq    uint64   `json:"seq"`
	Pick   int      `json:"pick,omitempty"`
	Owned  []string `json:"owned,omitempty"`
	Scroll *card    `json:"scroll,omitempty"`
	*panel
}

type table struct {
	hero             string
	seq              uint64
	rects            layout
	opened           bool
	missed           int
	pick             int
	pressed          time.Time
	down             bool
	lastBag, sentBag []string
	scroll           *card
	first            *panel
}

func (s *table) cancel() {
	*s = table{seq: s.seq}
}

func (s *table) update(l layout, sh shelf, current *card, owned []string, now time.Time) []tableEvent {
	if current != nil {
		l = layout{sh.slot}
	}
	// A shop refresh can replace the scroll without closing the window.
	var cancel []tableEvent
	if s.rects != (layout{}) && l != (layout{}) && ((s.scroll == nil) != (current == nil) ||
		(current != nil && !sameScroll(s.scroll, current))) {
		if s.opened {
			cancel = append(cancel, tableEvent{Type: "cancel", Hero: s.hero, Seq: s.seq})
		}
		s.rects = layout{}
		s.pick = 0
		s.opened = false
		s.scroll = nil
		s.first = nil
	}
	if current != nil {
		s.scroll = current
	}
	// Closing the entire shop is insufficient evidence of a purchase.
	if s.scroll != nil && !sh.open {
		s.pick = 0
	}
	events := s.observe(l, owned, now)
	if s.rects == (layout{}) {
		s.scroll = nil
	}
	return append(cancel, events...)
}

func sameScroll(a, b *card) bool {
	if a.Tier != b.Tier || a.Skill != b.Skill || a.Relic != b.Relic || len(a.Text) != len(b.Text) {
		return false
	}
	diff := 0
	for i, p := range a.Text {
		if p > 130 != (b.Text[i] > 130) {
			diff++
		}
	}
	return diff*45 <= len(a.Text)
}
func (s *table) mouse(x, y int, down bool, now time.Time) {
	if s.rects == (layout{}) {
		return
	}
	if down && !s.down {
		s.pick = s.rects.slot(x, y)
		s.pressed = now
	}
	s.down = down
}
func (s *table) observe(l layout, owned []string, now time.Time) []tableEvent {
	var events []tableEvent
	if len(owned) > 0 && slices.Equal(s.lastBag, owned) && !slices.Equal(s.sentBag, owned) {
		events = append(events, tableEvent{Type: "bag", Hero: s.hero, Owned: owned})
		s.sentBag = owned
	}
	s.lastBag = owned
	if l != (layout{}) {
		s.missed = 0
		if s.rects == (layout{}) {
			s.seq++
			s.down = false
		} else if !s.opened {
			s.opened = true
			s.first = nil
			events = append(events, tableEvent{Type: "offer", Hero: s.hero, Seq: s.seq, Scroll: s.scroll})
		}
		s.rects = l
		return events
	}
	if s.rects == (layout{}) {
		return events
	}
	s.missed++
	if s.missed < 2 {
		return events
	}
	if now.Sub(s.pressed) > 1600*time.Millisecond {
		s.pick = 0
	}
	if s.opened {
		events = append(events, tableEvent{Type: "close", Hero: s.hero, Seq: s.seq, Pick: s.pick})
	} else if s.first != nil && s.pick > 0 {
		// A real press between the first two samples can close a panel before
		// the recommendation opens. Use its captured contents without a late tip.
		events = append([]tableEvent{{Type: "receipt", Hero: s.hero, Seq: s.seq, Pick: s.pick, panel: s.first}}, events...)
	}
	s.first = nil
	s.rects = layout{}
	s.opened = false
	s.pick = 0
	return events
}
