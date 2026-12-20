import AppKit
import ApplicationServices
import Security

struct MoveError: LocalizedError {
    let description: String
    init(_ text: String) { description = text }
    var errorDescription: String? { description }
}

// Match users by their open profile directory, never by the order of an app
// list. The database is not opened. Never persist file names or chat content.
struct SkySource {
    static let id = "com.openai.sky.dive"
    let app: NSRunningApplication
    let side: Int
    var pid: pid_t { app.processIdentifier }
    var letter: String { side == 0 ? "A" : "B" }
    var valid: Bool { !app.isTerminated && app.bundleIdentifier == Self.id && pid > 1 }
    private static func signed(_ app: NSRunningApplication) -> Bool {
        let managed = NSHomeDirectory() + "/.codex/skydive/Skydive.app"
        let bundled = "/Applications/ChatGPT.app/Contents/Resources/Skydive.app"
        guard !app.isTerminated, app.bundleIdentifier == id, app.processIdentifier > 1,
            let path = app.bundleURL?.standardizedFileURL.path, [managed, bundled].contains(path),
            app.executableURL?.standardizedFileURL.path == path + "/Contents/MacOS/Skydive"
        else { return false }
        let query = [kSecGuestAttributePid as String: NSNumber(value: app.processIdentifier)] as CFDictionary
        var code: SecCode?
        var rule: SecRequirement?
        let req =
            "anchor apple generic and identifier \"com.openai.sky.dive\" and certificate leaf[subject.OU] = \"2DC432GLL2\""
        guard SecCodeCopyGuestWithAttributes(nil, query, SecCSFlags(), &code) == errSecSuccess, let code = code,
            SecRequirementCreateWithString(req as CFString, SecCSFlags(), &rule) == errSecSuccess,
            let rule = rule
        else { return false }
        return SecCodeCheckValidity(code, SecCSFlags(), rule) == errSecSuccess
    }
    private static func profile(_ pid: pid_t) -> Int? {
        let proc = Process()
        let pipe = Pipe()
        proc.executableURL = URL(fileURLWithPath: "/usr/sbin/lsof")
        proc.arguments = ["-nP", "-a", "-p", String(pid), "-Fn"]
        proc.standardOutput = pipe
        proc.standardError = FileHandle.nullDevice
        do { try proc.run() } catch { return nil }
        let raw = String(decoding: pipe.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
        proc.waitUntilExit()
        let files = raw.split(separator: "\n").filter { $0.hasPrefix("n/") && $0.hasSuffix("/primary.sqlite3") }
        guard !files.isEmpty, proc.terminationStatus == 0 else { return nil }
        let support = NSHomeDirectory() + "/Library/Application Support/"
        let starts = [
            support + "com.openai.sky.dive/",
            support + "Skydive 2 Profile/Library/Application Support/com.openai.sky.dive/",
        ]
        return starts.firstIndex { start in files.allSatisfy { $0.hasPrefix("n" + start) } }
    }
    static func find() throws -> [SkySource] {
        let live = NSRunningApplication.runningApplications(withBundleIdentifier: id).filter {
            !$0.isTerminated
        }
        guard !live.isEmpty, live.count <= 2 else {
            throw MoveError("Open one or two Skydive profiles. Then choose Refresh.")
        }
        var found = [SkySource]()
        for item in live {
            guard signed(item), let i = profile(item.processIdentifier),
                !found.contains(where: { $0.side == i })
            else {
                throw MoveError("Waiting for a distinct signed Skydive profile. Refresh once startup finishes.")
            }
            found.append(SkySource(app: item, side: i))
        }
        return found.sorted { $0.side < $1.side }
    }
}

enum SkyAX {
    static func read(_ e: AXUIElement, _ key: String) -> AnyObject? {
        var v: CFTypeRef?
        guard AXUIElementCopyAttributeValue(e, key as CFString, &v) == .success else { return nil }
        return v
    }
    static func text(_ e: AXUIElement, _ key: String) -> String? { read(e, key) as? String }
    static func own(_ e: AXUIElement, _ pid: pid_t) -> Bool {
        var n: pid_t = 0
        return AXUIElementGetPid(e, &n) == .success && n == pid
    }
    static func canSet(_ e: AXUIElement, _ key: String) -> Bool {
        var b = DarwinBoolean(false)
        return AXUIElementIsAttributeSettable(e, key as CFString, &b) == .success && b.boolValue
    }
    static func point(_ e: AXUIElement) -> CGPoint? {
        var pt = CGPoint.zero
        guard let v = read(e, kAXPositionAttribute), CFGetTypeID(v) == AXValueGetTypeID(),
            AXValueGetValue(v as! AXValue, .cgPoint, &pt), pt.x.isFinite, pt.y.isFinite
        else { return nil }
        return pt
    }
    static func rect(_ e: AXUIElement) -> CGRect? {
        var size = CGSize.zero
        guard let p = point(e), let v = read(e, kAXSizeAttribute), CFGetTypeID(v) == AXValueGetTypeID(),
            AXValueGetValue(v as! AXValue, .cgSize, &size), size.width.isFinite, size.height.isFinite,
            size.width > 0, size.height > 0
        else { return nil }
        return CGRect(origin: p, size: size)
    }
    static func setPoint(_ e: AXUIElement, _ target: CGPoint) -> AXError {
        var p = target
        guard let v = AXValueCreate(.cgPoint, &p) else { return .illegalArgument }
        return AXUIElementSetAttributeValue(e, kAXPositionAttribute as CFString, v)
    }
    // AXTitle and AXDescription are inspected only for the known top-level
    // panels. Do not read any AXValue, selection, conversation or prompt text.
    static func kind(_ e: AXUIElement) -> String? {
        for name in [text(e, kAXTitleAttribute), text(e, kAXDescriptionAttribute)] {
            switch name?.lowercased() {
            case "skydive launcher": return "launcher"
            case "skydive composer backdrop": return "backdrop"
            case "skydive composer drag": return "drag"
            default: continue
            }
        }
        return nil
    }
    static func instruction(_ win: AXUIElement, pid: pid_t) -> AXUIElement? {
        var queue = [win]
        var i = 0
        var fields = [AXUIElement]()
        while i < queue.count && i < 70 {
            let e = queue[i]
            i += 1
            guard own(e, pid) else { continue }
            let role = text(e, kAXRoleAttribute) ?? ""
            if role == kAXTextAreaRole || role == kAXTextFieldRole {
                if text(e, kAXDescriptionAttribute) == "Instructions"
                    || text(e, kAXPlaceholderValueAttribute) == "Control computer"
                {
                    fields.append(e)
                }
            } else if i == 1
                || [
                    kAXWindowRole, kAXGroupRole, kAXScrollAreaRole, kAXSplitGroupRole, "AXSystemDialog",
                    "AXDialog", "AXLayoutArea", "AXUnknown",
                ].contains(role)
            {
                if let children = read(e, kAXChildrenAttribute) as? [AXUIElement] {
                    queue.append(contentsOf: children.prefix(70))
                }
            }
        }
        return fields.count == 1 ? fields[0] : nil
    }
}

struct PanelPart {
    let name: String
    let element: AXUIElement
    let original: CGRect
    let writable: Bool
    var frame: CGRect? { SkyAX.rect(element) }
    func move(_ p: CGPoint, pid: pid_t) -> AXError {
        guard SkyAX.own(element, pid) else { return .invalidUIElement }
        if let now = SkyAX.point(element), PanelLayout.near(p, now, 0.5) { return .success }
        guard writable else { return .attributeUnsupported }
        return SkyAX.setPoint(element, p)
    }
}

struct SkyPanel {
    let source: SkySource
    let app: AXUIElement
    let launcher: PanelPart
    let field: AXUIElement
    let fieldStart: CGRect
    let companions: [PanelPart]
    var parts: [PanelPart] { [launcher] + companions }
    var focused: Bool {
        guard let e = SkyAX.read(app, kAXFocusedUIElementAttribute), CFGetTypeID(e) == AXUIElementGetTypeID()
        else { return false }
        return CFEqual(e, field)
    }
    var realFrame: CGRect? { launcher.frame }
    var fieldFrame: CGRect? { SkyAX.rect(field) }
    var canMove: Bool { parts.contains(where: { $0.writable }) }
    var live: Bool { source.valid && SkyAX.own(launcher.element, source.pid) && SkyAX.own(field, source.pid) }
    static func find(_ source: SkySource) throws -> SkyPanel {
        guard AXIsProcessTrusted(), source.valid else {
            throw MoveError("Allow Skydive Panel Mover in Accessibility and refresh.")
        }
        let app = AXUIElementCreateApplication(source.pid)
        AXUIElementSetMessagingTimeout(app, 0.35)
        guard let wins = SkyAX.read(app, kAXWindowsAttribute) as? [AXUIElement] else {
            throw MoveError("\(source.letter) has no accessible windows. Refresh after opening it.")
        }
        let parts = wins.compactMap { e -> PanelPart? in
            guard SkyAX.own(e, source.pid), let kind = SkyAX.kind(e), let r = SkyAX.rect(e),
                r.width < 2600, r.height < 1700, (SkyAX.read(e, kAXMinimizedAttribute) as? Bool) != true
            else { return nil }
            return PanelPart(
                name: kind, element: e, original: r, writable: SkyAX.canSet(e, kAXPositionAttribute))
        }
        let candidates = parts.filter { $0.name == "launcher" }
        guard candidates.count == 1, let win = candidates.first else {
            throw MoveError(
                "\(source.letter) has \(candidates.count) launchers in \(wins.count) windows. Open one control and refresh."
            )
        }
        guard let field = SkyAX.instruction(win.element, pid: source.pid), let f = SkyAX.rect(field) else {
            throw MoveError(
                "\(source.letter) needs a visible Control computer field. Expand that Skydive panel and refresh."
            )
        }
        guard win.original.insetBy(dx: -6, dy: -6).intersects(f) else {
            throw MoveError("\(source.letter) has a detached text area. Expand and refresh.")
        }
        let peers = parts.filter {
            $0.name != "launcher" && $0.original.intersects(win.original.insetBy(dx: -48, dy: -48))
        }
        return SkyPanel(source: source, app: app, launcher: win, field: field, fieldStart: f, companions: peers)
    }
    // Keep the relative offsets from the start of each drag. Some versions
    // move a backdrop themselves. Each write is conditional on its live frame.
    func move(to target: CGPoint, quick: Bool = Transition.enabled) -> [String] {
        guard live else { return ["new session"] }
        return Transition.perform(self, quick: quick) { self.translate(to: target) }
    }
    private func translate(to target: CGPoint) -> [String] {
        let delta = PanelLayout.delta(target, launcher.original.origin)
        var issues = [String]()
        for part in parts where part.writable {
            let rc = part.move(PanelLayout.add(part.original.origin, delta), pid: source.pid)
            if rc != .success { issues.append("\(part.name) \(rc.rawValue)") }
        }
        return issues
    }
    func mismatches(_ target: CGPoint, checkInput: Bool = true) -> [String] {
        let delta = PanelLayout.delta(target, launcher.original.origin)
        var fail = parts.filter { part in
            guard let current = SkyAX.point(part.element) else { return true }
            return !PanelLayout.near(current, PanelLayout.add(part.original.origin, delta), 3)
        }.map { $0.name }
        if checkInput {
            if let f = fieldFrame {
                if !PanelLayout.near(f.origin, PanelLayout.add(fieldStart.origin, delta), 4) {
                    fail.append("field")
                }
            } else {
                fail.append("field")
            }
        }
        return fail
    }
    // Focusing never types a character, presses a button or submits a prompt.
    func focus() {
        guard live else { return }
        if SkyAX.canSet(app, kAXFrontmostAttribute) {
            AXUIElementSetAttributeValue(app, kAXFrontmostAttribute as CFString, kCFBooleanTrue)
        }
        _ = AXUIElementPerformAction(launcher.element, kAXRaiseAction as CFString)
        if SkyAX.canSet(launcher.element, kAXMainAttribute) {
            AXUIElementSetAttributeValue(launcher.element, kAXMainAttribute as CFString, kCFBooleanTrue)
        }
        if SkyAX.canSet(launcher.element, kAXFocusedAttribute) {
            AXUIElementSetAttributeValue(launcher.element, kAXFocusedAttribute as CFString, kCFBooleanTrue)
        }
        if SkyAX.canSet(app, kAXFocusedWindowAttribute) {
            AXUIElementSetAttributeValue(app, kAXFocusedWindowAttribute as CFString, launcher.element)
        }
        if SkyAX.canSet(field, kAXFocusedAttribute) {
            AXUIElementSetAttributeValue(field, kAXFocusedAttribute as CFString, kCFBooleanTrue)
        }
        if !focused && SkyAX.canSet(app, kAXFocusedUIElementAttribute) {
            AXUIElementSetAttributeValue(app, kAXFocusedUIElementAttribute as CFString, field)
        }
    }
}
