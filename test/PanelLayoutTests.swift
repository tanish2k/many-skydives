import CoreGraphics
import Foundation

@main struct PanelLayoutTests {
    static func main() {
        let main = CGRect(x: 0, y: 32, width: 1512, height: 893)
        let left = CGRect(x: -2560, y: -260, width: 2560, height: 1400)
        let above = CGRect(x: 0, y: -1100, width: 1792, height: 1080)
        let areas = [main, left, above]
        let map = PanelLayout.Preview(screens: areas, bounds: CGRect(x: 13, y: 11, width: 420, height: 113))
        let launcher = CGRect(x: 598, y: 394, width: 508, height: 132)
        let input = CGRect(x: 745, y: 442, width: 141, height: 32)
        let compact = PanelLayout.handleAnchor(launcher: launcher, field: input)
        precondition(compact.contains(input) && compact.width < launcher.width)
        precondition(PanelLayout.handleAnchor(launcher: launcher, field: nil) == launcher)
        precondition(
            PanelLayout.handleAnchor(launcher: launcher, field: input.offsetBy(dx: -800, dy: 0)) == launcher)
        for i in 0...1 {
            let tab = PanelLayout.grip(i, for: compact, in: main)
            precondition(!tab.intersects(input) && !tab.intersects(compact))
            precondition(tab.midY == launcher.midY && main.contains(tab))
            precondition((i == 0 ? compact.minX - tab.maxX : tab.minX - compact.maxX) == 6)
        }
        precondition(PanelLayout.screen(for: CGPoint(x: -870, y: 380), in: areas) == left)
        precondition(PanelLayout.screen(for: CGPoint(x: 635, y: -260), in: areas) == above)
        precondition(PanelLayout.screen(for: CGPoint(x: 513, y: -11), in: areas) == above)
        precondition(PanelLayout.screen(for: CGPoint(x: 828, y: 29), in: areas) == main)
        var limit = CorrectionLimit()
        for t in [1.0, 1.2, 1.3] { precondition(limit.allow(at: t)) }
        precondition(!limit.allow(at: 1.4))
        limit.settled()
        for t in [1.5, 1.6, 1.7] {
            precondition(limit.allow(at: t))
            limit.settled()
        }
        precondition(!limit.allow(at: 1.71))
        precondition(limit.resumeAt > 1.71 && limit.resumeAt < 1.8)
        precondition(limit.allow(at: 1.81))
        precondition(limit.allow(at: 3))
        // Reproduce repeated hovering at display refresh rates and recheck
        // that the last displacement can always be recovered after a burst.
        var scenarios = 0
        for rate in [30.0, 60.0, 90.0, 120.0, 240.0] {
            for burst in [3, 6, 7, 12, 56, 120, 360] {
                for refused in [false, true] {
                    var throttle = CorrectionLimit()
                    var writes = 0
                    for i in 0..<burst {
                        let tick = Double(i) / rate
                        if throttle.allow(at: tick) {
                            writes += 1
                            if !refused { throttle.settled() }
                        }
                    }
                    var t = Double(burst) / rate
                    let finish = t
                    var recovered = false
                    for _ in 0..<6 {
                        if throttle.allow(at: t) {
                            recovered = true
                            throttle.settled()
                            break
                        }
                        t = max(t + 0.01, throttle.resumeAt + 0.001)
                    }
                    precondition(recovered && t - finish < 1.4)
                    precondition(writes > 0 && (burst <= 12 || writes < burst))
                    scenarios += 1
                }
            }
        }
        print("Passed \(scenarios) retry scenarios, including 56 rapid position changes.")
        var points = 0
        for s in areas {
            let center = CGPoint(x: s.midX, y: s.midY)
            precondition(PanelLayout.screen(for: center, in: areas) == s)
            precondition(PanelLayout.flip(PanelLayout.flip(s, desktopTop: 982), desktopTop: 982) == s)
            for w in [310.0, 470, 600] {
                for x in stride(from: Int(s.minX) - 160, through: Int(s.maxX + 160), by: 110) {
                    for y in stride(from: Int(s.minY) - 35, through: Int(s.maxY + 35), by: 91) {
                        let f = CGRect(x: CGFloat(x), y: CGFloat(y), width: w, height: 72)
                        let r = PanelLayout.clamp(f, to: s)
                        precondition(s.contains(r))
                        if s.insetBy(dx: 4, dy: 4).contains(f) { precondition(r == f) }
                        let m = map.rect(r)
                        precondition(PanelLayout.near(map.point(m.origin), r.origin, 0.00001))
                        let a = PanelLayout.grip(0, for: r, in: s)
                        let b = PanelLayout.grip(1, for: r, in: s)
                        precondition(!a.intersects(b) && !a.intersects(r) && !b.intersects(r))
                        precondition(s.contains(a) && s.contains(b))
                        let ta = PanelLayout.sample(0, from: r, within: s)
                        let tb = PanelLayout.sample(1, from: r, within: s)
                        precondition(
                            !PanelLayout.near(ta, tb) && !PanelLayout.near(ta, r.origin)
                                && !PanelLayout.near(tb, r.origin))
                        precondition(PanelLayout.add(r.origin, PanelLayout.delta(tb, r.origin)) == tb)
                        points += 1
                    }
                }
                let size = CGSize(width: w, height: 72)
                let pair = (0...1).map {
                    CGRect(origin: PanelLayout.separate($0, size: size, in: s), size: size)
                }
                precondition(!pair[0].intersects(pair[1]))
                precondition(pair.allSatisfy { s.contains($0) })
            }
        }
        print("Passed \(points) placements on three display layouts, including stacked and edge positions.")
    }
}
