import AppKit
import WebKit

@MainActor
final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandler {
    let testing = CommandLine.arguments.contains("--smoke-test")
    private let reminders = Reminders()
    private var site: BundledSite?
    private var window: NSWindow!
    private var web: WKWebView!
    private var widgets: NSPanel?
    private var downloads: [ObjectIdentifier: (temporary: URL, destination: URL)] = [:]

    func applicationDidFinishLaunching(_ notification: Notification) {
        do {
            let server = try BundledSite()
            site = server
            server.start(onReady: { [weak self] in self?.load() }, onFailure: { [weak self] error in
                self?.fail("Cannot start the offline site on port \(BundledSite.port). If Orion is already running, switch to that window. \(error.localizedDescription)")
            })
            if testing {
                DispatchQueue.main.asyncAfter(deadline: .now() + 25) { self.fail("Smoke test timed out.") }
            }
        } catch { fail(error.localizedDescription) }
    }

    private func load() {
        guard web == nil else { return }
        let config = WKWebViewConfiguration()
        reminders.testing = testing
        config.userContentController.add(reminders, name: "studyhall")
        config.userContentController.add(self, name: "widgets")
        config.userContentController.addScriptMessageHandler(Drive(), contentWorld: .page, name: "drive")
        if testing { config.websiteDataStore = .nonPersistent() }
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1260, height: 820), configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        if !testing {
            setupMenu()
            let frame = NSScreen.main?.visibleFrame ?? web.frame
            let size = NSSize(width: min(1340, frame.width * 0.94), height: min(920, frame.height * 0.90))
            window = NSWindow(contentRect: NSRect(origin: .zero, size: size),
                styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
            window.title = "Orion"
            window.minSize = NSSize(width: 450, height: 500)
            window.contentView = web
            window.isReleasedWhenClosed = false
            window.center()
            window.setFrameAutosaveName("Orion")
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
        web.load(URLRequest(url: BundledSite.home))
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.webView === web, message.frameInfo.isMainFrame, BundledSite.isLocal(message.frameInfo.request.url),
              message.name == "widgets", message.body as? String == "show" else { return }
        if let widgets { widgets.orderFrontRegardless(); return }
        let panel = NSPanel(contentRect: NSRect(x: 100, y: 160, width: 370, height: 580),
            styleMask: [.titled, .closable, .resizable, .utilityWindow], backing: .buffered, defer: false)
        let view = WKWebView(frame: .zero, configuration: web.configuration)
        view.navigationDelegate = self
        panel.contentView = view
        panel.title = "Orion · Today"
        panel.isFloatingPanel = true
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.minSize = NSSize(width: 300, height: 260)
        widgets = panel
        view.load(URLRequest(url: BundledSite.home.appending(queryItems: [URLQueryItem(name:"widgets", value:"1")])))
        if !testing { panel.orderFrontRegardless() }
    }

    private func setupMenu() {
        let bar = NSMenu()
        func section(_ title: String) -> NSMenu {
            let item = bar.addItem(withTitle: title, action: nil, keyEquivalent: "")
            let menu = NSMenu(title: title)
            item.submenu = menu
            return menu
        }
        let main = section("Orion")
        main.addItem(withTitle: "About Orion", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        main.addItem(.separator())
        main.addItem(withTitle: "Hide Orion", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        main.addItem(withTitle: "Quit Orion", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let edit = section("Edit")
        for (name, action, key) in [
            ("Undo", "undo:", "z"), ("Redo", "redo:", "Z"), ("Cut", "cut:", "x"),
            ("Copy", "copy:", "c"), ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")
        ] { edit.addItem(withTitle: name, action: NSSelectorFromString(action), keyEquivalent: key) }
        let windows = section("Window")
        windows.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        windows.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        NSApp.windowsMenu = windows
        NSApp.mainMenu = bar
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { !testing }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard let job = reminders.lastUpdate else { return .terminateNow }
        Task {
            await job.value
            sender.reply(toApplicationShouldTerminate: true)
        }
        return .terminateLater
    }

    func applicationWillTerminate(_ notification: Notification) { site?.stop() }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        let ownedBlob = url.absoluteString.hasPrefix("blob:" + BundledSite.home.absoluteString)
        if action.shouldPerformDownload && (ownedBlob || BundledSite.isLocal(url)) {
            decisionHandler(.download)
        } else if BundledSite.isLocal(url) && action.targetFrame?.isMainFrame == true {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
            guard !testing, action.navigationType == .linkActivated, action.sourceFrame.isMainFrame,
                  ["https", "http", "mailto", "tel"].contains(url.scheme?.lowercased() ?? "") else { return }
            NSWorkspace.shared.open(url)
        }
    }

    func webView(_ view: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard !testing, frame.isMainFrame else { completionHandler(nil); return }
        let panel = NSOpenPanel()
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { response in completionHandler(response == .OK ? panel.urls : nil) }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                  completionHandler: @escaping (URL?) -> Void) {
        if testing {
            let temp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            downloads[ObjectIdentifier(download)] = (temp, temp.appendingPathExtension("txt"))
            completionHandler(temp)
            return
        }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = (suggestedFilename as NSString).lastPathComponent
        panel.beginSheetModal(for: window) { [weak self] result in
            guard let self, result == .OK, let target = panel.url else { completionHandler(nil); return }
            // WKDownload must receive a previously nonexistent URL. Stage it
            // next to the chosen destination until the entire file is ready.
            let temp = target.deletingLastPathComponent().appendingPathComponent(".studyhall-\(UUID().uuidString)")
            self.downloads[ObjectIdentifier(download)] = (temp, target)
            completionHandler(temp)
        }
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let (temp, target) = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let manager = FileManager.default
        do {
            if manager.fileExists(atPath: target.path) { _ = try manager.replaceItemAt(target, withItemAt: temp) }
            else { try manager.moveItem(at: temp, to: target) }
            if testing {
                defer { try? manager.removeItem(at: target) }
                let bytes = try Data(contentsOf: target)
                guard bytes == Data("demo".utf8) else { fail("Wrong export contents"); return }
                web.evaluateJavaScript("window.dispatchEvent(new Event('test-download'))", completionHandler: nil)
            }
        } catch {
            try? manager.removeItem(at: temp)
            if testing { fail(error.localizedDescription); return }
            NSApp.presentError(error)
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        guard let item = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        try? FileManager.default.removeItem(at: item.temporary)
        if testing { fail(error.localizedDescription); return }
        NSApp.presentError(error)
    }

    func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { fail(error.localizedDescription) }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        guard testing else { return }
        if view !== web {
            view.callAsyncJavaScript(#"""
                for(let i=0; i<50 && !document.querySelector('.floating .widgets'); i++)
                    await new Promise(resolve=>setTimeout(resolve,80))
                if(!document.querySelector('.floating .widgets') || localStorage.getItem('check') !== 'pass')
                    throw Error([location.href,document.title,localStorage.getItem('check'),document.body.innerText.slice(0,120)].join(' | '))
                return true
            """#, arguments: [:], in: nil, in: .page) { result in
                switch result {
                case .success:
                    self.web.evaluateJavaScript("window.dispatchEvent(new Event('widget-ready'))", completionHandler: nil)
                case .failure(let error): self.fail("Widget check failed: "+String(describing:error))
                }
            }
            return
        }
        view.callAsyncJavaScript(Self.smoke, arguments: [:], in: nil, in: .page) { result in
            switch result {
            case .success(let value):
                print("Orion smoke test passed:", value)
                NSApp.terminate(nil)
            case .failure(let error): self.fail(String(describing: error))
            }
        }
    }

    // Exercise a real PDF import using a synthetic file and a temporary data store.
    private static let smoke = #"""
      const pause = n => new Promise(r => setTimeout(r, n))
      for (let i = 0; i < 60 && !document.querySelector('#root button'); i++) await pause(100)
      if (!document.querySelector('#root button')) throw Error('React did not start')
      if (!crypto.randomUUID) throw Error('No secure context')
      const drive = window.webkit.messageHandlers.drive
      const {id} = await drive.postMessage({action:'pick'})
      try {
        const request = (action,extra={}) => drive.postMessage({action,id,...extra})
        const {tag:revision} = await request('HEAD')
        if(revision !== '"empty"') throw Error('Test folder was not empty')
        const content = btoa('test workspace')
        const {tag} = await request('PUT',{revision,content})
        let blocked=false
        try { await request('PUT',{revision,content:btoa('stale')}) } catch { blocked=true }
        const read = await request('GET')
        if(!blocked || read.tag!==tag || read.content!==content) throw Error('Folder conflict or read failed')
      } finally { await drive.postMessage({action:'forget',id}) }
      const skip = document.querySelector('.skip-tour')
      if (!skip) throw Error('First-run guide did not open')
      skip.click()
      await pause(80)
      if (!document.querySelector('.first-course') || document.querySelector('.course-nav button')) throw Error('Example remained after tour')
      const clickButton = async text => {
        for(let i=0;i<40;i++){
          const button = [...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text && !b.disabled)
          if(button){ button.click(); await pause(60); return }
          await pause(60)
        }
        throw Error('Missing '+text+' / '+document.querySelector('dialog')?.innerText)
      }
      for(const name of ['Settings','Cloud sync','Choose synced folder','Save and connect','Sync now']) await clickButton(name)
      const link = JSON.parse(localStorage.getItem('studyhall:cloud-v1'))
      const zip = await drive.postMessage({action:'GET',id:link.id})
      if(zip.tag!==link.revision || !atob(zip.content).startsWith('PK')) throw Error('Folder backup failed')
      await clickButton('Disconnect this device')
      if(localStorage.getItem('studyhall:cloud-v1')) throw Error('Link not cleared')
      document.querySelector('dialog button[aria-label="Close"]').click()
      await pause(80)
      localStorage.setItem('check','pass')
      if (localStorage.getItem('check') !== 'pass') throw Error('Missing local storage')
      await new Promise((resolve,reject) => {
        const request = indexedDB.open('studyhall-check',1)
        request.onsuccess = () => {request.result.close();resolve()}
        request.onerror = () => reject('No IndexedDB')
      })
      await new Promise(resolve => {
        window.addEventListener('studyhall-notifications', resolve, {once:true})
        window.webkit.messageHandlers.studyhall.postMessage({action:'status'})
      })
      await new Promise((resolve,reject) => {
        window.addEventListener('widget-ready',resolve,{once:true})
        window.webkit.messageHandlers.widgets.postMessage('show')
        setTimeout(()=>reject('Widget timed out'),6000)
      })
      const body = 'BT /F1 16 Tf 30 230 Td (Course Title: Applied Geography) Tj ET'
      const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
        '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R /MediaBox [0 0 380 300] >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        '<< /Length '+body.length+' >>\nstream\n'+body+'\nendstream'
      ]
      let pdf = '%PDF-1.4\n', xref = 'xref\n0 6\n0000000000 65535 f \n'
      objects.forEach((item, i) => {
        xref += String(pdf.length).padStart(10,'0') + ' 00000 n \n'
        pdf += (i+1)+' 0 obj\n'+item+'\nendobj\n'
      })
      pdf += xref + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF'
      document.querySelector('.upload-side').click()
      await pause(80)
      const uploader = document.querySelector('input[aria-label="Outline file"]')
      const transfer = new DataTransfer()
      transfer.items.add(new File([pdf],'example.pdf',{type:'application/pdf'}))
      uploader.files = transfer.files
      uploader.dispatchEvent(new Event('change',{bubbles:true}))
      for (let i=0;i<80 && !document.querySelector('.review input');i++) await pause(100)
      const course = document.querySelector('.review input')?.value
      if(course !== 'Applied Geography') throw Error('PDF failed: ' + document.querySelector('dialog')?.innerText)
      await new Promise((resolve,reject) => {
        window.addEventListener('test-download', resolve, {once:true})
        const a = document.createElement('a')
        a.download = 'sample.txt'
        a.href = URL.createObjectURL(new Blob(['demo']))
        a.click()
        setTimeout(() => reject('Blob download did not reach the native save delegate'),3000)
      })
      return [document.title, course, location.origin, 'folder read/write/conflict, widgets and export contents verified']
    """#

    private func fail(_ message: String) {
        if testing { FileHandle.standardError.write(Data((message + "\n").utf8)); exit(1) }
        let alert = NSAlert()
        alert.messageText = "Orion couldn’t open"
        alert.informativeText = message
        alert.runModal()
        NSApp.terminate(nil)
    }
}

MainActor.assumeIsolated {
    let app = NSApplication.shared
    let delegate = App()
    app.setActivationPolicy(delegate.testing ? .accessory : .regular)
    app.delegate = delegate
    withExtendedLifetime(delegate) { app.run() }
}
