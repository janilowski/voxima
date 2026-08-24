package app.voxima.kokoro

import java.io.Closeable
import java.io.File
import java.text.Normalizer

class EnglishFrontend(modelDirectory: File) : Closeable {
    private val dictionary = HashMap<String, String>(140_000).apply {
        File(modelDirectory, "cmudict.txt").useLines { lines ->
            lines.forEach { line ->
                val separator = line.indexOf(' ')
                if (separator > 0) put(line.substring(0, separator), line.substring(separator + 1))
            }
        }
    }
    private val neuralDelegate = lazy {
        NeuralG2p(File(modelDirectory, "dp_g2p_litert.tflite").absolutePath)
    }
    private val neural by neuralDelegate

    fun phonemize(text: String): IntArray {
        val result = ArrayList<Int>(text.length * 2)
        var previousWasWord = false

        for (token in tokenize(normalize(text))) {
            if (token.length == 1 && token[0] in PUNCTUATION) {
                VOCAB[token[0]]?.let(result::add)
                previousWasWord = false
                continue
            }
            if (previousWasWord) VOCAB[' ']?.let(result::add)
            previousWasWord = true

            val pronunciation = dictionary[token.lowercase()]?.split(' ')
                ?: neural.predict(token).ifEmpty { spell(token) }
            appendArpabet(pronunciation, result)
        }

        check(result.isNotEmpty()) { "This chunk did not contain pronounceable English text." }
        check(result.size <= MAX_PHONEMES) {
            "This speech chunk produced ${result.size} phonemes; the LiteRT experiment supports at most $MAX_PHONEMES."
        }
        return result.toIntArray()
    }

    private fun tokenize(text: String): List<String> {
        val tokens = mutableListOf<String>()
        val word = StringBuilder()
        fun flush() {
            if (word.isNotEmpty()) {
                tokens.add(word.toString())
                word.clear()
            }
        }
        for (character in text) {
            if (character.isLetterOrDigit() || character == '\'' || character == '-') {
                word.append(character)
            } else {
                flush()
                if (character in PUNCTUATION) tokens.add(character.toString())
            }
        }
        flush()
        return tokens
    }

    private fun appendArpabet(symbols: List<String>, result: MutableList<Int>) {
        for (symbolWithStress in symbols) {
            val stress = symbolWithStress.lastOrNull()?.takeIf(Char::isDigit)?.digitToInt() ?: -1
            val symbol = if (stress >= 0) symbolWithStress.dropLast(1) else symbolWithStress
            val ipa = arpabetToIpa(symbol, stress) ?: continue
            if (stress == 1) VOCAB['ˈ']?.let(result::add)
            if (stress == 2) VOCAB['ˌ']?.let(result::add)
            ipa.forEach { character -> VOCAB[character]?.let(result::add) }
        }
    }

    private fun spell(word: String): List<String> = word.lowercase().flatMap { character ->
        LETTERS[character]?.split(' ') ?: emptyList()
    }

    private fun normalize(source: String): String {
        var text = Normalizer.normalize(source, Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "")
        text = Regex("(?<=[A-Za-z])(?=\\d)|(?<=\\d)(?=[A-Za-z])").replace(text, " ")
        text = Regex("\\$\\s?(\\d+(?:,\\d{3})*)(?:\\.(\\d{1,2}))?").replace(text) { match ->
            val dollars = cardinal(match.groupValues[1].replace(",", "").toLong())
            val cents = match.groupValues[2]
            if (cents.isEmpty()) "$dollars dollars"
            else "$dollars dollars and ${cardinal(cents.padEnd(2, '0').toLong())} cents"
        }
        text = Regex("(\\d+(?:\\.\\d+)?)\\s?%").replace(text) { "${spokenNumber(it.groupValues[1])} percent" }
        text = Regex("\\d+(?:,\\d{3})*(?:\\.\\d+)?").replace(text) { spokenNumber(it.value) }
        for ((symbol, word) in SYMBOLS) text = text.replace(symbol, word)
        return text.replace(Regex("\\s+"), " ").trim()
    }

    private fun spokenNumber(value: String): String {
        val clean = value.replace(",", "")
        val decimal = clean.indexOf('.')
        if (decimal < 0) return cardinal(clean.toLong())
        val whole = clean.substring(0, decimal).ifEmpty { "0" }.toLong()
        val fraction = clean.substring(decimal + 1).map { ONES[it - '0'] }.joinToString(" ")
        return "${cardinal(whole)} point $fraction"
    }

    private fun cardinal(value: Long): String {
        if (value == 0L) return "zero"
        if (value < 0) return "minus ${cardinal(-value)}"
        var remainder = value
        val result = StringBuilder()
        for ((size, name) in SCALES) {
            if (remainder >= size) {
                result.append(underThousand((remainder / size).toInt())).append(' ').append(name).append(' ')
                remainder %= size
            }
        }
        if (remainder > 0) result.append(underThousand(remainder.toInt()))
        return result.toString().trim().replace(Regex("\\s+"), " ")
    }

    private fun underThousand(value: Int): String {
        val result = StringBuilder()
        val hundreds = value / 100
        val tail = value % 100
        if (hundreds > 0) {
            result.append(ONES[hundreds]).append(" hundred")
            if (tail > 0) result.append(' ')
        }
        if (tail in 1..19) result.append(ONES[tail])
        else if (tail >= 20) {
            result.append(TENS[tail / 10])
            if (tail % 10 != 0) result.append(' ').append(ONES[tail % 10])
        }
        return result.toString()
    }

    private fun arpabetToIpa(symbol: String, stress: Int): String? = when (symbol) {
        "AA" -> "ɑ"; "AE" -> "æ"; "AH" -> if (stress >= 1) "ʌ" else "ə"; "AO" -> "ɔ"
        "AW" -> "W"; "AY" -> "I"; "B" -> "b"; "CH" -> "ʧ"; "D" -> "d"; "DH" -> "ð"
        "EH" -> "ɛ"; "ER" -> if (stress >= 1) "ɜɹ" else "ɚ"; "EY" -> "A"; "F" -> "f"
        "G" -> "ɡ"; "HH" -> "h"; "IH" -> "ɪ"; "IY" -> "i"; "JH" -> "ʤ"; "K" -> "k"
        "L" -> "l"; "M" -> "m"; "N" -> "n"; "NG" -> "ŋ"; "OW" -> "O"; "OY" -> "Y"
        "P" -> "p"; "R" -> "ɹ"; "S" -> "s"; "SH" -> "ʃ"; "T" -> "t"; "TH" -> "θ"
        "UH" -> "ʊ"; "UW" -> "u"; "V" -> "v"; "W" -> "w"; "Y" -> "j"; "Z" -> "z"; "ZH" -> "ʒ"
        else -> null
    }

    override fun close() {
        if (neuralDelegate.isInitialized()) neural.close()
    }

    companion object {
        const val MAX_PHONEMES = 126
        private val PUNCTUATION = setOf('.', ',', '!', '?', ';', ':')
        private val VOCAB = mapOf(
            ';' to 1, ':' to 2, ',' to 3, '.' to 4, '!' to 5, '?' to 6, ' ' to 16,
            'A' to 24, 'I' to 25, 'O' to 31, 'W' to 39, 'Y' to 41,
            'a' to 43, 'b' to 44, 'd' to 46, 'e' to 47, 'f' to 48, 'h' to 50,
            'i' to 51, 'j' to 52, 'k' to 53, 'l' to 54, 'm' to 55, 'n' to 56,
            'o' to 57, 'p' to 58, 'ɡ' to 92, 'r' to 60, 's' to 61, 't' to 62,
            'u' to 63, 'v' to 64, 'w' to 65, 'z' to 68, 'ɑ' to 69, 'æ' to 72,
            'ɔ' to 76, 'ð' to 81, 'ʤ' to 82, 'ə' to 83, 'ɚ' to 85, 'ɛ' to 86,
            'ɜ' to 87, 'ɪ' to 102, 'ŋ' to 112, 'θ' to 119, 'ɹ' to 123, 'ʃ' to 131,
            'ʧ' to 133, 'ʊ' to 135, 'ʌ' to 138, 'ʒ' to 147, 'ˈ' to 156, 'ˌ' to 157,
        )
        private val LETTERS = mapOf(
            'a' to "EY1", 'b' to "B IY1", 'c' to "S IY1", 'd' to "D IY1", 'e' to "IY1",
            'f' to "EH1 F", 'g' to "JH IY1", 'h' to "EY1 CH", 'i' to "AY1", 'j' to "JH EY1",
            'k' to "K EY1", 'l' to "EH1 L", 'm' to "EH1 M", 'n' to "EH1 N", 'o' to "OW1",
            'p' to "P IY1", 'q' to "K Y UW1", 'r' to "AA1 R", 's' to "EH1 S", 't' to "T IY1",
            'u' to "Y UW1", 'v' to "V IY1", 'w' to "D AH1 B AH0 L Y UW0", 'x' to "EH1 K S",
            'y' to "W AY1", 'z' to "Z IY1",
        )
        private val ONES = arrayOf("zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen")
        private val TENS = arrayOf("", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety")
        private val SCALES = listOf(1_000_000_000L to "billion", 1_000_000L to "million", 1_000L to "thousand")
        private val SYMBOLS = listOf("&" to " and ", "%" to " percent ", "@" to " at ", "#" to " number ", "+" to " plus ", "=" to " equals ", "°" to " degrees ")
    }
}
