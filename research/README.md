# Who gets the pointer?

**One Mac, two computer-use agents, and a duet that passed the wrong test.**

We asked two AI agents to play a wind instrument together. Both instruments reported sound at the same time. Then we asked each to draw a straight line.

One pair of lines looked perfect. The person watching saw the pointer jump between windows. Both observations were right. Our browser had discarded or combined much of the movement before the drawing pages saw it.

This is the evidence behind [Many Skydives](../README.md). You can [build Direct Browser](../SETUP.md) on a Mac or check the measurements on any computer with Python.

[Explore the measurements](https://tanish2k.github.io/many-skydives/) · [Read the history](PRIOR-ART.md) · [Check the methods](METHODS.md) · [Inspect the data](data/observations.json)

For a short walkthrough, see the [one-minute demo](../DEMO.md) and the [share graphic](share.png).

## What we want to change

A person asks an agent to fill a practice form. The person keeps typing in another window. A second agent joins in. Who gets the next letter? Who owns the drag? Who can stop it?

We think each participant should keep a target, a position, a text selection and a set of held controls. The person at the computer should always be able to interrupt. One moving arrow cannot communicate all those decisions.

[Researchers have studied shared displays for decades](PRIOR-ART.md). Software agents bring a new practical constraint. Two independent programs can both believe that the same desktop is waiting for their next action.

## What worked on our Mac

We ran two instances of the installed Skydive app under one macOS user and one sign-in. We used separate local profiles and no virtual machine. The agents received separate instructions. They did not share a planner.

| Experiment | Observed result | What we can claim |
| --- | --- | --- |
| Session startup | Both panels replied during the same interval. | Two typed sessions ran together on this setup. |
| Two practice forms | 12 of 12 fields matched in three completed runs. One other attempt produced no browser input. | We could route ordinary keys and Tab to two pages without recorded browser focus gains. |
| Two [VĀYU](https://playtime.sh/vayu) instruments | Both Shift holds arrived through B. Their overlap lasted 4.033 seconds. Both breath gauges reached 100% during their respective holds. | Each page could own a key and release it separately. |
| Earlier touch performance | Both stages held touches for 18.314 seconds. Chromium reported about 14 seconds of concurrent audio activity. | Both pages signaled sound. We did not measure the speakers. |
| Continuous drag | 255 of 531 incoming samples fell outside their assigned pages across four paired strokes. The two solo strokes had 0 of 21 outside. | **Continuous pointer isolation failed in both paired attempts.** |

These were separate runs on different builds. Each drag count covers a complete stroke, including any solo portion. Samples are unevenly spaced and correlated. The 48% figure is a property of this trace. It gives no general probability of a wrong click.

## Why we built a browser

[macOS gives ordinary keyboard focus to one key window](https://developer.apple.com/design/human-interface-guidelines/windows). A browser address field and the web page can also compete for input. An extra display, another login cookie or a second painted arrow does not tell the system where to send a key.

In our strongest typing example, **all 36 actions arrived through B**. Direct Browser sent 17 to A and 19 to B. B’s toolbar kept native focus. Both forms ended correctly.

| Part | Job |
| --- | --- |
| **Swift launcher** | Starts the same signed Skydive with separate local state for the second process. The launcher checks which profiles are open. |
| **Native input module** | Recognizes the source process on events that reach Direct Browser. A first valid press pairs each source with a window. |
| **Direct Browser** | Runs two visible Chromium windows. Each has tabs, a separate store for site data, page focus emulation and its own held controls. |
| **Accessibility helpers** | Place the real Skydive panels and address their input fields for fixed tests. These optional tools have broad Mac permissions. |
| **Test pages** | Compare the arrival of input with the changes each page actually reports. |

The app leaves the Mac key window in place during routed page input. It cannot retrieve a keystroke sent exclusively to another app. It cannot recover the intended path from coordinates that already crossed the screen.

[Playwright](https://playwright.dev/docs/pages) and [browser protocol tools](https://developer.chrome.com/docs/extensions/reference/api/debugger) offer another route when an agent can address a page directly. We wanted to study what happens with two existing desktop controllers.

**We tested that distinction.** In a separate [headless Chromium control](control.cjs), we sent two known paths directly to two pages. All 208 expected drag points matched across four trials. We then swapped one point on each path. The checker caught both errors even though both pages released correctly. This control bypassed desktop input entirely.

## What remains open

- **A person and an agent typing at once.** We tested two agents. [Skydive can pause during human input](https://help.openai.com/en/articles/20001745-using-skydive-on-mac-and-windows). A human working without interruption remains a separate experiment.
- **Two continuous, faithful paths.** We saw the crossing at the browser boundary. We cannot determine where it began. We did not record the controllers’ intended coordinates.
- **Two users editing the same object.** Two windows can still overwrite one field. A shared document needs its own collaboration rules.
- **Other machines, builds, apps and simultaneous voice.** We have no portability or support guarantee. The launch technique depends on undocumented behavior. Both controllers can see the shared desktop.

## Recheck the numbers

Open [the interactive report](https://tanish2k.github.io/many-skydives/) or open [index.html](index.html) from your checkout. It uses embedded data and requires no account. With Python 3.9 or later, run the following command in this directory.

```sh
python3 verify.py
```

The checker recomputes the reported overlaps and totals from a [reduced dataset](data/observations.json). It does not start an app, contact a server, or recreate the live session.

To run the separate browser control, follow the [reproduction steps](METHODS.md#reproduction). To rebuild the report and share card from the Markdown and JSON, run `python3 report/build.py` with Pandoc installed. The PNG is a 1200 × 630 capture of `share.html`.

## The challenge

Draw two different paths at the same time. Pause A while B turns. Release B while A continues. Repeat with the roles reversed. Let a person stop either action.

**Publish what each controller requested, what arrived, and what each page did.** A screen recording alone cannot distinguish routing from reconstruction. The [replication protocol](METHODS.md#the-next-experiment) describes the comparisons we want.

Independent research prototype. No affiliation with OpenAI. Skydive and VĀYU remain separate products. The repository contains no Skydive binary, credentials or session recordings.
