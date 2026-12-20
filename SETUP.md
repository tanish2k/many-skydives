# Many Skydives on macOS

[Overview](README.md) · [Evidence](research/METHODS.md) · [Contributing](CONTRIBUTING.md)

## Before you start

Use a disposable workspace. Keep sensitive apps closed. The two controllers operate under your macOS account and can see the same screen. The colored labels show a browser assignment. They do not sandbox either agent or create new Mac pointers.

- You need your own supported [ChatGPT and Skydive setup](https://help.openai.com/en/articles/20001745-using-skydive-on-mac-and-windows) for a live run. Open the first session normally and finish any first-run setup. Use typed requests.
- This prototype uses an undocumented per-process storage setting. The two sessions share a sign-in, usage limits and desktop. Stop if the product requests authentication, blocks concurrent sessions or changes behavior.
- The live mechanism was observed with Skydive 26.1213.1002518 on macOS 26.1. The release checks also recognized the managed 26.1217.1002610 build. Other machines and versions need independent tests.
- Keep control of both sessions. Use **Stop** in each Skydive panel to stop its task. Use **Pointers → Stop both** or **⌘.** in Direct Browser to release local buttons and keys. The browser can receive new input afterward.
- Human input can pause Skydive. We have no reliable continuous two-pointer result. Avoid purchases, sensitive forms and actions that cannot be undone.

## Build from source

Use Xcode Command Line Tools, Node.js 22.12+ with npm and Node headers, and a standard macOS user. We tested the M4 build with Node 22.23.1, npm 10.9.8 and Electron 45.7.0. The research checker needs Python 3.9+.

```sh
git clone https://github.com/tanish2k/many-skydives.git
cd many-skydives
make doctor
make build
make test
make research
```

- `make doctor` checks prerequisites and available profile metadata. It does not start any controller.
- `make build` uses the npm lockfile. It downloads Electron, compiles the native input module and Swift launcher, then signs both local apps ad hoc. Review [the build scripts](scripts/) first. No admin access or automatic installation is needed.
- `make test` runs Node tests, Swift and Objective-C++ checks, and hidden Electron windows. It uses temporary site storage and synthetic input. The first build needs network access. Renderer tests supply local fixtures.
- `make research` checks the reduced historical dataset. It does not watch a live run.
- `make browser` opens just Direct Browser. You can inspect the interface without a Skydive account.

## Live startup

1. Finish setup in ChatGPT. Make sure the ordinary **Control computer** field is available. Leave any existing drafts alone.
2. Run `make start`. This command can launch the original if it is missing. It starts the second profile only when needed.
3. Wait for two identified profiles. The launcher exits after its check. The two Skydive processes stay open.
4. Direct Browser opens two visible windows. A fresh browser starts with blue **A** and orange **B** practice forms. An existing app keeps its tabs.
5. Run `make status`. Check the process IDs, page readiness and any coverage warnings. Close no apps to fix a transient startup report.

The launcher uses the managed app at `~/.codex/skydive/Skydive.app`. It verifies the expected bundle, signing identity and profile paths. For the second process only, it sets `CFFIXED_USER_HOME` to `~/Library/Application Support/Skydive 2 Profile`. It does not copy a database, modify the app or remove a lock.

**Pairing.** Either Skydive panel can be first. Its first valid browser press assigns its side and binds the other process to the remaining side. Keep the panels clear of the pages. Use **Pointers → Pair again on the first press** to reset. **Swap A and B sources** exchanges the senders. The tabs and site data stay with their browser letters.

## First live test

Choose **File → Open typing test in both windows** if the forms are missing or previously edited. Keep both visible. The sample pages are local and have no submission action. Give each panel one prompt. Send them close together. Avoid typing in or clicking the browser yourself during measurement.

**Panel A**

> Use only Direct Browser A, the blue Flight search practice page. No window switching, shortcuts, clipboard or paste. Click Destination. Type Cebu, wait 3 seconds, then type a space followed by 27. Press Tab once. Type Blue, wait 3 seconds, then type a space followed by Bay! Use individual keyboard keys. Stop without submitting.

**Panel B**

> Use only Direct Browser B, the orange Dive enquiry practice page. No window switching, shortcuts, clipboard or paste. Click Dive site. Type Coral, wait 3 seconds, then type a space followed by 84. Press Tab once. Type Dawn, wait 3 seconds, then type a space followed by Reef? Use individual keyboard keys. Stop without submitting.

Wait for both agents to stop. Leave the forms open and run the following commands.

```sh
make status
node test/typing-report.cjs
```

A should show `Cebu 27` and `Blue Bay!`. B should show `Coral 84` and `Dawn Reef?`. Check all four fields, one Tab per page, two different senders, interleaved page edits and the overlap. Overlap includes pauses. A correct final string alone does not establish concurrency.

## Browser controls

| Action | How |
| --- | --- |
| Show or hide the full toolbar | **View → Demo Mode** or **⌘⇧D**. The colored label and tabs remain visible. |
| Open a site | Press **⌘T**, then enter an HTTPS address in the new tab. **⌘L** opens the browser location field. Browser chrome can use ordinary Mac focus. |
| Let an agent type on a site | Use **Tab → Typing on this page**. Have the assigned agent click the intended field. Use individual keys. |
| Keep typing enabled while navigating | The **Tab** menu offers an option per window. Use only on trusted pages. Turn it off after the test. |
| Save a pair of tabs | Choose **Tab → Save current pair**. Recall the open tabs with **⌘⌥1**, **⌘⌥2** or **⌘⌥3**. These shortcuts last only while those tabs exist. |
| Reopen a missing side | Choose **File → Open both windows**, then check the pairing. |
| Stop input | Use **Pointers → Stop A**, **Stop B** or **Stop both**. Stop the corresponding Skydive tasks too. |

The app uses Chromium through Electron. Each side has separate persistent storage for website cookies and local storage. Session-only cookies and open tabs can disappear on quit. A site can expire a login. The browser restricts downloads, device access, permission requests and non-HTTPS navigation. A sign-in or popup can fail. Website typing is opt-in. Clipboard paste is outside the independent typing path.

## Reproduce the motion failure

Choose **File → Open drag test in both windows**. Use a fresh test. Ask each agent to press the center of its own Start dot, drag straight down to Finish over five seconds in small steps and release. Run each alone, then together.

Check `make status` before another attempt. The counters describe the latest stroke per side. A new stroke can clear an earlier result. Compare **drags in**, **outside**, **wide**, **sent**, **seen**, **extra** and **overlap**. The guide permits 32 CSS pixels to either side between the endpoints. Incoming width uses the press position as its reference.

In this release, an outside sample, wide excursion or missing input disqualifies a matching line. A guide match still cannot prove faithful motion. We lack a complete record of Skydive’s intended coordinates. Report hold state, incoming samples and page delivery separately.

## Optional VĀYU test

1. Select **File → Open VĀYU** in each window. This visits the public [instrument](https://playtime.sh/vayu). Set each to Play and start with a low listening volume.
2. Leave **Pointers → Independent VĀYU keys** enabled. Let each Skydive tap and release its matching scene to activate it.
3. Ask each to tap its own scene, wait one second, hold Shift alone for six seconds and release. Avoid activating the other window.
4. Run `node test/shift-report.cjs` to check key holds and releases. Use `make status` to compare the audio indicators.

A breath peak, an overlapping key hold and a browser sound flag measure different things. VĀYU is a separate site. This project does not bundle its source or assets.

## Optional Accessibility tools

Run `make helpers`, or build just one with `make panel`, `make typing` or `make pair`. Open the required helper from `build/`. Keep the applications together. The test tools check that the running Direct Browser is their sibling.

| Helper | Scope |
| --- | --- |
| **Skydive Panel Mover** | Move the real panels using the display map or colored tabs. Hover can still cause a flash. Restore returns to the captured starting positions. |
| **Skydive Typing Test** | Check the local forms and two verified empty Skydive fields. Stage the exact two typing prompts above. |
| **Skydive Pair Test** | Stage two fixed VĀYU drag requests after both scenes are ready. Its displays and checks are specific to that exercise. |

[Accessibility grants broad control on macOS.](https://support.apple.com/guide/mac-help/allow-accessibility-apps-to-access-your-mac-mh43185/mac) These limits come from the helper code. The browser router does not need an Accessibility grant of its own. Skydive has its own setup requirements.

If you use a test helper, inspect its source and the displayed prompts. Choose **Check**, then **Stage drafts**. Inspect both drafts. Only **Send A and B** requests submission. Confirm actual browser input afterward. A successful accessibility action does not guarantee submission. A rebuild can require a new grant. Revoke optional access in **System Settings → Privacy & Security → Accessibility** when finished.

## Troubleshooting

| Symptom | Next check |
| --- | --- |
| No managed app or signature mismatch | Open Skydive from ChatGPT. If the app has changed, record its version. Keep the verification check in place. |
| Two processes, same profile or unknown process | Let startup finish. Check `make status`. Save work before manually quitting an unwanted duplicate. Never delete the lock or a live database. |
| Two panels, no typing | Check that a real field exists in each panel. A stale draft or a hidden panel can prevent submission. Read the status before retrying. |
| Both profiles recognized, browser missing | Start the build from this checkout. A browser from another folder can hold the single-instance lock. Save work and quit that copy normally before switching. |
| The wrong side acts | Stop both tasks and release inputs. Reset pairing. Verify the first press and keep both pages unobstructed. |
| The browser is ready but Shift goes elsewhere | Check the scene tap, pairing, and instrument keys option. The router can process only events delivered to Direct Browser. |
| Chromium prints `SharedImageManager` or `Invalid mailbox` during a hidden tab test | On the test Mac these messages appeared while the browser checks passed. Check the exit status and each assertion. Save a reproducible failure even if other checks passed. |
| No Node headers | Use a Node installation that includes development headers. Set `NODE_INCLUDE_DIR` to the directory containing `node_api.h` if necessary. |
| App cannot be replaced | Quit that local build normally. Keep drafts and tabs safe. Rebuild in a fresh clone if the bundle has an unexpected identity. |

## Data and removal

- Direct Browser creates `~/Library/Application Support/Many Skydives`. It contains separate Chromium website stores, `latest.json` and session diagnostics. These can include process IDs, event types, counters, timings and instrument states. Keep the directory private.
- Chromium retains normal site data. The experiment’s diagnostic logs omit website addresses, field contents and coordinate paths. The Skydive sessions and sites you visit can use the network.
- Stop the live tasks. Quit both Skydive processes and Direct Browser normally. Quit any helpers. Revoke optional grants you no longer want.
- Remove the checkout to remove its local builds. There is no login item. Keep the browser and second-profile data if you want their history. Deleting either directory discards local state. Never delete or merge a running profile.
