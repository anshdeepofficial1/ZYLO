package com.nuvio.app.features.streams

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Input for one HDPlay4u seal unlock (movie page payload or series part payload). */
data class Hdplay4uSealRequest(
    val kind: String,
    val pageUrl: String,
    val payloadJson: String,
    val sealKey: String? = null,
    val site: String? = null,
    val langCodesJson: String? = null,
)

@Serializable
internal data class Hdplay4uUnlockResult(
    val ok: Boolean = false,
    val kind: String? = null,
    val error: String? = null,
    val streams: List<Hdplay4uUnlockedStream> = emptyList(),
    val e: Map<String, Hdplay4uUnlockedPart> = emptyMap(),
    val title: String? = null,
    val imdbId: String? = null,
    val year: String? = null,
    val itemVideoUrl: String? = null,
    val steps: Int? = null,
)

@Serializable
internal data class Hdplay4uUnlockedStream(
    val id: Int? = null,
    val version: String = "",
    val label: String = "",
    val languageCodes: List<String> = emptyList(),
    val languageNames: List<String> = emptyList(),
    val qualities: List<String> = emptyList(),
    val m3u8: String = "",
    val thumbsVtt: String = "",
    val thumbsSprite: String = "",
    val imax: Boolean = false,
)

@Serializable
internal data class Hdplay4uUnlockedPart(
    val hls: String = "",
    val thumbsVtt: String = "",
    val thumbsSprite: String = "",
)

@Serializable
internal data class Hdplay4uSeriesInfo(
    val title: String = "",
    val slug: String = "",
    @SerialName("imdb_id")
    val imdbId: String = "",
    @SerialName("path_style")
    val pathStyle: String = "",
    val root: String = "",
    val seasons: Map<String, Hdplay4uSeasonInfo> = emptyMap(),
)

@Serializable
internal data class Hdplay4uSeasonInfo(
    val number: Int? = null,
    val name: String = "",
    val episodes: Map<String, Hdplay4uEpisodeInfo> = emptyMap(),
)

@Serializable
internal data class Hdplay4uEpisodeInfo(
    val number: Int? = null,
    val title: String = "",
    val languages: List<Hdplay4uLanguageInfo> = emptyList(),
    val qualities: List<Hdplay4uQualityInfo> = emptyList(),
)

@Serializable
internal data class Hdplay4uLanguageInfo(
    val code: String = "",
    val name: String = "",
)

@Serializable
internal data class Hdplay4uQualityInfo(
    val slug: String = "",
    val label: String = "",
)
