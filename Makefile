SHELL := /bin/sh
BROWSER = build/Direct\ Browser.app/Contents/Info.plist
LAUNCHER = build/Skydive\ 2\ Launcher.app/Contents/Info.plist
BROWSER_FILES = $(wildcard app/*) native/Icon.swift native/Input.mm native/ShiftRoute.hpp
BUILD_FILES = scripts/lib.sh scripts/native-app.sh
.PHONY: help doctor status build start test unit verify research helpers panel typing pair browser
help:
	@printf '%s\n' \
	  'make doctor    Check local prerequisites and session status (read only)' \
	  'make build     Build the browser and launcher into build/' \
	  'make test      Run unit, native, and hidden Chromium checks' \
	  'make start     Start or reuse two live profiles and open Direct Browser' \
	  'make browser   Open only the built browser on local forms' \
	  'make status    Check running sources, windows and input state' \
	  'make helpers   Build optional Accessibility apps without enabling them' \
	  'make research  Recompute the published numbers with Python'

doctor:
	@sh scripts/doctor.sh

status:
	@node test/preflight.cjs

build: $(BROWSER) $(LAUNCHER)
	@$(MAKE) --no-print-directory verify

$(BROWSER): $(BROWSER_FILES) scripts/lib.sh scripts/browser.sh scripts/deps.sh package.json package-lock.json
	@sh scripts/browser.sh

$(LAUNCHER): $(BROWSER) $(BUILD_FILES) $(wildcard launcher/*.swift)
	@sh scripts/native-app.sh launcher

verify:
	@codesign --verify --strict --deep 'build/Direct Browser.app'
	@codesign --verify --strict --deep 'build/Skydive 2 Launcher.app'
	@echo 'Verified both core apps in build/.'

start: verify
	@node scripts/start.cjs

browser: verify
	@open "$$PWD/build/Direct Browser.app"

unit:
	@npm test

test: build
	@sh scripts/deps.sh
	@npm test
	@sh scripts/test-native.sh
	@npm run test:tabs
	@npm run test:rehearsal
	@npm run test:typing
	@npm run test:storage

helpers: panel pair typing
panel: build/Skydive\ Panel\ Mover.app/Contents/Info.plist
pair: build/Skydive\ Pair\ Test.app/Contents/Info.plist
typing: build/Skydive\ Typing\ Test.app/Contents/Info.plist

build/Skydive\ Panel\ Mover.app/Contents/Info.plist: $(BUILD_FILES) $(wildcard native/Panel*.swift) native/MoverIcon.swift
	@sh scripts/native-app.sh panel

build/Skydive\ Pair\ Test.app/Contents/Info.plist: $(BROWSER) $(BUILD_FILES) native/PairGate.swift native/PairApp.swift native/PairReturn.h
	@sh scripts/native-app.sh pair

build/Skydive\ Typing\ Test.app/Contents/Info.plist: $(BROWSER) $(BUILD_FILES) native/PairGate.swift native/PairApp.swift native/PairReturn.h
	@sh scripts/native-app.sh typing

research:
	@python3 research/verify.py
