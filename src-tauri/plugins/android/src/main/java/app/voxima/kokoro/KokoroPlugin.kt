package app.voxima.kokoro

import android.app.Activity
import androidx.appcompat.app.AppCompatActivity
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

@InvokeArg
class SynthesisArgs {
    var requestId: String = ""
    var text: String = ""
    var voiceId: String = "af_heart"
}

@InvokeArg
class CancelSynthesisArgs {
    var requestId: String = ""
}

@TauriPlugin
class KokoroPlugin(private val activity: Activity) : Plugin(activity) {
    private val pluginScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val modelManager = ModelManager(activity.applicationContext)
    @Volatile private var engine: KokoroEngine? = null

    @Synchronized
    private fun getEngine(): KokoroEngine = engine ?: KokoroEngine(
        activity.applicationContext,
        modelManager.modelDirectory,
    ).also { engine = it }

    @Command
    fun modelStatus(invoke: Invoke) {
        invoke.resolve(modelManager.status().toJsObject())
    }

    @Command
    fun startDownload(invoke: Invoke) {
        modelManager.start(pluginScope)
        invoke.resolve(modelManager.status().toJsObject())
    }

    @Command
    fun cancelDownload(invoke: Invoke) {
        modelManager.cancel()
        invoke.resolve(modelManager.status().toJsObject())
    }

    @Command
    fun deleteModel(invoke: Invoke) {
        pluginScope.launch {
            runCatching {
                modelManager.delete()
                engine?.close()
                engine = null
            }.onSuccess {
                invoke.resolve(modelManager.status().toJsObject())
            }.onFailure { invoke.reject(it.message ?: "The model could not be deleted.") }
        }
    }

    @Command
    fun synthesize(invoke: Invoke) {
        val args = invoke.parseArgs(SynthesisArgs::class.java)
        pluginScope.launch {
            runCatching {
                check(modelManager.status().phase == ModelPhase.READY) {
                    "Download the Kokoro model before starting playback."
                }
                getEngine().synthesize(args.requestId, args.text, args.voiceId)
            }.onSuccess { result -> invoke.resolve(result.toJsObject()) }
                .onFailure { error -> invoke.reject(error.message ?: "Kokoro synthesis failed.") }
        }
    }

    @Command
    fun cancelSynthesis(invoke: Invoke) {
        val args = invoke.parseArgs(CancelSynthesisArgs::class.java)
        engine?.cancel(args.requestId)
        invoke.resolve(JSObject())
    }

    override fun onDestroy(activity: AppCompatActivity) {
        engine?.close()
        engine = null
        pluginScope.cancel()
        super.onDestroy(activity)
    }
}
