package events

import (
	"errors"
	"strings"
	"sync"
	"testing"
)

func TestDeliveryAndOverflow(t *testing.T) {
	b := New()
	defer b.Close()
	slow, _ := b.Subscribe(1, nil)
	fast, _ := b.Subscribe(2, func(e Event) bool { return e.Scope.EnterpriseID == "a" })
	defer fast.Close()
	for i := 0; i < 2; i++ {
		if err := b.Publish("test.created", Scope{EnterpriseID: "a"}, map[string]int{"value": i}); err != nil {
			t.Fatal(err)
		}
	}
	select {
	case <-slow.Done():
	default:
		t.Fatal("slow subscriber still connected")
	}
	for _, want := range []string{`{"value":0}`, `{"value":1}`} {
		select {
		case got := <-fast.Events():
			if got.Data != want || len(got.ID) != 36 {
				t.Fatal(got)
			}
		default:
			t.Fatal("missing event")
		}
	}
	if err := b.Publish("test.created", Scope{EnterpriseID: "b"}, nil); err != nil {
		t.Fatal(err)
	}
	select {
	case <-fast.Events():
		t.Fatal("wrong scope")
	default:
	}
}
func TestValidationAndClose(t *testing.T) {
	b := New()
	s, _ := b.Subscribe(1, nil)
	for _, kind := range []string{"", "a\nb", "single"} {
		if !errors.Is(b.Publish(kind, Scope{}, nil), ErrInvalidEvent) {
			t.Fatal(kind)
		}
	}
	if !errors.Is(b.Publish("test.event", Scope{}, strings.Repeat("a", MaxPayloadBytes)), ErrInvalidEvent) {
		t.Fatal("oversized payload")
	}
	b.Close()
	b.Close()
	s.Close()
	select {
	case <-s.Done():
	default:
		t.Fatal("not closed")
	}
	if _, err := b.Subscribe(1, nil); !errors.Is(err, ErrClosed) {
		t.Fatal(err)
	}
}
func TestConcurrentPublishAndClose(t *testing.T) {
	b := New()
	var wg sync.WaitGroup
	started := make(chan struct{}, 16)
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			started <- struct{}{}
			for j := 0; j < 100; j++ {
				s, err := b.Subscribe(2, nil)
				if err != nil {
					return
				}
				_ = b.Publish("test.event", Scope{}, j)
				s.Close()
			}
		}()
	}
	for i := 0; i < 16; i++ {
		<-started
	}
	b.Close()
	wg.Wait()
}
