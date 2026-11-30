package sse

import (
	"context"
	"github.com/MrAmperage/ReportBox/backend/internal/modules/authentication"
	"github.com/MrAmperage/ReportBox/backend/internal/platform/events"
	"github.com/google/uuid"
	"sync"
)

const maxStreams = 512
const maxPerUser = 8

type Broker struct {
	bus   *events.Bus
	auth  *authentication.Service
	ctx   context.Context
	stop  context.CancelFunc
	mu    sync.Mutex
	total int
	users map[uuid.UUID]int
}

func New(bus *events.Bus, auth *authentication.Service) *Broker {
	ctx, cancel := context.WithCancel(context.Background())
	return &Broker{bus: bus, auth: auth, ctx: ctx, stop: cancel, users: map[uuid.UUID]int{}}
}
func (b *Broker) reserve(id uuid.UUID) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.ctx.Err() != nil || b.total >= maxStreams || b.users[id] >= maxPerUser {
		return false
	}
	b.total++
	b.users[id]++
	return true
}
func (b *Broker) release(id uuid.UUID) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.total--
	b.users[id]--
	if b.users[id] == 0 {
		delete(b.users, id)
	}
}
func (b *Broker) Close() { b.stop() }
