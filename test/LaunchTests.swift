import Foundation

@main struct LaunchTests {
    static func main() throws {
        for (input, result): ([Storage],NextStep) in [
            ([],.startFirst),([.original],.startSecond),([.separate],.startFirst),
            ([.initializing],.wait),([.original,.initializing],.wait),
            ([.separate,.original],.ready),([.original,.separate],.ready),
            ([.unexpected],.stop),([.original,.original],.stop),([.separate,.separate],.stop),
            ([.separate,.original,.initializing],.stop)
        ] { precondition(ProfilePlan.next(input) == result) }

        let files = FileManager.default
        let tmp = files.temporaryDirectory.resolvingSymlinksInPath().appendingPathComponent(UUID().uuidString)
        try ProfilePlan.validateFolder(tmp, create:true, privateRoot:true)
        defer { try? files.removeItem(at: tmp) }
        let plan = ProfilePlan(original: tmp.appendingPathComponent("first"), separate: tmp.appendingPathComponent("second"))
        let a = "n" + plan.original.path + "/primary.sqlite3"
        let b = "n" + plan.separate.path + "/sub/primary.sqlite3"
        precondition(plan.location(report: "") == .initializing)
        precondition(plan.location(report: a) == .original)
        precondition(plan.location(report: b) == .separate)
        precondition(plan.location(report: a + "\n" + b) == .unexpected)
        precondition(plan.location(report: "n" + plan.original.path + "-other/primary.sqlite3") == .unexpected)

        try ProfilePlan.withLaunchGuard(tmp) {
            do {
                try ProfilePlan.withLaunchGuard(tmp) { fatalError("Two launches acquired the same directory") }
            } catch is LauncherError { }
        }
        try ProfilePlan.withLaunchGuard(tmp) { }
        try ProfilePlan.validateFolder(plan.original,create:true)
        try files.createSymbolicLink(at:plan.separate,withDestinationURL:plan.original)
        do {
            try ProfilePlan.validateFolder(plan.separate,create:false)
            fatalError("Followed a profile symlink")
        } catch is LauncherError { }
        print("PASS profile classification, duplicate rejection, concurrent startup guard, symlink rejection")
    }
}
