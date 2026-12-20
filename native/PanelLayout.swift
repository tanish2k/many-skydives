import CoreGraphics
import Foundation

// Accessibility uses the top left of the primary display as (0,0). Other
// screens can have negative origins. AppKit's y axis runs the other way.
enum PanelLayout {
    static let gripSize = CGSize(width: 46, height: 30)
    static func flip(_ rect: CGRect, desktopTop: CGFloat) -> CGRect {
        CGRect(x: rect.minX, y: desktopTop - rect.maxY, width: rect.width, height: rect.height)
    }
    static func near(_ p: CGPoint, _ q: CGPoint, _ tolerance: CGFloat = 2) -> Bool {
        abs(p.x - q.x) <= tolerance && abs(p.y - q.y) <= tolerance
    }
    static func add(_ p: CGPoint, _ d: CGPoint) -> CGPoint { CGPoint(x: p.x + d.x, y: p.y + d.y) }
    static func delta(_ to: CGPoint, _ from: CGPoint) -> CGPoint { CGPoint(x: to.x - from.x, y: to.y - from.y) }
    static func distance(_ p: CGPoint, _ r: CGRect) -> CGFloat {
        let dx = max(0, max(p.x - r.maxX, r.minX - p.x))
        let dy = max(0, max(p.y - r.maxY, r.minY - p.y))
        return dx * dx + dy * dy
    }
    static func screen(for p: CGPoint, in areas: [CGRect]) -> CGRect {
        areas.min { distance(p, $0) < distance(p, $1) } ?? CGRect(x: 0, y: 0, width: 1440, height: 900)
    }
    static func clamp(_ frame: CGRect, to area: CGRect, margin: CGFloat = 3) -> CGRect {
        let box = area.insetBy(dx: margin, dy: margin)
        let x = max(box.minX, min(frame.minX, box.maxX - frame.width))
        let y = max(box.minY, min(frame.minY, box.maxY - frame.height))
        return CGRect(x: x.rounded(), y: y.rounded(), width: frame.width, height: frame.height)
    }
    static func grip(_ side: Int, for frame: CGRect, in screen: CGRect) -> CGRect {
        let size = gripSize
        let left = frame.minX - 6 - size.width
        let right = frame.maxX + 6
        var x = side == 0 ? left : right
        var y = frame.midY - size.height / 2
        if x < screen.minX + 3 || x + size.width > screen.maxX - 3 {
            x = side == 0 ? frame.minX : frame.maxX - size.width
            y = frame.minY - 6 - size.height
            if y < screen.minY + 3 { y = frame.maxY + 6 }
        }
        return clamp(CGRect(origin: CGPoint(x: x, y: y), size: size), to: screen)
    }
    // The launcher includes transparent room for shadows and animations.
    // Bring the tab closer to a compact input, but stay outside its controls.
    static func handleAnchor(launcher r: CGRect, field f: CGRect?) -> CGRect {
        guard let f = f, r.contains(f), r.width <= 660, r.height <= 180 else { return r }
        let margin = max(0, min(120, f.minX - r.minX - 22, r.maxX - f.maxX - 70))
        return r.insetBy(dx: margin, dy: 0)
    }
    static func sample(_ side: Int, from f: CGRect, within s: CGRect) -> CGPoint {
        let dx: CGFloat = (f.midX < s.midX ? 1 : -1) * (side == 0 ? 117 : 205)
        let dy: CGFloat = (f.midY < s.midY ? 1 : -1) * (side == 0 ? 83 : 172)
        return clamp(f.offsetBy(dx: dx, dy: dy), to: s).origin
    }
    struct Preview {
        let scale: CGFloat
        let origin: CGPoint
        init(screens: [CGRect], bounds: CGRect) {
            let union = screens.reduce(CGRect.null) { $0.union($1) }
            let s = min(bounds.width / max(union.width, 1), bounds.height / max(union.height, 1))
            scale = max(0.0001, s)
            origin =
                union.isNull ? .zero : CGPoint(x: bounds.midX - union.midX * s, y: bounds.midY - union.midY * s)
        }
        func rect(_ r: CGRect) -> CGRect {
            CGRect(
                x: origin.x + r.minX * scale, y: origin.y + r.minY * scale, width: r.width * scale,
                height: r.height * scale)
        }
        func point(_ p: CGPoint) -> CGPoint {
            CGPoint(x: (p.x - origin.x) / scale, y: (p.y - origin.y) / scale)
        }
    }
    static func separate(_ side: Int, size: CGSize, in s: CGRect) -> CGPoint {
        let x = s.minX + s.width * (side == 0 ? 0.30 : 0.70)
        var y = s.maxY - max(100, min(s.height * 0.13, 170))
        let crowded = s.width * 0.40 < size.width + 80
        if crowded && side == 0 { y -= size.height + 46 }
        return clamp(
            CGRect(x: x - size.width / 2, y: y - size.height / 2, width: size.width, height: size.height), to: s
        ).origin
    }
}

struct CorrectionLimit {
    private var attempts: [TimeInterval] = []
    private var consecutive = 0
    private var failures = 0
    private(set) var resumeAt: TimeInterval = 0
    // A burst pauses writes, never the user's chosen position. If the other
    // app accepts each correction, let ordinary hovers keep moving freely.
    mutating func settled() {
        consecutive = 0
        failures = 0
    }
    mutating func allow(at now: TimeInterval) -> Bool {
        guard now >= resumeAt else { return false }
        attempts.removeAll { now - $0 >= 1 }
        if consecutive >= 3 {
            failures = min(5, failures + 1)
            consecutive = 0
            resumeAt = now + 0.04 * pow(2, Double(failures - 1))
            return false
        }
        // Many separate, successful changes can be triggered by one hover.
        // Spread the work over frames if the rate stays high.
        if attempts.count >= 6, let last = attempts.last, now - last < 0.05 {
            resumeAt = last + 0.05
            return false
        }
        attempts.append(now)
        consecutive += 1
        resumeAt = 0
        return true
    }
}
