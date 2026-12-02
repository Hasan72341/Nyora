package xyz.nyora.mobile

import android.content.Context
import android.net.Uri
import android.webkit.CookieManager
import android.webkit.WebSettings
import app.nyora.data.catalogue.ClientPlatform
import com.nyora.ios.engine.*
import java.io.File
import java.util.concurrent.TimeUnit
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

/** Each parser and reader image uses the on-device WebView profile's cookie store. */
class MobileEngine(private val context: Context) {
    private val cookies = CookieManager.getInstance()
    private val userAgent = WebSettings.getDefaultUserAgent(context)
    private val verified = context.getSharedPreferences("nyora-verified-hosts", Context.MODE_PRIVATE)
    fun saveVerification(url: String) {
        Uri.parse(url).host?.lowercase()?.let { verified.edit().putBoolean(it, true).apply() }
    }
    private val client = OkHttpClient.Builder()
        .addNetworkInterceptor { chain ->
            val req = chain.request()
            val consistent = if (verified.getBoolean(req.url.host, false)) req.newBuilder().header("User-Agent", userAgent).build() else req
            chain.proceed(consistent)
        }
        .callTimeout(60, TimeUnit.SECONDS)
        .cookieJar(object : CookieJar {
            override fun saveFromResponse(url: HttpUrl, cookiesToSave: List<Cookie>) {
                for (cookie in cookiesToSave) cookies.setCookie(url.toString(), cookie.toString())
                cookies.flush()
            }
            override fun loadForRequest(url: HttpUrl): List<Cookie> =
                cookies.getCookie(url.toString()).orEmpty().split(";").mapNotNull {
                    Cookie.parse(url, it.trim())
                }
        }).build()
    private fun resource(name: String) = context.assets.open("nyora/$name").bufferedReader().use { it.readText() }
    private val catalogue by lazy {
        val dead = JSONObject(resource("blocked-sources.json")).getJSONArray("deadSourceIds")
        DataDrivenCatalog(resource("catalogue.json"), (0 until dead.length()).map { dead.getString(it).uppercase() }.toSet(), ClientPlatform.ANDROID)
    }
    private val transport = EngineTransport { req ->
        val body = req.body?.toRequestBody(req.headers.entries.firstOrNull { it.key.equals("Content-Type", true) }?.value?.toMediaTypeOrNull())
        val builder = Request.Builder().url(req.url).method(req.method, body)
        req.headers.forEach { (key, value) -> builder.header(key, value) }
        client.newCall(builder.build()).execute().use { response ->
            NativeHttpResponse(response.code, response.headers.toMultimap().mapValues { it.value.joinToString(", ") },
                response.body.bytes(), response.header("Content-Type"), response.request.url.toString())
        }
    }
    private val engine by lazy {
        DataDrivenEngine(catalogue) { source ->
            app.nyora.data.engine.EngineRegistry.create(source.engineKey, source.definition, DeviceEngineContext(userAgent) { transport })
        }
    }
    fun request(path: String, params: Map<String, String>): String = engine.handle(path, params)
    fun sourceUrl(id: String) = "https://" + requireNotNull(catalogue.find(id)) { "Unknown source: $id" }.domain + "/"

    fun downloadImage(id: String, url: String, headers: Map<String, String>): String {
        val source = requireNotNull(catalogue.find(id)) { "Unknown source: $id" }
        val builder = Request.Builder().url(url).header("User-Agent", userAgent)
        val image = PageImage(source.imageHeaders + headers)
        image.outbound.forEach { (k,v) -> builder.header(k,v) }
        return client.newCall(builder.build()).execute().use { response ->
            check(response.isSuccessful && image.accepts(response.header("Content-Type"))) {
                "Image unavailable (HTTP ${response.code})"
            }
            val file = File.createTempFile("nyora-", ".image", context.cacheDir)
            try {
                file.outputStream().use { out -> response.body.byteStream().use { image.write(it, out) } }
                Uri.fromFile(file).toString()
            } catch (e: Throwable) { file.delete(); throw e }
        }
    }
}
