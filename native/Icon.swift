import AppKit
import Foundation

func color(_ r: Int) -> NSColor {
 NSColor(srgbRed:CGFloat(r>>16)/255,green:CGFloat((r>>8)&255)/255,blue:CGFloat(r&255)/255,alpha:1)
}
for unit in [16,32,128,256,512] {
 for factor in [1,2] {
  let size = unit * factor
  let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:size,pixelsHigh:size,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
  let ctx=NSGraphicsContext(bitmapImageRep:rep)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current=ctx
  ctx.cgContext.scaleBy(x:CGFloat(size)/1024,y:CGFloat(size)/1024)
  let shape=NSBezierPath(roundedRect:NSRect(x:66,y:66,width:892,height:892),xRadius:206,yRadius:206)
  NSGradient(starting:color(0x142c42),ending:color(0x243f58))!.draw(in:shape,angle:90)
  func arrow(_ x:Double,_ y:Double,_ hex:Int,_ angle:Double){
    NSGraphicsContext.saveGraphicsState()
    let m=NSAffineTransform()
    m.translateX(by:x,yBy:y);m.rotate(byDegrees:angle);m.concat()
    let path=NSBezierPath()
    path.move(to:NSPoint(x:-130,y:190))
    for (a,b) in [(-80,-129),(-5,-55),(65,-185),(129,-150),(64,-20),(171,-11)]{
     path.line(to:NSPoint(x:a,y:b))
    }
    path.close();path.lineJoinStyle = .round
    path.lineWidth=45;NSColor.white.setStroke();path.stroke()
    color(hex).setFill();path.fill()
    NSGraphicsContext.restoreGraphicsState()
  }
  arrow(341,584,0x308cfc,7)
  arrow(682,440,0xff7032,187)
  NSGraphicsContext.restoreGraphicsState()
  let name="icon_\(unit)x\(unit)"+(factor==2 ? "@2x":"")+".png"
  try rep.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:"build/AppIcon.iconset/"+name))
 }
}
