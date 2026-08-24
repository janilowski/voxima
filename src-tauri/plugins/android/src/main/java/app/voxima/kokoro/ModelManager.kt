package app.voxima.kokoro

import android.content.Context
import android.os.StatFs
import app.tauri.plugin.JSObject
import java.io.File
import java.io.FileInputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

enum class ModelPhase(val wireValue: String) {
    MISSING("missing"),
    DOWNLOADING("downloading"),
    VERIFYING("verifying"),
    READY("ready"),
    ERROR("error"),
}

data class ModelStatus(
    val phase: ModelPhase,
    val downloadedBytes: Long,
    val totalBytes: Long,
    val currentFile: String? = null,
    val error: String? = null,
    val availableBytes: Long,
) {
    fun toJsObject() = JSObject().apply {
        put("phase", phase.wireValue)
        put("downloadedBytes", downloadedBytes)
        put("totalBytes", totalBytes)
        put("currentFile", currentFile)
        put("error", error)
        put("availableBytes", availableBytes)
        put("revision", MODEL_REVISION)
    }
}

data class ModelArtifact(
    val path: String,
    val url: String,
    val size: Long,
    val sha256: String,
)

const val MODEL_REVISION = "kokoro-litert-325fa6eb-g2p-d15bf788-voice-1939ad2a-cmu-106a068d"

class ModelManager(context: Context) {
    val modelDirectory = File(context.filesDir, "kokoro/$MODEL_REVISION")
    private val readyMarker = File(modelDirectory, ".ready")
    private val cancelled = AtomicBoolean(false)
    private var downloadJob: Job? = null
    @Volatile private var liveStatus = initialStatus()

    fun status(): ModelStatus = liveStatus.copy(availableBytes = availableBytes())

    @Synchronized
    fun start(scope: CoroutineScope) {
        if (downloadJob?.isActive == true || liveStatus.phase == ModelPhase.READY) return
        cancelled.set(false)
        downloadJob = scope.launch {
            try {
                modelDirectory.mkdirs()
                val required = ARTIFACTS.sumOf { artifact ->
                    val file = File(modelDirectory, artifact.path)
                    val partial = File(modelDirectory, "${artifact.path}.part")
                    (artifact.size - maxOf(file.length(), partial.length())).coerceAtLeast(0)
                }
                check(availableBytes() >= required + MIN_FREE_BYTES) {
                    "Voxima needs about ${formatMegabytes(required + MIN_FREE_BYTES)} free to install Kokoro."
                }

                for (artifact in ARTIFACTS) {
                    if (cancelled.get()) throw DownloadCancelled()
                    download(artifact)
                }
                readyMarker.writeText(MODEL_REVISION)
                liveStatus = snapshot(ModelPhase.READY)
            } catch (_: DownloadCancelled) {
                liveStatus = snapshot(ModelPhase.MISSING)
            } catch (error: Exception) {
                liveStatus = snapshot(ModelPhase.ERROR, error = error.message ?: "Model download failed.")
            }
        }
    }

    fun cancel() {
        cancelled.set(true)
    }

    @Synchronized
    fun delete() {
        cancel()
        downloadJob?.cancel()
        modelDirectory.deleteRecursively()
        liveStatus = snapshot(ModelPhase.MISSING)
    }

    private fun initialStatus(): ModelStatus {
        if (readyMarker.readTextOrNull() == MODEL_REVISION && ARTIFACTS.all { artifact ->
                File(modelDirectory, artifact.path).length() == artifact.size
            }) {
            return snapshot(ModelPhase.READY)
        }
        readyMarker.delete()
        return snapshot(ModelPhase.MISSING)
    }

    private fun download(artifact: ModelArtifact) {
        val target = File(modelDirectory, artifact.path)
        val partial = File(modelDirectory, "${artifact.path}.part")
        target.parentFile?.mkdirs()
        if (target.length() == artifact.size && sha256(target) == artifact.sha256) return
        target.delete()
        if (partial.length() > artifact.size) partial.delete()

        liveStatus = snapshot(ModelPhase.DOWNLOADING, artifact.path)
        var connection = URL(artifact.url).openConnection() as HttpURLConnection
        val offset = partial.takeIf { it.exists() }?.length().orZero()
        connection.connectTimeout = 30_000
        connection.readTimeout = 30_000
        connection.instanceFollowRedirects = true
        connection.setRequestProperty("User-Agent", "Voxima/0.1")
        if (offset > 0) connection.setRequestProperty("Range", "bytes=$offset-")
        connection.connect()

        val append = offset > 0 && connection.responseCode == HttpURLConnection.HTTP_PARTIAL
        if (connection.responseCode !in 200..299) {
            val code = connection.responseCode
            connection.disconnect()
            throw IllegalStateException("${artifact.path} download failed with HTTP $code.")
        }

        RandomAccessFile(partial, "rw").use { output ->
            if (append) output.seek(offset) else output.setLength(0)
            connection.inputStream.buffered().use { input ->
                val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                while (true) {
                    if (cancelled.get()) throw DownloadCancelled()
                    val count = input.read(buffer)
                    if (count < 0) break
                    output.write(buffer, 0, count)
                    liveStatus = snapshot(ModelPhase.DOWNLOADING, artifact.path)
                }
            }
        }
        connection.disconnect()

        check(partial.length() == artifact.size) {
            "${artifact.path} is incomplete (${partial.length()} of ${artifact.size} bytes)."
        }
        liveStatus = snapshot(ModelPhase.VERIFYING, artifact.path)
        check(sha256(partial) == artifact.sha256) { "${artifact.path} failed SHA-256 verification." }
        check(partial.renameTo(target)) { "${artifact.path} could not be activated after verification." }
    }

    private fun snapshot(
        phase: ModelPhase,
        currentFile: String? = null,
        error: String? = null,
    ) = ModelStatus(
        phase = phase,
        downloadedBytes = ARTIFACTS.sumOf { artifact ->
            maxOf(
                File(modelDirectory, artifact.path).length(),
                File(modelDirectory, "${artifact.path}.part").length(),
            ).coerceAtMost(artifact.size)
        },
        totalBytes = TOTAL_BYTES,
        currentFile = currentFile,
        error = error,
        availableBytes = availableBytes(),
    )

    private fun availableBytes(): Long = runCatching {
        StatFs(modelDirectory.parentFile?.absolutePath ?: modelDirectory.absolutePath).availableBytes
    }.getOrDefault(0)

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).buffered().use { input ->
            val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
            while (true) {
                if (cancelled.get()) throw DownloadCancelled()
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().joinToString("") { byte -> "%02x".format(byte) }
    }

    companion object {
        private const val KOKORO_REVISION = "325fa6eb4c9cd7b96b5481976c5bd91ffeea40d5"
        private const val G2P_REVISION = "d15bf788f3edddbd9c97b3d15665a700841d23b0"
        private const val VOICE_REVISION = "1939ad2a8e416c0acfeecc08a694d14ef25f2231"
        private const val MIN_FREE_BYTES = 150_000_000L

        val ARTIFACTS = listOf(
            ModelArtifact("kokoro_predictor.tflite", hf("litert-community/Kokoro-82M", KOKORO_REVISION, "kokoro_predictor.tflite"), 90_741_756, "696847964d2537fe8d72fd71b77c1fde9ba49f33cbc0ba09fa0329680cf42241"),
            ModelArtifact("kokoro_prosody.tflite", hf("litert-community/Kokoro-82M", KOKORO_REVISION, "kokoro_prosody.tflite"), 37_393_104, "60c3154a4afc4626db51d7f9382ec8b87cfe2ea7979a098c52739454fdd9fe43"),
            ModelArtifact("kokoro_vocoder.tflite", hf("litert-community/Kokoro-82M", KOKORO_REVISION, "kokoro_vocoder.tflite"), 236_130_056, "acf5043fea1fa4c522095e81f2f7c5892eb178fb1bd154ae34fb21cb60948dff"),
            ModelArtifact("istft_Wr_f32.bin", hf("litert-community/Kokoro-82M", KOKORO_REVISION, "istft_Wr_f32.bin"), 880, "72414803f6e0acad9f459cfacb4511c6f0bc5bbf239a6db8a7b78880d06b2cad"),
            ModelArtifact("istft_Wi_f32.bin", hf("litert-community/Kokoro-82M", KOKORO_REVISION, "istft_Wi_f32.bin"), 880, "89ac7e7cd20ef63055b80cbf8864ff7c1ea214069e97d5039a4f5cc3df87bf44"),
            ModelArtifact("dp_g2p_litert.tflite", hf("litert-community/Kokoro-G2P-en-US", G2P_REVISION, "dp_g2p_litert.tflite"), 50_969_672, "f8d6bbd16197b2468f53273de13f971a0e1e8657709d7f4285f2cd1c31f26620"),
            ModelArtifact("voices/af_heart.bin", hf("onnx-community/Kokoro-82M-v1.0-ONNX", VOICE_REVISION, "voices/af_heart.bin"), 522_240, "d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b"),
            ModelArtifact("cmudict.txt", "https://raw.githubusercontent.com/john-rocky/LiteRT-Models/106a068d45d2ac94e90c29151dabeb13682dcfe0/kokoro/app/src/main/assets/cmudict.txt", 3_329_923, "665ef41dc2873fd3aa2352cdbbe7e2a96f03a01b2f72843dcc87d1f27c10f381"),
        )
        val TOTAL_BYTES = ARTIFACTS.sumOf(ModelArtifact::size)

        private fun hf(repository: String, revision: String, path: String) =
            "https://huggingface.co/$repository/resolve/$revision/$path?download=true"

        private fun Long?.orZero() = this ?: 0L
        private fun File.readTextOrNull() = runCatching { readText() }.getOrNull()
        private fun formatMegabytes(bytes: Long) = "%.0f MB".format(bytes / 1_000_000.0)
    }
}

private class DownloadCancelled : Exception()
