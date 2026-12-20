import AppKit
import ApplicationServices

// This is an application AX attribute, not a global macOS preference. Access
// only after explicit opt-in. Never turn it on if it was off or unsupported.
// Restore the initial state inside the same synchronous positioning call.
enum Transition {
    static let key = "AXEnhancedUserInterface"
    static var enabled = false
    static var restoreNeeded = [pid_t: SkyPanel]()
    static func mode(_ p: SkyPanel) -> String {
        guard p.live, let on = SkyAX.read(p.app, key) as? Bool else { return "unavailable" }
        if !on { return "already off" }
        return SkyAX.canSet(p.app, key) ? "available" : "read only"
    }
    static func restore(_ p: SkyPanel) {
        let pid = p.source.pid
        guard restoreNeeded[pid] != nil else { return }
        if !p.source.valid {
            restoreNeeded[pid] = nil
            return
        }
        guard SkyAX.own(p.app, pid) else { return }
        for _ in 0..<2 {
            if SkyAX.read(p.app, key) as? Bool == true {
                restoreNeeded[pid] = nil
                return
            }
            let result = AXUIElementSetAttributeValue(p.app, key as CFString, kCFBooleanTrue)
            if result == .success, SkyAX.read(p.app, key) as? Bool == true {
                restoreNeeded[pid] = nil
                return
            }
        }
        enabled = false
    }
    static func perform(_ p: SkyPanel, quick: Bool, _ block: () -> [String]) -> [String] {
        guard quick, restoreNeeded.isEmpty, mode(p) == "available" else { return block() }
        let pid = p.source.pid
        guard SkyAX.own(p.app, pid), p.source.valid else { return ["new session"] }
        restoreNeeded[pid] = p
        defer { restore(p) }
        let changed = AXUIElementSetAttributeValue(p.app, key as CFString, kCFBooleanFalse)
        guard changed == .success, SkyAX.read(p.app, key) as? Bool == false else { return block() }
        return block()
    }
}

final class LandingView: NSView {
    var side = 0
    override var isOpaque: Bool { false }
    override func draw(_ dirtyRect: NSRect) {
        let base = MoverTheme.ink(side)
        let box = bounds.insetBy(dx: 2, dy: 2)
        let path = NSBezierPath(roundedRect: box, xRadius: box.height / 2, yRadius: box.height / 2)
        base.withAlphaComponent(0.82).setFill()
        path.fill()
        NSColor.white.withAlphaComponent(0.95).setStroke()
        path.lineWidth = 1.75
        path.stroke()
        let label: NSString = side == 0 ? "A     Release to place" : "B     Release to place"
        let style: [NSAttributedString.Key: Any] = [
            .font: NSFont.systemFont(ofSize: 13, weight: .semibold), .foregroundColor: NSColor.white,
        ]
        let sz = label.size(withAttributes: style)
        label.draw(at: CGPoint(x: box.midX - sz.width / 2, y: box.midY - sz.height / 2), withAttributes: style)
    }
}
final class LandingPreview: NSPanel {
    let label = LandingView()
    init() {
        super.init(
            contentRect: CGRect(x: 0, y: 0, width: 240, height: 44),
            styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        isReleasedWhenClosed = false
        hidesOnDeactivate = false
        backgroundColor = .clear
        isOpaque = false
        hasShadow = true
        ignoresMouseEvents = true
        animationBehavior = .none
        level = NSWindow.Level(rawValue: NSWindow.Level.popUpMenu.rawValue - 1)
        collectionBehavior = [.canJoinAllSpaces, .ignoresCycle, .fullScreenAuxiliary, .stationary]
        contentView = label
    }
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    func show(_ p: SkyPanel, at position: CGPoint) {
        let f = CGRect(origin: position, size: p.launcher.original.size)
        let r = CGRect(x: f.midX - 120, y: f.midY - 22, width: 240, height: 44)
        label.side = p.source.side
        label.needsDisplay = true
        setFrameOrigin(PanelLayout.flip(r, desktopTop: MoverTheme.top).origin)
        if !isVisible { orderFrontRegardless() }
    }
}

extension PanelMover {
    func checkRestore() {
        guard !Transition.restoreNeeded.isEmpty else { return }
        for p in Array(Transition.restoreNeeded.values) { Transition.restore(p) }
        quick.state = .off
        Transition.enabled = false
        if !Transition.restoreNeeded.isEmpty {
            say(
                "Skydive's previous Enhanced UI value could not be verified. Quick return is off. Use Refresh to retry.",
                bad: true)
        }
    }
    @objc func compare() {
        guard !testing, !dragging, !panels.isEmpty else { return }
        var queue = [SkyPanel]()
        do {
            for i in panels.keys.sorted() { queue.append(try fresh(i)) }
        } catch {
            say(error.localizedDescription, bad: true)
            return
        }
        epoch += 1
        testing = true
        priorPin = pinned
        tested = Dictionary(uniqueKeysWithValues: queue.map { ($0.source.side, $0) })
        for grip in grips { grip.orderOut(nil) }
        allowed(true)
        say("Measuring when the real fields reach their new positions. All panels will return.")
        measure(queue, lines: [], ok: true)
    }

    // Compare identical reversible translations. The result is the first AX
    // read at the target, not a display frame time or a promise of no flicker.
    private func measure(_ queue: [SkyPanel], lines: [String], ok: Bool) {
        guard let p = queue.first else {
            let restored = tested.values.allSatisfy { $0.mismatches($0.launcher.original.origin).isEmpty }
            panels = tested
            tested.removeAll()
            pinned = priorPin
            testing = false
            allowed(AXIsProcessTrusted())
            tick()
            say(
                (lines + [restored ? "Positions restored." : "Check the restored positions."]).joined(
                    separator: "\n"), bad: !restored || !ok)
            checkRestore()
            return
        }
        let origin = p.launcher.original
        let screen = PanelLayout.screen(for: CGPoint(x: origin.midX, y: origin.midY), in: MoverTheme.areas)
        let target = PanelLayout.sample(p.source.side, from: origin, within: screen)
        let mode = Transition.mode(p)
        let allowFast = Transition.enabled && mode == "available"
        func sample(fast: Bool, completion: @escaping (Int?, Bool) -> Void) {
            let t0 = ProcessInfo.processInfo.systemUptime
            let errors = p.move(to: target, quick: fast)
            var first: Int?
            func poll() {
                let now = ProcessInfo.processInfo.systemUptime
                let match = p.mismatches(target).isEmpty
                if first == nil, match {
                    first = Int(((ProcessInfo.processInfo.systemUptime - t0) * 1000).rounded())
                }
                if now - t0 < 0.62 {
                    DispatchQueue.main.asyncAfter(deadline: .now() + (first == nil ? 0.008 : 0.08)) { poll() }
                } else {
                    _ = p.move(to: origin.origin, quick: fast)
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.47) {
                        let back = p.mismatches(origin.origin).isEmpty
                        if !back { _ = p.move(to: origin.origin, quick: false) }
                        completion(first, match && back && errors.isEmpty)
                    }
                }
            }
            poll()
        }
        func fmt(_ ms: Int?) -> String { ms.map { "\($0) ms" } ?? "not seen" }
        sample(fast: false) { baseline, stable in
            let normal = "\(p.source.letter)  Standard \(fmt(baseline))"
            func next(_ detail: String, _ passed: Bool) {
                self.measure(
                    Array(queue.dropFirst()), lines: lines + [normal + "   ·   " + detail],
                    ok: ok && stable && passed)
            }
            if allowFast && stable && Transition.restoreNeeded.isEmpty {
                sample(fast: true) { quick, passed in
                    next(
                        "Quick \(fmt(quick))   ·   "
                            + (Transition.mode(p) == mode ? "UI restored" : "check UI"), passed)
                }
            } else {
                next("Enhanced UI \(mode)", stable)
            }
        }
    }
}
