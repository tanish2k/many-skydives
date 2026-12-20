# More than one person has wanted the mouse before

[Research overview](README.md) · [How we measured it](METHODS.md)

A reader in 1968 could have asked our first question. At **1:14:45** in [Douglas Engelbart’s demonstration](https://dougengelbart.org/pubs/video/fjcc68/Englebart%27s-1968-Transcription.html), a second marker moved over the same text. The remote colleague could point. Engelbart kept the power to operate the editor. A few seconds later they discussed passing that power between them.

That small distinction matters. A second arrow gives someone a way to say *there*. Collaboration also needs a way to decide *whose action* and *on what*.

This is a selected history, reviewed on 20 December 2026. Papers describe experiments. Product pages describe their authors’ claims. We tested only the configurations in [our lab notes](METHODS.md).

## People sharing one display

| Work | What it gave each participant | What to take from it |
| --- | --- | --- |
| 1991 · Bier and Freeman, [MMM](https://doi.org/10.1145/120782.120791) and the [1992 demonstration](https://doi.org/10.1145/142750.143065) | The shared editor kept per-user state for simultaneous input. | The document can be shared while interaction state belongs to each participant. |
| 1999 · Stewart, Bederson and Druin, [Single Display Groupware](https://www.cs.umd.edu/~bederson/images/pubs_pdfs/p286-stewart.pdf) | Co-located people used multiple input devices with one shared display. | There is a name and a research community for this problem. The number of screens is separate from the number of people acting. |
| [KidPad](https://www.cs.umd.edu/~bederson/images/pubs_pdfs/p500-hourcade.pdf) | A drawing tool carried its own color and state. Two tools could combine effects. | Avoid a global current tool. One person can draw while another erases or selects. |
| 2004 · Tse and Greenberg, [SDGToolkit](https://grouplab.cpsc.ucalgary.ca/grouplab/uploads/Publications/Publications/2004-SDGToolkitVideo.CSCW.pdf) | Events identified individual mice and keyboards. Coordinates could be local to a window. | Keep source identity and local coordinates together. A source ID alone cannot guarantee a correct path. |
| 2009 · [A Mischief of Mice](https://www.microsoft.com/en-us/research/publication/a-mischief-of-mice-examining-childrens-performance-in-single-display-groupware-systems-with-1-to-32-mice/) | Groups of 1–32 children used separate cursors. Small shared targets caused more trouble than distributed tasks. | Compare agents working in separate areas with agents converging on one small target. |
| 2010 · [Multiple Mouse Text Entry](https://www.microsoft.com/en-us/research/publication/multiple-mouse-text-entry-single-display-groupware-2/) and [One Mouse Per Child](https://www.microsoft.com/en-us/research/project/one-mouse-per-child/) | Classroom projects addressed the harder problem of entering text when each student has a mouse. | Test the destination of every edit and Tab. A pointer count misses this failure. |

### The closest early browser experiment

In 2012, **Oliver Schmid, Agnes Lisowska Masson and Béat Hirsbrunner** asked how several people could use different web pages on one display. Their [EICS paper](https://doi.org/10.1145/2305484.2305508) described a forward proxy that added JavaScript to third-party pages. It addressed simultaneous pointers and multiple points of focus. The [conference program](https://eics.acm.org/2012/pgrm/papers.html) lists the work.

Direct Browser tackles a related problem at a different point. It identifies desktop processes at the app boundary and sends supported actions to separate Chromium targets. It does not give one ordinary text field two independent carets. Two people editing one object also need document-level conflict handling, as [Figma’s multiplayer design](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/) illustrates.

## The ManyMouse branch

Ryan C. Gordon released [ManyMouse](https://icculus.org/manymouse/) on 26 June 2005. The library lets a program distinguish physical devices. Its [README](https://github.com/icculus/manymouse#readme) explains that the system cursor may still combine their input. The application must handle the independent streams.

**Status matters.** The [repository](https://github.com/icculus/manymouse) was public and unarchived at review. Recent history includes a [December 2026 project guidance edit](https://github.com/icculus/manymouse/commit/ce38c33ac7198dff2aa7653f8c1fddec94c31886) and an [April 2026 policy change](https://github.com/icculus/manymouse/commit/ef6dcd797e340070b9c3967097b67fa56acd8866). The preceding [September 2023 change](https://github.com/icculus/manymouse/commit/71493cc2b78701c8c56af1a9b0c6a21c5e06f5b9) concerns X11. That history supports calling it a long-standing reference. It says little about support for a current Mac. We did not run it or include its code.

### Following all five links on Gordon’s page

| Project | Evidence found | Design lesson |
| --- | --- | --- |
| **World of Goo** | Gordon lists it. A [2010 Linux account](https://www.linux-community.de/ausgaben/linuxuser/2010/02/2d-spielespass-mit-world-of-goo/) describes an experimental setting for up to four mice. The writer did not enable it. | One shared physical model gives participants a reason to act together. No claim about current releases. |
| **ZSNES** | Its [own documentation](https://zsnes-docs.sourceforge.net/html/gui.htm) explains how two mice map to two emulated devices. | Assign each source a stable port, even if both point at the same place. |
| **Video Puppetry** | Barnes and colleagues’ [2008 paper, page 7](https://www.connellybarnes.com/work/publications/2008_puppet.pdf#page=7) describes tracking two targets with two mice as a comparison condition. | Measure each path against a known target. The final picture hides drift and delay. |
| **Nautamouse** | Gordon [credits a proof of concept](https://icculus.org/manymouse/). We could not verify a surviving demonstration. | Keep it in the record with an explicit evidence gap. |
| **Hammerfight** | Gordon credits ManyMouse. The [game listing](https://store.steampowered.com/app/41100/Hammerfight/) describes mouse-driven physics and modes for up to four players. | Continuous movement changes the result. A sequence of final clicks is a weak substitute. |

Two later examples show other ways to assign control. [Turnip Mountain](https://store.steampowered.com/app/2138410/Turnip_Mountain/) assigns a mouse to each hand. [Cache-Cache](https://cache-cache-team.itch.io/cache-cache) requires two mice and two back-to-back displays on one computer. The number of devices, participants and views can vary independently.

ManyMouse works upstream, where a device still supplies distinct motion. Our prototype sees a process ID after an action reaches the browser. It can identify who sent a sample even when that sample is already outside the assigned page. Installing a multi-mouse library cannot manufacture two physical device streams from two software controllers.

## Who should own focus?

### The window system

[Multi-Pointer X](https://www.x.org/Development/Documentation/MPX/) is the closest architectural precedent. X.Org paired virtual pointers with keyboards. A pair can have a cursor and a keyboard focus. Legacy requests still need rules for choosing the relevant pointer. [Wayland’s seat](https://wayland.freedesktop.org/docs/book/Protocol.html) groups devices with keyboard and pointer focus. Availability depends on the compositor and applications.

These designs challenge the idea that a computer must have one pointer. They also suggest an interface for software. Give each participant an input context, with a target, position, buttons and keys. Give the person control over which tasks can use it.

### The Mac application

Apple exposes [multiple mouse devices](https://developer.apple.com/documentation/gamecontroller/gcmouse) to programs. Ordinary AppKit interaction still has [one key window](https://developer.apple.com/design/human-interface-guidelines/windows). [Most key events](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/EventOverview/EventArchitecture/EventArchitecture.html) first go to that window’s first responder.

[DoubleMouse](https://franxc.com/en/doublemouse/) shows how far a desktop overlay can go. Its author describes the second cursor borrowing the regular pointer to act. Version 1.3.0 lists limits on simultaneous drags and hover. In our human-plus-Skydive trial, a note ended when the other Chrome window took focus. The trial alone cannot identify the cause. [MouseMux](https://www.mousemux.com/) offers another desktop approach on Windows. We did not test it.

Our [local AppKit monitor](https://developer.apple.com/library/archive/documentation/Cocoa/Conceptual/EventOverview/MonitoringEvents/MonitoringEvents.html) can inspect events in its own app. It uses the [event source process ID](https://developer.apple.com/documentation/coregraphics/cgeventfield/eventsourceunixprocessid) as a routing clue. The process ID does not grant permission or prove intent. Events that go elsewhere remain outside its reach.

### The browser

- [W3C Pointer Events](https://www.w3.org/TR/pointerevents3/) distinguishes active pointers. It also describes how mouse devices usually collapse into one pointer. Capture directs an existing pointer to an element. It cannot split a merged stream or assign a keyboard.
- [HTML focus](https://html.spec.whatwg.org/multipage/interaction.html#focus) distinguishes operating-system focus from the focused part of a page. The address bar can receive input while the intended field does not.
- [Chrome focus emulation](https://developer.chrome.com/docs/devtools/rendering/apply-effects/) can make a page behave as focused. It does not select a text field or redirect a physical keystroke.
- [Electron’s debugger](https://www.electronjs.org/docs/latest/api/debugger) provides a channel to a specific Chromium target. Direct Browser uses [input dispatch](https://chromedevtools.github.io/devtools-protocol/tot/Input/) for mouse, touch and keyboard actions. Each page handles its own events.
- [WebDriver actions](https://www.w3.org/TR/webdriver2/#actions) model virtual input sources. [Playwright](https://playwright.dev/docs/pages) lets code work with pages without bringing them to the front. [Chrome extensions](https://developer.chrome.com/docs/extensions/reference/api/debugger) can attach to tab targets with permission.

A custom browser makes sense **for our current Skydive adapter**. A controller that already names its tab and supplies page-local coordinates can start higher up. Ordinary Chrome could then be a viable host. Such a route would still need independent state, cancellation and a clear policy for conflicts.

## Current computer-use agents

| Work | What the source describes | What still needs a test |
| --- | --- | --- |
| OpenAI, [Codex for (almost) everything](https://openai.com/index/codex-for-almost-everything/) | Background computer use with an agent cursor and multiple agents working on a Mac. | Whether two independent continuous drags retain their trajectories in our test. This is a different product from Skydive. |
| [Skydive help](https://help.openai.com/en/articles/20001745-using-skydive-on-mac-and-windows) | Skydive can operate apps. Human typing or mouse input can pause it. Some actions can continue. | Two concurrent profiles are our local observation. The guide provides no guarantee for this configuration. |
| [TandemClick](https://tandemclick.com/guides/run-multiple-ai-agents-mac/) | The developer reports per-window input, parallel typing and separate drawing windows for tool-connected agents. | Compare raw paths, accepted events and foreground human input under the same task. We have not reproduced the claims. |
| [CursorMesh](https://github.com/jornkbz/cursormesh-mcp) | Its project describes an extension and an agent tool server with colored cursors and separate tab groups in Chrome. | A named-tab route is a useful alternative to our desktop input. Stock Skydive compatibility is unknown. |
| [ParaGUIBench](https://arxiv.org/abs/2607.22689) | A 2026 preprint studies task coordination on separate desktop instances. | Use separate desktops as a comparison. Their results cannot establish shared-desktop input fidelity. |

## The specific research claim

Existing systems already support multiple devices, collaborative documents, background agent work and page-targeted browser control. Our contribution is a measured case study of **two existing desktop controllers on a single Mac**. The same system passed a keyboard test and failed a motion test.

We propose three comparison points for others to reproduce. Assign identity before the shared desktop. Bind it again at the browser boundary. Compare both with the page’s actual response. Publish which points a system can observe. Mark the rest unknown.
