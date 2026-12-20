import AppKit
import ApplicationServices

// Subscribe only to changes to the two verified controls' window geometry.
// Never subscribe to key presses, selections, message content or system-wide events.
final class GeometryObserver {
    private var registration: AXObserver?
    private var queued = false
    private var delivered = false
    private weak var owner: PanelMover?
    private let elements: [AXUIElement]
    private let side: Int
    private let pid: pid_t

    init(_ panel: SkyPanel, owner: PanelMover) {
        self.owner = owner
        self.side = panel.source.side
        self.pid = panel.source.pid
        self.elements = panel.parts.map { $0.element }
        var handler: AXObserver?
        let result = AXObserverCreate(
            pid,
            { _, element, name, ref in
                guard let ref = ref else { return }
                let g = Unmanaged<GeometryObserver>.fromOpaque(ref).takeUnretainedValue()
                g.schedule(element, name as String)
            }, &handler)
        guard result == .success, let handler = handler else { return }
        self.registration = handler
        let context = Unmanaged.passUnretained(self).toOpaque()
        for e in elements {
            for name in [
                kAXMovedNotification, kAXResizedNotification, kAXWindowMovedNotification,
                kAXWindowResizedNotification,
            ] {
                if AXObserverAddNotification(handler, e, name as CFString, context) == .success {
                    delivered = true
                }
            }
        }
        if delivered {
            CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(handler), .commonModes)
        }
    }
    func matches(_ panel: SkyPanel) -> Bool {
        pid == panel.source.pid && elements.count == panel.parts.count
            && zip(elements, panel.parts).allSatisfy { CFEqual($0, $1.element) }
    }
    var active: Bool { delivered }
    private func schedule(_ element: AXUIElement, _ name: String) {
        guard let owner = owner, !owner.testing, !owner.dragging,
            owner.watchers[side] === self, !owner.correcting.contains(side)
        else { return }
        // Correct a native move immediately. Don't wait for two frame reads,
        // the shape of the text field, or a refresh of the map first.
        if name == kAXMovedNotification || name == kAXWindowMovedNotification,
            let p = owner.panels[side], p.source.pid == pid, p.source.valid,
            CFEqual(element, p.launcher.element), owner.hold.state == .on,
            let target = owner.pinned[side], let current = SkyAX.point(element),
            !PanelLayout.near(current, target, 3)
        {
            owner.correct(p, to: target)
        }
        guard !queued else { return }
        queued = true
        // The backdrop and instruction area are separate windows. Coalesce
        // both notifications and leave the AX server before reading them back.
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let owner = self.owner else { return }
            self.queued = false
            guard owner.watchers[self.side] === self, owner.panels[self.side]?.source.pid == self.pid else {
                return
            }
            owner.tick(only: self.side)
        }
    }
    deinit {
        if let h = registration, delivered {
            CFRunLoopRemoveSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(h), .commonModes)
        }
    }
}

extension PanelMover {
    // Induce one small, reversible displacement per panel, then prime the
    // limiter in memory. This exercises the real throttled path without
    // moving the user's window back and forth dozens of times.
    @objc func checkRecovery() {
        guard !dragging, !testing, !panels.isEmpty else { return }
        guard hold.state == .on else {
            say("Enable Keep in place before checking recovery.")
            return
        }
        var before = [Int: SkyPanel]()
        do { for i in panels.keys { before[i] = try fresh(i) } } catch {
            say(error.localizedDescription, bad: true)
            return
        }
        epoch += 1
        for job in retry.values { job.cancel() }
        retry.removeAll()
        let wasCorrected = corrected
        let wasDelayed = delays
        testing = true
        tested = before
        priorPin = pinned
        allowed(true)
        var targets = [Int: CGPoint]()
        for (i, p) in before {
            grips[i].orderOut(nil)
            let r = p.launcher.original
            let area = PanelLayout.screen(for: CGPoint(x: r.midX, y: r.midY), in: MoverTheme.areas)
            let offset = PanelLayout.sample(i, from: r, within: area)
            pinned[i] = r.origin
            targets[i] = offset
            _ = p.move(to: offset)
        }
        say("Testing one brief retry delay for each field. Keep both controls idle for a moment.")
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.44) {
            var moved = [Int: Bool]()
            for (i, p) in before {
                moved[i] = p.mismatches(targets[i]!).isEmpty
                self.panels[i] = p
                var limiter = CorrectionLimit()
                let t = ProcessInfo.processInfo.systemUptime
                for _ in 0..<3 { _ = limiter.allow(at: t) }
                self.attempts[i] = limiter
            }
            self.checkingRecovery = true
            self.tick()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.85) {
                self.checkingRecovery = false
                var reports = [String]()
                var passed = true
                for i in before.keys.sorted() {
                    let p = before[i]!
                    let origin = p.launcher.original.origin
                    self.retry.removeValue(forKey: i)?.cancel()
                    let waited = self.delays[i, default: 0] > (wasDelayed[i] ?? 0)
                    let atTarget = p.mismatches(origin).isEmpty
                    let restored = atTarget && self.pinned[i] == origin
                    let ok = moved[i] == true && waited && restored
                    if !ok { passed = false }
                    if !atTarget { _ = p.move(to: origin) }
                    let result =
                        ok
                        ? "recovered after delay" : (atTarget ? "back, retry not confirmed" : "check placement")
                    reports.append("\(p.source.letter)  \(result)")
                }
                self.corrected = wasCorrected
                self.delays = wasDelayed
                self.attempts.removeAll()
                self.pinned = self.priorPin
                self.tested.removeAll()
                self.testing = false
                self.allowed(AXIsProcessTrusted())
                self.tick()
                self.say(reports.joined(separator: "   ·   "), bad: !passed)
                self.checkRestore()
            }
        }
    }
    func correct(_ p: SkyPanel, to target: CGPoint) {
        let i = p.source.side
        guard !dragging, !testing || checkingRecovery, hold.state == .on, pinned[i] == target,
            panels[i]?.source.pid == p.source.pid, p.live, AXIsProcessTrusted(),
            !correcting.contains(i)
        else { return }
        let now = ProcessInfo.processInfo.systemUptime
        if attempts[i, default: CorrectionLimit()].allow(at: now) {
            retry.removeValue(forKey: i)?.cancel()
            correcting.insert(i)
            defer { correcting.remove(i) }
            _ = p.move(to: target)
            corrected[i, default: 0] += 1
        } else if retry[i] == nil {
            let pid = p.source.pid
            let stamp = revision[i]
            let delay = max(0.01, (attempts[i]?.resumeAt ?? (now + 0.05)) - now)
            let job = DispatchWorkItem { [weak self] in
                guard let self = self, self.revision[i] == stamp,
                    self.panels[i]?.source.pid == pid
                else { return }
                self.retry.removeValue(forKey: i)
                guard self.pinned[i] == target, self.hold.state == .on else { return }
                self.tick(only: i)
            }
            delays[i, default: 0] += 1
            retry[i] = job
            DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: job)
        }
    }
    func follow(_ p: SkyPanel) {
        let i = p.source.side
        if watchers[i]?.matches(p) != true { watchers[i] = GeometryObserver(p, owner: self) }
    }
}
