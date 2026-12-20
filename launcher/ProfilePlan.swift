import Foundation
import Darwin

enum Storage: String { case original, separate, initializing, unexpected }
enum NextStep: String { case ready, startFirst, startSecond, wait, stop }

struct LauncherError: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

struct ProfilePlan {
    let original: URL
    let separate: URL

    // A process may briefly have no primary database during startup.
    func location(report: String) -> Storage {
        let paths = report.split(separator: "\n")
            .filter { $0.hasPrefix("n/") && $0.hasSuffix("/primary.sqlite3") }
            .map { URL(fileURLWithPath: String($0.dropFirst())).resolvingSymlinksInPath().path }
        if paths.isEmpty { return .initializing }
        if paths.allSatisfy({ $0.hasPrefix(original.path + "/") }) { return .original }
        if paths.allSatisfy({ $0.hasPrefix(separate.path + "/") }) { return .separate }
        return .unexpected
    }

    static func next(_ values: [Storage]) -> NextStep {
        if values.count > 2 || values.contains(.unexpected) ||
            values.filter({$0 == .original}).count > 1 ||
            values.filter({$0 == .separate}).count > 1 { return .stop }
        if values.contains(.initializing) { return .wait }
        if !values.contains(.original) { return .startFirst }
        if !values.contains(.separate) { return .startSecond }
        return .ready
    }

    static func validateFolder(_ url: URL, create: Bool, privateRoot: Bool = false) throws {
        let files = FileManager.default
        if create && !files.fileExists(atPath: url.path) {
            do {
                try files.createDirectory(at: url, withIntermediateDirectories: false,
                                          attributes: [.posixPermissions: 0o700])
            } catch {
                guard files.fileExists(atPath: url.path) else { throw error }
            }
        }
        let attrs = try files.attributesOfItem(atPath: url.path)
        let owner = (attrs[.ownerAccountID] as? NSNumber)?.uint32Value
        let mode = (attrs[.posixPermissions] as? NSNumber)?.uint16Value ?? 0o777
        let forbidden: UInt16 = privateRoot ? 0o077 : 0o022
        guard attrs[.type] as? FileAttributeType == .typeDirectory,
              owner == getuid(), mode & forbidden == 0,
              url.resolvingSymlinksInPath().path == url.standardizedFileURL.path else {
            throw LauncherError("Profile path must be a local directory owned by you. Check its permissions and any symlinks.")
        }
    }

    // One launch attempt at a time, using our profile directory, never an app lock.
    static func withLaunchGuard<T>(_ directory: URL, _ perform: () throws -> T) throws -> T {
        let descriptor = open(directory.path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW)
        guard descriptor >= 0 else { throw LauncherError("Cannot open the second profile directory.") }
        defer { close(descriptor) }
        guard flock(descriptor, LOCK_EX | LOCK_NB) == 0 else {
            throw LauncherError("Another launch is in progress. Check status before retrying.")
        }
        defer { _ = flock(descriptor, LOCK_UN) }
        return try perform()
    }
}
