import AppKit
import ApplicationServices
// Non-interactive checks. No permission request, window reads, or input actions.
@main struct GateTests {
    static func expectBlocked(_ message:String, _ f:() throws -> Void) {
        do { try f();fatalError("Expected to reject \(message)") }
        catch { print("Blocked \(message)") }
    }
    static func main() throws {
        func fixture(pids:[Int32]=[110,220],pressed:[Int]=[0,0],visible:[Int]=[7,7],held:[Bool]=[false,false],run:Int64=30)->BrowserStatus {
            let lanes=letters.enumerated().map { i,s in
                BrowserStatus.Lane(window:s,pid:pids[i],open:true,ready:true,site:true,activated:true,touch:true,held:held[i],fault:"",counts:.init(downs:pressed[i]))
            }
            return BrowserStatus(run:run,appPid:12,paired:true,awaiting:true,coverage:visible,lanes:lanes)
        }
        let folder=URL(fileURLWithPath:"/tmp/Many Skydives/build", isDirectory:true)
        let expected=folder.appendingPathComponent("Direct Browser.app").path
        precondition(siblingBrowser(of:folder).path==expected)
        precondition(siblingBrowser(of:folder.appendingPathComponent("Skydive Typing Test.app")).path==expected)
        precondition(browser.path==URL(fileURLWithPath:CommandLine.arguments[0]).deletingLastPathComponent().appendingPathComponent("Direct Browser.app").standardizedFileURL.path)
        let valid=fixture()
        try valid.checkReady(beforeFirst:true,visibility:true)
        try fixture(pressed:[1,0],held:[true,false]).checkReady(beforeFirst:false,visibility:true)
        expectBlocked("duplicate process"){ try fixture(pids:[222,222]).checkLayout() }
        expectBlocked("missing process"){ try fixture(pids:[0,223]).checkLayout() }
        expectBlocked("process swap"){ try fixture(pids:[220,110]).sameSession(as:valid) }
        expectBlocked("new browser run"){ try fixture(run:31).sameSession(as:valid) }
        expectBlocked("covered B"){ try fixture(visible:[7,0]).checkReady(beforeFirst:false,visibility:true) }
        expectBlocked("busy A"){ try fixture(held:[true,false]).checkReady(beforeFirst:true,visibility:true) }
        expectBlocked("another B press"){ try fixture(pressed:[1,1]).checkReady(beforeFirst:false,visibility:true) }
        expectBlocked("wrong app"){ try verify(getpid()) }
        if CommandLine.arguments.contains("--live") {
            let actual=try BrowserStatus.read()
            try actual.checkProcesses()
            print("Verified both live signed processes against Direct Browser.",actual.targets)
            do {try actual.checkReady(beforeFirst:true,visibility:false);print("No pending presses.")}
            catch {print("Current readiness check:",error.localizedDescription)}
        }
        print("No input sent.")
    }
}
