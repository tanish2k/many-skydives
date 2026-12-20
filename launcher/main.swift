// Start the installed, signed Skydive application with separate local storage.
// Only the second open request receives CFFIXED_USER_HOME.
import AppKit
import Darwin
import Foundation

let files = FileManager.default
let home = files.homeDirectoryForCurrentUser
let managed = home.appendingPathComponent(".codex/skydive/Skydive.app")
let executable = managed.appendingPathComponent("Contents/MacOS/Skydive")
let support = home.appendingPathComponent("Library/Application Support")
let profile = support.appendingPathComponent("Skydive 2 Profile")
let plan = ProfilePlan(original: support.appendingPathComponent("com.openai.sky.dive"),
                       separate: profile.appendingPathComponent("Library/Application Support/com.openai.sky.dive"))
let requirement = #"=anchor apple generic and identifier "com.openai.sky.dive" and certificate leaf[subject.OU] = "2DC432GLL2""#
let cli = CommandLine.arguments.dropFirst().first

@discardableResult
func tool(_ path: String, _ args: [String], accepted: Set<Int32> = [0]) throws -> String {
    let task = Process()
    let output = Pipe()
    task.executableURL = URL(fileURLWithPath: path)
    task.arguments = args
    task.standardOutput = output
    task.standardError = FileHandle.nullDevice
    try task.run()
    let data = output.fileHandleForReading.readDataToEndOfFile()
    task.waitUntilExit()
    guard accepted.contains(task.terminationStatus) else {
        throw LauncherError("The system tool \(task.executableURL!.lastPathComponent) did not complete.")
    }
    return String(decoding: data, as: UTF8.self)
}

func inspect() throws -> [pid_t: Storage] {
    let pids = try tool("/usr/bin/pgrep", ["-u", String(getuid()), "-x", "Skydive"], accepted: [0,1])
        .split(separator: "\n").compactMap { pid_t($0) }
    var states: [pid_t: Storage] = [:]
    for pid in pids {
        guard let app = NSRunningApplication(processIdentifier: pid),
              !app.isTerminated, app.bundleIdentifier == "com.openai.sky.dive",
              app.executableURL?.standardizedFileURL.path == executable.path else {
            states[pid] = .unexpected
            continue
        }
        let report = try tool("/usr/sbin/lsof", ["-nP", "-a", "-p", String(pid), "-Fn"], accepted: [0,1])
        states[pid] = plan.location(report: report)
    }
    return states
}

func installation() throws {
    guard getuid() != 0, ProcessInfo.processInfo.environment["CFFIXED_USER_HOME"] == nil else {
        throw LauncherError("Use a normal user session with no CFFIXED_USER_HOME override.")
    }
    guard files.isExecutableFile(atPath: executable.path),
          managed.resolvingSymlinksInPath().path == managed.path,
          Bundle(url: managed)?.bundleIdentifier == "com.openai.sky.dive" else {
        throw LauncherError("Set up and open Skydive from ChatGPT first. This launcher requires the managed app.")
    }
    do {
        try tool("/usr/bin/codesign", ["--verify", "--strict", "--deep", "--test-requirement=" + requirement, managed.path])
    } catch {
        throw LauncherError("Skydive did not match the expected signature and bundle ID. No launch attempted.")
    }
}

func show(_ states: [pid_t:Storage]) {
    for id in states.keys.sorted() { print("Skydive \(id)  \(states[id]!.rawValue)") }
    print("Profile plan: " + ProfilePlan.next(Array(states.values)).rawValue)
}

func prepare() throws {
    for path in ["Library", "Library/Application Support", "Library/Preferences", "Library/Caches"] {
        try ProfilePlan.validateFolder(profile.appendingPathComponent(path), create: true)
    }
    if files.fileExists(atPath: plan.separate.path) {
        try ProfilePlan.validateFolder(plan.separate, create: false)
    }
}

func launchPair() throws {
    let initial = try inspect()
    let message = "Unknown or duplicate Skydive process. Save any drafts and inspect the pair. No further launches."
    guard ProfilePlan.next(Array(initial.values)) != .stop else { throw LauncherError(message) }
    try ProfilePlan.validateFolder(profile, create: true, privateRoot: true)
    try ProfilePlan.withLaunchGuard(profile) {
        var waitingFor: Storage?
        var deadline = ProcessInfo.processInfo.systemUptime + 25
        var requested = Set<Storage>()
        while ProcessInfo.processInfo.systemUptime < deadline {
            let states = try inspect()
            let values = Array(states.values)
            let step = ProfilePlan.next(values)
            if step == .stop { throw LauncherError(message) }
            if step == .ready {
                show(states)
                if cli == nil, let pid = states.first(where: { $0.value == .separate })?.key,
                   let app = NSRunningApplication(processIdentifier: pid),
                   app.executableURL?.standardizedFileURL.path == executable.path {
                    app.unhide()
                    app.activate(options: [.activateAllWindows])
                }
                return
            }
            if let awaited = waitingFor, values.contains(awaited) { waitingFor = nil }
            if step == .wait || waitingFor != nil {
                Thread.sleep(forTimeInterval: 0.35)
                continue
            }
            let kind: Storage = step == .startFirst ? .original : .separate
            guard requested.insert(kind).inserted else {
                throw LauncherError("A session exited during startup. Start the original from ChatGPT and check status.")
            }
            if kind == .original {
                print("Starting the managed original.")
                try tool("/usr/bin/open", ["-n", "-g", managed.path])
            } else {
                try prepare()
                print("Starting the second profile.")
                try tool("/usr/bin/open", ["-n", "-g", "--env", "CFFIXED_USER_HOME=" + profile.path, managed.path])
            }
            waitingFor = kind
            deadline = ProcessInfo.processInfo.systemUptime + 25
        }
        throw LauncherError("Timed out verifying the profiles. Check for setup prompts. No automatic retry or force quit.")
    }
}

do {
    if let cli, cli != "--status" && cli != "--pair" || CommandLine.arguments.count > 2 {
        throw LauncherError("Use --status for a read-only report or --pair to start the missing profiles.")
    }
    try installation()
    if cli == "--status" {
        let states = try inspect()
        show(states)
        if ProfilePlan.next(Array(states.values)) == .stop { exit(2) }
    } else {
        try launchPair()
    }
} catch {
    let message = (error as? LauncherError)?.errorDescription ?? "Could not inspect the local installation or profile directory."
    if cli != nil {
        FileHandle.standardError.write(Data((message + "\n").utf8))
    } else {
        let ui = NSApplication.shared
        ui.setActivationPolicy(.accessory)
        let alert = NSAlert()
        alert.messageText = "Skydive 2 Launcher"
        alert.informativeText = message
        alert.addButton(withTitle: "OK")
        ui.activate(ignoringOtherApps: true)
        alert.runModal()
    }
    exit(1)
}
