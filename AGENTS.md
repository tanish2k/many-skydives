# Working on Many Skydives

This checkout contains an independent research prototype. The browser, launcher and local tests are separate from the user's installed Skydive app.

## Build and verify

1. Read [README.md](README.md) and [SETUP.md](SETUP.md). Use a normal macOS user account.
2. Run `make doctor`. Report a missing prerequisite. Skydive access is optional for all offline checks.
3. Run `make build` to compile the browser and launcher into `build/`. The first build downloads Electron.
4. Run `make test` and `make research`. Report any failed or skipped tests. Distinguish simulated input from real controllers.
5. For a live run the user requested, run `make start` once. Use `make status` before retrying anything. Existing tabs may contain work.
6. Start on disposable local practice forms. [SETUP.md](SETUP.md) includes the two exact typing prompts and the stop procedure.

## Operating boundaries

- Never install or bundle ChatGPT or Skydive. Do not copy credentials, change account state, or touch app locks and database contents.
- Never kill a process or remove a profile to get around a startup error. Do not disable system protections. Report the reason.
- Separate local sessions share a desktop and account. Use session keys and profile IDs only for routing. Keep typed text, cookies, profile contents and raw logs out of commits.
- Building the optional helpers does not authorize their use. Leave Accessibility settings and prompt submission to the operator unless separately authorized.
- Do not send real form submissions or book trips for a test. Do not use live prompts in automated checks.
- Keep warnings about interrupted human input and continuous pointer crossover. Compare pre-filter samples with delivered page moves.
- Keep input routing deterministic. Use source, viewport, tab and event state. Never infer an intended target with a language model.
- Keep both copies of the project skill identical. Run `npm test` after changes to input routing or startup.
