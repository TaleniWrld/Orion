import SwiftUI
import UIKit
import WebKit

struct ContentView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> WebHostViewController {
        WebHostViewController()
    }

    func updateUIViewController(_ uiViewController: WebHostViewController, context: Context) {}
}

final class WebHostViewController: UIViewController, WKNavigationDelegate, WKDownloadDelegate {
    private var webView: WKWebView!
    private let bridge = NativeBridge()
    private var downloadDestinations: [ObjectIdentifier: URL] = [:]

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 6 / 255, green: 21 / 255, blue: 39 / 255, alpha: 1)

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.setURLSchemeHandler(BundledSchemeHandler(), forURLScheme: BundledSchemeHandler.scheme)
        config.allowsInlineMediaPlayback = true

        bridge.presenter = self
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "drive")
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "notifications")

        let wv = WKWebView(frame: view.bounds, configuration: config)
        wv.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        wv.navigationDelegate = self
        wv.isOpaque = false
        wv.backgroundColor = view.backgroundColor
        wv.scrollView.contentInsetAdjustmentBehavior = .automatic
        view.addSubview(wv)
        self.webView = wv

        wv.load(URLRequest(url: BundledSchemeHandler.home))
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        if navigationAction.shouldPerformDownload {
            decisionHandler(.download)
            return
        }
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        if BundledSchemeHandler.isBundled(url) || url.scheme == "blob" || url.scheme == "data" {
            decisionHandler(.allow)
            return
        }
        UIApplication.shared.open(url)
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(
        _ download: WKDownload,
        decideDestinationUsing response: URLResponse,
        suggestedFilename: String,
        completionHandler: @escaping (URL?) -> Void
    ) {
        let dest = FileManager.default.temporaryDirectory.appendingPathComponent(suggestedFilename)
        try? FileManager.default.removeItem(at: dest)
        downloadDestinations[ObjectIdentifier(download)] = dest
        completionHandler(dest)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let url = downloadDestinations.removeValue(forKey: ObjectIdentifier(download)) else { return }
        DispatchQueue.main.async {
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = self.view
            self.present(sheet, animated: true)
        }
    }
}
