package main

import (
	"context"
	"fmt"
	"os"
	"os/signal"
	"syscall"

	"github.com/MrAmperage/ReportBox/backend/internal/app"
	"github.com/MrAmperage/ReportBox/backend/internal/cli"
)

func main() {
	if len(os.Args) == 1 {
		app.New().Run()
		return
	}
	if os.Args[1] != "admin" {
		fmt.Fprintln(os.Stderr, "Неизвестная команда. Используйте reportbox admin help.")
		os.Exit(2)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	code := cli.RunAdmin(ctx, os.Args[2:], os.Stdin, os.Stdout)
	stop()
	os.Exit(code)
}
