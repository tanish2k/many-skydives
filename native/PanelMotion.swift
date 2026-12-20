import AppKit
import ApplicationServices

extension PanelMover {
    func pointLabel(_ p: CGPoint) -> String { "\(Int(p.x.rounded())), \(Int(p.y.rounded()))" }

    func fresh(_ i: Int) throws -> SkyPanel {
        guard let old = panels[i], old.source.valid else {
            throw MoveError("Refresh to find the current Skydive panels.")
        }
        return try SkyPanel.find(old.source)
    }
    func forget(_ i: Int) {
        retry.removeValue(forKey: i)?.cancel()
        pendingSave.remove(i)
        pinned.removeValue(forKey: i)
        attempts.removeValue(forKey: i)
        persist(i)
    }
    func show(_ p: SkyPanel, _ frame: CGRect) {
        let i = p.source.side
        let area = PanelLayout.screen(for: frame.origin, in: MoverTheme.areas)
        display.positions[i] = frame
        if handles.state == .on && !testing && frame.intersects(area) {
            let movement = PanelLayout.delta(frame.origin, p.launcher.original.origin)
            let field = p.fieldStart.offsetBy(dx: movement.x, dy: movement.y)
            let anchor = PanelLayout.handleAnchor(launcher: frame, field: field)
            grips[i].place(near: anchor, side: i)
        } else {
            grips[i].orderOut(nil)
        }
    }
    func tick(only side: Int? = nil) {
        guard (!testing || checkingRecovery) && !dragging && !panels.isEmpty else { return }
        checkRestore()
        guard AXIsProcessTrusted() else {
            refresh()
            return
        }
        for i in panels.keys.sorted() where side == nil || side == i {
            guard var p = panels[i] else { continue }
            // Expanded composers sometimes replace the original text view.
            if !p.live || p.realFrame == nil || p.fieldFrame == nil {
                guard let replacement = try? fresh(i) else {
                    grips[i].orderOut(nil)
                    display.positions.removeValue(forKey: i)
                    lines[i].stringValue = "\(p.source.letter)    Waiting for control"
                    detail[i].stringValue = "Expand the panel. After a restart choose Refresh."
                    continue
                }
                panels[i] = replacement
                p = replacement
            }
            guard var frame = p.realFrame else { continue }
            if let target = pinned[i], hold.state == .on {
                // Avoid fighting a system resize or a persistent refusal to move.
                let sameSize =
                    abs(frame.height - p.launcher.original.height) < 2
                    && abs(frame.width - p.launcher.original.width) < 2
                let displaced =
                    !PanelLayout.near(frame.origin, target, 3)
                    || (sameSize && !p.mismatches(target, checkInput: false).isEmpty)
                if displaced {
                    if !sameSize, let updated = try? fresh(i) {
                        panels[i] = updated
                        p = updated
                    }
                    correct(p, to: target)
                    frame = p.realFrame ?? frame
                } else {
                    attempts[i]?.settled()
                    retry.removeValue(forKey: i)?.cancel()
                    if pendingSave.contains(i), let field = p.fieldFrame, frame.intersects(field) {
                        pendingSave.remove(i)
                        persist(i)
                        say("\(p.source.letter) is back at \(pointLabel(target)).")
                    }
                }
            }
            follow(p)
            let focus = p.focused ? "    ·    focused" : ""
            lines[i].stringValue =
                "\(p.source.letter)    \(i==0 ? "Original":"Skydive 2")    ·    PID \(p.source.pid)    ·    \(pointLabel(frame.origin))\(focus)"
            let parts = p.parts.map { $0.name + ($0.writable ? " ✓" : " –") }.joined(separator: "  ")
            let loc = p.fieldFrame.map { pointLabel($0.origin) } ?? "?"
            let watch = watchers[i]?.active == true ? "live" : "timer"
            let repairs = corrected[i, default: 0]
            let state = retry[i] == nil ? watch : "retry"
            let count = repairs > 0 ? "   \(repairs) fixes" : ""
            let waited = delays[i, default: 0]
            let extra = waited > 0 ? "   \(waited) waits" : ""
            detail[i].stringValue = "\(parts)   field \(loc)   \(state)" + count + extra
            // During a correction the tab itself stays at the requested drop.
            // The numerical position above always reports the actual frame.
            let anchor = hold.state == .on ? pinned[i] ?? frame.origin : frame.origin
            show(p, CGRect(origin: anchor, size: frame.size))
        }
    }
    func focus(_ side: Int) {
        guard !dragging && !testing else { return }
        do {
            let p = try fresh(side)
            epoch += 1
            let seq = epoch
            selector.selectedSegment = side
            display.needsDisplay = true
            _ = p.source.app.activate(options: [])
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) { [weak self] in
                guard let self = self, seq == self.epoch else { return }
                p.focus()
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.32) {
                    guard seq == self.epoch else { return }
                    self.tick()
                    let ok = p.focused
                    self.say(
                        ok
                            ? "\(p.source.letter) focused. Nothing typed."
                            : "Click inside the real \(p.source.letter) text field to focus it. Nothing typed.",
                        bad: !ok)
                }
            }
        } catch { say(error.localizedDescription, bad: true) }
    }
    func beginDrag(_ i: Int) -> Bool {
        guard !dragging && !testing else { return false }
        do {
            let p = try fresh(i)
            guard p.canMove else {
                throw MoveError("\(p.source.letter) does not offer a writable window position. Try Test move.")
            }
            epoch += 1
            revision[i, default: 0] += 1
            retry.removeValue(forKey: i)?.cancel()
            dragSource = p
            dragging = true
            panels[i] = p
            selector.selectedSegment = i
            display.needsDisplay = true
            return true
        } catch {
            say(error.localizedDescription, bad: true)
            return false
        }
    }
    func destination(_ p: SkyPanel, _ cursor: CGPoint, _ delta: CGPoint) -> CGPoint {
        let r = p.launcher.original.offsetBy(dx: delta.x, dy: delta.y)
        return PanelLayout.clamp(r, to: PanelLayout.screen(for: cursor, in: MoverTheme.areas)).origin
    }
    func drag(_ cursor: CGPoint, by delta: CGPoint) {
        guard dragging, let p = dragSource else { return }
        let target = destination(p, cursor, delta)
        if onDrop.state == .on {
            preview.show(p, at: target)
            show(p, CGRect(origin: target, size: p.launcher.original.size))
            return
        }
        _ = p.move(to: target)
        if let r = p.realFrame { show(p, r) }
    }
    func endDrag(_ cursor: CGPoint, by delta: CGPoint, moved: Bool) {
        guard let p = dragSource else { return }
        preview.orderOut(nil)
        dragging = false
        dragSource = nil
        if !moved {
            focus(p.source.side)
            return
        }
        place([p.source.side: (p, destination(p, cursor, delta))])
    }

    func place(_ changes: [Int: (SkyPanel, CGPoint)]) {
        guard !testing && !dragging && !changes.isEmpty else { return }
        epoch += 1
        var failed = [String]()
        var placed = [Int: Int]()
        for (i, (p, target)) in changes {
            panels[i] = p
            revision[i, default: 0] += 1
            corrected[i] = 0
            delays[i] = 0
            retry.removeValue(forKey: i)?.cancel()
            pendingSave.remove(i)
            correcting.insert(i)
            defer { correcting.remove(i) }
            let errors = p.move(to: target)
            guard errors.isEmpty || p.mismatches(target).isEmpty else {
                _ = p.move(to: p.launcher.original.origin)
                failed.append("\(p.source.letter) could not move. \(errors.joined(separator:", ")).")
                continue
            }
            pinned[i] = target
            attempts.removeValue(forKey: i)
            placed[i] = revision[i]
        }
        tick()
        say(failed.isEmpty ? "Checking the new position…" : failed.joined(separator: " "), bad: !failed.isEmpty)
        // The backdrop and field can settle several frames apart.
        for delay in [0.018, 0.064, 0.18, 0.42] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                guard let self = self else { return }
                for (i, seq) in placed where self.revision[i] == seq { self.tick(only: i) }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.88) { [weak self] in
            guard let self = self else { return }
            var report = failed
            var problem = !failed.isEmpty
            for i in changes.keys.sorted() {
                guard let (p, target) = changes[i], let seq = placed[i], self.revision[i] == seq,
                    self.pinned[i] == target,
                    self.panels[i]?.source.pid == p.source.pid
                else { continue }
                if self.testing || (self.dragging && self.dragSource?.source.side == i) { continue }
                let current = self.panels[i] ?? p
                let miss = current.mismatches(target)
                // Expanding can change the field offset inside the launcher.
                let aligned =
                    current.realFrame.map { frame in
                        PanelLayout.near(frame.origin, target, 3)
                            && (current.fieldFrame.map { frame.intersects($0) } ?? false)
                    } ?? false
                if miss.isEmpty || (miss == ["field"] && aligned) {
                    self.persist(i)
                    report.append("\(p.source.letter) placed at \(self.pointLabel(target)).")
                } else {
                    // A delayed read must never undo a completed drag.
                    if self.hold.state == .on {
                        self.pendingSave.insert(i)
                        report.append(
                            "\(p.source.letter) is settling. Keeping the target at \(self.pointLabel(target)).")
                    } else {
                        report.append(
                            "\(p.source.letter) changed position. Turn on Keep in place and drag again.")
                    }
                    problem = true
                }
            }
            self.tick()
            if !report.isEmpty { self.say(report.joined(separator: " "), bad: problem) }
        }
    }
    @objc func separate() {
        guard !testing && !dragging, let area = MoverTheme.areas.first else { return }
        do {
            var changes = [Int: (SkyPanel, CGPoint)]()
            for i in panels.keys {
                let p = try fresh(i)
                changes[i] = (p, PanelLayout.separate(i, size: p.launcher.original.size, in: area))
            }
            place(changes)
        } catch { say(error.localizedDescription, bad: true) }
    }
    @objc func restore() {
        guard !testing && !dragging else { return }
        epoch += 1
        let seq = epoch
        var targets = [Int: CGPoint]()
        for i in panels.keys {
            guard let orig = origins[i], let p = try? fresh(i), orig.source.pid == p.source.pid else {
                continue
            }
            forget(i)
            let f = orig.launcher.original
            let area = PanelLayout.screen(for: f.origin, in: MoverTheme.areas)
            let dest = area.intersects(f) ? f.origin : PanelLayout.clamp(f, to: area).origin
            _ = p.move(to: dest)
            panels[i] = p
            targets[i] = dest
        }
        tick()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.32) {
            guard self.epoch == seq else { return }
            let ok =
                targets.count == self.panels.count
                && targets.allSatisfy { self.panels[$0.key]?.mismatches($0.value).isEmpty == true }
            self.tick()
            self.say(
                ok
                    ? "Restored the starting positions and cleared saved placements."
                    : "Check the panels. A starting position could not be verified.", bad: !ok)
        }
    }
    @objc func testMove() {
        guard !testing && !dragging && !panels.isEmpty else { return }
        var checks = [Int: SkyPanel]()
        var targets = [Int: CGPoint]()
        do {
            for i in panels.keys {
                let p = try fresh(i)
                let r = p.launcher.original
                let area = PanelLayout.screen(for: CGPoint(x: r.midX, y: r.midY), in: MoverTheme.areas)
                let t = PanelLayout.sample(i, from: r, within: area)
                guard !PanelLayout.near(t, r.origin, 8) else {
                    throw MoveError("The panel needs more room on this display to test.")
                }
                checks[i] = p
                targets[i] = t
            }
        } catch {
            say(error.localizedDescription, bad: true)
            return
        }
        epoch += 1
        testing = true
        tested = checks
        priorPin = pinned
        allowed(true)
        var early = [Int: [String]]()
        for (i, p) in tested {
            grips[i].orderOut(nil)
            early[i] = p.move(to: targets[i]!)
        }
        say("Testing a short move. Both controls will return in a moment.")
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) {
            for (i, p) in checks {
                early[i, default: []] += p.mismatches(targets[i]!)
                if let r = p.realFrame { self.display.positions[i] = r }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.35) {
            var report = [String]()
            var ok = true
            for i in checks.keys.sorted() {
                let p = checks[i]!
                let t = targets[i]!
                let miss = p.mismatches(t)
                let result = miss.isEmpty ? "field and panel moved" : "failed " + miss.joined(separator: ", ")
                if !miss.isEmpty { ok = false }
                let extra = (early[i] ?? []).filter { !miss.contains($0) }
                report.append(
                    "\(p.source.letter) \(result)"
                        + (extra.isEmpty ? "." : " (initial \(extra.joined(separator:" ")))."))
                _ = p.move(to: p.launcher.original.origin)
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.34) {
                let back = checks.values.allSatisfy { $0.mismatches($0.launcher.original.origin).isEmpty }
                self.panels = checks
                self.tested = [:]
                self.testing = false
                self.pinned = self.priorPin
                self.allowed(AXIsProcessTrusted())
                self.tick()
                report.append(back ? "Starting positions restored." : "Check the restored positions.")
                self.say(report.joined(separator: " "), bad: !ok || !back)
            }
        }
    }
}
