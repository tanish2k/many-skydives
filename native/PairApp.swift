import AppKit
import ApplicationServices

@main
final class PairTest:NSObject,NSApplicationDelegate {
#if TYPING
    let name="Skydive Typing Test"
    let window=NSWindow(contentRect:NSRect(x:0,y:0,width:498,height:626),styleMask:[.titled,.closable,.miniaturizable],backing:.buffered,defer:false)
#else
    let name="Skydive Pair Test"
    let window=NSWindow(contentRect:NSRect(x:0,y:0,width:498,height:504),styleMask:[.titled,.closable,.miniaturizable],backing:.buffered,defer:false)
#endif
    let permission=NSTextField(labelWithString:"")
    let pairing=NSTextField(labelWithString:"")
    let message=NSTextField(wrappingLabelWithString:"")
    let enable=NSButton(),probe=NSButton(),stage=NSButton(),run=NSButton(),clear=NSButton()
    var started:BrowserStatus?
    var staged=Set<Int>()
    var sending=false,attempted=false
    static func main() {
        let a=NSApplication.shared
        let owner=PairTest()
        a.setActivationPolicy(.regular)
        a.delegate=owner
        withExtendedLifetime(owner){a.run()}
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {true}
    func applicationShouldTerminate(_ sender:NSApplication)->NSApplication.TerminateReply {
        if sending {return .terminateCancel}
        return .terminateNow
    }
    func applicationDidFinishLaunching(_ notification:Notification) {
        let bar=NSMenu(),root=NSMenuItem()
        let menu=NSMenu(title:name)
        menu.addItem(withTitle:"Quit "+name, action:#selector(NSApplication.terminate(_:)), keyEquivalent:"q")
        root.submenu=menu;bar.addItem(root)
        NSApplication.shared.mainMenu=bar
        window.title=name
        window.isReleasedWhenClosed=false
        window.isMovableByWindowBackground=true
        let view=window.contentView!
        func place(_ v:NSView,_ x:CGFloat,_ y:CGFloat,_ w:CGFloat,_ h:CGFloat){
            v.frame=NSRect(x:x,y:y,width:w,height:h);view.addSubview(v)
        }
        func text(_ content:String,_ y:CGFloat,_ size:CGFloat,_ strong:Bool=false,_ ink:NSColor = .labelColor){
            let label=NSTextField(labelWithString:content)
            label.font=NSFont.systemFont(ofSize:size,weight:strong ? .semibold : .regular)
            label.textColor=ink
            place(label,22,y,454,size+8)
        }
        func button(_ item:NSButton,_ name:String,_ x:CGFloat,_ y:CGFloat,_ width:CGFloat,_ action:Selector){
            item.bezelStyle = .rounded;item.title=name;item.target=self;item.action=action
            place(item,x,y,width,34)
        }
        let top=view.bounds.height-504
        text("Two Skydive panels",455+top,23,true)
#if TYPING
        text("Independent typing   /   Two fixed practice prompts",430+top,13,false,.secondaryLabelColor)
#else
        text("One live VĀYU test   /   Two fixed prompts",430,13,false,.secondaryLabelColor)
#endif
        permission.font=NSFont.systemFont(ofSize:13,weight:.semibold)
        place(permission,22,390+top,245,22)
        button(enable,"Request Accessibility…",274,386+top,206,#selector(request))
        pairing.font=NSFont.monospacedSystemFont(ofSize:12,weight:.medium)
        place(pairing,22,360+top,458,23)
        for i in 0...1 {
            let y=CGFloat(316-i*88)+top*(1-CGFloat(i)/2)
            let ink=NSColor(name:nil){appearance in
                let dark=appearance.bestMatch(from:[.darkAqua,.aqua]) == .darkAqua
                if i==0 {return dark ? .systemCyan : NSColor(srgbRed:0.02,green:0.32,blue:0.72,alpha:1)}
                return dark ? .systemOrange : NSColor(srgbRed:0.69,green:0.24,blue:0.03,alpha:1)
            }
#if TYPING
            text(i==0 ? "A    Blue   ·   Flight search" : "B    Orange   ·   Dive enquiry",y,14,true,ink)
#else
            text(i==0 ? "A    Blue arrow    ·    25 seconds" : "B    Orange arrow    ·    18 seconds",y,14,true,ink)
#endif
            let copy=NSTextField(wrappingLabelWithString:prompts[i])
            copy.font=NSFont.systemFont(ofSize:13)
            copy.isSelectable=true
            place(copy,22,y-55-top/2,451,54+top/2)
        }
        let rule=NSBox();rule.boxType = .separator
        place(rule,22,164,454,1)
        message.font=NSFont.systemFont(ofSize:13)
        message.isSelectable=true
        place(message,22,96,454,56)
        button(probe,"Check",16,52,82,#selector(check))
        button(stage,"Stage drafts",99,52,120,#selector(prepare))
        button(clear,"Clear drafts",217,52,116,#selector(clearDrafts))
        button(run,"Send A and B",333,52,150,#selector(sendBoth))
        run.contentTintColor = .systemBlue
        text("Only matching test drafts can be cleared. No automatic retries.",18,12,false,.secondaryLabelColor)
        if let frame=(NSScreen.screens.first ?? NSScreen.main)?.visibleFrame {
            window.setFrameTopLeftPoint(NSPoint(x:frame.minX+18,y:frame.maxY-26))
        } else {window.center()}
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
        check()
    }
    func tell(_ content:String,_ warning:Bool=false) {
        message.stringValue=content
        message.textColor=warning ? .systemRed : .labelColor
    }
    func update() {
        let access=AXIsProcessTrusted()
        permission.stringValue=access ? "Accessibility enabled" : "Accessibility is off"
        permission.textColor=access ? .systemGreen : .secondaryLabelColor
        enable.isEnabled = !access && !sending
        probe.isEnabled = !sending
        clear.isEnabled = access && !sending && !staged.isEmpty
        stage.isEnabled = false
        run.isEnabled = false
        window.standardWindowButton(.closeButton)?.isEnabled = !sending
    }
    func session() throws -> BrowserStatus {
        let status=try BrowserStatus.read()
        try status.checkProcesses()
        if let previous=started {try status.sameSession(as:previous)}
        pairing.stringValue=status.targets
        return status
    }
    func panel(_ status:BrowserStatus,_ i:Int) throws -> Panel {try Panel.find(side:i,pid:status.ids[i])}
    @objc func request(){
        guard !AXIsProcessTrusted() else {check();return}
        let key=kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String
        _=AXIsProcessTrustedWithOptions([key:true] as CFDictionary)
        update()
        tell("After allowing "+name+", click Check. Granting access does not send anything.")
    }
    @objc func check(){
        guard !sending else {return}
        update()
        do {
            let status=try session()
            guard AXIsProcessTrusted() else {
                tell("Request access to address the two panels separately. This app only stages and sends the two prompts above.")
                return
            }
            let panels=try [panel(status,0),panel(status,1)]
            let drafts=panels.map{$0.draft()}
            let summary=panels.enumerated().map{"\($1.label)  \(drafts[$0].rawValue) · \($1.method)"}.joined(separator:"     ")
            if attempted {
                tell(summary+"\nThis attempt is complete. Check Direct Browser for live input.")
                return
            }
            try status.checkReady(beforeFirst:true,visibility:false)
            if drafts == [.empty,.empty] && staged.isEmpty {
                stage.isEnabled=true
                tell(summary+"\nBoth fields are empty. Stage drafts to preview. No prompts sent.")
            } else if drafts == [.prepared,.prepared] && staged == Set([0,1]) {
                guard panels.allSatisfy({$0.method != "focus needed"}) else {
                    tell(summary+"\nFocus the two instruction areas, then click Check.",true);return
                }
                try status.checkReady(beforeFirst:true,visibility:true)
                run.isEnabled=true
                tell(summary+"\nReady. Send A and B submits both in order.")
            } else {
                tell(summary+"\nNo text was replaced. Check the panels for drafts or activity.",true)
            }
        } catch {tell(error.localizedDescription,true)}
    }
    @objc func prepare(){
        guard !sending,!attempted,staged.isEmpty,AXIsProcessTrusted() else {return}
        do {
            let status=try session()
            try status.checkReady(beforeFirst:true,visibility:false)
            let panels=try [panel(status,0),panel(status,1)]
            guard panels.allSatisfy({$0.draft() == .empty}) else {throw Stop("Both launchers need empty message fields. Nothing was written.")}
            started=status
            for p in panels {
#if TYPING
                try p.requestEditor()
#endif
                try p.stage()
                staged.insert(p.side)
#if TYPING
                try p.requestEditor()
#endif
            }
            check()
        } catch {update();tell(error.localizedDescription,true)}
    }
    @objc func clearDrafts(){
        guard !sending,!staged.isEmpty,AXIsProcessTrusted() else {return}
        do {
            guard let status=started else {return}
            var failures=[String]()
            for i in staged.sorted() {
                do {
                    let p=try panel(status,i)
                    if p.draft() == .prepared {try p.clearOwnDraft()}
                    staged.remove(i)
                } catch {failures.append(letters[i])}
            }
            if !failures.isEmpty {throw Stop("Could not confirm the remaining draft in \(failures.joined(separator:", ")). Check the panel.")}
            if !attempted {started=nil}
            check()
        } catch {update();tell(error.localizedDescription,true)}
    }
    @objc func sendBoth() {
        guard !attempted,!sending,staged==Set([0,1]),started != nil,AXIsProcessTrusted() else {return}
        do {
            let status=try session()
            try status.checkReady(beforeFirst:true,visibility:true)
            let panels=try [panel(status,0),panel(status,1)]
            guard panels.allSatisfy({$0.draft() == .prepared && $0.method != "focus needed"}) else {
                throw Stop("A field or its focus has changed. No prompt sent.")
            }
            attempted=true;sending=true;update()
            try panels[0].submitOwnDraft()
            tell("Submitted A through \(panels[0].method). Checking B again before sending.")
#if TYPING
            DispatchQueue.main.asyncAfter(deadline:.now()+0.45){ [weak self] in self?.sendB() }
#else
            DispatchQueue.main.asyncAfter(deadline:.now()+2){ [weak self] in self?.sendB() }
#endif
        } catch {sending=false;update();tell(error.localizedDescription,true)}
    }
    func sendB(){
        guard sending,attempted,staged.contains(1) else {return}
        defer {sending=false;update()}
        do {
            let status=try session()
            try status.checkReady(beforeFirst:false,visibility:true)
            let p=try panel(status,1)
            guard p.draft() == .prepared else {throw Stop("B changed. Skipped B. Check A separately.")}
            let how=p.method
            try p.submitOwnDraft()
            tell("A and B received submit actions. B used \(how). Verify live input in Direct Browser. There is no automatic retry.")
        } catch {tell(error.localizedDescription,true)}
    }
}
