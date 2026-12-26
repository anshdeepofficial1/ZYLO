package com.nuvio.app.features.streams

import com.dokar.quickjs.binding.function
import com.dokar.quickjs.quickJs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.concurrent.Volatile

/**
 * Full-distribution HDPlay4u unlocker. Executes the site's seal runtime inside QuickJS with a
 * Kotlin-computed proof-of-work nonce and returns the JSON captured by `__hdplay_capture`.
 */
actual object Hdplay4uSeal {
    private const val EVALUATION_TIMEOUT_MS = 9_000L
    private const val CALL_TIMEOUT_MS = 11_000L

    @Volatile
    private var cachedBootstrap: String? = null

    @Volatile
    private var cachedDriver: String? = null

    @Volatile
    private var cachedTail: String? = null

    actual suspend fun unlock(request: Hdplay4uSealRequest): String? {
        val nonce = Hdplay4uSealSupport.findProofNonce(request.payloadJson) ?: return null
        val program = Hdplay4uSealSupport.buildSealProgram(
            request = request,
            nonce = nonce,
            bootstrapJs = cachedBootstrap ?: Hdplay4uSealBundle.bootstrap().also { cachedBootstrap = it },
            sealTailJs = cachedTail ?: Hdplay4uSealBundle.sealTail().also { cachedTail = it },
            driverJs = cachedDriver ?: Hdplay4uSealBundle.driver().also { cachedDriver = it },
        )
        var captured: String? = null
        return withTimeoutOrNull(CALL_TIMEOUT_MS) {
            runCatching {
                quickJs(Dispatchers.Default) {
                    evaluationTimeoutMillis = EVALUATION_TIMEOUT_MS
                    function("__hdplay_capture") { args ->
                        args.firstOrNull()?.toString()?.let { captured = it }
                    }
                    evaluate<Any?>(program)
                    captured
                }
            }.getOrNull()
        }
    }
}
