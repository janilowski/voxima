package app.voxima.kokoro

import java.nio.file.Files
import org.junit.Assert.assertArrayEquals
import org.junit.Test

class EnglishFrontendTest {
    @Test
    fun knownDictionaryWordsDoNotLoadNeuralG2p() {
        val directory = Files.createTempDirectory("voxima-frontend").toFile()
        directory.resolve("cmudict.txt").writeText(
            "hello HH AH0 L OW1\nworld W ER1 L D\n",
        )

        EnglishFrontend(directory).use { frontend ->
            assertArrayEquals(
                intArrayOf(50, 83, 54, 156, 31, 3, 65, 156, 87, 123, 54, 46),
                frontend.phonemize("Hello, world"),
            )
        }
    }
}
