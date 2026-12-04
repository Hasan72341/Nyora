package xyz.nyora.mobile

import app.nyora.data.catalogue.ClientPlatform
import com.nyora.ios.engine.DataDrivenCatalog
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.URI
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.security.MessageDigest
import org.json.JSONObject

/** Source definitions are user-linked data. Nothing is bundled or fetched before activation. */
class SourceRepository(
    private val readCache: () -> String?,
    private val writeCache: (String) -> Unit,
    private val deleteCache: () -> Unit,
    private val fetch: (String, Int) -> String,
    private val now: () -> Long = System::currentTimeMillis,
) {
    data class Snapshot(
        val url: String, val catalogueJson: String, val blockedJson: String,
        val catalogue: DataDrivenCatalog, val catalogueSha256: String,
        val blockedSha256: String, val checkedAt: Long,
    )
    private var generation = 0L
    private var lastError: String? = null
    private var snapshot: Snapshot? = try {
        readCache()?.let { cached ->
            require(cached.toByteArray().size <= MAX_CACHE) { "Source repository cache is too large" }
            val doc = JSONObject(cached)
            require(doc.getInt("schemaVersion") == 1) { "Unsupported repository cache" }
            parse(doc.getString("url"), doc.getString("catalogue"), doc.getString("blocked"), doc.getLong("checkedAt")).also {
                require(it.catalogueSha256 == doc.getString("catalogueSha256") &&
                    it.blockedSha256 == doc.getString("blockedSha256")) { "Source repository cache checksum mismatch" }
            }
        }
    } catch (_: Exception) {
        lastError = "The saved repository could not be loaded. Add its link again."
        null
    }

    @Synchronized fun current(): Snapshot? = snapshot

    @Synchronized fun status(): String = JSONObject().apply {
        put("mode", "repository-link")
        put("active", snapshot != null)
        snapshot?.let {
            put("url", it.url)
            put("catalogueSha256", it.catalogueSha256)
            put("blockedSha256", it.blockedSha256)
            put("sourceCount", it.catalogue.entries().size)
            put("checkedAt", it.checkedAt)
        }
        lastError?.let { put("warning", it) }
    }.toString()

    fun activate(url: String): String = update(url, null)

    private fun update(url: String, expected: Snapshot?): String {
        val link = validateUrl(url)
        val token = synchronized(this) {
            require(expected == null || snapshot === expected) { "The source repository changed; try again" }
            ++generation
        }
        val catalogue = fetch(link, MAX_CATALOGUE)
        val blocked = fetch(URI(link).resolve("blocked-sources.json").toString(), MAX_BLOCKED)
        val candidate = parse(link, catalogue, blocked, now())
        val cached = JSONObject().apply {
            put("schemaVersion", 1)
            put("url", candidate.url)
            put("catalogue", candidate.catalogueJson)
            put("blocked", candidate.blockedJson)
            put("catalogueSha256", candidate.catalogueSha256)
            put("blockedSha256", candidate.blockedSha256)
            put("checkedAt", candidate.checkedAt)
        }.toString()
        require(cached.toByteArray().size <= MAX_CACHE) { "Source repository cache is too large" }
        synchronized(this) {
            check(token == generation) { "The source repository changed; try again" }
            // Publish only after the atomic persistent write succeeds.
            writeCache(cached)
            snapshot = candidate
            lastError = null
        }
        return status()
    }

    fun refresh(ifStale: Boolean = false): String {
        val existing = current()
        if (existing == null) {
            require(ifStale) { "Add a source repository link first" }
            return status()
        }
        if (ifStale && now() - existing.checkedAt in 0 until DAY) return status()
        return try {
            update(existing.url, existing)
        } catch (error: Exception) {
            if (!ifStale) throw error
            synchronized(this) {
                if (snapshot === existing) lastError = "Refresh failed. The last saved sources are still available."
            }
            status()
        }
    }

    @Synchronized fun remove(): String {
        ++generation
        deleteCache()
        snapshot = null
        lastError = null
        return status()
    }

    private fun parse(url: String, catalogue: String, blocked: String, checkedAt: Long): Snapshot {
        require(catalogue.toByteArray().size <= MAX_CATALOGUE && blocked.toByteArray().size <= MAX_BLOCKED) {
            "Source repository download is too large"
        }
        require(checkedAt >= 0) { "Invalid repository check time" }
        val rows = JSONObject(blocked).getJSONArray("deadSourceIds")
        require(rows.length() <= 20000) { "Blocked-source list is too large" }
        val ids = (0 until rows.length()).map { index ->
            rows.getString(index).also {
                require(it.matches(Regex("[A-Za-z0-9][A-Za-z0-9._-]*"))) { "Invalid blocked source identity" }
            }.uppercase()
        }.toSet()
        return Snapshot(validateUrl(url), catalogue, blocked,
            DataDrivenCatalog(catalogue, ids, ClientPlatform.ANDROID),
            digest(catalogue), digest(blocked), checkedAt)
    }

    companion object {
        const val MAX_CATALOGUE = 8 * 1024 * 1024
        const val MAX_BLOCKED = 2 * 1024 * 1024
        const val MAX_CACHE = 32 * 1024 * 1024
        const val DAY = 24 * 60 * 60 * 1000L

        fun validateUrl(value: String): String {
            val link = value.trim()
            require(link.length in 1..2048) { "Add a source catalogue JSON link" }
            val uri = URI(link)
            require(uri.scheme.equals("https", true) && !uri.host.isNullOrBlank() &&
                uri.rawUserInfo == null && uri.rawFragment == null &&
                uri.path.orEmpty().endsWith(".json", true)) {
                "Use an HTTPS catalogue JSON link without login details or a fragment"
            }
            return uri.toASCIIString()
        }

        fun readText(input: InputStream, limit: Int): String {
            val bytes = ByteArrayOutputStream()
            val buffer = ByteArray(16384)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                if (count == 0) continue
                require(bytes.size().toLong() + count <= limit) { "Source repository download is too large" }
                bytes.write(buffer, 0, count)
            }
            return Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes.toByteArray())).toString()
        }

        private fun digest(text: String): String = MessageDigest.getInstance("SHA-256")
            .digest(text.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
    }
}
