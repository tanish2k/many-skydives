# Many Skydives

**Two computer-use agents. One Mac. Who gets the pointer?**

We asked two Skydive sessions to play [VĀYU](https://playtime.sh/vayu) together. Both instruments reported sound at the same time. Then we gave the agents a simpler task. Each had to draw one straight line.

The lines looked right. The person watching saw the pointer jump between windows. Our test had measured the lines **after** the browser filtered the input.

[**Open the interactive report**](https://tanish2k.github.io/many-skydives/) · [Build and run](SETUP.md) · [Earlier work](research/PRIOR-ART.md) · [Measurements](research/METHODS.md) · [Source data](research/data/observations.json)

[![In the second live drag trial, 159 of 322 incoming samples missed their assigned pages. All 21 moves delivered after routing stayed on the guides.](research/share.png)](https://tanish2k.github.io/many-skydives/)

## The question

When I ask an agent to use my computer, why should I have to stop using it myself?

A shared display can show many pointers. Each participant also needs a target for typing, a selection, a position and a set of held controls. The person at the computer needs a way to take over.

This repository contains the macOS prototype, a reproducible browser control, and our negative results. **Continuous cursor isolation failed.** We have not established uninterrupted human typing alongside Skydive. [Human input can pause it.](https://help.openai.com/en/articles/20001745-using-skydive-on-mac-and-windows)

## Try it with Codex or Claude Code

Give your coding agent this prompt.

> Clone https://github.com/tanish2k/many-skydives. Read AGENTS.md and SETUP.md. Run the diagnostics, build the two core Mac apps and run the offline checks. Show me what passed before starting live Skydive sessions. Keep Accessibility helpers off and preserve my existing apps and profiles.

The [Codex skill](.agents/skills/many-skydives/SKILL.md) and [Claude Code skill](.claude/skills/many-skydives/SKILL.md) use the same steps. They are optional.

### On a Mac

Use an Apple silicon Mac with macOS 26, Xcode Command Line Tools, and Node.js 22.12 or newer with npm and headers. We tested macOS 26.1 on an M4. The first build downloads Electron. It writes the applications inside this checkout.

```sh
git clone https://github.com/tanish2k/many-skydives.git
cd many-skydives
make doctor
make build
make test
```

Open only the browser with `make browser`. The two windows start on local practice forms. For a live pair, first [set up Skydive through ChatGPT](https://help.openai.com/en/articles/20001745-using-skydive-on-mac-and-windows). Review the [operating limits](SETUP.md#before-you-start).

```sh
make start
make status
```

Use the [two typing prompts](SETUP.md#first-live-test). Stop each Skydive task with **Stop**. In Direct Browser, **⌘.** releases both sets of browser controls. It cannot stop future agent actions.

### Without Skydive or a Mac

Run `python3 research/verify.py` from the checkout with Python 3.9 or newer. This checks the numbers from the saved experiment. For a new test, run the [portable Chromium control](research/METHODS.md#reproduction). It uses two local pages, known trajectories and a deliberately wrong point on each path.

## What we measured

| Test | Observed on one Mac | Limit |
| --- | --- | --- |
| Two Skydive profiles | Typed replies overlapped on one account. | Simultaneous voice remains unverified. |
| Two forms | 12 of 12 fields matched across three completed runs. Another start produced no input. | Local forms, individual keys and Tab. |
| Two Shift holds | Overlap lasted 4.033 seconds. Each side could release first. | Specific instrument keys, separate pages. |
| VĀYU touch | Both stages held for 18.314 seconds. Chromium reported about 14 seconds of joint audio activity. | Browser readings from an earlier run. |
| Live continuous drag | 255 of 531 incoming samples were outside the assigned page across four paired strokes. Solo strokes had 0 of 21 outside. | Both paired attempts failed our isolation criterion. Counts include solo portions of the paired strokes. |
| Direct page control | All 208 planned drag points matched. The checker detected both injected errors in a fifth trial. | Synthetic headless Chromium input. No Skydive or desktop pointer. |

These results come from several builds. The current drag test flags incoming crossings even when the page path looks right. [Read the case study](research/README.md) and [check the method and limitations](research/METHODS.md).

## Why build a browser?

[macOS ordinarily directs keyboard input to one key window.](https://developer.apple.com/design/human-interface-guidelines/windows) In one trial, all 36 actions arrived through window B. Direct Browser delivered 17 to A and 19 to B. B’s toolbar kept native focus. In another run, both windows were in the background and all 36 actions arrived through A. Both forms were correct in each run.

1. The [Swift launcher](launcher/main.swift) runs the same installed, signed app with distinct local storage for the second session.
2. The [native input module](native/Input.mm) reads the source process ID on events delivered to Direct Browser. A valid first press [pairs the two sources](app/pairing.cjs) with A and B.
3. [Direct Browser](app/main.cjs) hosts two Chromium windows with separate site storage and visible tabs. It [emulates page focus](app/contact.cjs) and sends supported actions to the selected page on each side.
4. The [practice tests](app/drag-check.cjs) compare incoming samples, browser dispatch and the page response. Optional [Accessibility tools](SETUP.md#optional-accessibility-tools) position real panels and stage fixed prompts.

The browser cannot retrieve events sent only to another app. A source ID tells us which process sent a sample. It cannot reconstruct the position that process intended. Both controllers can see and operate the same desktop.

## Build on earlier work

[Engelbart’s team](https://dougengelbart.org/pubs/video/fjcc68/Englebart%27s-1968-Transcription.html) separated pointing from control in 1968. [Single Display Groupware](https://www.cs.umd.edu/~bederson/images/pubs_pdfs/p286-stewart.pdf), [ManyMouse](https://icculus.org/manymouse/), [Multi-Pointer X](https://www.x.org/Development/Documentation/MPX/) and [collaborative web browsing](https://doi.org/10.1145/2305484.2305508) explored different parts of this problem. [Our research notes](research/PRIOR-ART.md) trace those projects and compare modern computer-use agents.

**The open challenge** is to keep two different paths faithful while a person keeps working. Pause A while B turns. Release B while A continues. Reverse the roles. Give the person a way to stop either action.

[Run the one-minute demo](DEMO.md) or [share a replication](CONTRIBUTING.md). For a local test pattern, compare the requested, received and delivered paths where available. Tell us what you could not observe.

---

Independent research prototype. No affiliation with OpenAI. Bring your own eligible Skydive installation. This repository contains no Skydive binary, account data or private recordings. The profile technique is undocumented and can stop working after updates.
