package com.nuvio.app.features.streams

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlin.io.encoding.Base64
import kotlin.io.encoding.ExperimentalEncodingApi

/**
 * Pure helpers for the HDPlay4u seal unlocker. Kept free of Android/QuickJS dependencies so they
 * can be verified by common/host unit tests.
 */
internal object Hdplay4uSealSupport {
    internal const val DEFAULT_SEAL_KEY = "pa4u-stream-seal-v1"
    internal const val DEFAULT_SITE = "HDPlay4u"
    internal const val DECODER_MARKER = "function __hdplay_dec0"
    private const val MAX_PROOF_WORK = 2_000_000

    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    /**
     * Finds the proof-of-work nonce expected by the site's seal script:
     * `sha256_hex(k.s + decimalNonce) == k.c` for `0 <= nonce <= k.m`.
     */
    fun findProofNonce(payloadJson: String): Int? {
        val root = runCatching { json.parseToJsonElement(payloadJson).jsonObject }.getOrNull() ?: return null
        val key = (root["k"] as? JsonObject)
            ?: ((root["x"] as? JsonObject)?.get("k") as? JsonObject)
            ?: return null
        return findProofNonce(key)
    }

    internal fun findProofNonce(key: JsonObject): Int? {
        val salt = key["s"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
        val target = key["c"]?.jsonPrimitive?.contentOrNull?.trim()?.lowercase().orEmpty()
        val max = key["m"]?.jsonPrimitive?.intOrNull ?: 150_000
        if (salt.isEmpty() || target.length != 64 || max !in 0..MAX_PROOF_WORK) return null
        for (nonce in 0..max) {
            if (sha256Hex(salt + nonce.toString()) == target) return nonce
        }
        return null
    }

    /** Builds the single QuickJS program: config + bootstrap + PoW shim + cached seal + driver. */
    @OptIn(ExperimentalEncodingApi::class)
    fun buildSealProgram(
        request: Hdplay4uSealRequest,
        nonce: Int?,
        bootstrapJs: String,
        sealTailJs: String,
        driverJs: String,
    ): String {
        val config = buildJsonObject {
            put("kind", request.kind)
            put("pageUrl", request.pageUrl)
            put("payloadB64", Base64.encode(request.payloadJson.encodeToByteArray()))
            put("sealKey", request.sealKey?.trim()?.takeIf { it.isNotEmpty() } ?: DEFAULT_SEAL_KEY)
            put("site", request.site?.trim()?.takeIf { it.isNotEmpty() } ?: DEFAULT_SITE)
            request.langCodesJson
                ?.trim()
                ?.takeIf { it.isNotEmpty() }
                ?.let { put("langCodesB64", Base64.encode(it.encodeToByteArray())) }
        }.toString()
        val bypass = buildFunctionBypass(nonce)
        val tailWithBypass = if (DECODER_MARKER in sealTailJs) {
            sealTailJs.replaceFirst(DECODER_MARKER, bypass + "\n" + DECODER_MARKER)
        } else {
            bypass + "\n" + sealTailJs
        }
        return buildString {
            append("globalThis.__hdplay_cache = Object.create(null); globalThis.__hdplay_cache_on = false;\n")
            append("var __HDPLAY_CONFIG__ = ").append(config).append(";\n")
            append(bootstrapJs)
            append("\n;\n")
            append(tailWithBypass)
            append("\n;\nglobalThis.__hdplay_cache_on = true;\n")
            append(driverJs)
        }
    }

    internal fun buildFunctionBypass(nonce: Int?): String {
        val nonceLiteral = nonce?.toString() ?: "null"
        return """
            ;(function(){
              var __OrigFunction = Function;
              function __HDPlayFunction(){
                var src = arguments.length ? String(arguments[arguments.length - 1]) : '';
                if (src.indexOf('function S(s,T,a,p,m)') >= 0) {
                  var __nonce = $nonceLiteral;
                  return function(){ return function(s,T,a,p,m){
                    if (__nonce === null || __nonce === undefined) return -1;
                    if (__nonce >= a && __nonce <= m && ((__nonce - a) % p) === 0) return __nonce;
                    return -1;
                  }; };
                }
                return __OrigFunction.apply(null, arguments);
              }
              __HDPlayFunction.prototype = __OrigFunction.prototype;
              globalThis.Function = __HDPlayFunction;
            })();
        """.trimIndent()
    }

    /**
     * Extracts the balanced JSON object assigned after [marker], for example
     * `window.__PA_PLAY__ = {...};` or `window.__PA_SERIES__ = {...};`.
     */
    fun extractJsonObjectAfter(html: String, marker: String): String? {
        var searchFrom = 0
        while (true) {
            val idx = html.indexOf(marker, searchFrom)
            if (idx < 0) return null
            searchFrom = idx + marker.length
            var cursor = idx + marker.length
            while (cursor < html.length && html[cursor].isWhitespace()) cursor++
            if (cursor >= html.length || html[cursor] != '=') continue
            if (cursor + 1 < html.length && html[cursor + 1] == '=') continue
            cursor++
            while (cursor < html.length && html[cursor].isWhitespace()) cursor++
            if (cursor >= html.length || html[cursor] != '{') continue
            extractBalancedObject(html, cursor)?.let { return it }
        }
    }

    internal fun extractBalancedObject(text: String, start: Int): String? {
        if (start !in text.indices || text[start] != '{') return null
        var depth = 0
        var inString = false
        var escaped = false
        var index = start
        while (index < text.length) {
            val ch = text[index]
            if (inString) {
                when {
                    escaped -> escaped = false
                    ch == '\\' -> escaped = true
                    ch == '"' -> inString = false
                }
            } else {
                when (ch) {
                    '"' -> inString = true
                    '{' -> depth++
                    '}' -> {
                        depth--
                        if (depth == 0) return text.substring(start, index + 1)
                    }
                }
            }
            index++
        }
        return null
    }

    fun extractStringAssignment(html: String, name: String): String? {
        val pattern = Regex("""${Regex.escape(name)}\s*=\s*["']([^"']+)["']""")
        return pattern.find(html)?.groupValues?.getOrNull(1)?.trim()?.takeIf { it.isNotEmpty() }
    }

    fun extractSealKey(html: String): String? = extractStringAssignment(html, "__PA_SEAL_KEY__")

    fun extractSite(html: String): String? = extractStringAssignment(html, "__PA_SITE__")

    // ---------------------------------------------------------------------------------------------
    // SHA-256 (self-contained so nonce search works on every target without platform APIs)
    // ---------------------------------------------------------------------------------------------
    private val k = intArrayOf(
        0x428a2f98.toInt(), 0x71374491.toInt(), 0xb5c0fbcf.toInt(), 0xe9b5dba5.toInt(), 0x3956c25b.toInt(), 0x59f111f1.toInt(), 0x923f82a4.toInt(), 0xab1c5ed5.toInt(),
        0xd807aa98.toInt(), 0x12835b01.toInt(), 0x243185be.toInt(), 0x550c7dc3.toInt(), 0x72be5d74.toInt(), 0x80deb1fe.toInt(), 0x9bdc06a7.toInt(), 0xc19bf174.toInt(),
        0xe49b69c1.toInt(), 0xefbe4786.toInt(), 0x0fc19dc6.toInt(), 0x240ca1cc.toInt(), 0x2de92c6f.toInt(), 0x4a7484aa.toInt(), 0x5cb0a9dc.toInt(), 0x76f988da.toInt(),
        0x983e5152.toInt(), 0xa831c66d.toInt(), 0xb00327c8.toInt(), 0xbf597fc7.toInt(), 0xc6e00bf3.toInt(), 0xd5a79147.toInt(), 0x06ca6351.toInt(), 0x14292967.toInt(),
        0x27b70a85.toInt(), 0x2e1b2138.toInt(), 0x4d2c6dfc.toInt(), 0x53380d13.toInt(), 0x650a7354.toInt(), 0x766a0abb.toInt(), 0x81c2c92e.toInt(), 0x92722c85.toInt(),
        0xa2bfe8a1.toInt(), 0xa81a664b.toInt(), 0xc24b8b70.toInt(), 0xc76c51a3.toInt(), 0xd192e819.toInt(), 0xd6990624.toInt(), 0xf40e3585.toInt(), 0x106aa070.toInt(),
        0x19a4c116.toInt(), 0x1e376c08.toInt(), 0x2748774c.toInt(), 0x34b0bcb5.toInt(), 0x391c0cb3.toInt(), 0x4ed8aa4a.toInt(), 0x5b9cca4f.toInt(), 0x682e6ff3.toInt(),
        0x748f82ee.toInt(), 0x78a5636f.toInt(), 0x84c87814.toInt(), 0x8cc70208.toInt(), 0x90befffa.toInt(), 0xa4506ceb.toInt(), 0xbef9a3f7.toInt(), 0xc67178f2.toInt(),
    )

    private val initialHash = intArrayOf(
        0x6a09e667.toInt(), 0xbb67ae85.toInt(), 0x3c6ef372.toInt(), 0xa54ff53a.toInt(),
        0x510e527f.toInt(), 0x9b05688c.toInt(), 0x1f83d9ab.toInt(), 0x5be0cd19.toInt(),
    )

    private val hexDigits = "0123456789abcdef".toCharArray()

    private fun rotr(value: Int, bits: Int): Int = (value ushr bits) or (value shl (32 - bits))

    fun sha256Hex(input: String): String = sha256Bytes(input.encodeToByteArray()).toHexLower()

    private fun ByteArray.toHexLower(): String {
        val out = CharArray(size * 2)
        for (i in indices) {
            val v = this[i].toInt() and 0xFF
            out[i * 2] = hexDigits[v ushr 4]
            out[i * 2 + 1] = hexDigits[v and 0x0F]
        }
        return out.concatToString()
    }

    private fun sha256Bytes(data: ByteArray): ByteArray {
        val bitLength = data.size.toLong() * 8L
        val paddedLength = ((data.size + 9 + 63) / 64) * 64
        val message = ByteArray(paddedLength)
        data.copyInto(message)
        message[data.size] = 0x80.toByte()
        for (i in 0 until 8) {
            message[paddedLength - 1 - i] = ((bitLength ushr (8 * i)) and 0xFF).toByte()
        }

        val hash = initialHash.copyOf()
        val w = IntArray(64)
        var offset = 0
        while (offset < paddedLength) {
            for (i in 0 until 16) {
                val j = offset + i * 4
                w[i] = ((message[j].toInt() and 0xFF) shl 24) or
                    ((message[j + 1].toInt() and 0xFF) shl 16) or
                    ((message[j + 2].toInt() and 0xFF) shl 8) or
                    (message[j + 3].toInt() and 0xFF)
            }
            for (i in 16 until 64) {
                val s0 = rotr(w[i - 15], 7) xor rotr(w[i - 15], 18) xor (w[i - 15] ushr 3)
                val s1 = rotr(w[i - 2], 17) xor rotr(w[i - 2], 19) xor (w[i - 2] ushr 10)
                w[i] = w[i - 16] + s0 + w[i - 7] + s1
            }

            var a = hash[0]
            var b = hash[1]
            var c = hash[2]
            var d = hash[3]
            var e = hash[4]
            var f = hash[5]
            var g = hash[6]
            var h = hash[7]

            for (i in 0 until 64) {
                val s1 = rotr(e, 6) xor rotr(e, 11) xor rotr(e, 25)
                val ch = (e and f) xor (e.inv() and g)
                val temp1 = h + s1 + ch + k[i] + w[i]
                val s0 = rotr(a, 2) xor rotr(a, 13) xor rotr(a, 22)
                val maj = (a and b) xor (a and c) xor (b and c)
                val temp2 = s0 + maj
                h = g
                g = f
                f = e
                e = d + temp1
                d = c
                c = b
                b = a
                a = temp1 + temp2
            }

            hash[0] += a
            hash[1] += b
            hash[2] += c
            hash[3] += d
            hash[4] += e
            hash[5] += f
            hash[6] += g
            hash[7] += h
            offset += 64
        }

        val out = ByteArray(32)
        for (i in 0 until 8) {
            val v = hash[i]
            out[i * 4] = (v ushr 24).toByte()
            out[i * 4 + 1] = (v ushr 16).toByte()
            out[i * 4 + 2] = (v ushr 8).toByte()
            out[i * 4 + 3] = v.toByte()
        }
        return out
    }

    @Suppress("unused")
    private fun JsonPrimitive.asStringOrNull(): String? = contentOrNull
}
