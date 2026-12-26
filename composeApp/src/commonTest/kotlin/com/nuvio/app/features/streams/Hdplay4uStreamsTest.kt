package com.nuvio.app.features.streams

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class Hdplay4uStreamsTest {
    @Test
    fun sha256MatchesKnownVectors() {
        assertEquals(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            Hdplay4uSealSupport.sha256Hex("abc"),
        )
        assertEquals(
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            Hdplay4uSealSupport.sha256Hex(""),
        )
    }

    @Test
    fun findsProofNonceFromRealSealKeys() {
        val moviePayload = """
            {"ok":true,"k":{"v":2,"s":"862eef885b8551a9",
            "c":"53c6470d16da1f49c1ebbc78040f23d9009aa6f8b9ec58c7ae33ae9ba4a8165a",
            "m":150000,"b":""}}
        """.trimIndent()
        assertEquals(119322, Hdplay4uSealSupport.findProofNonce(moviePayload))

        val episodePayload = """
            {"e":{},"k":{"v":2,"s":"51870c3f1c3628f6",
            "c":"f90e27ea0a1a2f73d2ba070cda4d8db4eb34e66063059566067dedcbba426314",
            "m":150000,"b":""}}
        """.trimIndent()
        assertEquals(24667, Hdplay4uSealSupport.findProofNonce(episodePayload))

        val episode08Payload = """
            {"k":{"v":2,"s":"4b464d044c0d0f44",
            "c":"112626ecc3578dec77ff6766158b2c4fda2e17e870992ad596cf71aa5123ade8",
            "m":150000,"b":""}}
        """.trimIndent()
        assertEquals(140694, Hdplay4uSealSupport.findProofNonce(episode08Payload))

        val seriesPayload = """
            {"k":{"v":2,"s":"4482fa714d8f0599",
            "c":"107cfb35fd28a5d03bf69d74e15b929c12aba0001e3cbd93944e8063dee548e0",
            "m":150000,"b":""}}
        """.trimIndent()
        assertEquals(61726, Hdplay4uSealSupport.findProofNonce(seriesPayload))
    }

    @Test
    fun extractsBalancedWindowJsonFromHtml() {
        val html = """
            <html><script>
            window.__PA_SERIES__ = {"title":"Show {x}","seasons":{"1":{"episodes":{"2":{"title":"a } b"}}}}};
            window.__PA_SEAL_KEY__ = "pa4u-stream-seal-v1";
            </script></html>
        """.trimIndent()
        val json = Hdplay4uSealSupport.extractJsonObjectAfter(html, "window.__PA_SERIES__")
        assertNotNull(json)
        assertTrue(json.startsWith("{") && json.endsWith("}"))
        val info = Hdplay4uStreams.parseSeriesInfo(json)
        assertNotNull(info)
        assertEquals("Show {x}", info.title)
        assertEquals("pa4u-stream-seal-v1", Hdplay4uSealSupport.extractSealKey(html))
    }

    @Test
    fun buildsEpisodeUrlFromSeriesPathStyle() {
        assertEquals(
            "https://hdplay4u.net/series/tt1234567/s-02/ep-08",
            Hdplay4uStreams.defaultEpisodePageUrl("tt1234567", 2, 8),
        )
        val series = Hdplay4uSeriesInfo(
            title = "Test",
            slug = "tt1234567",
            imdbId = "tt1234567",
            pathStyle = "series",
            root = "/series",
        )
        assertEquals(
            "https://hdplay4u.net/series/tt1234567/s-02/ep-08",
            Hdplay4uStreams.episodePageUrlFromSeries("tt1234567", series, 2, 8),
        )
        assertEquals(
            "https://hdplay4u.net/tt1234567?s=2&ep=8",
            Hdplay4uStreams.episodePageUrlFromSeries(
                "tt1234567",
                series.copy(pathStyle = "tt"),
                2,
                8,
            ),
        )
    }

    @Test
    fun mapsUnlockedMovieStreamsToDirectHlsWithReferer() {
        val result = Hdplay4uStreams.parseUnlockResult(
            """
            {"ok":true,"kind":"movie","title":"Doosra","streams":[
              {"id":620,"version":"Hindi HQ","label":"WEB-DL","languageCodes":["hi"],
               "languageNames":["Hindi"],"qualities":["480p","1080p"],
               "m3u8":"https://cdn.example/a/master.m3u8","imax":false}
            ]}
            """.trimIndent(),
        )
        assertNotNull(result)
        val streams = Hdplay4uStreams.buildStreamItems(
            unlockedStreams = result.streams,
            fallbackM3u8 = result.itemVideoUrl,
            displayTitle = "Doosra",
            imdbId = "tt9123066",
            isSeries = false,
            season = 0,
            episode = 0,
        )
        val stream = streams.single()
        assertEquals("https://cdn.example/a/master.m3u8", stream.url)
        assertEquals("application/x-mpegURL", stream.streamType)
        assertEquals("ZYLO Direct", stream.addonName)
        assertEquals("zylo_servers", stream.addonId)
        assertTrue(stream.behaviorHints.notWebReady)
        assertEquals(
            "https://hdplay4u.net/",
            stream.behaviorHints.proxyHeaders?.request?.get("Referer"),
        )
        assertTrue(stream.behaviorHints.bingeGroup.orEmpty().startsWith("hdplay4u|"))
        assertTrue(stream.name.orEmpty().contains("1080p"))
    }

    @Test
    fun mapsSeriesPartToEpisodeStreamAndFallsBackToItemVideoUrl() {
        val result = Hdplay4uStreams.parseUnlockResult(
            """
            {"ok":true,"kind":"series","e":{"1:8":{"hls":"https://cdn.example/ep8/index.m3u8"}}}
            """.trimIndent(),
        )!!
        val episode = Hdplay4uEpisodeInfo(
            number = 8,
            title = "Episode 8",
            languages = listOf(Hdplay4uLanguageInfo(code = "hi", name = "Hindi")),
            qualities = listOf(Hdplay4uQualityInfo(slug = "1080p")),
        )
        val streams = Hdplay4uStreams.buildStreamItems(
            unlockedStreams = emptyList(),
            fallbackM3u8 = result.e["1:8"]?.hls,
            displayTitle = "Test Show",
            imdbId = "tt1234567",
            isSeries = true,
            season = 1,
            episode = 8,
            episodeLanguages = episode.languages,
            episodeQualities = episode.qualities,
        )
        val stream = streams.single()
        assertEquals("https://cdn.example/ep8/index.m3u8", stream.url)
        assertEquals("application/x-mpegURL", stream.streamType)
        assertTrue(stream.name.orEmpty().contains("1080p"))
        assertTrue(stream.name.orEmpty().contains("Hindi"))
        assertTrue(stream.behaviorHints.filename.orEmpty().contains("S01E08"))
    }
}
