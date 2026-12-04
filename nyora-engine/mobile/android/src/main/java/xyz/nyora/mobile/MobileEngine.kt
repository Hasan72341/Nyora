package xyz.nyora.mobile

import android.content.Context
import android.net.Uri
import android.webkit.CookieManager
import android.webkit.WebSettings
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

    private val repositoryClient = OkHttpClient.Builder()
        .callTimeout(20, TimeUnit.SECONDS).followSslRedirects(false).build()
    private val repository by lazy {
        val file = File(context.filesDir, "nyora-source-repository.json")
        val cache = android.util.AtomicFile(file)
        SourceRepository(
            readCache = {
                try { cache.openRead().use { SourceRepository.readText(it, SourceRepository.MAX_CACHE) } }
                catch (_: java.io.FileNotFoundException) { null }
            },
            writeCache = { json ->
                val output = cache.startWrite()
                try {
                    output.write(json.toByteArray(Charsets.UTF_8))
                    cache.finishWrite(output)
                    check(cache.openRead().use { SourceRepository.readText(it, SourceRepository.MAX_CACHE) } == json) {
                        "The source repository could not be saved"
                    }
                } catch (error: Throwable) {
                    cache.failWrite(output)
                    throw error
                }
            },
            deleteCache = {
                cache.delete()
                check(listOf(file, File(file.path + ".bak"), File(file.path + ".new")).none { it.exists() }) {
                    "The source repository could not be removed"
                }
            },
            fetch = { url, limit ->
                repositoryClient.newCall(Request.Builder().url(url).build()).execute().use { response ->
                    check(response.isSuccessful && response.request.url.isHttps) {
                        "Source repository unavailable (HTTP ${response.code})"
                    }
                    require(response.body.contentLength() <= limit) { "Source repository download is too large" }
                    response.body.byteStream().use { SourceRepository.readText(it, limit) }
                }
            },
        )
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

    private var session: Pair<SourceRepository.Snapshot, DataDrivenEngine>? = null
    @Synchronized private fun currentEngine(): DataDrivenEngine {
        val snapshot = requireNotNull(repository.current()) { "Add a source repository link to activate online sources" }
        session?.takeIf { it.first === snapshot }?.let { return it.second }
        val value = DataDrivenEngine(snapshot.catalogue) { source ->
            app.nyora.data.engine.EngineRegistry.create(source.engineKey, source.definition, DeviceEngineContext(userAgent) { transport })
        }
        session = snapshot to value
        return value
    }
    fun request(path: String, params: Map<String, String>): String {
        val route = path.trim('/')
        if (route == "sources/repository") return when (params["action"] ?: "status") {
            "status" -> repository.status()
            "activate" -> repository.activate(requireNotNull(params["url"]) { "Add a source catalogue JSON link" })
            "refresh" -> repository.refresh()
            "sync" -> repository.refresh(ifStale = true)
            "remove" -> repository.remove()
            else -> throw IllegalArgumentException("Unknown repository action")
        }
        if (route == "sources/catalog") {
            val result = if (repository.current() == null) JSONObject().put("entries", org.json.JSONArray())
                else JSONObject(currentEngine().handle(route, params))
            return result.put("repository", JSONObject(repository.status())).toString()
        }
        return currentEngine().handle(route, params)
    }
    private fun source(id: String) = requireNotNull(
        requireNotNull(repository.current()) { "Add a source repository link to activate online sources" }.catalogue.find(id)
    ) { "Unknown source: $id" }
    fun sourceUrl(id: String) = "https://" + source(id).domain + "/"

    fun downloadImage(id: String, url: String, headers: Map<String, String>): String {
        val source = source(id)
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
