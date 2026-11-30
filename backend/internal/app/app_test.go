package app

import (
	"go.uber.org/fx"
	"testing"
)

func TestDependencyGraph(t *testing.T) {
	if err := fx.ValidateApp(options()...); err != nil {
		t.Fatal(err)
	}
}
