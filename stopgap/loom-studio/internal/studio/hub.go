package studio

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"sync"
	"time"

	studiov1 "github.com/teradata-labs/loom-studio/gen/studio/v1"
)

// ErrNoChecker is returned when a document must be checked and no window is
// open on the project to check it.
var ErrNoChecker = errors.New("no Studio window is open on this project, so the app cannot be checked. Open the project in Studio and send it again")

// Hub carries what happens to one project to every window watching it, and
// carries a document to a window for checking and its problems back.
type Hub struct {
	mu       sync.Mutex
	subs     map[*subscriber]struct{}
	checks   map[string]chan []*studiov1.Problem
	checkers int
	// How long a window has to answer a check.
	CheckTimeout time.Duration
}

type subscriber struct {
	events chan *studiov1.WatchResponse
	checks bool
}

// NewHub makes an empty hub.
func NewHub() *Hub {
	return &Hub{subs: map[*subscriber]struct{}{}, checks: map[string]chan []*studiov1.Problem{}, CheckTimeout: 45 * time.Second}
}

// Subscribe returns a channel of events and a function that ends the
// subscription. checks says the subscriber answers CheckRequested events.
func (h *Hub) Subscribe(checks bool) (<-chan *studiov1.WatchResponse, func()) {
	s := &subscriber{events: make(chan *studiov1.WatchResponse, 64), checks: checks}
	h.mu.Lock()
	h.subs[s] = struct{}{}
	if checks {
		h.checkers++
	}
	h.mu.Unlock()
	var once sync.Once
	return s.events, func() {
		once.Do(func() {
			h.mu.Lock()
			delete(h.subs, s)
			if s.checks {
				h.checkers--
			}
			h.mu.Unlock()
		})
	}
}

// Publish sends an event to every subscriber. A subscriber that has fallen
// 64 events behind misses this one; it reads the project again on its next event.
func (h *Hub) Publish(event *studiov1.WatchResponse) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for s := range h.subs {
		select {
		case s.events <- event:
		default:
		}
	}
}

// Check asks one watching window for the problems in a document and waits for its answer.
func (h *Hub) Check(ctx context.Context, appJSON string) ([]*studiov1.Problem, error) {
	raw := make([]byte, 8)
	if _, err := rand.Read(raw); err != nil {
		return nil, err
	}
	id := hex.EncodeToString(raw)
	answer := make(chan []*studiov1.Problem, 1)
	event := &studiov1.WatchResponse{Event: &studiov1.WatchResponse_CheckRequested{CheckRequested: &studiov1.CheckRequested{CheckId: id, AppJson: appJSON}}}

	h.mu.Lock()
	var target *subscriber
	for s := range h.subs {
		if s.checks {
			target = s
			break
		}
	}
	if target == nil {
		h.mu.Unlock()
		return nil, ErrNoChecker
	}
	h.checks[id] = answer
	h.mu.Unlock()
	defer func() {
		h.mu.Lock()
		delete(h.checks, id)
		h.mu.Unlock()
	}()

	select {
	case target.events <- event:
	default:
		return nil, errors.New("the Studio window is not keeping up, so the app was not checked. Send it again")
	}
	timer := time.NewTimer(h.CheckTimeout)
	defer timer.Stop()
	select {
	case problems := <-answer:
		return problems, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-timer.C:
		return nil, errors.New("the Studio window did not answer the check in time. Send the app again")
	}
}

// Answer delivers a window's answer to the check waiting for it.
func (h *Hub) Answer(checkID string, problems []*studiov1.Problem) error {
	h.mu.Lock()
	answer, ok := h.checks[checkID]
	h.mu.Unlock()
	if !ok {
		return errors.New("no check is waiting for that answer")
	}
	select {
	case answer <- problems:
	default:
	}
	return nil
}
