package app.voxima.kokoro

import com.google.ai.edge.litert.Accelerator
import com.google.ai.edge.litert.CompiledModel
import com.google.ai.edge.litert.TensorBuffer
import java.io.Closeable

class LiteRtRunner(path: String) : Closeable {
    private val model = CompiledModel.create(
        path,
        CompiledModel.Options(Accelerator.CPU),
        null,
    )
    val inputs: List<TensorBuffer> = model.createInputBuffers()
    val outputs: List<TensorBuffer> = model.createOutputBuffers()

    fun run() {
        model.run(inputs, outputs)
    }

    override fun close() {
        inputs.forEach(TensorBuffer::close)
        outputs.forEach(TensorBuffer::close)
        model.close()
    }
}
