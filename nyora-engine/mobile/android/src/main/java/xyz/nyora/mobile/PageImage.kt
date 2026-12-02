package xyz.nyora.mobile

import java.io.InputStream
import java.io.OutputStream

internal class PageImage(headers: Map<String, String>) {
    private val keyNames = listOf("X-Nyora-Mangaplus-Key", "X-Nyora-Image-Key")
    val outbound = headers.filterKeys { name -> keyNames.none { it.equals(name, true) } }
    private val key = keyNames.firstNotNullOfOrNull { name ->
        headers.entries.firstOrNull { it.key.equals(name, true) && it.value.isNotEmpty() }?.value
    }?.let { hex ->
        require(hex.length % 2 == 0 && hex.all { it.digitToIntOrNull(16) != null }) { "Malformed image key" }
        hex.chunked(2).map { it.toInt(16) }.toIntArray()
    }
    fun accepts(type: String?): Boolean {
        val media = type?.substringBefore(';')?.trim()?.lowercase()
        return media?.startsWith("image/") == true || (key != null && (media == null || media == "application/octet-stream"))
    }
    fun write(input: InputStream, output: OutputStream) {
        val sequence = key ?: return input.copyTo(output).let { }
        val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
        var offset = 0
        while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            for (index in 0 until count) {
                buffer[index] = (buffer[index].toInt() xor sequence[offset]).toByte()
                offset = (offset + 1) % sequence.size
            }
            output.write(buffer, 0, count)
        }
    }
}
