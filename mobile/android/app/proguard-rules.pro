# Keep WebView JS bridge methods intact for release builds.
-keepclassmembers class app.orion.android.MainActivity$OrionBridge {
    @android.webkit.JavascriptInterface <methods>;
}
