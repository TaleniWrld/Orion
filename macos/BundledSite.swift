import Foundation
import Network

/// Only bundled, read-only assets are served. No web API exposes student data.
/// A stable loopback origin keeps WebKit storage available between launches.
final class BundledSite {
    static let port: UInt16 = CommandLine.arguments.contains("--smoke-test") ? 48377 : 48376
    static let address = "127.0.0.1:\(port)"
    static let home = URL(string: "http://\(address)/")!
    private let listener: NWListener
    private let queue = DispatchQueue(label: "app.studyhall.static")
    private var assets: [String: Data] = [:]

    init() throws {
        guard let root = Bundle.main.resourceURL?.appendingPathComponent("site"),
              let files = FileManager.default.enumerator(at: root,
                  includingPropertiesForKeys: [.isRegularFileKey, .isSymbolicLinkKey], options: .skipsHiddenFiles)
        else { throw CocoaError(.fileNoSuchFile) }
        for case let file as URL in files {
            let info = try file.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
            guard info.isRegularFile == true, info.isSymbolicLink != true else { continue }
            let path = String(file.path.dropFirst(root.path.count))
            assets[path] = try Data(contentsOf: file)
        }
        guard let index = assets["/index.html"] else { throw CocoaError(.fileNoSuchFile) }
        assets["/"] = index

        let params = NWParameters.tcp
        params.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .init(rawValue: Self.port)!)
        params.requiredInterfaceType = .loopback
        listener = try NWListener(using: params)
    }

    func start(onReady: @escaping () -> Void, onFailure: @escaping (Error) -> Void) {
        listener.stateUpdateHandler = { state in
            switch state {
            case .ready: DispatchQueue.main.async { onReady() }
            case .failed(let error), .waiting(let error): DispatchQueue.main.async { onFailure(error) }
            default: break
            }
        }
        listener.newConnectionHandler = { [weak self] client in
            guard let self else { return }
            client.start(queue: self.queue)
            self.queue.asyncAfter(deadline: .now() + 15) { [weak client] in client?.cancel() }
            self.read(client, soFar: Data())
        }
        listener.start(queue: queue)
    }

    func stop() { listener.cancel() }

    static func isLocal(_ url: URL?) -> Bool {
        url?.scheme == "http" && url?.host == "127.0.0.1" && url?.port == Int(port)
    }

    private func read(_ client: NWConnection, soFar: Data) {
        client.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] chunk, _, done, error in
            guard let self, let chunk, error == nil else { client.cancel(); return }
            let bytes = soFar + chunk
            guard bytes.count <= 32768 else { client.cancel(); return }
            guard let delimiter = bytes.range(of: Data("\r\n\r\n".utf8)) else {
                if done { client.cancel() } else { self.read(client, soFar: bytes) }
                return
            }
            let header = String(decoding: bytes[..<delimiter.lowerBound], as: UTF8.self)
            let lines = header.components(separatedBy: "\r\n")
            let request = lines[0].split(separator: " ")
            var response: Data
            if request.count == 3, request[0] == "GET" || request[0] == "HEAD",
               lines.contains(where: { $0.lowercased() == "host: " + Self.address }),
               let path = request[1].split(separator: "?").first.map(String.init), let file = self.assets[path] {
                let type = Self.types[String(path.split(separator: ".").last ?? "")] ?? "text/html; charset=utf-8"
                let headers = [
                    "HTTP/1.1 200 OK", "Content-Type: \(type)", "Content-Length: \(file.count)",
                    "X-Content-Type-Options: nosniff", "Cache-Control: no-store", "Connection: close",
                    "Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; frame-ancestors 'none'; object-src 'none'",
                ]
                response = Data((headers.joined(separator: "\r\n") + "\r\n\r\n").utf8)
                if request[0] == "GET" { response.append(file) }
            } else {
                response = Data("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".utf8)
            }
            client.send(content: response, completion: .contentProcessed { _ in client.cancel() })
        }
    }

    private static let types = [
        "js": "text/javascript", "mjs": "text/javascript", "css": "text/css", "woff2": "font/woff2", "woff": "font/woff", "ttf": "font/ttf",
        "json": "application/json", "webmanifest": "application/manifest+json", "wasm": "application/wasm",
        "svg": "image/svg+xml", "webp": "image/webp", "png": "image/png", "txt": "text/plain; charset=utf-8",
    ]
}
