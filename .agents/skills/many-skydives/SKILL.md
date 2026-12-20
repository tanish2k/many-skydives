---
name: many-skydives
description: Build, verify, start or diagnose the Many Skydives research prototype with two Skydive profiles and Direct Browser on macOS. Use for local setup, pairing, input tests, or understanding the recorded focus and pointer results.
---

# Many Skydives

Work from this repository's root. Read `AGENTS.md` and `SETUP.md`. Select the steps that match the request.

- **Review only.** Run `make research`. Read `research/METHODS.md` for live and synthetic evidence.
- **Build.** Run `make doctor`, then `make build`. The build uses Xcode Command Line Tools and Node.js. It downloads the locked Electron dependency. Do not install system software without authorization.
- **Check.** Run `make test`. It uses hidden renderers, local fixtures and simulated senders. Keep the real desktop untouched.
- **Live startup.** When requested, run `make start` once. Check `make status`. Confirm two distinct profiles and both Direct Browser windows. Do not issue a second launch while a profile is starting.
- **Typing.** Use only the local practice prompts in `SETUP.md`. Let the operator send them. Read `node test/typing-report.cjs` after the two forms finish.
- **Recovery.** Use the status message and the troubleshooting table. Never clear an existing draft, terminate a session or alter a permission to make a check pass.

Report the installed version, tests run, observed behavior and unresolved issues. The browser routes events it receives. A shared desktop can still interfere with continuous motion or pause an agent. A working form does not prove arbitrary concurrent input.
