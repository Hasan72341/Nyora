package xyz.nyora.mobile

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class SourceRepositoryTest {
    private val link = "https://example.org/repo/catalogue.json"
    private val blocked = """{"deadSourceIds":[]}"""
    private fun catalogue(name: String = "One") = """{"sources":[{"id":"one","name":"$name","engine":"madara","domain":"example.org","lang":"en","status":"OK"}]}"""
    private class Storage {
        var text: String? = null
        var failWrite = false
        fun write(value: String) { check(!failWrite) { "disk full" }; text = value }
    }
    private fun repository(storage: Storage, fetch: (String, Int) -> String = { url, _ ->
        if (url.endsWith("blocked-sources.json")) blocked else catalogue()
    }, now: () -> Long = { 1000L }) =
        SourceRepository({ storage.text }, storage::write, { storage.text = null }, fetch, now)

    @Test fun firstRunDoesNotContainOrFetchAnySourcesUntilUserSuppliesALink() {
        var requests = 0
        val repo = repository(Storage(), { _, _ -> requests++; error("unexpected fetch") })
        assertNull(repo.current())
        assertFalse(JSONObject(repo.status()).getBoolean("active"))
        repo.refresh(ifStale = true)
        assertEquals(0, requests)
    }

    @Test fun validLinkActivatesRealCatalogueAndSurvivesOfflineProcessRestart() {
        val storage = Storage()
        val repo = repository(storage)
        assertTrue(JSONObject(repo.activate(link)).getBoolean("active"))
        assertEquals("data:one", repo.current()!!.catalogue.entries().single().id)
        val restarted = repository(storage, { _, _ -> error("offline") })
        assertEquals("One", restarted.current()!!.catalogue.entries().single().name)
        assertEquals(repo.current()!!.catalogueSha256, restarted.current()!!.catalogueSha256)
    }

    @Test fun badLinkJsonAndFailedWritesPreserveTheLastValidRepository() {
        val storage = Storage()
        repository(storage).activate(link)
        val original = storage.text
        for (invalid in listOf("http://example.org/catalogue.json", "file:///catalogue.json",
            "https://user:secret@example.org/catalogue.json", "https://example.org/catalogue.json#fragment")) {
            assertThrows(Exception::class.java) { repository(storage).activate(invalid) }
            assertEquals(original, storage.text)
        }
        val bad = repository(storage, { _, _ -> "{}" })
        assertThrows(Exception::class.java) { bad.activate(link) }
        assertEquals(original, storage.text)
        storage.failWrite = true
        assertThrows(Exception::class.java) { repository(storage).activate(link) }
        assertEquals(original, storage.text)
        assertNotNull(repository(storage).current())
    }

    @Test fun refreshUsesTheUserLinkAndRemovalNeverFallsBackToBundledSources() {
        val storage = Storage()
        var time = 1000L
        var requests = 0
        var name = "One"
        val repo = repository(storage, { url, _ ->
            requests++
            assertTrue(url.startsWith("https://example.org/repo/"))
            if (url.endsWith("blocked-sources.json")) blocked else catalogue(name)
        }, { time })
        repo.activate(link)
        repo.refresh(ifStale = true)
        assertEquals(2, requests)
        time += SourceRepository.DAY + 1
        name = "Updated"
        repo.refresh(ifStale = true)
        assertEquals("Updated", repo.current()!!.catalogue.entries().single().name)
        repo.remove()
        assertNull(storage.text)
        assertNull(repo.current())
        assertNull(repository(storage).current())
    }

    @Test fun corruptCacheAndOversizedOrInvalidUtf8DataCannotActivateSources() {
        val storage = Storage().also { it.text = """{"schemaVersion":1,"url":"bad"}""" }
        assertNull(repository(storage).current())
        assertThrows(Exception::class.java) { SourceRepository.readText("12345".byteInputStream(), 4) }
        assertThrows(Exception::class.java) { SourceRepository.readText(byteArrayOf(0xff.toByte()).inputStream(), 4) }
        repository(storage).activate(link)
        storage.text = storage.text!!.replace("\"catalogueSha256\":\"", "\"catalogueSha256\":\"corrupt")
        assertNull(repository(storage).current())
    }

    @Test fun failedAutomaticRefreshKeepsTheOfflineSnapshot() {
        val storage = Storage()
        repository(storage).activate(link)
        val offline = repository(storage, { _, _ -> error("offline") }, { SourceRepository.DAY + 2000 })
        val status = JSONObject(offline.refresh(ifStale = true))
        assertTrue(status.getBoolean("active"))
        assertTrue(status.has("warning"))
        assertFalse(status.has("error")) // Top-level error is reserved for failed bridge requests.
        assertNotNull(offline.current())
    }

    @Test fun aPendingDownloadCannotReactivateARemovedRepository() {
        val storage = Storage()
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        val failure = AtomicReference<Throwable?>()
        val repo = repository(storage, { url, _ ->
            entered.countDown()
            check(release.await(5, TimeUnit.SECONDS))
            if (url.endsWith("blocked-sources.json")) blocked else catalogue()
        })
        val thread = Thread { try { repo.activate(link) } catch (e: Throwable) { failure.set(e) } }
        thread.start()
        assertTrue(entered.await(5, TimeUnit.SECONDS))
        repo.remove()
        release.countDown()
        thread.join(5000)
        assertFalse(thread.isAlive)
        assertNotNull(failure.get())
        assertNull(repo.current())
        assertNull(storage.text)
    }
}
