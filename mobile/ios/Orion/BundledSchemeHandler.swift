import Foundation
import WebKit

/// Serves the bundled offline web build (www/) at orion://app/ so localStorage,
/// IndexedDB, ES modules and KaTeX fonts work offline with zero network listeners.
final class BundledSchemeHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "orion"
    static let host = "app"
    static let home = URL(string: "\(scheme)://\(host)/index.html")!

    private let rootURL: URL?

    override init() {
        self.rootURL = Bundle.main.url(forResource: "www", withExtension: nil)
        super.init()
    }

    static func isBundled(_ url: URL?) -> Bool {
        url?.scheme == scheme && url?.host == host
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url,
              let root = rootURL,
              Self.isBundled(url) else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }

        let rawPath = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
        let relative = rawPath.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let candidate = root.appendingPathComponent(relative).standardizedFileURL
        guard candidate.path.hasPrefix(root.standardizedFileURL.path) else {
            urlSchemeTask.didFailWithError(URLError(.noPermissionsToReadFile))
            return
        }

        let fileURL = FileManager.default.fileExists(atPath: candidate.path)
            ? candidate
            : root.appendingPathComponent("index.html")

        do {
            let data = try Data(contentsOf: fileURL)
            let mime = Self.mimeTypes[fileURL.pathExtension.lowercased()] ?? "application/octet-stream"
            let headers = [
                "Content-Type": mime,
                "Content-Length": String(data.count),
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "no-store",
                "Content-Security-Policy": "default-src 'self' orion:; script-src 'self' orion: 'wasm-unsafe-eval'; img-src 'self' orion: blob: data:; style-src 'self' orion: 'unsafe-inline'; font-src 'self' orion: data:; worker-src 'self' orion: blob:; object-src 'none'",
            ]
            if let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers) {
                urlSchemeTask.didReceive(response)
            }
            urlSchemeTask.didReceive(data)
            urlSchemeTask.didFinish()
        } catch {
            urlSchemeTask.didFailWithError(error)
        }
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        // Synchronous local reads complete immediately.
    }

    private static let mimeTypes = [
        "html": "text/html; charset=utf-8",
        "js": "text/javascript; charset=utf-8",
        "mjs": "text/javascript; charset=utf-8",
        "css": "text/css; charset=utf-8",
        "woff2": "font/woff2",
        "woff": "font/woff",
        "ttf": "font/ttf",
        "json": "application/json",
        "webmanifest": "application/manifest+json",
        "wasm": "application/wasm",
        "svg": "image/svg+xml",
        "webp": "image/webp",
        "png": "image/png",
        "txt": "text/plain; charset=utf-8",
    ]
}
