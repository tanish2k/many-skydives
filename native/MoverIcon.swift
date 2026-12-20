import AppKit
import Foundation

for unit in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let size = unit * scale
        let rep = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4,
            hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        let ctx = NSGraphicsContext(bitmapImageRep: rep)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = ctx
        ctx.cgContext.scaleBy(x: CGFloat(size) / 1024, y: CGFloat(size) / 1024)
        let canvas = NSBezierPath(
            roundedRect: CGRect(x: 72, y: 72, width: 880, height: 880), xRadius: 202, yRadius: 202)
        NSGradient(
            starting: NSColor(srgbRed: 0.07, green: 0.12, blue: 0.21, alpha: 1),
            ending: NSColor(srgbRed: 0.19, green: 0.27, blue: 0.4, alpha: 1))!.draw(in: canvas, angle: 70)
        for i in 0...1 {
            let x: CGFloat = i == 0 ? 164 : 307
            let y: CGFloat = i == 0 ? 548 : 242
            let r = CGRect(x: x, y: y, width: 553, height: 234)
            let plate = NSBezierPath(roundedRect: r, xRadius: 80, yRadius: 80)
            let color =
                i == 0
                ? NSColor(srgbRed: 0.12, green: 0.49, blue: 1, alpha: 1)
                : NSColor(srgbRed: 1, green: 0.40, blue: 0.11, alpha: 1)
            color.setFill()
            plate.fill()
            NSColor.white.withAlphaComponent(0.82).setStroke()
            plate.lineWidth = 14
            plate.stroke()
            NSColor.white.setFill()
            for dx in [66, 119] {
                for dy in [-53, 0, 53] {
                    NSBezierPath(
                        ovalIn: CGRect(x: x + CGFloat(dx), y: r.midY + CGFloat(dy) - 16, width: 32, height: 32)
                    ).fill()
                }
            }
            NSBezierPath(
                roundedRect: CGRect(x: x + 199, y: r.midY - 20, width: 284, height: 40), xRadius: 20,
                yRadius: 20
            ).fill()
        }
        NSGraphicsContext.restoreGraphicsState()
        let file = "icon_\(unit)x\(unit)" + (scale == 2 ? "@2x" : "") + ".png"
        try rep.representation(using: .png, properties: [:])!.write(
            to: URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent(file))
    }
}
