# Methods and limits

[Overview](README.md) · [History](PRIOR-ART.md) · [Live extract](data/observations.json) · [Headless control](data/control.json)

## Research question

Can two desktop agents keep separate actions on one Mac while another window holds keyboard focus? Can they each maintain a continuous trajectory?

We treated these as different outcomes. We also separated what the operator saw, what the browser received and what a page accepted.

| Observation point | Available in the live runs | What it can establish |
| --- | --- | --- |
| Agent intent | Instructions and some command outcomes. No complete sequence of requested points. | We know the requested task. We cannot compute exact live path error relative to intent. |
| Screen | Operator observations and a separate rehearsal recording. | Visible jumps and interface failures. The screen cannot identify the sender reliably. |
| Native browser input | Browser-local events with a recognized source process. | Which process sent the sample, the associated native window and whether a drag sample fit its assigned page. |
| Browser dispatch | Actions after routing, filtering or combining samples. | Which page the browser instructed. A valid button state can survive missing movement. |
| Page and instrument | Field changes, key and touch state, guide checks and browser audio flags. | What the target actually reported. Audio flags do not establish what a listener heard. |

## How the prototype changed

**15–16 December 2026, local dates.** One Apple M4 Mac mini, macOS 26.1, one macOS user, one ChatGPT sign-in. No VM. We did not change the signed Skydive application or its lock files.

1. **A person and Skydive in Chrome.** The operator used a Magic Trackpad and DoubleMouse. The two pointers could click. One note stopped when the other window became active. The VĀYU code we inspected released its gesture on window blur, cancellation or lost capture. That is a plausible explanation for a stopped note. The original run lacked a complete event trace.
2. **Two controllers.** A renamed app copy exited even when launched first. Opening the managed app twice kept two processes alive. They used the same database. The operator reported serialized replies and a voice interruption when the other process submitted text. The lock did not explain the result.
3. **Two local profiles.** The launcher gave the second process its own data directory using a process-specific `CFFIXED_USER_HOME`. The two profiles held different databases and local reservation records. Typed output overlapped. The environment setting is undocumented for this product. A reservation is not a measure of voice connectivity.
4. **One test pad, then two pages.** The intermediate Duet Pads prototype kept a separate press and release for each process. Its two local instruments overlapped for 19.26 seconds of holds. Direct Browser later loaded the public instruments directly. The old pad is unnecessary for that path.
5. **A useful failure.** In Direct Browser 1.3, both stages held contacts for 16.558 seconds. A accepted only one move and eventually timed out. Of A’s 86 incoming movement events, 84 landed over B. Preserving the press concealed a frozen trajectory.
6. **A live performance.** In 1.4, the displayed counters reported 18.314 seconds with both stages held and 14.014 seconds with both sound flags active. Another integration of the same event transitions yields 14.104 seconds. We report about 14 seconds. The separate rehearsal movie had no audio track.

**19–20 December.** A physical click sometimes made the next Shift work. On one trial an action intended for A affected B. That gave us a reason to instrument the routing. We lack direct evidence for the cause of each early failure.

- The 1.6 build kept the selected pages logically focused. It routed supported key edges by source and protected a held key from a stray release.
- The 1.7 build added form typing. Later builds added visible tabs, separate persistent site storage and saved pairs of URLs. Persistent storage tests used synthetic cookies. Website sign-ins can expire.
- During the recorded travel rehearsal both agents researched parts of a trip. Figma stalled on sign-in and the tab limit. A shared whiteboard acquired stray marks. We did not complete a purchase or validate simultaneous Figma editing.
- In 1.10, the operator disputed a positive drag result. The original score checked the delivered page paths. We compared them with the upstream counters and corrected the conclusion.

The panel mover uses macOS Accessibility to reposition the two real composers. Hover flicker and a lost position were observed. The fixed-prompt test helpers address each process separately. A successful Accessibility action did not always submit a request. These tools do not control browser focus.

## Live measurements

### Form typing · Direct Browser 1.7

Each session used a different practice form. A needed 16 edits plus Tab. B needed 18 edits plus Tab. Each had two exact-match fields. An incomplete attempt that produced no browser events sits outside the three completed runs.

| Mac state during keys | Profile on A / B | Receiver for 36 actions | Redirected | Edits on A / B | Fields | Edit-span overlap |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Both in background | 1 / 2 | A | 19 | 16 / 18 | 4 of 4 | 7.607 s |
| A toolbar | 2 / 1 | A | 19 | 16 / 18 | 4 of 4 | 4.833 s |
| B toolbar | 1 / 2 | B | 17 | 16 / 18 | 4 of 4 | 7.938 s |

The receiver is the native window associated with the arriving event. It can differ from the key window and the destination. No browser window gained focus during the measured input in these completed runs.

The editing interval runs from a page’s first edit through its last edit. Its intersection with the other page’s interval includes pauses. In run two, nine edits arrived between 7,417 and 7,636 ms. Two carried the same millisecond timestamp. This is evidence of interleaving at the receiver’s time resolution. It does not measure human typing alongside the agents.

### VĀYU Shift · Direct Browser 1.6

Both sessions tapped and released a scene. B’s toolbar held native focus. A and B each received the appropriate Shift action despite both arriving through B. A held for 6.018 seconds and B for 4.033 seconds. Both gauges individually reached 100%. Those peak values lack simultaneous timestamps.

In the first overlap, B released first and A continued for 125 ms. In another overlap lasting 1.178 seconds, A released first and B continued for 367 ms. Both are in the same eight-hold trace. The first pair appears only once in the extract. Timestamp and duration clocks differ by up to one millisecond.

### Straight-line test · Direct Browser 1.10

Two live sessions each attempted three vertical strokes in local pads. A began 9.914 seconds before B. A1 and B3 ran entirely alone. Six buttons released normally.

| Full strokes | Shared hold | Outside / incoming | Delivered on guide | Browser focus gains during overlap |
| --- | ---: | ---: | ---: | ---: |
| A1 alone | — | 0 / 7 | 7 / 7 | — |
| A2 + B1 | 4.220 s | 96 / 209 | 20 / 21 | 0 |
| A3 + B2 | 6.785 s | 159 / 322 | 21 / 21 | 0 |
| B3 alone | — | 0 / 14 | 9 / 9 | — |

A focus gain occurred in B during A1. We cannot claim zero focus changes for the whole run.

**Incoming** counts left-drag samples associated with a recognized sender while its test stroke was live. **Outside** includes a miss on the assigned viewport or invalid local coordinates. It need not mean that the other page received input. We have per-stroke counts, not the path coordinates.

**Delivered** counts moves that the page reported after browser processing. Between the start and end targets, the guide allowed 32 CSS pixels on either side of the center line. All 58 dispatched moves across the six strokes matched page observations. One went off guide. We cannot match each of the 531 paired incoming samples to a particular delivered move.

**What failed.** The intended task stayed within each page. Both paired attempts registered outside samples, and the operator saw a pointer travel between windows. That fails our continuous isolation criterion. The available records cannot assign blame to Skydive, macOS, event translation or the browser geometry. They also cannot tell how often these failures occur across machines.

## A control anyone can run

The [control program](control.cjs) sends known positions to two pages in the same offline, headless Chromium context. It uses Playwright’s [page mouse](https://playwright.dev/docs/api/class-mouse) and [keyboard](https://playwright.dev/docs/api/class-keyboard). Each local page captures a pointer and records buttons, movement, Shift and release.

The test covers both press orders crossed with both release orders. It pauses A and B at different times. Both paths include a deliberate sharp turn. The survivor continues for four moves after the first release. A separate typing phase checks four fields and the Tab keys.

| Trial | Expected | Observed here |
| --- | --- | --- |
| Four normal orders | 24 moves on the first page to release, 28 on the other, per run | All 208 positions arrived in order. Four independent releases succeeded. All 16 fields matched. |
| One deliberate error trial | Swap one coordinate on each path. Preserve counts and releases. | Both deviations detected. Both releases remained correct. |

This is a **synthetic control**. We supplied the targets and trajectories ourselves. The program never uses a Mac cursor, an actual Skydive session or a visible window. It tests page delivery with known intent. It cannot locate the fault in the live stack. We did not run a controlled head-to-head comparison against ordinary, pointer-driven Chrome.

### Reproduction

The [recorded result](data/control.json) used Node 22.23.1, Playwright 1.62.1 and a locally available Chromium headless shell 145.0.7632.6. Newer Playwright installations can use a different Chromium revision. Record the actual versions. The test needs no login or Accessibility access.

1. Put `control.cjs` in an empty test directory.
2. Install [Playwright and Chromium](https://playwright.dev/docs/browsers) there if needed. These setup steps download software.
3. Run the control in that directory.

```sh
npm install --no-save --ignore-scripts playwright
npx playwright install chromium
node control.cjs
```

To reuse an existing, trusted Chromium executable, set `PW_CHROMIUM_PATH` to its path before the last command. The test prints JSON. It exits with an error if an unexpected point, loss of capture, wrong release or typing mismatch occurs.

### What the public extract contains

The live records come from the local practice-form logs, instrument summaries and six stroke counters. The export retains relative edit times, counts, assignments by number and target letters. The Shift rows contain the observed key edges. The drag data has summaries only. It contains no live trajectories. The control program generates its paths algebraically.

The [checker](verify.py) recalculates overlapping intervals, action totals, redirects and outside counts. It verifies the control summary separately. Each overlap is the lesser end time minus the greater start time, floored at zero. Calculations use whole milliseconds before display rounding. The checker cannot reconstruct missing attempts or validate the original physical screen.

## The next experiment

**Primary end point.** Can each target keep a faithful continuous path while the other participant moves, pauses and releases? Report each system separately.

| Comparison | Why it matters |
| --- | --- |
| One controller, one target, then swap sides | Establish each source’s baseline. |
| Two ordinary Chrome windows on the shared Mac | Establish a matched desktop baseline with the same tasks. |
| Two controllers through Direct Browser | Separate recent browser changes from the original recordings. |
| Two explicit browser targets | Establish the result when the system knows each path before dispatch. |
| A person plus one agent | Test interruptions, human typing and the ability to take over. |
| Two independent desktops, if available | Change the scope of the input system. Report account and application differences. |

**Procedure for a new build**

1. Use disposable local pages. Record versions, display scale, window bounds and active page targets. Keep the pages visible.
2. Alternate the starting side and the first release. Repeat each order. Publish the number of trials, retries and failures.
3. Assign different curves, a deliberate sharp turn and a pause to each side. Include crossed paths on a shared canvas as a harder condition.
4. If available, record planned positions at the source. Record arrival before correction, browser dispatch and page observations using a common clock.
5. Measure motion only within the joint hold and again across whole strokes. Publish both. Do not infer one from the other.
6. Compare the paths after mapping each viewport to the same coordinate system. Publish missing, extra and reordered moves, maximum gap and error by source.
7. Require zero wrong-target edits, unrequested releases and stuck buttons. Check that the survivor keeps moving after each release.
8. Set acceptable timing and spatial errors before testing. Base them on the solo baseline and target size. Report coalescing and corrections explicitly.
9. Test a foreground human editing a disposable field while the agent edits another. Record pauses and focus changes. Then deliberately stop the agent.
10. Stop on any unintended action. Preserve human override. Never suppress a takeover signal to improve a score.

**Report separate results** for session availability, keyboard routing, gesture state, motion fidelity, human interruption and shared-document conflicts. Mark missing source trajectories as unknown. Publish aggregate counters and generated test paths only. Exclude account data, typed text, browser profiles and raw desktop recordings.
