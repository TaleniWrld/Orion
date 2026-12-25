package app.orion.android

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.MimeTypeMap
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.documentfile.provider.DocumentFile
import androidx.webkit.WebViewAssetLoader
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private var pendingExportBytes: ByteArray? = null
    private var pendingFolderPickId: String? = null
    private val ioExecutor = Executors.newSingleThreadExecutor()

    private val drivePrefs by lazy {
        getSharedPreferences("orion_drive", Context.MODE_PRIVATE)
    }

    private val filePickerLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        fileChooserCallback?.onReceiveValue(uris)
        fileChooserCallback = null
    }

    private val folderPickerLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocumentTree()
    ) { uri ->
        val reqId = pendingFolderPickId
        pendingFolderPickId = null
        if (reqId == null) return@registerForActivityResult
        if (uri == null) {
            resolveDrive(reqId, null, null)
            return@registerForActivityResult
        }
        try {
            val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            contentResolver.takePersistableUriPermission(uri, flags)
            val id = UUID.randomUUID().toString()
            drivePrefs.edit().putString(id, uri.toString()).apply()
            val name = DocumentFile.fromTreeUri(this, uri)?.name ?: "Synced folder"
            val result = JSONObject().put("id", id).put("name", name).toString()
            resolveDrive(reqId, result, null)
        } catch (e: Exception) {
            resolveDrive(reqId, null, e.message ?: "Could not access selected folder.")
        }
    }

    private val saveFileLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("*/*")
    ) { uri ->
        val bytes = pendingExportBytes
        pendingExportBytes = null
        if (uri != null && bytes != null) {
            contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
        }
    }

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { /* Result handled gracefully on next notification check */ }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ensureNotificationChannel()

        WindowCompat.setDecorFitsSystemWindows(window, true)
        window.statusBarColor = Color.parseColor("#061527")
        window.navigationBarColor = Color.parseColor("#061527")

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#061527"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.setSupportMultipleWindows(false)
            settings.mediaPlaybackRequiresUserGesture = false

            addJavascriptInterface(OrionBridge(this@MainActivity), "OrionAndroid")

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    return assetLoader.shouldInterceptRequest(request.url)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val uri = request.url
                    if (uri.host == "appassets.androidplatform.net") return false
                    if (uri.scheme == "blob" || uri.scheme == "data") return false
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    return true
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    view: WebView,
                    callback: ValueCallback<Array<Uri>>,
                    params: FileChooserParams
                ): Boolean {
                    fileChooserCallback?.onReceiveValue(null)
                    fileChooserCallback = callback
                    val intent = params.createIntent()
                    return try {
                        filePickerLauncher.launch(intent)
                        true
                    } catch (_: Exception) {
                        fileChooserCallback = null
                        false
                    }
                }
            }

            setDownloadListener { url, _, contentDisposition, mimeType, _ ->
                if (url.startsWith("data:")) {
                    val comma = url.indexOf(',')
                    if (comma != -1) {
                        val meta = url.substring(5, comma)
                        val payload = url.substring(comma + 1)
                        val bytes = if (meta.endsWith(";base64")) {
                            Base64.decode(payload, Base64.DEFAULT)
                        } else {
                            Uri.decode(payload).toByteArray(Charsets.UTF_8)
                        }
                        val guessed = MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType) ?: "bin"
                        val name = Regex("filename=\"?([^\";]+)\"?").find(contentDisposition ?: "")?.groupValues?.get(1)
                            ?: "orion-export.$guessed"
                        pendingExportBytes = bytes
                        saveFileLauncher.launch(name)
                    }
                }
            }
        }

        setContentView(webView)
        webView.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })
    }

    override fun onDestroy() {
        ioExecutor.shutdown()
        super.onDestroy()
    }

    private fun resolveDrive(reqId: String, resultJson: String?, errorMsg: String?) {
        val safeId = JSONObject.quote(reqId)
        val safeResult = if (resultJson == null) "null" else JSONObject.quote(resultJson)
        val safeError = if (errorMsg == null) "null" else JSONObject.quote(errorMsg)
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__orionDriveCallback && window.__orionDriveCallback($safeId, $safeResult, $safeError)",
                null
            )
        }
    }

    private fun sha256Tag(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        val hex = digest.joinToString("") { "%02x".format(it) }
        return "\"$hex\""
    }

    private fun readBytesCapped(uri: Uri): ByteArray {
        val out = ByteArrayOutputStream()
        val buf = ByteArray(16384)
        contentResolver.openInputStream(uri)?.use { input ->
            while (true) {
                val read = input.read(buf)
                if (read <= 0) break
                if (out.size() + read > MAX_SYNC_BYTES) {
                    throw IllegalStateException("This workspace exceeds the 64 MB sync limit.")
                }
                out.write(buf, 0, read)
            }
        } ?: throw IllegalStateException("Could not open sync archive.")
        return out.toByteArray()
    }

    private fun performDriveIO(action: String, payload: JSONObject): JSONObject {
        val id = payload.optString("id")
        val uriString = drivePrefs.getString(id, null)
            ?: throw IllegalStateException("Reconnect your synced folder in Settings.")
        val tree = DocumentFile.fromTreeUri(this, Uri.parse(uriString))
            ?: throw IllegalStateException("Folder access paused. Reconnect your synced folder.")
        if (!tree.canRead() || !tree.canWrite()) {
            throw IllegalStateException("Folder access paused. Reconnect your synced folder.")
        }

        val primary = tree.findFile(PRIMARY_SYNC_FILE)
        val legacy = tree.findFile(LEGACY_SYNC_FILE)
        if (primary != null && legacy != null) {
            throw IllegalStateException("Two sync archives found. Keep just one in this folder before continuing.")
        }
        val target = legacy ?: primary
        val existingBytes = target?.let { readBytesCapped(it.uri) }
        val currentTag = if (existingBytes != null) sha256Tag(existingBytes) else "\"empty\""

        return when (action) {
            "HEAD" -> JSONObject().put("tag", currentTag)
            "GET" -> {
                val res = JSONObject().put("tag", currentTag)
                if (existingBytes != null) {
                    res.put("content", Base64.encodeToString(existingBytes, Base64.NO_WRAP))
                }
                res
            }
            "PUT" -> {
                val expected = payload.optString("revision")
                if (expected != currentTag) {
                    throw IllegalStateException("The folder copy changed. Check both copies again.")
                }
                val b64 = payload.optString("content")
                val bytes = Base64.decode(b64, Base64.DEFAULT)
                if (bytes.size > MAX_SYNC_BYTES) {
                    throw IllegalStateException("This workspace exceeds the 64 MB sync limit.")
                }
                val dest = target ?: tree.createFile("application/zip", PRIMARY_SYNC_FILE)
                    ?: throw IllegalStateException("Could not create sync archive in folder.")
                contentResolver.openOutputStream(dest.uri, "wt")?.use { out ->
                    out.write(bytes)
                    out.flush()
                } ?: throw IllegalStateException("Could not write sync archive.")
                JSONObject().put("tag", sha256Tag(bytes))
            }
            else -> throw IllegalArgumentException("Unknown drive action.")
        }
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                ReminderReceiver.CHANNEL_ID,
                "Assessment Reminders",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Offline deadline alerts scheduled by Orion."
            }
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.createNotificationChannel(channel)
        }
    }

    class OrionBridge(private val activity: MainActivity) {
        @JavascriptInterface
        fun driveRequest(reqId: String, json: String) {
            val payload = try { JSONObject(json) } catch (_: Exception) {
                activity.resolveDrive(reqId, null, "Invalid folder sync request.")
                return
            }
            val action = payload.optString("action")
            when (action) {
                "pick" -> activity.runOnUiThread {
                    activity.pendingFolderPickId = reqId
                    try {
                        activity.folderPickerLauncher.launch(null)
                    } catch (e: Exception) {
                        activity.pendingFolderPickId = null
                        activity.resolveDrive(reqId, null, e.message ?: "Folder picker unavailable.")
                    }
                }
                "forget" -> {
                    val id = payload.optString("id")
                    val uriString = activity.drivePrefs.getString(id, null)
                    activity.drivePrefs.edit().remove(id).apply()
                    if (uriString != null) {
                        try {
                            val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            activity.contentResolver.releasePersistableUriPermission(Uri.parse(uriString), flags)
                        } catch (_: Exception) { /* Already released */ }
                    }
                    activity.resolveDrive(reqId, "true", null)
                }
                "HEAD", "GET", "PUT" -> activity.ioExecutor.execute {
                    try {
                        val result = activity.performDriveIO(action, payload)
                        activity.resolveDrive(reqId, result.toString(), null)
                    } catch (e: Exception) {
                        activity.resolveDrive(reqId, null, e.message ?: "Folder sync failed.")
                    }
                }
                else -> activity.resolveDrive(reqId, null, "Unknown folder sync action.")
            }
        }

        @JavascriptInterface
        fun requestNotificationPermission() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val granted = ContextCompat.checkSelfPermission(
                    activity,
                    Manifest.permission.POST_NOTIFICATIONS
                ) == PackageManager.PERMISSION_GRANTED
                if (!granted) {
                    activity.runOnUiThread {
                        activity.notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                    }
                }
            }
        }

        @JavascriptInterface
        fun scheduleNotifications(json: String) {
            val alarmManager = activity.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val items = try { JSONArray(json) } catch (_: Exception) { return }
            val now = System.currentTimeMillis()
            val limit = minOf(items.length(), 60)
            for (i in 0 until limit) {
                val obj = items.optJSONObject(i) ?: continue
                val id = obj.optString("id")
                val title = obj.optString("title")
                val body = obj.optString("body")
                val at = obj.optLong("at", 0L)
                if (id.isEmpty() || at <= now) continue
                val intent = Intent(activity, ReminderReceiver::class.java).apply {
                    putExtra("id", id.hashCode())
                    putExtra("title", title)
                    putExtra("body", body)
                }
                val pending = PendingIntent.getBroadcast(
                    activity,
                    id.hashCode(),
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
            }
        }

        @JavascriptInterface
        fun saveExport(filename: String, base64: String) {
            val bytes = try { Base64.decode(base64, Base64.DEFAULT) } catch (_: Exception) { return }
            activity.runOnUiThread {
                activity.pendingExportBytes = bytes
                activity.saveFileLauncher.launch(filename.ifBlank { "orion-export.zip" })
            }
        }
    }

    companion object {
        private const val PRIMARY_SYNC_FILE = "Orion.sync.zip"
        private const val LEGACY_SYNC_FILE = "Studyhall.sync.zip"
        private const val MAX_SYNC_BYTES = 64 * 1024 * 1024
    }
}
