# Share a replication

Can two participants keep separate targets, key state and pointer paths while a person keeps control? We welcome negative results, especially those that explain where the input changed.

## Start small

1. Check the [published observations](research/METHODS.md) with `make research`. The [portable control](research/METHODS.md#reproduction) needs Chromium and Playwright. It works without Skydive.
2. On a Mac, build from the [setup guide](SETUP.md). Use a disposable workspace. Begin with local fixtures, no sensitive data and no optional helpers.
3. Run each side alone and then together. Exchange roles and reverse release order. Include failed starts. Read the [replication protocol](research/METHODS.md#the-next-experiment) before interpreting a result.

## What to report

[Open a public issue](https://github.com/tanish2k/many-skydives/issues/new?template=replication.md) with the following information.

- Give the commit, OS, processor family, display arrangement, controller and browser versions. Separate physical, live agent and simulated input.
- Describe the expected action on each side and when each participant started and released. Say which window had native focus and how you checked it.
- Report the requested, incoming, dispatched and observed counts separately. Mark unavailable measurements as unknown. Include any lost release, crossover or extra event. Give overlap durations and distinguish active motion from pauses.
- Explain what surprised you, what remains uncertain and how another person can reproduce the result. Prefer a minimal synthetic fixture.

Issues are public. Use A and B labels and relative times. Omit private screen recordings, chat contents, cookies, profile directories, raw logs, exact desktop paths, process IDs, keys and sign-in details. Never attach an installed app or user database. If a problem involves private information, describe only the symptom in public.

## Reviewing changes

Keep fixes and new measurements separate. An improvement to page delivery can hide earlier errors. Include a test that fails on a known bad input and check both the incoming and delivered counts.

- Run `npm test` for the deterministic routing checks and `make test` for Mac changes. Build touched optional helpers with `make helpers` without turning on Accessibility.
- Run `make research` for measurement changes. To refresh the standalone report after changing its sources, run `python3 research/report/build.py` with Pandoc installed.
- Keep the [Codex](.agents/skills/many-skydives/SKILL.md) and [Claude Code](.claude/skills/many-skydives/SKILL.md) instructions consistent. State what you ran and what you skipped.
- Leave session startup, live prompt submission and system permissions under the operator’s control. Keep generated applications and data outside the commit.
