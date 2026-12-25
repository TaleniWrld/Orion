import AppKit
import WebKit
import CryptoKit

// Only Finder can supply a directory. The web view receives an opaque ID.
@MainActor
final class Drive: NSObject, WKScriptMessageHandlerWithReply {
    private let testing = CommandLine.arguments.contains("--smoke-test")
    private var testFolders: [String: URL] = [:]
    private let queue = DispatchQueue(label: "app.studyhall.drive", qos: .utility)

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, BundledSite.isLocal(message.frameInfo.request.url),
              let input = message.body as? [String: String], let action = input["action"] else {
            reply(nil, "Invalid folder request.")
            return
        }
        if action == "pick" {
            let id = UUID().uuidString
            if testing {
                let folder = FileManager.default.temporaryDirectory.appendingPathComponent(id)
                do {
                    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
                    testFolders[id] = folder
                    reply(["id": id, "name": "Temporary"], nil)
                } catch { reply(nil, error.localizedDescription) }
                return
            }
            guard let window = message.webView?.window else { reply(nil, "Open Orion first."); return }
            let panel = NSOpenPanel()
            panel.canChooseDirectories = true
            panel.canChooseFiles = false
            panel.canCreateDirectories = true
            panel.prompt = "Choose folder"
            panel.message = "Choose a private synced folder for Orion.sync.zip."
            panel.beginSheetModal(for: window) { result in
                guard result == .OK, let folder = panel.url else { reply(NSNull(), nil); return }
                do {
                    let bookmark = try folder.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
                    UserDefaults.standard.set(bookmark, forKey: "drive." + id)
                    reply(["id": id, "name": folder.lastPathComponent], nil)
                } catch { reply(nil, error.localizedDescription) }
            }
            return
        }
        guard let id = input["id"], UUID(uuidString: id) != nil else { reply(nil, "Invalid folder."); return }
        let key = "drive." + id
        if action == "forget" {
            if testing {
                if let folder = testFolders.removeValue(forKey: id) { try? FileManager.default.removeItem(at: folder) }
            } else { UserDefaults.standard.removeObject(forKey: key) }
            reply(true, nil)
            return
        }
        let temporary = testFolders[id]
        let bookmark = testing ? nil : UserDefaults.standard.data(forKey: key)
        queue.async {
            do {
                let directory: URL
                if let temporary { directory = temporary }
                else if let bookmark {
                    var stale = false
                    directory = try URL(resolvingBookmarkData: bookmark, options: [.withoutUI], relativeTo: nil, bookmarkDataIsStale: &stale)
                } else { throw FolderIssue("Reconnect the folder in Settings.") }
                let output = try WorkspaceFile.transfer(input, directory: directory)
                DispatchQueue.main.async { reply(output, nil) }
            } catch {
                let description = error.localizedDescription
                DispatchQueue.main.async { reply(nil, description) }
            }
        }
    }
}

private struct FolderIssue: LocalizedError {
    let errorDescription: String?
    init(_ text: String) { errorDescription = text }
}

private enum WorkspaceFile {
    static let limit = 64 * 1024 * 1024
    static let tooBig = FolderIssue("This workspace exceeds the 64 MB sync limit.")
    static func tag(_ data: Data) -> String {
        "\"" + SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() + "\""
    }

    static func snapshot(_ url: URL) throws -> Data? {
        let info: [FileAttributeKey:Any]
        do { info = try FileManager.default.attributesOfItem(atPath: url.path) }
        catch CocoaError.fileReadNoSuchFile { return nil }
        guard info[.type] as? FileAttributeType == .typeRegular else {
            throw FolderIssue("Orion.sync.zip must be a regular file.")
        }
        guard let length = info[.size] as? NSNumber, length.intValue <= limit else { throw tooBig }
        let data = try Data(contentsOf: url)
        guard data.count <= limit else { throw tooBig }
        return data
    }

    static func transfer(_ input: [String:String], directory: URL) throws -> [String:String] {
        let current = directory.appendingPathComponent("Orion.sync.zip")
        let prior = directory.appendingPathComponent("Studyhall.sync.zip")
        func exists(_ url: URL) throws -> Bool {
            do { _ = try FileManager.default.attributesOfItem(atPath: url.path); return true }
            catch CocoaError.fileReadNoSuchFile { return false }
        }
        let legacy = try exists(prior)
        if legacy, try exists(current) {
            throw FolderIssue("Two sync archives found. Keep just one in this folder before continuing.")
        }
        let target = legacy ? prior : current
        let action = input["action"]
        let writer = action == "PUT"
        guard writer || action == "GET" || action == "HEAD" else { throw FolderIssue("Unknown folder action.") }
        let coordinator = NSFileCoordinator()
        var coordinationError: NSError?
        var result: Result<[String:String], Error>?
        func access(_ file: URL) {
            result = Result {
                let old = try snapshot(file)
                let revision = old.map(tag) ?? "\"empty\""
                if writer {
                    guard revision == input["revision"] else { throw FolderIssue("Folder copy changed. Check again.") }
                    guard let content = input["content"], let data = Data(base64Encoded: content), !data.isEmpty else {
                        throw FolderIssue("Missing backup.")
                    }
                    guard data.count <= limit else { throw tooBig }
                    try data.write(to: file, options: .atomic)
                    return ["tag": tag(data)]
                }
                var response = ["tag":revision]
                if action == "GET" { response["content"] = old?.base64EncodedString() }
                return response
            }
        }
        if writer {
            coordinator.coordinate(writingItemAt: target, options: .forReplacing, error: &coordinationError, byAccessor: access)
        } else {
            coordinator.coordinate(readingItemAt: target, options: [], error: &coordinationError, byAccessor: access)
        }
        if let coordinationError { throw coordinationError }
        guard let result else { throw FolderIssue("Folder unavailable. Check that your drive is connected.") }
        return try result.get()
    }
}
