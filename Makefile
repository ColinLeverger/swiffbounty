.DEFAULT_GOAL := help
.PHONY: help test smoke

help: ## List the targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-8s %s\n", $$1, $$2}'

test: ## Serve docs/ at http://localhost:8080 (Ctrl+C to stop)
	@echo "Serving docs/ at http://localhost:8080 — Ctrl+C to stop"
	cd docs && python3 -m http.server 8080

# memory ceiling of the headless browser run; raise with `make smoke SMOKE_MEM=8G`
SMOKE_MEM ?= 4G
smoke: ## Headless check of the game in docs/jeu/ (playwright-core + Chromium); screenshots in tools/smoke-shots/
	@if command -v systemd-run >/dev/null 2>&1; then \
	  systemd-run --user --scope -q -p MemoryMax=$(SMOKE_MEM) -p MemorySwapMax=0 -- node tools/smoke.mjs; \
	else node tools/smoke.mjs; fi
