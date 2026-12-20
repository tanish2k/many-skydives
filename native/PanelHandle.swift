import AppKit

enum MoverTheme {
    static func ink(_ side: Int) -> NSColor {
        side == 0
            ? NSColor(srgbRed: 0.023, green: 0.325, blue: 0.75, alpha: 1)
            : NSColor(srgbRed: 0.714, green: 0.244, blue: 0.035, alpha: 1)
    }
    static var top: CGFloat { NSScreen.screens.first?.frame.maxY ?? 0 }
    static var areas: [CGRect] { NSScreen.screens.map { PanelLayout.flip($0.visibleFrame, desktopTop: top) } }
    static func location(_ event: NSEvent) -> CGPoint {
        // Only inspect the event AppKit routed to this handle. Reading the
        // global cursor here loses movement from virtual pointer devices.
        if let p = event.cgEvent?.location, p.x.isFinite, p.y.isFinite { return p }
        let p = event.window?.convertPoint(toScreen: event.locationInWindow) ?? event.locationInWindow
        return CGPoint(x: p.x, y: top - p.y)
    }
}
final class PanelGrip: NSView {
    let side: Int
    weak var owner: PanelMover?
    private var start: CGPoint?
    private var moving = false
    private var previous: TimeInterval = 0
    init(_ side: Int, _ owner: PanelMover) {
        self.side = side
        self.owner = owner
        super.init(frame: CGRect(origin: .zero, size: PanelLayout.gripSize))
        toolTip = "Drag the \(side==0 ? "original":"second") Skydive field. Click the field itself to type."
        setAccessibilityElement(true)
        setAccessibilityRole(.button)
        setAccessibilityLabel(side == 0 ? "Drag A" : "Drag B")
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isOpaque: Bool { false }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .openHand) }
    override func draw(_ dirtyRect: NSRect) {
        let outline = NSBezierPath(roundedRect: bounds.insetBy(dx: 1.5, dy: 1.5), xRadius: 10, yRadius: 10)
        MoverTheme.ink(side).setFill()
        outline.fill()
        NSColor.white.withAlphaComponent(0.92).setStroke()
        outline.lineWidth = 1.5
        outline.stroke()
        NSColor.white.withAlphaComponent(0.89).setFill()
        for x in [8.0, 13.0] {
            for y in [9.0, 14.0, 19.0] {
                NSBezierPath(ovalIn: CGRect(x: x, y: y, width: 2.5, height: 2.5)).fill()
            }
        }
        let letter: NSString = side == 0 ? "A" : "B"
        letter.draw(
            at: CGPoint(x: 22, y: 5),
            withAttributes: [
                .font: NSFont.systemFont(ofSize: 16, weight: .bold), .foregroundColor: NSColor.white,
            ])
    }
    override func mouseDown(with event: NSEvent) {
        let point = MoverTheme.location(event)
        guard let owner = owner, owner.beginDrag(side) else { return }
        start = point
        moving = false
        previous = -.infinity
        NSCursor.closedHand.push()
    }
    override func mouseDragged(with event: NSEvent) {
        guard let p = start, event.timestamp - previous >= 1.0 / 42 else { return }
        let to = MoverTheme.location(event)
        let delta = PanelLayout.delta(to, p)
        if !moving && abs(delta.x) + abs(delta.y) < 3 { return }
        previous = event.timestamp
        moving = true
        owner?.drag(to, by: delta)
    }
    override func mouseUp(with event: NSEvent) {
        guard let p = start else { return }
        start = nil
        NSCursor.pop()
        let to = MoverTheme.location(event)
        let delta = PanelLayout.delta(to, p)
        owner?.endDrag(to, by: delta, moved: moving || abs(delta.x) + abs(delta.y) >= 3)
    }
    override func accessibilityPerformPress() -> Bool {
        owner?.focus(side)
        return true
    }
}
final class GripWindow: NSPanel {
    init(_ side: Int, _ owner: PanelMover) {
        super.init(
            contentRect: CGRect(origin: .zero, size: PanelLayout.gripSize),
            styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        self.title = side == 0 ? "Move Skydive A" : "Move Skydive B"
        self.isReleasedWhenClosed = false
        self.hidesOnDeactivate = false
        self.isOpaque = false
        self.backgroundColor = .clear
        self.hasShadow = true
        self.level = .popUpMenu
        self.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle, .stationary]
        self.isMovable = false
        self.contentView = PanelGrip(side, owner)
    }
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    func place(near frame: CGRect, side: Int) {
        let area = PanelLayout.screen(for: CGPoint(x: frame.midX, y: frame.midY), in: MoverTheme.areas)
        let grip = PanelLayout.grip(side, for: frame, in: area)
        let origin = PanelLayout.flip(grip, desktopTop: MoverTheme.top).origin
        if !PanelLayout.near(self.frame.origin, origin, 0.5) { setFrameOrigin(origin) }
        if !isVisible { orderFrontRegardless() }
    }
}
