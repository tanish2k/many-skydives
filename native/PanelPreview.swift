import AppKit

final class DisplayMap: NSView {
    weak var owner: PanelMover?
    var map: PanelLayout.Preview { .init(screens: MoverTheme.areas, bounds: bounds.insetBy(dx: 13, dy: 11)) }
    var positions = [Int: CGRect]() { didSet { if oldValue != positions { needsDisplay = true } } }
    private var start: CGPoint?
    private var selected: Int?
    private var changed = false
    override var isFlipped: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    func marker(_ r: CGRect) -> CGRect {
        let m = map.rect(r)
        let w = max(24, m.width)
        let h: CGFloat = 18
        return PanelLayout.clamp(CGRect(x: m.midX - w / 2, y: m.midY - h / 2, width: w, height: h), to: bounds)
    }
    override func draw(_ dirtyRect: NSRect) {
        NSColor.controlBackgroundColor.setFill()
        NSBezierPath(roundedRect: bounds, xRadius: 11, yRadius: 11).fill()
        for (i, area) in MoverTheme.areas.enumerated() {
            let r = map.rect(area).insetBy(dx: 1, dy: 1)
            let path = NSBezierPath(roundedRect: r, xRadius: 6, yRadius: 6)
            NSColor.secondaryLabelColor.withAlphaComponent(0.095).setFill()
            path.fill()
            NSColor.secondaryLabelColor.withAlphaComponent(0.42).setStroke()
            path.stroke()
            if r.width > 72 && r.height > 32 {
                let title: NSString = i == 0 ? "Main display" : "Display \(i+1)" as NSString
                let attr: [NSAttributedString.Key: Any] = [
                    .font: NSFont.systemFont(ofSize: 11, weight: .medium),
                    .foregroundColor: NSColor.secondaryLabelColor,
                ]
                let s = title.size(withAttributes: attr)
                title.draw(at: CGPoint(x: r.midX - s.width / 2, y: r.midY - s.height / 2), withAttributes: attr)
            }
        }
        let active = owner?.selector.selectedSegment ?? 0
        for i in [1 - active, active] {
            guard let frame = positions[i] else { continue }
            let m = marker(frame)
            let p = NSBezierPath(roundedRect: m, xRadius: 6, yRadius: 6)
            MoverTheme.ink(i).setFill()
            p.fill()
            NSColor.white.withAlphaComponent(i == active ? 0.98 : 0.4).setStroke()
            p.stroke()
            let letter: NSString = i == 0 ? "A" : "B"
            let attr: [NSAttributedString.Key: Any] = [
                .font: NSFont.systemFont(ofSize: 11, weight: .bold), .foregroundColor: NSColor.white,
            ]
            let sz = letter.size(withAttributes: attr)
            letter.draw(at: CGPoint(x: m.midX - sz.width / 2, y: m.midY - sz.height / 2), withAttributes: attr)
        }
    }
    override func mouseDown(with event: NSEvent) {
        guard let owner = owner else { return }
        let p = convert(event.locationInWindow, from: nil)
        let active = owner.selector.selectedSegment
        let hit = [active, 1 - active].first(where: { i in positions[i].map { marker($0).contains(p) } ?? false
        })
        let i = hit ?? active
        guard let frame = positions[i] else { return }
        let desktop = map.point(p)
        guard hit != nil || MoverTheme.areas.contains(where: { $0.contains(desktop) }) else { return }
        guard owner.beginDrag(i) else { return }
        owner.selector.selectedSegment = i
        needsDisplay = true
        selected = i
        start = hit == nil ? CGPoint(x: frame.midX, y: frame.midY) : desktop
        changed = hit == nil
        if changed { owner.drag(desktop, by: PanelLayout.delta(desktop, start!)) }
    }
    override func mouseDragged(with event: NSEvent) {
        guard let p = start else { return }
        let desktop = map.point(convert(event.locationInWindow, from: nil))
        changed = true
        owner?.drag(desktop, by: PanelLayout.delta(desktop, p))
    }
    override func mouseUp(with event: NSEvent) {
        guard let p = start else { return }
        let desktop = map.point(convert(event.locationInWindow, from: nil))
        start = nil
        selected = nil
        owner?.endDrag(desktop, by: PanelLayout.delta(desktop, p), moved: changed)
    }
}
