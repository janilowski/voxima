package app.voxima.kokoro

import java.io.Closeable

class NeuralG2p(modelPath: String) : Closeable {
    private val runner = LiteRtRunner(modelPath)

    fun predict(word: String): List<String> {
        val ids = tokenize(word)
        if (ids.size <= 2) return emptyList()
        val length = minOf(ids.size, MAX_INPUT)
        val input = FloatArray(MAX_INPUT)
        for (index in 0 until length) input[index] = ids[index].toFloat()

        runner.inputs[0].writeFloat(input)
        runner.run()
        return decode(runner.outputs[0].readFloat(), length)
    }

    private fun tokenize(word: String): IntArray {
        val result = ArrayList<Int>(word.length * REPEAT + 2)
        result.add(LANGUAGE_TOKEN)
        for (character in word.lowercase()) {
            val id = if (character == '\'') 3 else if (character in 'a'..'z') 4 + character.code - 'a'.code else null
            if (id != null) repeat(REPEAT) { result.add(id) }
        }
        result.add(END_TOKEN)
        return result.toIntArray()
    }

    private fun decode(logits: FloatArray, length: Int): List<String> {
        val result = ArrayList<String>()
        var previous = -1
        for (time in 0 until length) {
            val base = time * PHONEME_COUNT
            var best = 0
            var bestValue = logits[base]
            for (phoneme in 1 until PHONEME_COUNT) {
                if (logits[base + phoneme] > bestValue) {
                    best = phoneme
                    bestValue = logits[base + phoneme]
                }
            }
            if (best == previous) continue
            previous = best
            if (best == PAD_TOKEN || best == LANGUAGE_TOKEN || best == END_TOKEN) continue
            INDEX_TO_ARPABET[best]?.let(result::add)
        }
        return result
    }

    override fun close() = runner.close()

    companion object {
        private const val MAX_INPUT = 96
        private const val PHONEME_COUNT = 42
        private const val PAD_TOKEN = 0
        private const val LANGUAGE_TOKEN = 1
        private const val END_TOKEN = 2
        private const val REPEAT = 3
        private val INDEX_TO_ARPABET = mapOf(
            3 to "AA", 4 to "AE", 5 to "AH", 6 to "AO", 7 to "AW", 8 to "AY",
            9 to "B", 10 to "CH", 11 to "DH", 12 to "D", 13 to "EH", 14 to "ER",
            15 to "EY", 16 to "F", 17 to "G", 18 to "HH", 19 to "IH", 20 to "IY",
            21 to "JH", 22 to "K", 23 to "L", 24 to "M", 25 to "NG", 26 to "N",
            27 to "OW", 28 to "OY", 29 to "P", 30 to "R", 31 to "SH", 32 to "S",
            33 to "TH", 34 to "T", 35 to "UH", 36 to "UW", 37 to "V", 38 to "W",
            39 to "Y", 40 to "ZH", 41 to "Z",
        )
    }
}
