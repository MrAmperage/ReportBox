package events

import "sync"

// Filter must be pure, nonblocking, and must not call back into Bus.
type Filter func(Event) bool

type Bus struct {
	mu     sync.Mutex
	closed bool
	subs   map[*Subscription]struct{}
}

func New() *Bus { return &Bus{subs: make(map[*Subscription]struct{})} }

const MaxSubscribers = 2048
const MaxBuffer = 256

type Subscription struct {
	bus    *Bus
	queue  chan Event
	done   chan struct{}
	filter Filter
}

func (s *Subscription) Events() <-chan Event { return s.queue }

// Done closes on overflow, cancellation, or bus shutdown. Do not drain Events after Done.
func (s *Subscription) Done() <-chan struct{} { return s.done }
func (s *Subscription) Close()                { s.bus.mu.Lock(); defer s.bus.mu.Unlock(); s.bus.remove(s) }

func (b *Bus) Subscribe(buffer int, filter Filter) (*Subscription, error) {
	if buffer < 1 || buffer > MaxBuffer {
		return nil, ErrCapacity
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.closed {
		return nil, ErrClosed
	}
	if len(b.subs) >= MaxSubscribers {
		return nil, ErrCapacity
	}
	s := &Subscription{bus: b, queue: make(chan Event, buffer), done: make(chan struct{}), filter: filter}
	b.subs[s] = struct{}{}
	return s, nil
}

// Publish serializes a typed payload once. No subscriber can block a publisher.
// Delivery is best effort; a full queue disconnects that subscriber rather than dropping silently.
func (b *Bus) Publish(kind string, scope Scope, payload any) error {
	e, err := newEvent(kind, scope, payload)
	if err != nil {
		return err
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.closed {
		return ErrClosed
	}
	for s := range b.subs {
		if s.filter != nil && !s.filter(e) {
			continue
		}
		select {
		case s.queue <- e:
		default:
			b.remove(s)
		}
	}
	return nil
}
func (b *Bus) remove(s *Subscription) {
	if _, ok := b.subs[s]; ok {
		delete(b.subs, s)
		close(s.done)
	}
}
func (b *Bus) Close() {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.closed = true
	for s := range b.subs {
		b.remove(s)
	}
}
