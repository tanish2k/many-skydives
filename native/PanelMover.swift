import AppKit
import ApplicationServices

@main
final class PanelMover: NSObject, NSApplicationDelegate {
    let window = NSWindow(
        contentRect: CGRect(x: 0, y: 0, width: 490, height: 632),
        styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
    let access = NSTextField(labelWithString: "")
    let lines = [NSTextField(labelWithString: ""), NSTextField(labelWithString: "")]
    let detail = [NSTextField(labelWithString: ""), NSTextField(labelWithString: "")]
    let status = NSTextField(wrappingLabelWithString: "")
    let allow = NSButton(), refreshButton = NSButton(), probeButton = NSButton(), restoreButton = NSButton(),
        splitButton = NSButton(), focusButton = NSButton()
    let selector = NSSegmentedControl(labels: ["A", "B"], trackingMode: .selectOne, target: nil, action: nil)
    let display = DisplayMap()
    let handles = NSButton(checkboxWithTitle: "Show drag handles", target: nil, action: nil)
    let hold = NSButton(checkboxWithTitle: "Keep in place", target: nil, action: nil)
    let save = NSButton(checkboxWithTitle: "Remember positions", target: nil, action: nil)
    var grips = [GripWindow]()
    var panels = [Int: SkyPanel]()
    var origins = [Int: SkyPanel]()
    var pinned = [Int: CGPoint]()
    var attempts = [Int: CorrectionLimit]()
    var retry = [Int: DispatchWorkItem]()
    var delays = [Int: Int]()
    var pendingSave = Set<Int>()
    var correcting = Set<Int>()
    var corrected = [Int: Int]()
    var revision = [Int: Int]()
    var watchers = [Int: GeometryObserver]()
    var timer: Timer?
    var dragSource: SkyPanel?
    var dragging = false
    var testing = false
    var checkingRecovery = false
    var epoch = 0
    var tested: [Int: SkyPanel] = [:]
    var priorPin: [Int: CGPoint] = [:]
    var handlesOnly = false
    let onDrop = NSButton(checkboxWithTitle: "Move on release", target: nil, action: nil)
    let quick = NSButton(checkboxWithTitle: "Quick return", target: nil, action: nil)
    let compareButton = NSButton()
    let preview = LandingPreview()
    var tag = "placement.v1."
    static func main() {
        let a = NSApplication.shared
        let controller = PanelMover()
        a.setActivationPolicy(.regular)
        a.delegate = controller
        withExtendedLifetime(controller) { a.run() }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) {
        timer?.invalidate()
        for job in retry.values { job.cancel() }
        retry.removeAll()
        watchers.removeAll()
        if testing { for (_, p) in tested { _ = p.move(to: p.launcher.original.origin) } }
        checkRestore()
    }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showMap()
        return true
    }
    @objc func showMap() {
        handlesOnly = false
        window.deminiaturize(nil)
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }
    @objc func justHandles() {
        guard !testing, !dragging else { return }
        handles.state = .on
        tick()
        guard grips.contains(where: { $0.isVisible }) else {
            say("Open a Skydive control first.")
            return
        }
        handlesOnly = true
        window.orderOut(nil)
    }
    func applicationDidChangeScreenParameters(_ notification: Notification) {
        guard !panels.isEmpty else { return }
        for (i, target) in pinned {
            if !MoverTheme.areas.contains(where: { $0.contains(target) }) { pinned.removeValue(forKey: i) }
        }
        display.needsDisplay = true
        tick()
    }
    func applicationDidFinishLaunching(_ notification: Notification) {
        let menuBar = NSMenu()
        let root = NSMenuItem()
        let menu = NSMenu()
        menu.addItem(
            withTitle: "Quit Skydive Panel Mover", action: #selector(NSApplication.terminate(_:)),
            keyEquivalent: "q")
        root.submenu = menu
        menuBar.addItem(root)
        let entry = NSMenuItem()
        let view = NSMenu(title: "View")
        entry.submenu = view
        menuBar.addItem(entry)
        view.addItem(withTitle: "Show Placement Map", action: #selector(showMap), keyEquivalent: "0").target =
            self
        view.addItem(withTitle: "Show Handles Only", action: #selector(justHandles), keyEquivalent: "1")
            .target = self
        view.addItem(.separator())
        view.addItem(withTitle: "Check Position Recovery", action: #selector(checkRecovery), keyEquivalent: "")
            .target = self
        NSApp.mainMenu = menuBar
        window.title = "Skydive Panel Mover   1.3"
        window.isReleasedWhenClosed = false
        let v = window.contentView!
        func add(_ sub: NSView, _ x: CGFloat, _ top: CGFloat, _ w: CGFloat, _ h: CGFloat) {
            sub.frame = CGRect(x: x, y: 632 - top - h, width: w, height: h)
            v.addSubview(sub)
        }
        func label(_ text: String, _ y: CGFloat, _ size: CGFloat, _ bold: Bool = false) {
            let item = NSTextField(labelWithString: text)
            item.font = NSFont.systemFont(ofSize: size, weight: bold ? .semibold : .regular)
            item.textColor = bold ? .labelColor : .secondaryLabelColor
            add(item, 22, y, 446, size + 7)
        }
        func btn(_ item: NSButton, _ text: String, _ action: Selector, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat)
        {
            item.title = text
            item.bezelStyle = .rounded
            item.target = self
            item.action = action
            add(item, x, y, w, 32)
        }
        label("Place your Skydive panels", 16, 23, true)
        label("Drag the colored handles. Click inside a Skydive field to type.", 49, 13)
        access.font = NSFont.systemFont(ofSize: 13, weight: .medium)
        add(access, 22, 86, 187, 21)
        btn(allow, "Request access…", #selector(requestAccess), 205, 79, 163)
        btn(refreshButton, "Refresh", #selector(refresh), 369, 79, 106)
        for i in 0...1 {
            let y = CGFloat(123 + i * 49)
            lines[i].font = NSFont.systemFont(ofSize: 14, weight: .semibold)
            lines[i].textColor = NSColor(name: nil) { a in
                if a.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua {
                    return i == 0 ? .systemCyan : .systemOrange
                }
                return MoverTheme.ink(i)
            }
            detail[i].font = NSFont.monospacedSystemFont(ofSize: 11, weight: .regular)
            detail[i].textColor = .secondaryLabelColor
            add(lines[i], 22, y, 447, 21)
            add(detail[i], 22, y + 22, 447, 18)
        }
        selector.selectedSegment = 0
        selector.target = self
        selector.action = #selector(selectSide)
        add(selector, 19, 229, 99, 28)
        let msg = NSTextField(labelWithString: "Choose a panel, then click a spot or drag its marker.")
        msg.font = .systemFont(ofSize: 12)
        msg.textColor = .secondaryLabelColor
        add(msg, 128, 235, 342, 21)
        display.owner = self
        display.toolTip =
            "Select A or B. Click anywhere inside a display to place its panel, or drag the matching marker."
        add(display, 22, 267, 446, 135)
        handles.state = .on
        hold.state = .on
        save.state = UserDefaults.standard.bool(forKey: tag + "save") ? .on : .off
        for (i, pair) in [(handles, CGFloat(18)), (hold, CGFloat(181)), (save, CGFloat(311))].enumerated() {
            pair.0.font = NSFont.systemFont(ofSize: 12)
            pair.0.target = self
            pair.0.action = #selector(options(_:))
            add(pair.0, pair.1, 414, [159, 128, 163][i], 24)
        }
        quick.state = .off
        onDrop.state = UserDefaults.standard.object(forKey: tag + "atDrop") as? Bool == false ? .off : .on
        for b in [onDrop, quick] {
            b.target = self
            b.action = #selector(options(_:))
            b.font = NSFont.systemFont(ofSize: 12)
        }
        onDrop.toolTip = "Preview the drop position and move the real control only when you release."
        quick.toolTip =
            "Temporarily turn off Enhanced UI on the selected Skydive process for each move and restore it immediately."
        add(onDrop, 18, 449, 160, 24)
        add(quick, 181, 449, 128, 24)
        btn(compareButton, "Compare moves", #selector(compare), 310, 445, 165)
        compareButton.toolTip =
            "Measure the time for each field to follow. Quick return only runs when you enable it and the app supports it."
        btn(probeButton, "Test move", #selector(testMove), 15, 487, 109)
        btn(splitButton, "Separate", #selector(separate), 125, 487, 107)
        btn(focusButton, "Focus field", #selector(focusSelected), 233, 487, 118)
        btn(restoreButton, "Restore", #selector(restore), 352, 487, 123)
        probeButton.toolTip = "Move the controls a short distance, check the input area, and put them back."
        restoreButton.toolTip = "Return both controls to their positions when you started the mover."
        status.font = NSFont.systemFont(ofSize: 13)
        status.isSelectable = true
        add(status, 22, 530, 446, 66)
        label("⌘1 shows handles only. Click the Dock icon or press ⌘0 for the map.", 601, 11)
        grips = [GripWindow(0, self), GripWindow(1, self)]
        if let area = NSScreen.screens.first?.visibleFrame {
            let y = area.midY + window.frame.height * 0.5
            window.setFrameTopLeftPoint(CGPoint(x: area.minX + 22, y: min(area.maxY - 8, y)))
        } else {
            window.center()
        }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        refresh()
        timer = Timer.scheduledTimer(withTimeInterval: 0.55, repeats: true) { [weak self] _ in self?.tick() }
    }
    func say(_ s: String, bad: Bool = false) {
        status.stringValue = s
        status.textColor = bad ? .systemRed : .labelColor
    }
    func allowed(_ ok: Bool) {
        access.stringValue = ok ? "Accessibility enabled" : "Accessibility is off"
        access.textColor = ok ? .systemGreen : .secondaryLabelColor
        allow.isEnabled = !ok && !testing
        refreshButton.isEnabled = !testing
        let can = ok && !panels.isEmpty && !testing
        for b in [
            splitButton, probeButton, focusButton, restoreButton, handles, save, hold, quick, onDrop,
            compareButton,
        ] {
            b.isEnabled = can
        }
        selector.isEnabled = can
        for i in 0...1 { selector.setEnabled(panels[i] != nil, forSegment: i) }
        if panels[selector.selectedSegment] == nil, let only = panels.keys.sorted().first {
            selector.selectedSegment = only
        }
        window.standardWindowButton(.closeButton)?.isEnabled = !testing
    }
    @objc func requestAccess() {
        if AXIsProcessTrusted() {
            refresh()
            return
        }
        let prompt = kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String
        _ = AXIsProcessTrustedWithOptions([prompt: true] as CFDictionary)
        say(
            "Allow Skydive Panel Mover in System Settings, then click Refresh. No panels move until you choose a position."
        )
    }
    @objc func selectSide() { display.needsDisplay = true }
    @objc func focusSelected() { focus(selector.selectedSegment) }
    @objc func options(_ sender: NSButton) {
        if sender === onDrop { UserDefaults.standard.set(sender.state == .on, forKey: tag + "atDrop") }
        if sender === quick {
            Transition.enabled = quick.state == .on
            let states = panels.keys.sorted().compactMap { panels[$0] }.map {
                "\($0.source.letter)  \(Transition.mode($0))"
            }
            say(
                Transition.enabled
                    ? "Quick return requests a temporary change to Enhanced UI during moves only. "
                        + states.joined(separator: "  ·  ") : "Quick return is off.")
        }
        if (sender === hold || sender === save) && sender.state == .on {
            for (i, p) in panels {
                if let r = p.realFrame {
                    pinned[i] = r.origin
                    persist(i)
                }
            }
        }
        if sender === save {
            UserDefaults.standard.set(save.state == .on, forKey: tag + "save")
            for i in 0...1 { persist(i) }
        }
        if sender === hold {
            for job in retry.values { job.cancel() }
            retry.removeAll()
            pendingSave.removeAll()
            attempts.removeAll()
            say(
                hold.state == .on
                    ? "Current positions pinned. Drag a tab to change its target."
                    : "Automatic corrections are off.")
        }
        tick()
    }
    func persist(_ i: Int) {
        let key = tag + String(i)
        if save.state == .on, let p = pinned[i] {
            UserDefaults.standard.set([Double(p.x), Double(p.y)], forKey: key)
        } else {
            UserDefaults.standard.removeObject(forKey: key)
        }
    }
    @objc func refresh() {
        guard !dragging, !testing else { return }
        checkRestore()
        epoch += 1
        panels.removeAll()
        watchers.removeAll()
        for job in retry.values { job.cancel() }
        retry.removeAll()
        attempts.removeAll()
        display.positions = [:]
        for i in 0...1 {
            grips[i].orderOut(nil)
            lines[i].stringValue = i == 0 ? "A    Original" : "B    Skydive 2"
            detail[i].stringValue = "Waiting for launcher"
        }
        let trust = AXIsProcessTrusted()
        allowed(trust)
        do {
            let sources = try SkySource.find()
            for s in sources {
                lines[s.side].stringValue =
                    "\(s.letter)    \(s.side==0 ? "Original":"Skydive 2")    ·    PID \(s.pid)"
                detail[s.side].stringValue = "Verified profile"
            }
            guard trust else {
                if handlesOnly { showMap() }
                say(
                    "Request Accessibility to check the real controls. This app cannot send prompts or activate the microphone."
                )
                return
            }
            var errors = [String]()
            for s in sources {
                do {
                    let p = try SkyPanel.find(s)
                    let i = s.side
                    if origins[i]?.source.pid != s.pid {
                        origins[i] = p
                        pinned.removeValue(forKey: i)
                        if save.state == .on,
                            let xy = UserDefaults.standard.array(forKey: tag + String(i)) as? [Double],
                            xy.count == 2
                        {
                            let pt = CGPoint(x: xy[0], y: xy[1])
                            if MoverTheme.areas.contains(where: { $0.contains(pt) }) { pinned[i] = pt }
                        }
                    }
                    panels[i] = p
                } catch { errors.append(error.localizedDescription) }
            }
            allowed(true)
            tick()
            if !errors.isEmpty {
                say(errors.joined(separator: " "), bad: true)
            } else if !panels.values.contains(where: { $0.canMove }) {
                say("Skydive reports no movable panel positions. Use Test move to confirm.", bad: true)
            } else {
                say(
                    "Ready. Test move checks that each real text field follows its panel and then restores both positions."
                )
            }
        } catch { say(error.localizedDescription, bad: true) }
    }
}
