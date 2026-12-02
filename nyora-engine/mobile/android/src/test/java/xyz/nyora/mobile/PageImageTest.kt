package xyz.nyora.mobile

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream

class PageImageTest {
    @Test fun decodeSourceProvidedPageAndKeepKeysOffNetwork() {
        val image = PageImage(mapOf("x-nyora-mangaplus-key" to "ab02", "X-Nyora-Image-Key" to "ff", "Referer" to "site"))
        assertEquals(mapOf("Referer" to "site"), image.outbound)
        assertTrue(image.accepts("application/octet-stream"))
        val output = ByteArrayOutputStream()
        image.write(byteArrayOf(0x54, 0xda.toByte(), 0x54, 0xe2.toByte()).inputStream(), output)
        assertArrayEquals(byteArrayOf(0xff.toByte(), 0xd8.toByte(), 0xff.toByte(), 0xe0.toByte()), output.toByteArray())
        assertFalse(PageImage(emptyMap()).accepts("text/html"))
    }
}
