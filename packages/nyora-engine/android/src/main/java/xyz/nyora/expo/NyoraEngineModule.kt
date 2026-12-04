package xyz.nyora.expo

import android.app.AlertDialog
import android.webkit.CookieManager
import android.webkit.WebView
import android.webkit.WebViewClient
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors
import xyz.nyora.mobile.MobileEngine

class NyoraEngineModule : Module() {
    private val context get() = requireNotNull(appContext.reactContext).applicationContext
    private val engine by lazy { MobileEngine(context) }
    private val workers = Executors.newFixedThreadPool(4)
    private fun work(promise: Promise, block: () -> String) {
        workers.execute {
            try { promise.resolve(block()) }
            catch (error: Exception) { promise.reject("ENGINE_REQUEST_FAILED", error.message, error) }
        }
    }
    override fun definition() = ModuleDefinition {
        Name("NyoraMobileEngine")
        AsyncFunction("request") { path: String, params: Map<String, String>, promise: Promise ->
            work(promise) {
                require(path.trim('/') in routes) { "Unknown or read-only engine path: $path" }
                engine.request(path, params)
            }
        }
        AsyncFunction("metadata") { promise: Promise ->
            work(promise) { context.assets.open("nyora-sdk/manifest.json").bufferedReader().use { it.readText() } }
        }
        AsyncFunction("downloadImage") { id: String, url: String, headers: Map<String, String>, promise: Promise ->
            work(promise) { engine.downloadImage(id, url, headers) }
        }
        AsyncFunction("verifySource") { id: String, promise: Promise ->
            workers.execute {
                try {
                    val url = engine.sourceUrl(id)
                    val activity = requireNotNull(appContext.currentActivity) { "No active verification window" }
                    activity.runOnUiThread {
                        try {
                            val web = WebView(activity)
                            web.settings.javaScriptEnabled = true
                            web.settings.domStorageEnabled = true
                            web.settings.allowFileAccess = false
                            web.settings.allowContentAccess = false
                            web.webViewClient = WebViewClient()
                            val dialog = AlertDialog.Builder(activity).setTitle("Source verification").setView(web)
                                .setPositiveButton("Done") { _, _ ->
                                    CookieManager.getInstance().flush()
                                    engine.saveVerification(url)
                                    web.url?.let(engine::saveVerification)
                                    promise.resolve(null)
                                }
                                .setNegativeButton("Cancel") { _, _ -> promise.reject("CANCELLED", "Verification cancelled", null) }
                                .setOnCancelListener { promise.reject("CANCELLED", "Verification cancelled", null) }.create()
                            dialog.setOnDismissListener { web.stopLoading(); web.destroy() }
                            dialog.show()
                            web.loadUrl(url)
                        } catch (error: Exception) { promise.reject("ENGINE_REQUEST_FAILED", error.message, error) }
                    }
                } catch (error: Exception) { promise.reject("ENGINE_REQUEST_FAILED", error.message, error) }
            }
        }
        OnDestroy { workers.shutdown() }
    }
    companion object {
        private val routes = setOf("sources/repository", "sources/catalog", "sources/audit", "sources/popular", "sources/latest",
            "sources/search", "sources/filters", "sources/headers", "manga/details", "manga/pages")
    }
}
