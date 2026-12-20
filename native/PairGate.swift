import AppKit
import ApplicationServices
import Security

// No command line parameters, prompt files, clipboard, network or credentials.
#if TYPING
let prompts = [
    "Use only Direct Browser A, the blue Flight search practice page. No window switching, shortcuts, clipboard or paste. Click Destination. Type Cebu, wait 3 seconds, then type a space followed by 27. Press Tab once. Type Blue, wait 3 seconds, then type a space followed by Bay! Use individual keyboard keys. Stop without submitting.",
    "Use only Direct Browser B, the orange Dive enquiry practice page. No window switching, shortcuts, clipboard or paste. Click Dive site. Type Coral, wait 3 seconds, then type a space followed by 84. Press Tab once. Type Dawn, wait 3 seconds, then type a space followed by Reef? Use individual keyboard keys. Stop without submitting."
]
#else
let prompts = [
    "In Direct Browser A, press the tip of the blue A arrow. Drag up 50 pixels, then move slowly left and right for 25 seconds without lifting. Release.",
    "In Direct Browser B, press the tip of the orange B arrow. Drag up 50 pixels, then make small circles for 18 seconds without lifting. Release."
]
#endif
let letters = ["A","B"]
let home = FileManager.default.homeDirectoryForCurrentUser
let managed = home.appendingPathComponent(".codex/skydive/Skydive.app").standardizedFileURL
let bundled = URL(fileURLWithPath:"/Applications/ChatGPT.app/Contents/Resources/Skydive.app").standardizedFileURL
// Helpers are app bundles. The optional read-only test runs directly in build/.
func siblingBrowser(of bundle: URL) -> URL {
    let root = bundle.pathExtension == "app" ? bundle.deletingLastPathComponent() : bundle
    return root.appendingPathComponent("Direct Browser.app").standardizedFileURL
}
let browser = siblingBrowser(of: Bundle.main.bundleURL)
let skyID = "com.openai.sky.dive"
let statusFile = home.appendingPathComponent("Library/Application Support/Many Skydives/latest.json")
struct Stop: Error, LocalizedError {
    let message:String
    init(_ s:String){ message=s }
    var errorDescription:String? { message }
}
struct BrowserStatus: Decodable {
    struct Lane:Decodable {
        let window:String
        let pid:pid_t
        let open,ready,site,activated,touch,held:Bool
        let fault:String
        let counts:Counts
        struct Counts:Decodable { let downs:Int }
#if TYPING
        let typing:Typing
        struct Typing:Decodable { let enabled,lab:Bool;let strokes,changes,received:Int? }
#endif
    }
    let run:Int64
    let appPid:pid_t
    let paired,awaiting:Bool
    let coverage:[Int]
    let lanes:[Lane]
    var ids:[pid_t] { lanes.map{$0.pid} }
    var targets:String { "Blue A  ·  \(ids[0])      Orange B  ·  \(ids[1])" }
    static func read() throws -> BrowserStatus {
        guard let data=try? Data(contentsOf:statusFile), data.count<65536,
              let state=try? JSONDecoder().decode(Self.self,from:data) else {
            throw Stop("Open both test windows in Direct Browser.")
        }
        return state
    }
    func checkLayout() throws {
        guard paired,lanes.map({$0.window}) == letters,coverage.count==2,
              ids.allSatisfy({$0>1}),ids[0] != ids[1] else {
            throw Stop("Direct Browser needs a different Skydive process for each side.")
        }
    }
    func checkReady(beforeFirst:Bool, visibility:Bool) throws {
        try checkLayout()
        for (i,l) in lanes.enumerated() {
#if TYPING
            guard l.open,l.ready,l.fault.isEmpty,l.typing.enabled,l.typing.lab,!l.site,!l.touch else {
                throw Stop("Choose File → Open typing test in both windows in Direct Browser.")
            }
            if beforeFirst || i==1 {
                guard l.typing.strokes==0,l.typing.changes==0,l.typing.received==0 else {
                    throw Stop("Start a fresh typing test in both windows first.")
                }
            }
#else
            guard l.open,l.ready,l.fault.isEmpty,l.site,l.touch,l.activated else {
                throw Stop("Open VĀYU in Play and tap its scene in window \(letters[i]).")
            }
#endif
            if beforeFirst || i==1 {
                guard !l.held,l.counts.downs==0 else {
                    throw Stop("Window \(letters[i]) has an earlier press. Wait for release and reset the browser counters.")
                }
                if visibility && (coverage[i] & 1)==0 {
                    throw Stop("The starting point in \(letters[i]) is covered. Bring both browsers forward.")
                }
            }
        }
    }
    func checkProcesses() throws {
        try checkLayout()
        guard let b=NSRunningApplication(processIdentifier:appPid), !b.isTerminated,
              b.bundleIdentifier=="io.github.tanish2k.many-skydives.browser",
              b.bundleURL?.standardizedFileURL.path==browser.path else {throw Stop("Start the project’s Direct Browser app first.")}
        let processes = NSRunningApplication.runningApplications(withBundleIdentifier:skyID).filter{!$0.isTerminated}
        guard processes.count==2, Set(processes.map{$0.processIdentifier})==Set(ids) else {
            throw Stop("Check the two Skydive profiles in Direct Browser. The process numbers changed.")
        }
        for pid in ids {try verify(pid)}
    }
    func sameSession(as other:BrowserStatus) throws {
        guard run==other.run, appPid==other.appPid, ids==other.ids else {
            throw Stop("The browser or its assignment changed. No further prompt was sent.")
        }
    }
}
func verify(_ pid:pid_t) throws {
    guard pid>1, let r=NSRunningApplication(processIdentifier:pid),!r.isTerminated,
          r.bundleIdentifier==skyID, let url=r.bundleURL?.standardizedFileURL,
          [managed.path,bundled.path].contains(url.path),
          r.executableURL?.standardizedFileURL.path==url.appendingPathComponent("Contents/MacOS/Skydive").path else {
        throw Stop("Unrecognized Skydive process. No input sent.")
    }
    var guest:SecCode?, permission:SecRequirement?
    let query=[kSecGuestAttributePid as String:NSNumber(value:pid)] as CFDictionary
    let expected="anchor apple generic and identifier \"com.openai.sky.dive\" and certificate leaf[subject.OU] = \"2DC432GLL2\""
    guard SecCodeCopyGuestWithAttributes(nil,query,SecCSFlags(),&guest)==errSecSuccess,let guest=guest,
          SecRequirementCreateWithString(expected as CFString,SecCSFlags(),&permission)==errSecSuccess,
          let permission=permission, SecCodeCheckValidity(guest,SecCSFlags(),permission)==errSecSuccess else {
        throw Stop("The Skydive signature could not be verified. No input sent.")
    }
}
func readAttribute(_ item:AXUIElement,_ key:String)->AnyObject? {
    var result:CFTypeRef?
    guard AXUIElementCopyAttributeValue(item,key as CFString,&result) == .success else {return nil}
    return result
}
func element(_ item:AXUIElement,_ name:String)->AXUIElement? {
    guard let value=readAttribute(item,name),CFGetTypeID(value)==AXUIElementGetTypeID() else {return nil}
    return (value as! AXUIElement)
}
func textAttribute(_ item:AXUIElement,_ key:String)->String? {readAttribute(item,key) as? String}
func belongs(_ item:AXUIElement,_ pid:pid_t)->Bool {
    var actual:pid_t=0
    return AXUIElementGetPid(item,&actual) == .success && actual==pid
}
func writable(_ item:AXUIElement,_ key:String)->Bool {
    var yes=DarwinBoolean(false)
    return AXUIElementIsAttributeSettable(item,key as CFString,&yes) == .success && yes.boolValue
}
func actions(_ item:AXUIElement)->[String] {
    var list:CFArray?
    guard AXUIElementCopyActionNames(item,&list) == .success else {return []}
    return (list as? [String]) ?? []
}
enum Draft:String {case empty="empty", prepared="test prompt ready", busy="in use", unknown="unavailable"}
struct Panel {
    let side:Int
    let pid:pid_t
    let app,field:AXUIElement
    let submit:AXUIElement?
    var label:String {letters[side]}
    var prompt:String {prompts[side]}
    static func find(side:Int, pid:pid_t) throws -> Panel {
        guard AXIsProcessTrusted() else {throw Stop("Accessibility is off. Check the test app in System Settings.")}
        try verify(pid)
        let app=AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(app,1.0)
        let label=letters[side]
        var raw:CFTypeRef?
        let err=AXUIElementCopyAttributeValue(app,kAXWindowsAttribute as CFString,&raw)
        guard err == .success,let windows=raw as? [AXUIElement] else {
            throw Stop("\(label) cannot read the launcher windows (AX \(err.rawValue)). Reopen the test app if you just granted access.")
        }
        var forms=[Panel]()
        // Only inspect the launcher window and its instruction area. Never
        // traverse conversation views or read an existing draft into a log.
        for window in windows where belongs(window,pid) {
            let title=textAttribute(window,kAXTitleAttribute) ?? ""
            let desc=textAttribute(window,kAXDescriptionAttribute) ?? ""
            guard title=="Skydive Launcher" || desc=="Skydive Launcher" else {continue}
            var queue=[window],fields=[AXUIElement](),send=[AXUIElement]()
            var index=0
            while index<queue.count && index<65 {
                let item=queue[index]
                index+=1
                guard belongs(item,pid) else {continue}
                let role=textAttribute(item,kAXRoleAttribute) ?? ""
                if role==kAXTextAreaRole || role==kAXTextFieldRole {
                    let name=textAttribute(item,kAXDescriptionAttribute)
                    let hint=textAttribute(item,kAXPlaceholderValueAttribute)
                    if (name=="Instructions" || hint=="Control computer") && writable(item,kAXValueAttribute) {
                        fields.append(item)
                    }
                    continue
                }
                if role==kAXButtonRole {
                    let names=[textAttribute(item,kAXTitleAttribute),textAttribute(item,kAXDescriptionAttribute)].compactMap{$0}
                    if names.contains(where:{["Send","Send message","Send to Skydive","Submit","Send prompt"].contains($0)}) &&
                        (readAttribute(item,kAXEnabledAttribute) as? Bool)==true && actions(item).contains(kAXPressAction) {
                        send.append(item)
                    }
                    continue
                }
                if [kAXWindowRole,kAXGroupRole,kAXScrollAreaRole,kAXSplitGroupRole,"AXSystemDialog","AXDialog","AXLayoutArea","AXUnknown"].contains(role) || index==1 {
                    if let children=readAttribute(item,kAXChildrenAttribute) as? [AXUIElement] {
                        queue.append(contentsOf:children.prefix(65))
                    }
                }
            }
            if fields.count==1 {
                forms.append(Panel(side:side,pid:pid,app:app,field:fields[0],submit:send.count==1 ? send[0]:nil))
            }
        }
        guard forms.count==1 else {
            throw Stop("\(label) needs one open Skydive Launcher with a Control computer field. \(windows.count) windows found, \(forms.count) matching panels.")
        }
        return forms[0]
    }
    func draft()->Draft {
        guard belongs(field,pid) else {return .unknown}
        let length=(readAttribute(field,kAXNumberOfCharactersAttribute) as? NSNumber)?.intValue
        if let length=length, length != 0 && length != prompt.utf16.count {return .busy}
        guard let content=textAttribute(field,kAXValueAttribute) else {
            return length==0 ? .empty : .unknown
        }
        if content.isEmpty && (length ?? 0)==0 {return .empty}
        return content==prompt ? .prepared : .busy
    }
    var focused:Bool {
        guard let key=element(app,kAXFocusedUIElementAttribute) else {return false}
        return belongs(key,pid) && CFEqual(key,field)
    }
    var method:String {submit != nil ? "Send button" : actions(field).contains(kAXConfirmAction) ? "Confirm" : focused ? "Return" : "focus needed"}
#if TYPING
    func requestEditor() throws {
        try verify(pid)
        guard belongs(field,pid),belongs(app,pid),[Draft.empty,.prepared].contains(draft()) else {
            throw Stop("The field in \(label) is in use.")
        }
        if focused {return}
        if let window=element(field,kAXWindowAttribute),belongs(window,pid) {
            _=AXUIElementPerformAction(window,kAXRaiseAction as CFString)
            if writable(app,kAXFocusedWindowAttribute){
                AXUIElementSetAttributeValue(app,kAXFocusedWindowAttribute as CFString,window)
            }
        }
        if writable(field,kAXFocusedAttribute) {
            AXUIElementSetAttributeValue(field,kAXFocusedAttribute as CFString,kCFBooleanTrue)
        }
        if !focused && writable(app,kAXFocusedUIElementAttribute) {
            AXUIElementSetAttributeValue(app,kAXFocusedUIElementAttribute as CFString,field)
        }
        if !focused && actions(field).contains(kAXPressAction) {
            _=AXUIElementPerformAction(field,kAXPressAction as CFString)
        }
    }
#endif
    func stage() throws {
        try verify(pid)
        guard draft() == .empty else {throw Stop("\(label) is not empty. Nothing was overwritten.")}
        var err=AXError.attributeUnsupported
        if writable(field,kAXSelectedTextAttribute) {
            err=AXUIElementSetAttributeValue(field,kAXSelectedTextAttribute as CFString,prompt as CFString)
        }
        if err != .success && draft() == .empty {
            err=AXUIElementSetAttributeValue(field,kAXValueAttribute as CFString,prompt as CFString)
        }
        guard draft() == .prepared else {throw Stop("Could not verify the test draft in \(label) (AX \(err.rawValue)). Nothing sent.")}
    }
    func clearOwnDraft() throws {
        try verify(pid)
        guard draft() == .prepared else {return}
        let err=AXUIElementSetAttributeValue(field,kAXValueAttribute as CFString,"" as CFString)
        guard err == .success && draft() == .empty else {throw Stop("Check the remaining test draft in \(label).")}
    }
    func submitOwnDraft() throws {
        try verify(pid)
        guard AXIsProcessTrusted(),draft() == .prepared,belongs(app,pid),belongs(field,pid) else {
            throw Stop("The draft or permission changed in \(label). Stopped.")
        }
        let result:AXError
        if let button=submit,belongs(button,pid) {
            result=AXUIElementPerformAction(button,kAXPressAction as CFString)
        } else if actions(field).contains(kAXConfirmAction) {
            result=AXUIElementPerformAction(field,kAXConfirmAction as CFString)
        } else {
            guard focused, draft() == .prepared else {throw Stop("The message field for \(label) needs focus. No Return sent.")}
            result=PairReturn(app,pid)
        }
        guard result == .success else {throw Stop("\(label) returned AX \(result.rawValue). Verify the panel before retrying.")}
    }
}
