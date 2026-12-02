<div align="center">
  <img src="composeApp/src/commonMain/composeResources/drawable/app_logo_wordmark_original.png" alt="ZYLO" width="280" />

  # ZYLO

  **Your movies, series and watchlist. One media experience.**

  A modern Android media client and companion web app, built for discovering, organizing and playing media from authorized sources.

  [![Latest release](https://img.shields.io/github/v/release/anshdeepofficial1/ZYLO?style=for-the-badge&color=2563eb)](https://github.com/anshdeepofficial1/ZYLO/releases/latest)
  [![Android](https://img.shields.io/badge/Android-7.0%2B-3DDC84?style=for-the-badge&logo=android&logoColor=white)](#android)
  [![Web](https://img.shields.io/badge/Web-PWA-18181b?style=for-the-badge&logo=vercel)](https://zyloweb.vercel.app)
  [![License](https://img.shields.io/badge/License-GPL--3.0-blue?style=for-the-badge)](LICENSE)

  **[Download Android APK](https://github.com/anshdeepofficial1/ZYLO/releases/latest) · [Open ZYLO Web](https://zyloweb.vercel.app) · [Report an issue](https://github.com/anshdeepofficial1/ZYLO/issues)**

  [![GitHub stars](https://img.shields.io/github/stars/anshdeepofficial1/ZYLO?style=flat-square)](https://github.com/anshdeepofficial1/ZYLO/stargazers)
  [![Support development](https://img.shields.io/badge/Support-Buy%20Me%20a%20Coffee-FFDD00?style=flat-square&logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/anshdeepofficial)

</div>

---

## Discover ZYLO

ZYLO brings a cinematic discovery interface, a personal media library and customizable playback together. The Android app uses Kotlin and Compose Multiplatform; ZYLO Web is a separate browser and progressive web app (PWA).

### Features

| Experience | Highlights |
| :--- | :--- |
| **Discovery** | Featured titles, search, recommendations and regional catalog rows including Bollywood, Punjabi and South Indian cinema. |
| **Personal library** | Watchlists, continue watching, viewing history and profile-based preferences. |
| **Playback** | Media3/ExoPlayer and MPV on Android, adaptive quality selection, intelligent source ranking, retry and recovery. |
| **Video quality** | HD, Full HD and up to 4K UHD when supported by the selected media, device and playback engine. |
| **Audio & subtitles** | Select available language tracks, including dubbed audio; subtitle selection and readable audio metadata. |
| **Player controls** | Adjustable hold-to-speed, jump to a timestamp, episode navigation and quality information. |
| **Downloads** | Android offline downloads for supported, authorized media. |
| **Personalization** | Alternative app icons, appearance options and playback preferences. |
| **Connected experience** | Account-based library and progress synchronization with compatible configurations; AniDash handoff for supported anime titles. |

Availability varies with the selected media source, platform, account configuration and device capabilities. Native Android playback features are not guaranteed to work identically in a browser.

## Screenshots

<div align="center">
  <table>
    <tr>
      <td align="center"><img src="screenshots/ZYLO_HOME.jpg" alt="Home" width="180" /><br /><b>Home</b></td>
      <td align="center"><img src="screenshots/ZYLO_DISCOVER.jpg" alt="Discover" width="180" /><br /><b>Discover</b></td>
      <td align="center"><img src="screenshots/ZYLO_LIBRARY.jpg" alt="Library" width="180" /><br /><b>Library</b></td>
      <td align="center"><img src="screenshots/ZYLO_SETTINGS.jpg" alt="Settings" width="180" /><br /><b>Settings</b></td>
    </tr>
  </table>
</div>

*Screenshots are from the repository and may show an earlier version of the interface.*

## Download

### Android

**Latest published Android release: [v2.2.9 — Playback & Speed Boost Update](https://github.com/anshdeepofficial1/ZYLO/releases/tag/v2.2.9)** (December 1, 2026).

| Platform | Requirements | Get ZYLO |
| :--- | :--- | :--- |
| Android | Android 7.0 (API 24) or newer | [Latest APK and release notes](https://github.com/anshdeepofficial1/ZYLO/releases/latest) |
| Web / PWA | A modern browser | [zyloweb.vercel.app](https://zyloweb.vercel.app) |

The v2.2.9 release publishes a single APK, approximately 119 MB (decimal). Separate architecture-specific APKs are not listed for this release.

Download from the official repository, review the release notes and [signing/security guidance](SECURITY.md), and allow APK installation from your chosen installer if prompted. Do not disable device security protections. Verify the APK's provenance before installing; see SECURITY.md for the historical development-key warning.

**Package ID:** `com.zylo.app`.

### ZYLO Web

Open [zyloweb.vercel.app](https://zyloweb.vercel.app) on a supported desktop or mobile browser. Where supported, use the browser's **Install app** or **Add to Home Screen** option for a PWA experience.

The web client has its own playback implementation. Account-based synchronization requires compatible account settings, the same profile and successfully synchronized progress.

## What's new in v2.2.9

According to the [official release notes](https://github.com/anshdeepofficial1/ZYLO/releases/tag/v2.2.9):

- **Playback reliability:** prioritizes seekable media over non-seekable mirrors of the same quality and rejects invalid playlist responses.
- **Complete audio selection:** lists every available audio track rather than only the first track in each group.
- **Clear audio labels:** shows language, codec, channels and bitrate.
- **Accurate quality details:** displays the actual frame dimensions, resolution tier and aspect ratio.
- **Adjustable hold-to-speed:** press and hold the video, then drag the slider to adjust temporary speed from 0.25× to 5×. Release to restore the previous speed.
- **Optional audience ratings:** Rotten Tomatoes audience scores can be enabled through MDBList with a configured API key.

See the [full release history](https://github.com/anshdeepofficial1/ZYLO/releases) for earlier changes.

> Release information and source-build versions are separate. As of December 2, 2026, the latest GitHub release is labeled v2.2.9 (release notes: version code 229), while the checked-in `gradle.properties` declares 2.2.7 (227) and the web package declares 2.2.7. A build from the repository does not automatically reproduce the published APK. The APK's embedded version and signing certificate have not been independently verified here.

## Development

### Technology

| Component | Technology |
| :--- | :--- |
| Android application | Kotlin, Compose Multiplatform, Material 3 |
| Native playback | AndroidX Media3/ExoPlayer, MPV |
| Browser application | JavaScript, HTML, CSS, HLS.js, DASH.js |
| Build tooling | Gradle, Android Gradle Plugin, npm, esbuild |
| Account integration | Configurable Supabase-compatible account service |
| Optional integrations | TMDB, Trakt, Simkl, MDBList |

### Repository structure

```text
ZYLO/
├── androidApp/       Android application and distribution flavors
├── composeApp/       Shared UI, features and playback implementation
├── website/          Browser and PWA application
├── screenshots/      Application screenshots
├── docs/             Architecture, parity and release documentation
├── testFixtures/     Test fixtures
└── .github/workflows/ CI build workflows
```

### Build Android from source

Prerequisites: Android Studio, JDK 21 (matching CI), and the Android SDK versions declared in [gradle/libs.versions.toml](gradle/libs.versions.toml). The current configuration uses compile SDK 37 with minor SDK 1, target SDK 36 and minimum SDK 24.

```bash
git clone https://github.com/anshdeepofficial1/ZYLO.git
cd ZYLO
./gradlew :androidApp:assembleFullDebug -Pnuvio.android.distribution=full
```

On Windows, use `gradlew.bat` instead of `./gradlew`.

Release builds require a privately held signing key and the four signing settings documented in [SECURITY.md](SECURITY.md). Once configured, use:

```bash
./gradlew :androidApp:assembleFullRelease -Pnuvio.android.distribution=full
```

The build also defines a separate `playstore` distribution flavor; this does not imply that ZYLO is published on Google Play. Keep local configuration and signing credentials out of version control.

### Build ZYLO Web

Use Node.js 22 and npm:

```bash
cd website
npm ci
node scripts/zylo-vercel-build.mjs
```

The Vercel build outputs to `dist`. For the local development server, use `npm run serve`. For deployment configuration and supported account settings, see the [web setup guide](website/ZYLO_WEB.md).

## Privacy, security & responsible use

ZYLO is an independently maintained media client. It does not grant access rights to copyrighted media. Use media and services you own or are authorized to access.

Optional metadata, subtitle, account and media-provider integrations communicate with third-party services. Their own privacy policies and terms apply. The default account service is operated by the upstream project; custom deployments may use another account service.

- [Privacy information](PRIVACY.md)
- [Security policy and release signing](SECURITY.md)
- [Upstream notice](UPSTREAM_NOTICE.md)

## Feedback & contributions

Found a bug? Open an [issue](https://github.com/anshdeepofficial1/ZYLO/issues) with your app version, device or browser, steps to reproduce and screenshots or logs where appropriate. Remove private account information and tokens before sharing logs.

Read the [contribution guidelines](CONTRIBUTING.md) before opening a pull request.

## Credits & license

ZYLO is an independently maintained, modified distribution of [Nuvio Mobile](https://github.com/NuvioMedia/NuvioMobile). The web application is derived from NuvioWeb; its pinned source import and credits are documented in [ZYLO Web](website/ZYLO_WEB.md) and [upstream web documentation](website/UPSTREAM_README.md).

Original authors, contributors, copyright notices and applicable third-party licenses are acknowledged and preserved. ZYLO is distributed under the **GNU General Public License v3.0**. See [LICENSE](LICENSE) and [UPSTREAM_NOTICE.md](UPSTREAM_NOTICE.md).

---

<div align="center">

  **Maintained by Anshdeep Singh**

  [GitHub](https://github.com/anshdeepofficial1) · [Portfolio](https://anshdeepofficial1.vercel.app) · [Support development](https://buymeacoffee.com/anshdeepofficial)

  If ZYLO is useful to you, consider starring the repository.

</div>
