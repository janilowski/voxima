package app.voxima.kokoro

import android.content.Context
import android.os.SystemClock
import android.util.Base64
import app.tauri.plugin.JSObject
import java.io.Closeable
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.roundToInt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

data class SynthesisMetrics(
    val phonemizeMs: Long,
    val predictorMs: Long,
    val prosodyMs: Long,
    val sourceMs: Long,
    val vocoderMs: Long,
    val inverseStftMs: Long,
    val totalMs: Long,
    val phonemeCount: Int,
    val frameCount: Int,
) {
    fun toJsObject() = JSObject().apply {
        put("phonemizeMs", phonemizeMs)
        put("predictorMs", predictorMs)
        put("prosodyMs", prosodyMs)
        put("sourceMs", sourceMs)
        put("vocoderMs", vocoderMs)
        put("inverseStftMs", inverseStftMs)
        put("totalMs", totalMs)
        put("phonemeCount", phonemeCount)
        put("frameCount", frameCount)
    }
}

data class SynthesisResult(
    val wav: ByteArray,
    val durationSeconds: Double,
    val metrics: SynthesisMetrics,
) {
    fun toJsObject() = JSObject().apply {
        put("audioBase64", Base64.encodeToString(wav, Base64.NO_WRAP))
        put("mediaType", "audio/wav")
        put("durationSeconds", durationSeconds)
        put("metrics", metrics.toJsObject())
    }
}

class KokoroEngine(
    @Suppress("UNUSED_PARAMETER") context: Context,
    private val modelDirectory: File,
) : Closeable {
    private val synthesisLock = Mutex()
    private val cancelledRequests = ConcurrentHashMap.newKeySet<String>()
    private val frontendDelegate = lazy { EnglishFrontend(modelDirectory) }
    private val frontend by frontendDelegate
    private val predictorDelegate = lazy { LiteRtRunner(model("kokoro_predictor.tflite")) }
    private val predictor by predictorDelegate
    private val prosodyDelegate = lazy { LiteRtRunner(model("kokoro_prosody.tflite")) }
    private val prosody by prosodyDelegate
    private val vocoderDelegate = lazy { LiteRtRunner(model("kokoro_vocoder.tflite")) }
    private val vocoder by vocoderDelegate
    private val dsp by lazy { KokoroDsp(modelDirectory) }
    @Volatile private var closed = false

    suspend fun synthesize(requestId: String, text: String, voiceId: String): SynthesisResult =
        synthesisLock.withLock {
            check(!closed) { "The Kokoro engine has been closed." }
            check(requestId.isNotBlank()) { "A synthesis request ID is required." }
            check(voiceId == VOICE_ID) { "The LiteRT experiment currently supports only $VOICE_ID." }
            checkActive(requestId)

            val totalStarted = SystemClock.elapsedRealtime()
            try {
                val stageStarted = SystemClock.elapsedRealtime()
                val phonemes = frontend.phonemize(text)
                val phonemizeMs = SystemClock.elapsedRealtime() - stageStarted
                checkActive(requestId)

                val tokenCount = phonemes.size + 2
                val tokenIds = LongArray(MAX_TOKENS)
                phonemes.forEachIndexed { index, id -> tokenIds[index + 1] = id.toLong() }
                val tokenMask = FloatArray(MAX_TOKENS) { index -> if (index < tokenCount) 1f else 0f }
                val style = readVoiceStyle(tokenCount - 1)

                var started = SystemClock.elapsedRealtime()
                predictor.inputs[0].writeLong(tokenIds)
                predictor.inputs[1].writeFloat(style)
                predictor.inputs[2].writeFloat(tokenMask)
                predictor.run()
                val durationPrediction = predictor.outputs[0].readFloat()
                val durationEncoding = predictor.outputs[1].readFloat()
                val textEncoding = predictor.outputs[2].readFloat()
                val predictorMs = SystemClock.elapsedRealtime() - started
                checkActive(requestId)

                val durations = IntArray(tokenCount) { index ->
                    durationPrediction[index].roundToInt().coerceAtLeast(1)
                }
                val frameCount = durations.sum()
                check(frameCount in 1..MAX_FRAMES) {
                    "Kokoro predicted $frameCount frames; this LiteRT graph supports at most $MAX_FRAMES."
                }
                val alignment = FloatArray(MAX_TOKENS * MAX_FRAMES)
                var frame = 0
                durations.forEachIndexed { token, duration ->
                    repeat(duration) { alignment[token * MAX_FRAMES + frame++] = 1f }
                }
                val frameMask = FloatArray(MAX_FRAMES) { index -> if (index < frameCount) 1f else 0f }

                started = SystemClock.elapsedRealtime()
                prosody.inputs[0].writeFloat(durationEncoding)
                prosody.inputs[1].writeFloat(textEncoding)
                prosody.inputs[2].writeFloat(alignment)
                prosody.inputs[3].writeFloat(style)
                prosody.inputs[4].writeFloat(frameMask)
                prosody.run()
                val acousticEncoding = prosody.outputs[0].readFloat()
                val f0 = prosody.outputs[1].readFloat()
                val noise = prosody.outputs[2].readFloat()
                val prosodyMs = SystemClock.elapsedRealtime() - started
                checkActive(requestId)

                started = SystemClock.elapsedRealtime()
                val harmonicSource = dsp.harmonicSpectrogram(f0)
                val sourceMs = SystemClock.elapsedRealtime() - started
                checkActive(requestId)

                started = SystemClock.elapsedRealtime()
                vocoder.inputs[0].writeFloat(acousticEncoding)
                vocoder.inputs[1].writeFloat(f0)
                vocoder.inputs[2].writeFloat(noise)
                vocoder.inputs[3].writeFloat(harmonicSource)
                vocoder.inputs[4].writeFloat(style)
                vocoder.inputs[5].writeFloat(frameMask)
                vocoder.run()
                val magnitude = vocoder.outputs[0].readFloat()
                val phase = vocoder.outputs[1].readFloat()
                val vocoderMs = SystemClock.elapsedRealtime() - started
                checkActive(requestId)

                started = SystemClock.elapsedRealtime()
                val sampleCount = frameCount * SAMPLES_PER_FRAME
                val audio = dsp.inverseStft(magnitude, phase, sampleCount)
                val wav = dsp.wav(audio)
                val inverseStftMs = SystemClock.elapsedRealtime() - started

                SynthesisResult(
                    wav = wav,
                    durationSeconds = sampleCount.toDouble() / KokoroDsp.SAMPLE_RATE,
                    metrics = SynthesisMetrics(
                        phonemizeMs = phonemizeMs,
                        predictorMs = predictorMs,
                        prosodyMs = prosodyMs,
                        sourceMs = sourceMs,
                        vocoderMs = vocoderMs,
                        inverseStftMs = inverseStftMs,
                        totalMs = SystemClock.elapsedRealtime() - totalStarted,
                        phonemeCount = phonemes.size,
                        frameCount = frameCount,
                    ),
                )
            } finally {
                cancelledRequests.remove(requestId)
            }
        }

    fun cancel(requestId: String) {
        if (requestId.isNotBlank()) cancelledRequests.add(requestId)
    }

    private fun checkActive(requestId: String) {
        if (cancelledRequests.contains(requestId)) throw CancellationException("Synthesis was cancelled.")
    }

    private fun readVoiceStyle(styleIndex: Int): FloatArray {
        check(styleIndex in 0 until VOICE_STYLE_ROWS) { "Voice style index $styleIndex is out of range." }
        val style = FloatArray(STYLE_SIZE)
        val file = File(modelDirectory, "voices/$VOICE_ID.bin")
        file.inputStream().buffered().use { input ->
            var remaining = styleIndex.toLong() * STYLE_SIZE * Float.SIZE_BYTES
            while (remaining > 0) {
                val skipped = input.skip(remaining)
                check(skipped > 0) { "The $VOICE_ID voice file is incomplete." }
                remaining -= skipped
            }
            val bytes = input.readNBytes(STYLE_SIZE * Float.SIZE_BYTES)
            check(bytes.size == STYLE_SIZE * Float.SIZE_BYTES) { "The $VOICE_ID voice file is incomplete." }
            val buffer = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
            for (index in style.indices) style[index] = buffer.float
        }
        return style
    }

    private fun model(name: String) = File(modelDirectory, name).absolutePath

    override fun close() {
        closed = true
        if (frontendDelegate.isInitialized()) frontend.close()
        if (predictorDelegate.isInitialized()) predictor.close()
        if (prosodyDelegate.isInitialized()) prosody.close()
        if (vocoderDelegate.isInitialized()) vocoder.close()
    }

    companion object {
        private const val VOICE_ID = "af_heart"
        private const val MAX_TOKENS = 128
        private const val MAX_FRAMES = 512
        private const val STYLE_SIZE = 256
        private const val VOICE_STYLE_ROWS = 510
        private const val SAMPLES_PER_FRAME = 600
    }
}
