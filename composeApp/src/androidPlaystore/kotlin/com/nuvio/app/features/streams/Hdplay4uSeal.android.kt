package com.nuvio.app.features.streams

/** Play Store distribution keeps HDPlay4u disabled, matching the other universal resolvers. */
actual object Hdplay4uSeal {
    actual suspend fun unlock(request: Hdplay4uSealRequest): String? = null
}
