import CryptoKit
import Foundation
import UIKit
import UniformTypeIdentifiers
import UserNotifications
import WebKit

/// Mirrors the Mac native message contracts so src/drive.js and notifications
/// work seamlessly on iOS using iCloud Drive / Files bookmarks and UNUserNotificationCenter.
final class NativeBridge: NSObject, WKScriptMessageHandlerWithReply, UIDocumentPickerDelegate {
    private let bookmarkPrefix = "orion.folder."
    private let maxBytes = 64 * 1024 * 1024
    private var pickCompletion: ((Result<[String: String]?, Error>) -> Void)?
    weak var presenter: UIViewController?

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        guard BundledSchemeHandler.isBundled(message.frameInfo.request.url) else {
            replyHandler(nil, "Blocked untrusted origin.")
            return
        }
        guard let body = message.body as? [String: Any],
              let action = body["action"] as? String else {
            replyHandler(nil, "Invalid bridge request.")
            return
        }

        if message.name == "notifications" {
            handleNotifications(action: action, body: body, reply: replyHandler)
            return
        }
        if message.name == "drive" {
            handleDrive(action: action, body: body, reply: replyHandler)
            return
        }
        replyHandler(nil, "Unsupported handler.")
    }

    private func handleNotifications(action: String, body: [String: Any], reply: @escaping (Any?, String?) -> Void) {
        let center = UNUserNotificationCenter.current()
        switch action {
        case "request":
            center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in
                reply(granted, error?.localizedDescription)
            }
        case "clear":
            center.removeAllPendingNotificationRequests()
            reply(true, nil)
        case "schedule":
            guard let items = body["items"] as? [[String: Any]] else {
                reply(nil, "Invalid notification payload.")
                return
            }
            center.removeAllPendingNotificationRequests()
            for item in items.prefix(60) {
                guard let id = item["id"] as? String,
                      let title = item["title"] as? String,
                      let text = item["body"] as? String,
                      let atMs = item["at"] as? Double else { continue }
                let date = Date(timeIntervalSince1970: atMs / 1000.0)
                if date <= Date() { continue }
                let content = UNMutableNotificationContent()
                content.title = title
                content.body = text
                content.sound = .default
                let comps = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
                let trigger = UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)
                center.add(UNNotificationRequest(identifier: "orion-\(id)", content: content, trigger: trigger))
            }
            reply(true, nil)
        default:
            reply(nil, "Unknown notification action.")
        }
    }

    private func handleDrive(action: String, body: [String: Any], reply: @escaping (Any?, String?) -> Void) {
        switch action {
        case "pick":
            guard let vc = presenter else {
                reply(nil, "No active view controller.")
                return
            }
            DispatchQueue.main.async {
                let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
                picker.delegate = self
                picker.allowsMultipleSelection = false
                self.pickCompletion = { result in
                    switch result {
                    case .success(let info): reply(info, nil)
                    case .failure(let err): reply(nil, err.localizedDescription)
                    }
                }
                vc.present(picker, animated: true)
            }
        case "forget":
            if let id = body["id"] as? String {
                UserDefaults.standard.removeObject(forKey: bookmarkPrefix + id)
            }
            reply(true, nil)
        case "HEAD", "GET", "PUT":
            guard let id = body["id"] as? String else {
                reply(nil, "Missing folder identifier.")
                return
            }
            DispatchQueue.global(qos: .userInitiated).async {
                do {
                    let result = try self.performDriveIO(id: id, method: action, body: body)
                    reply(result, nil)
                } catch {
                    reply(nil, error.localizedDescription)
                }
            }
        default:
            reply(nil, "Unknown drive action.")
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let url = urls.first else {
            pickCompletion?(.success(nil))
            pickCompletion = nil
            return
        }
        let secured = url.startAccessingSecurityScopedResource()
        defer { if secured { url.stopAccessingSecurityScopedResource() } }
        do {
            let bookmark = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
            let id = UUID().uuidString
            UserDefaults.standard.set(bookmark, forKey: bookmarkPrefix + id)
            pickCompletion?(.success(["id": id, "name": url.lastPathComponent]))
        } catch {
            pickCompletion?(.failure(error))
        }
        pickCompletion = nil
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pickCompletion?(.success(nil))
        pickCompletion = nil
    }

    private func resolveFolder(id: String) throws -> URL {
        guard let data = UserDefaults.standard.data(forKey: bookmarkPrefix + id) else {
            throw NSError(domain: "OrionDrive", code: 1, userInfo: [NSLocalizedDescriptionKey: "Reconnect your synced folder in Settings."])
        }
        var stale = false
        let url = try URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale)
        if stale {
            let refreshed = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
            UserDefaults.standard.set(refreshed, forKey: bookmarkPrefix + id)
        }
        return url
    }

    private func sha256Tag(_ data: Data) -> String {
        let digest = SHA256.hash(data: data)
        return "\"" + digest.map { String(format: "%02x", $0) }.joined() + "\""
    }

    private func performDriveIO(id: String, method: String, body: [String: Any]) throws -> [String: Any] {
        let folder = try resolveFolder(id: id)
        let secured = folder.startAccessingSecurityScopedResource()
        defer { if secured { folder.stopAccessingSecurityScopedResource() } }

        let primary = folder.appendingPathComponent("Orion.sync.zip")
        let legacy = folder.appendingPathComponent("Studyhall.sync.zip")
        let fm = FileManager.default
        let hasPrimary = fm.fileExists(atPath: primary.path)
        let hasLegacy = fm.fileExists(atPath: legacy.path)
        if hasPrimary && hasLegacy {
            throw NSError(domain: "OrionDrive", code: 2, userInfo: [NSLocalizedDescriptionKey: "Two sync archives found. Keep just one in this folder."])
        }
        let target = hasLegacy ? legacy : primary
        let existingData: Data? = fm.fileExists(atPath: target.path) ? try Data(contentsOf: target) : nil
        if let d = existingData, d.count > maxBytes {
            throw NSError(domain: "OrionDrive", code: 3, userInfo: [NSLocalizedDescriptionKey: "This workspace exceeds the 64 MB sync limit."])
        }
        let currentTag = existingData.map(sha256Tag) ?? "\"empty\""

        if method == "HEAD" {
            return ["tag": currentTag]
        }
        if method == "GET" {
            if let existingData {
                return ["tag": currentTag, "content": existingData.base64EncodedString()]
            }
            return ["tag": currentTag]
        }
        guard let revision = body["revision"] as? String, revision == currentTag else {
            throw NSError(domain: "OrionDrive", code: 4, userInfo: [NSLocalizedDescriptionKey: "The folder copy changed. Check both copies again."])
        }
        guard let b64 = body["content"] as? String, let bytes = Data(base64Encoded: b64) else {
            throw NSError(domain: "OrionDrive", code: 5, userInfo: [NSLocalizedDescriptionKey: "Invalid backup payload."])
        }
        guard bytes.count <= maxBytes else {
            throw NSError(domain: "OrionDrive", code: 3, userInfo: [NSLocalizedDescriptionKey: "This workspace exceeds the 64 MB sync limit."])
        }
        var writeError: NSError?
        var ioError: Error?
        NSFileCoordinator().coordinate(writingItemAt: target, options: .forReplacing, error: &writeError) { url in
            do { try bytes.write(to: url, options: .atomic) } catch { ioError = error }
        }
        if let err = writeError ?? ioError { throw err }
        return ["tag": sha256Tag(bytes)]
    }
}
