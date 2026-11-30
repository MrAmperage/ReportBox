#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
(cd backend && go mod tidy && go test ./...)
(cd frontend && npm install && npm run build)
