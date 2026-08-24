package app.voxima.kokoro

import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tanh

class KokoroDsp(modelDirectory: File) {
    private val inverseReal = readFloats(File(modelDirectory, "istft_Wr_f32.bin"))
    private val inverseImaginary = readFloats(File(modelDirectory, "istft_Wi_f32.bin"))
    private val window = FloatArray(FFT_SIZE) { index ->
        (0.5 - 0.5 * cos(2.0 * PI * index / FFT_SIZE)).toFloat()
    }
    private val forwardReal = Array(FREQUENCIES) { frequency ->
        FloatArray(FFT_SIZE) { sample -> cos(2.0 * PI * frequency * sample / FFT_SIZE).toFloat() }
    }
    private val forwardImaginary = Array(FREQUENCIES) { frequency ->
        FloatArray(FFT_SIZE) { sample -> -sin(2.0 * PI * frequency * sample / FFT_SIZE).toFloat() }
    }

    fun harmonicSpectrogram(f0: FloatArray): FloatArray {
        require(f0.size == F0_FRAMES) { "Expected $F0_FRAMES F0 values, received ${f0.size}." }
        val phases = Array(HARMONICS) { FloatArray(F0_FRAMES) }
        for (harmonic in 0 until HARMONICS) {
            var accumulated = 0.0
            val multiple = harmonic + 1
            for (frame in f0.indices) {
                accumulated += ((f0[frame].coerceAtLeast(0f) * multiple / SAMPLE_RATE) % 1f)
                phases[harmonic][frame] = (accumulated * TWO_PI * UPSAMPLE).toFloat()
            }
        }

        val source = FloatArray(FULL_SAMPLES)
        for (sample in source.indices) {
            val sourcePosition = (sample + 0.5) / UPSAMPLE - 0.5
            val left = floor(sourcePosition).toInt().coerceIn(0, F0_FRAMES - 1)
            val right = (left + 1).coerceAtMost(F0_FRAMES - 1)
            val fraction = (sourcePosition - floor(sourcePosition)).coerceIn(0.0, 1.0)
            val voiced = f0[(sample / UPSAMPLE).coerceAtMost(F0_FRAMES - 1)] > VOICED_THRESHOLD
            var mixed = SOURCE_BIAS
            if (voiced) {
                for (harmonic in 0 until HARMONICS) {
                    val phase = phases[harmonic][left] * (1.0 - fraction) + phases[harmonic][right] * fraction
                    mixed += SOURCE_WEIGHTS[harmonic] * (sin(phase) * SINE_AMPLITUDE).toFloat()
                }
            }
            source[sample] = tanh(mixed.toDouble()).toFloat()
        }

        val spectrogram = FloatArray(FREQUENCIES * STFT_FRAMES * 2)
        for (frame in 0 until STFT_FRAMES) {
            val center = frame * HOP_SIZE
            for (frequency in 0 until FREQUENCIES) {
                var real = 0.0
                var imaginary = 0.0
                for (sample in 0 until FFT_SIZE) {
                    val sourceIndex = reflect(center + sample - FFT_SIZE / 2, source.size)
                    val value = source[sourceIndex] * window[sample]
                    real += value * forwardReal[frequency][sample]
                    imaginary += value * forwardImaginary[frequency][sample]
                }
                val offset = frequency * STFT_FRAMES + frame
                spectrogram[offset] = sqrt(real * real + imaginary * imaginary).toFloat()
                spectrogram[FREQUENCIES * STFT_FRAMES + offset] = atan2(imaginary, real).toFloat()
            }
        }
        return spectrogram
    }

    fun inverseStft(magnitude: FloatArray, phase: FloatArray, outputSamples: Int): FloatArray {
        require(magnitude.size == FREQUENCIES * STFT_FRAMES)
        require(phase.size == FREQUENCIES * STFT_FRAMES)
        require(outputSamples in 1..FULL_SAMPLES)

        val paddedOutput = FloatArray(FULL_SAMPLES + FFT_SIZE)
        val windowEnvelope = FloatArray(paddedOutput.size)
        for (frame in 0 until STFT_FRAMES) {
            val start = frame * HOP_SIZE - FFT_SIZE / 2
            for (sample in 0 until FFT_SIZE) {
                val outputIndex = start + sample
                if (outputIndex !in paddedOutput.indices) continue
                var value = 0.0
                for (frequency in 0 until FREQUENCIES) {
                    val offset = frequency * STFT_FRAMES + frame
                    val real = magnitude[offset] * cos(phase[offset].toDouble())
                    val imaginary = magnitude[offset] * sin(phase[offset].toDouble())
                    val scale = if (frequency == 0 || frequency == FFT_SIZE / 2) 1.0 else 2.0
                    val basisOffset = frequency * FFT_SIZE + sample
                    value += scale * (
                        real * inverseReal[basisOffset] - imaginary * inverseImaginary[basisOffset]
                    )
                }
                paddedOutput[outputIndex] += value.toFloat()
                windowEnvelope[outputIndex] += window[sample] * window[sample]
            }
        }

        return FloatArray(outputSamples) { index ->
            val envelope = windowEnvelope[index]
            if (envelope > 1e-8f) (paddedOutput[index] / envelope).coerceIn(-1f, 1f) else 0f
        }
    }

    fun wav(audio: FloatArray): ByteArray {
        val output = ByteArrayOutputStream(44 + audio.size * 2)
        fun ascii(value: String) = output.write(value.toByteArray(Charsets.US_ASCII))
        fun short(value: Int) {
            output.write(value and 0xff)
            output.write((value ushr 8) and 0xff)
        }
        fun int(value: Int) {
            output.write(value and 0xff)
            output.write((value ushr 8) and 0xff)
            output.write((value ushr 16) and 0xff)
            output.write((value ushr 24) and 0xff)
        }

        val dataBytes = audio.size * 2
        ascii("RIFF"); int(36 + dataBytes); ascii("WAVE")
        ascii("fmt "); int(16); short(1); short(1); int(SAMPLE_RATE)
        int(SAMPLE_RATE * 2); short(2); short(16)
        ascii("data"); int(dataBytes)
        audio.forEach { sample -> short((sample.coerceIn(-1f, 1f) * Short.MAX_VALUE).toInt()) }
        return output.toByteArray()
    }

    private fun reflect(index: Int, size: Int): Int {
        var reflected = index
        while (reflected < 0 || reflected >= size) {
            reflected = if (reflected < 0) -reflected else 2 * size - reflected - 2
        }
        return reflected
    }

    private fun readFloats(file: File): FloatArray {
        val buffer = ByteBuffer.wrap(file.readBytes()).order(ByteOrder.LITTLE_ENDIAN)
        return FloatArray(buffer.remaining() / Float.SIZE_BYTES) { buffer.float }
    }

    companion object {
        const val SAMPLE_RATE = 24_000
        const val F0_FRAMES = 1_024
        const val FULL_SAMPLES = 307_200
        const val STFT_FRAMES = 61_441
        const val FREQUENCIES = 11
        private const val FFT_SIZE = 20
        private const val HOP_SIZE = 5
        private const val UPSAMPLE = 300
        private const val HARMONICS = 9
        private const val VOICED_THRESHOLD = 10f
        private const val SINE_AMPLITUDE = 0.1f
        private const val TWO_PI = 2.0 * PI

        // Extracted once from the Apache-2.0 Kokoro reference checkpoint. The published
        // split LiteRT bundle requires this learned 9-to-1 hn-NSF source projection but
        // does not ship it as a separate artifact.
        private val SOURCE_WEIGHTS = floatArrayOf(
            -0.08154297f, -0.18518066f, -0.18261719f, -0.17834473f, -0.09875488f,
            0.08264160f, 0.08746338f, -0.39062500f, -0.54785156f,
        )
        private const val SOURCE_BIAS = -0.02944946f
    }
}
