package events

import (
	"context"
	"go.uber.org/fx"
)

func provide(lc fx.Lifecycle) *Bus {
	b := New()
	lc.Append(fx.Hook{OnStop: func(context.Context) error { b.Close(); return nil }})
	return b
}

var Module = fx.Module("events", fx.Provide(provide))
