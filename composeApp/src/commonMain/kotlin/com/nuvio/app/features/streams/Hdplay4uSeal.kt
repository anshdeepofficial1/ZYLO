package com.nuvio.app.features.streams

/**
 * Runs the HDPlay4u seal script for one payload. Returns the JSON emitted by the seal driver, or
 * null when the runtime is unavailable (Play Store build) or the unlock fails.
 */
expect object Hdplay4uSeal {
    suspend fun unlock(request: Hdplay4uSealRequest): String?
}
