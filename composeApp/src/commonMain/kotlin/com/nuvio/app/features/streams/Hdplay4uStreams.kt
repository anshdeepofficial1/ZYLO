package com.nuvio.app.features.streams

import com.nuvio.app.features.addons.RawHttpResponse
import com.nuvio.app.features.addons.httpRequestRaw
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.json.Json

/**
 * Resolves HDPlay4u movies and series episodes into direct, playable HLS streams.
 *
 * Every stream URL is unlocked and re-signed at request time by running the site's sealed runtime
 * in QuickJS (see [Hdplay4uSeal]); nothing is read from the static catalog scrape. The returned
 * [StreamItem]s carry the Referer header the CDN requires via `behaviorHints.proxyHeaders`, which
 * ExoPlayer, MPV and the downloader already forward to the media request.
 */
object Hdplay4uStreams {
    internal const val BASE_URL = "https://hdplay4u.net"
    internal const val HLS_STREAM_TYPE = "application/x-mpegURL"
    internal const val ADDON_NAME = "ZYLO Direct"
    internal const val ADDON_ID = "zylo_servers"
    internal const val PLAYBACK_REFERER = "$BASE_URL/"
    internal const val USER_AGENT =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
            "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

    private const val PAGE_TIMEOUT_MS = 4_500L
    private const val PART_TIMEOUT_MS = 4_500L

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }

    suspend fun resolve(
        type: String,
        imdbId: String?,
        expectedTitle: String? = null,
        season: Int = 1,
        episode: Int = 1,
    ): List<StreamItem> {
        val id = imdbId?.trim()?.takeIf { it.isNotEmpty() } ?: return emptyList()
        return if (type.equals("series", ignoreCase = true) || type.equals("tv", ignoreCase = true)) {
            resolveSeries(id, expectedTitle, season, episode)
        } else {
            resolveMovie(id, expectedTitle)
        }
    }

    private suspend fun resolveMovie(imdbId: String, expectedTitle: String?): List<StreamItem> {
        val pageUrl = "$BASE_URL/watch/$imdbId"
        val html = fetchBody(url = pageUrl, referer = BASE_URL + "/", timeoutMs = PAGE_TIMEOUT_MS)
            ?.takeIf { it.status in 200..299 }
            ?.body
            ?: return emptyList()
        val payloadJson = Hdplay4uSealSupport.extractJsonObjectAfter(html, "window.__PA_PLAY__")
            ?: return emptyList()
        val resultJson = Hdplay4uSeal.unlock(
            Hdplay4uSealRequest(
                kind = "movie",
                pageUrl = pageUrl,
                payloadJson = payloadJson,
                sealKey = Hdplay4uSealSupport.extractSealKey(html),
                site = Hdplay4uSealSupport.extractSite(html),
                langCodesJson = Hdplay4uSealSupport.extractJsonObjectAfter(html, "__PA_LANGCODES__"),
            ),
        ) ?: return emptyList()
        val unlocked = parseUnlockResult(resultJson) ?: return emptyList()
        if (!unlocked.ok) return emptyList()
        val displayTitle = expectedTitle?.trim()?.takeIf { it.isNotBlank() }
            ?: unlocked.title?.trim()?.takeIf { it.isNotBlank() }
            ?: ""
        return buildStreamItems(
            unlockedStreams = unlocked.streams,
            fallbackM3u8 = unlocked.itemVideoUrl,
            displayTitle = displayTitle,
            imdbId = imdbId,
            isSeries = false,
            season = 0,
            episode = 0,
        )
    }

    private suspend fun resolveSeries(
        imdbId: String,
        expectedTitle: String?,
        season: Int,
        episode: Int,
    ): List<StreamItem> {
        val seriesPageUrl = "$BASE_URL/series/$imdbId"
        val defaultEpisodePage = defaultEpisodePageUrl(imdbId, season, episode)

        // The catalog series all use /series/<imdb_id>/s-SS/ep-EE, so fetch the series page (for
        // metadata and path style) and the deterministic episode part endpoint in parallel.
        val (seriesResponse, firstPartResponse) = coroutineScope {
            val seriesDeferred = async {
                fetchBody(url = seriesPageUrl, referer = "$BASE_URL/", timeoutMs = PAGE_TIMEOUT_MS)
            }
            val partDeferred = async { fetchEpisodePart(defaultEpisodePage) }
            seriesDeferred.await() to partDeferred.await()
        }
        val seriesHtml = seriesResponse
            ?.takeIf { it.status in 200..299 }
            ?.body
            .orEmpty()
        val seriesInfo = Hdplay4uSealSupport.extractJsonObjectAfter(seriesHtml, "window.__PA_SERIES__")
            ?.let(::parseSeriesInfo)

        var episodePageUrl = defaultEpisodePage
        var partJson = validPartPayload(firstPartResponse)
        if (partJson == null && seriesInfo != null) {
            val resolvedPage = episodePageUrlFromSeries(imdbId, seriesInfo, season, episode)
            if (resolvedPage != defaultEpisodePage) {
                episodePageUrl = resolvedPage
                partJson = validPartPayload(fetchEpisodePart(resolvedPage))
            }
        }
        if (partJson.isNullOrBlank()) return emptyList()

        val episodeInfo = findEpisodeInfo(seriesInfo, season, episode)
        val resultJson = Hdplay4uSeal.unlock(
            Hdplay4uSealRequest(
                kind = "series",
                pageUrl = appendPartQuery(episodePageUrl),
                payloadJson = partJson,
                sealKey = Hdplay4uSealSupport.extractSealKey(seriesHtml),
                site = Hdplay4uSealSupport.extractSite(seriesHtml),
                langCodesJson = Hdplay4uSealSupport.extractJsonObjectAfter(seriesHtml, "__PA_LANGCODES__"),
            ),
        ) ?: return emptyList()
        val unlocked = parseUnlockResult(resultJson) ?: return emptyList()
        if (!unlocked.ok) return emptyList()

        val exactKey = "$season:$episode"
        val part = unlocked.e[exactKey]?.takeIf { it.hls.isNotBlank() }
            ?: unlocked.e.values.firstOrNull { it.hls.isNotBlank() }
            ?: return emptyList()
        val unlockedStream = Hdplay4uUnlockedStream(
            id = null,
            version = "",
            label = "",
            languageCodes = episodeInfo?.languages?.map { it.code }.orEmpty().filter { it.isNotBlank() },
            languageNames = episodeInfo?.languages?.map { it.name }.orEmpty().filter { it.isNotBlank() },
            qualities = episodeInfo?.qualities
                ?.map { info -> info.slug.trim().ifEmpty { info.label.trim() } }
                .orEmpty()
                .filter { it.isNotBlank() },
            m3u8 = part.hls.trim(),
            thumbsVtt = part.thumbsVtt.trim(),
            thumbsSprite = part.thumbsSprite.trim(),
            imax = false,
        )
        val displayTitle = expectedTitle?.trim()?.takeIf { it.isNotBlank() }
            ?: seriesInfo?.title?.trim()?.takeIf { it.isNotBlank() }
            ?: ""
        return buildStreamItems(
            unlockedStreams = listOf(unlockedStream),
            fallbackM3u8 = null,
            displayTitle = displayTitle,
            imdbId = imdbId,
            isSeries = true,
            season = season,
            episode = episode,
            episodeLanguages = episodeInfo?.languages.orEmpty(),
            episodeQualities = episodeInfo?.qualities.orEmpty(),
        )
    }

    private suspend fun fetchEpisodePart(episodePageUrl: String): RawHttpResponse? =
        fetchBody(
            url = appendPartQuery(episodePageUrl),
            referer = episodePageUrl,
            timeoutMs = PART_TIMEOUT_MS,
        )

    private fun appendPartQuery(url: String): String =
        url + (if ('?' in url) "&" else "?") + "part=1"

    private fun validPartPayload(response: RawHttpResponse?): String? {
        if (response == null || response.status !in 200..299) return null
        val body = response.body.trim().removePrefix("\uFEFF").trim()
        if (!body.startsWith("{")) return null
        if ("\"e\"" !in body && "\"k\"" !in body) return null
        return body
    }

    private suspend fun fetchBody(url: String, referer: String, timeoutMs: Long): RawHttpResponse? =
        withTimeoutOrNull(timeoutMs) {
            runCatching {
                httpRequestRaw(
                    method = "GET",
                    url = url,
                    headers = buildMap {
                        put("User-Agent", USER_AGENT)
                        put("Accept", "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8")
                        put("Accept-Language", "en-US,en;q=0.9")
                        if (referer.isNotBlank()) put("Referer", referer)
                    },
                    body = "",
                    followRedirects = true,
                )
            }.getOrNull()
        }

    internal fun parseUnlockResult(resultJson: String): Hdplay4uUnlockResult? =
        runCatching { json.decodeFromString<Hdplay4uUnlockResult>(resultJson.trim()) }.getOrNull()

    internal fun parseSeriesInfo(seriesJson: String): Hdplay4uSeriesInfo? =
        runCatching { json.decodeFromString<Hdplay4uSeriesInfo>(seriesJson.trim()) }.getOrNull()

    private fun findEpisodeInfo(
        series: Hdplay4uSeriesInfo?,
        season: Int,
        episode: Int,
    ): Hdplay4uEpisodeInfo? {
        if (series == null) return null
        val seasonInfo = series.seasons[season.toString()]
            ?: series.seasons.values.firstOrNull { it.number == season }
            ?: return null
        return seasonInfo.episodes[episode.toString()]
            ?: seasonInfo.episodes.values.firstOrNull { it.number == episode }
    }

    internal fun defaultEpisodePageUrl(imdbId: String, season: Int, episode: Int): String =
        "$BASE_URL/series/$imdbId/s-${pad2(season)}/ep-${pad2(episode)}"

    internal fun episodePageUrlFromSeries(
        imdbId: String,
        series: Hdplay4uSeriesInfo,
        season: Int,
        episode: Int,
    ): String {
        val seriesId = series.imdbId.trim().ifBlank { series.slug.trim().ifBlank { imdbId } }
        if (series.pathStyle.equals("tt", ignoreCase = true)) {
            return "$BASE_URL/${encodePathSegment(seriesId)}?s=$season&ep=$episode"
        }
        val slug = series.slug.trim().ifBlank { seriesId }
        val root = series.root.trim().trimEnd('/').let { value ->
            when {
                value.isBlank() -> "/series"
                value.startsWith("/") -> value
                else -> "/$value"
            }
        }
        return "$BASE_URL$root/${encodePathSegment(slug)}/s-${pad2(season)}/ep-${pad2(episode)}"
    }

    internal fun buildStreamItems(
        unlockedStreams: List<Hdplay4uUnlockedStream>,
        fallbackM3u8: String?,
        displayTitle: String,
        imdbId: String,
        isSeries: Boolean,
        season: Int,
        episode: Int,
        episodeLanguages: List<Hdplay4uLanguageInfo> = emptyList(),
        episodeQualities: List<Hdplay4uQualityInfo> = emptyList(),
    ): List<StreamItem> {
        val normalizedFallback = fallbackM3u8?.trim().orEmpty()
        val candidates = unlockedStreams
            .filter { it.m3u8.isPlayableHttpUrl() }
            .ifEmpty {
                if (normalizedFallback.isBlank()) {
                    emptyList()
                } else {
                    listOf(
                        Hdplay4uUnlockedStream(
                            version = "default",
                            languageCodes = episodeLanguages.map { it.code },
                            languageNames = episodeLanguages.map { it.name },
                            qualities = episodeQualities.map { it.slug.ifBlank { it.label } },
                            m3u8 = normalizedFallback,
                        ),
                    )
                }
            }
        if (candidates.isEmpty()) return emptyList()

        val cleanTitle = collapseWhitespace(displayTitle).ifBlank { imdbId }
        val episodeSuffix = if (isSeries) " S${pad2(season)}E${pad2(episode)}" else ""
        val baseFilename = collapseWhitespace(cleanTitle + episodeSuffix)

        return candidates.mapIndexed { index, stream ->
            val url = stream.m3u8.trim()
            val qualities = stream.qualities.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
            val bestQuality = qualities.maxByOrNull(::qualityRank)
            val languageNames = stream.languageNames.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
                .ifEmpty {
                    stream.languageCodes.map { it.trim().uppercase() }.filter { it.isNotEmpty() }.distinct()
                }
            val primaryLanguage = languageNames.firstOrNull()
            val rawLabel = stream.label.trim().takeIf { it.isNotBlank() && !it.equals("default", true) }
            val rawVersion = stream.version.trim().takeIf { it.isNotBlank() && !it.equals("default", true) }
            val versionLabel = rawVersion?.takeIf { it != rawLabel }

            val filename = collapseWhitespace(
                listOfNotNull(baseFilename, bestQuality, primaryLanguage, versionLabel)
                    .filter { it.isNotBlank() }
                    .joinToString(" "),
            )
            val streamName = buildList {
                rawLabel?.let(::add)
                bestQuality?.let(::add)
                if (languageNames.isNotEmpty()) add(languageNames.joinToString("/"))
                versionLabel?.let(::add)
            }.distinct().joinToString(" · ").ifBlank { "HDPlay4u HLS" }

            val description = buildList {
                add("HDPlay4u")
                bestQuality?.let(::add)
                if (languageNames.isNotEmpty()) add(languageNames.joinToString(" + "))
                if (stream.imax) add("IMAX")
                add("Direct HLS")
            }.joinToString(" · ")

            val bingeKey = listOf(
                stream.version.trim().lowercase().ifBlank { "default" },
                stream.languageCodes.joinToString("-").lowercase().ifBlank { "any" },
                (bestQuality ?: "auto").lowercase(),
            ).joinToString("|").replace(Regex("[^a-z0-9|._-]"), "_")

            StreamItem(
                name = streamName,
                title = filename,
                description = description,
                url = url,
                sourceName = "HDPlay4u",
                addonName = ADDON_NAME,
                addonId = ADDON_ID,
                streamType = HLS_STREAM_TYPE,
                behaviorHints = StreamBehaviorHints(
                    bingeGroup = "hdplay4u|$bingeKey",
                    notWebReady = true,
                    filename = filename,
                    proxyHeaders = StreamProxyHeaders(
                        request = mapOf(
                            "Referer" to PLAYBACK_REFERER,
                            "User-Agent" to USER_AGENT,
                            "Accept" to "*/*",
                        ),
                    ),
                ),
            )
        }.distinctBy { it.url }
    }

    internal fun qualityRank(label: String): Int {
        val text = label.trim().lowercase()
        return when {
            "2160p" in text || "4k" in text || "uhd" in text -> 5
            "1440p" in text || "2k" in text || "qhd" in text -> 4
            "1080p" in text || "1080i" in text || "fhd" in text -> 3
            "720p" in text -> 2
            "576p" in text || "480p" in text || "360p" in text || "240p" in text || "sd" in text -> 1
            else -> 0
        }
    }

    private fun String.isPlayableHttpUrl(): Boolean {
        val value = trim()
        return value.startsWith("https://", ignoreCase = true) || value.startsWith("http://", ignoreCase = true)
    }

    private fun collapseWhitespace(value: String): String =
        value.trim().replace(Regex("\\s+"), " ")

    internal fun pad2(value: Int): String = value.toString().padStart(2, '0')

    private fun encodePathSegment(value: String): String = buildString {
        for (byte in value.encodeToByteArray()) {
            val ch = byte.toInt() and 0xFF
            val c = ch.toChar()
            if (c.isLetterOrDigit() || c == '-' || c == '_' || c == '.' || c == '~') {
                append(c)
            } else {
                append('%')
                append("0123456789ABCDEF"[ch ushr 4])
                append("0123456789ABCDEF"[ch and 0x0F])
            }
        }
    }
}
