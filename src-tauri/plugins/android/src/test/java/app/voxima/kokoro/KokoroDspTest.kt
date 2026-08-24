package app.voxima.kokoro

import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.file.Files
import org.junit.Assert.assertEquals
import org.junit.Test

class KokoroDspTest {
    @Test
    fun wavProducesMonoPcmHeaderAndClampsSamples() {
        val directory = Files.createTempDirectory("voxima-dsp").toFile()
        directory.resolve("istft_Wr_f32.bin").writeBytes(ByteArray(880))
        directory.resolve("istft_Wi_f32.bin").writeBytes(ByteArray(880))
        val wav = KokoroDsp(directory).wav(floatArrayOf(-2f, 0f, 2f))
        val buffer = ByteBuffer.wrap(wav).order(ByteOrder.LITTLE_ENDIAN)

        assertEquals("RIFF", String(wav, 0, 4, Charsets.US_ASCII))
        assertEquals("WAVE", String(wav, 8, 4, Charsets.US_ASCII))
        assertEquals(1, buffer.getShort(22).toInt())
        assertEquals(KokoroDsp.SAMPLE_RATE, buffer.getInt(24))
        assertEquals(6, buffer.getInt(40))
        assertEquals(Short.MIN_VALUE + 1, buffer.getShort(44).toInt())
        assertEquals(0, buffer.getShort(46).toInt())
        assertEquals(Short.MAX_VALUE.toInt(), buffer.getShort(48).toInt())
    }
}
