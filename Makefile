.DEFAULT_GOAL := help
.PHONY: help test smoke unlisted stamp prepush

# game checked by `make smoke`; the demo folder is unlisted on purpose (see GAMES.md)
GAME ?= jeux/demo-e56bf18937e2

help: ## List the targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-8s %s\n", $$1, $$2}'

test: ## Serve docs/ at http://localhost:8080 (Ctrl+C to stop)
	@echo "Serving docs/ at http://localhost:8080 — Ctrl+C to stop"
	cd docs && python3 -m http.server 8080

# memory ceiling of the headless browser run; raise with `make smoke SMOKE_MEM=8G`
SMOKE_MEM ?= 4G
smoke: unlisted stamp-ok ## Headless check of docs/$(GAME)/ (playwright-core + Chromium); screenshots in tools/smoke-shots/
	@if command -v systemd-run >/dev/null 2>&1; then \
	  GAME=$(GAME) systemd-run --user --scope -q -p MemoryMax=$(SMOKE_MEM) -p MemorySwapMax=0 -- node tools/smoke.mjs; \
	else GAME=$(GAME) node tools/smoke.mjs; fi

unlisted: ## Fail if a site page links to a game under docs/jeux/, or a demo lacks noindex
	@if grep -rlE 'jeux/' docs --include='*.html' --include='*.js' --include='*.xml' --include='*.txt' | grep -v '^docs/jeux/'; then \
	  echo "FAIL: the files above reference docs/jeux/ (games stay unlisted until release)"; exit 1; fi
	@for d in docs/jeux/demo-*/; do [ -d "$$d" ] || continue; \
	  grep -q 'name="robots" content="noindex' "$$d/index.html" || { echo "FAIL: $$d has no noindex"; exit 1; }; \
	  grep -q "DEMO = true" "$$d/config.js" || { echo "FAIL: $$d is not flagged DEMO"; exit 1; }; done
	@echo "unlisted OK"

stamp: ## Write the ?v= version stamps on each game's imports and assets (after any game change)
	@python3 tools/stamp.py

stamp-ok:
	@python3 tools/stamp.py --check

prepush: unlisted stamp-ok ## Run before every push: games unlisted, version stamps fresh
