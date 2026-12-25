import AppKit
import WebKit
import UserNotifications

@MainActor
final class Reminders: NSObject, WKScriptMessageHandler, UNUserNotificationCenterDelegate {
    var testing = false
    private(set) var lastUpdate: Task<Void, Never>?

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, BundledSite.isLocal(message.frameInfo.request.url),
              let web = message.webView, let payload = message.body as? [String: Any],
              let action = payload["action"] as? String else { return }
        if testing && action != "status" { return }

        let center = UNUserNotificationCenter.current()
        center.delegate = self
        switch action {
        case "request", "status":
            Task {
                do {
                    if action == "request" {
                        _ = try await center.requestAuthorization(options: [.alert, .sound])
                    }
                    send(web, await permission(center))
                } catch { send(web, await permission(center), error.localizedDescription) }
            }
        case "schedule":
            guard let reminders = payload["reminders"] as? [[String: Any]] else { return }
            // Serialize edits so an older schedule cannot overwrite a newer one.
            let previous = lastUpdate
            lastUpdate = Task {
                await previous?.value
                let status = await permission(center)
                guard status == "granted" else { send(web, status); return }
                do {
                    try await synchronize(reminders, center)
                    send(web, status)
                } catch { send(web, status, error.localizedDescription) }
            }
        default: break
        }
    }

    private func permission(_ center: UNUserNotificationCenter) async -> String {
        switch await center.notificationSettings().authorizationStatus {
        case .authorized, .provisional: return "granted"
        case .denied: return "denied"
        default: return "default"
        }
    }

    private func send(_ web: WKWebView, _ permission: String, _ error: String = "") {
        guard BundledSite.isLocal(web.url) else { return }
        web.callAsyncJavaScript(
            "window.dispatchEvent(new CustomEvent('studyhall-notifications', {detail: {permission, error}}))",
            arguments: ["permission": permission, "error": error], in: nil, in: .page, completionHandler: nil)
    }

    private func synchronize(_ rows: [[String: Any]], _ center: UNUserNotificationCenter) async throws {
        let old = await center.pendingNotificationRequests()
        let byID = Dictionary(uniqueKeysWithValues: old.map { ($0.identifier, $0) })
        var wanted = Set<String>()
        var additions: [UNNotificationRequest] = []
        for row in rows {
            guard let key = row["id"] as? String, let at = row["at"] as? Double, at.isFinite,
                  let title = row["title"] as? String, let body = row["body"] as? String else { continue }
            let date = Date(timeIntervalSince1970: at / 1000)
            let id = "deadline." + key
            guard date > Date(), wanted.insert(id).inserted else { continue }
            if let previous = byID[id], previous.content.title == title, previous.content.body == body,
               previous.content.userInfo["at"] as? Double == at { continue }
            let content = UNMutableNotificationContent()
            content.title = title
            content.body = body
            content.sound = .default
            content.userInfo = ["at": at]
            var calendar = Calendar(identifier: .gregorian)
            calendar.timeZone = .gmt
            let when = calendar.dateComponents([.timeZone, .year, .month, .day, .hour, .minute, .second], from: date)
            let alarm = UNCalendarNotificationTrigger(dateMatching: when, repeats: false)
            additions.append(UNNotificationRequest(identifier: id, content: content, trigger: alarm))
        }
        let deleted = byID.keys.filter { $0.hasPrefix("deadline.") && !wanted.contains($0) }
        if !deleted.isEmpty { center.removePendingNotificationRequests(withIdentifiers: deleted) }
        for request in additions { try await center.add(request) }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
        willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .sound])
    }
}
