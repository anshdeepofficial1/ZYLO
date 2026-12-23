// A compact full-screen player for the signed-out guest experience. It plays
// direct MP4 files and adaptive HLS streams, exposes every audio track and
// subtitle track a stream declares, and keeps all controls usable on touch
// devices (including iPad, where HLS uses native playback).

const ICONS = {
  play: '<path d="M8 5v14l11-7z"/>',
  pause: '<path d="M6 5h4v14H6zm8 0h4v14h-4z"/>',
  back: '<path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>',
  volume: '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06a7 7 0 0 1 0 13.42v2.06a9 9 0 0 0 0-17.54z"/>',
  mute: '<path d="M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12a8.99 8.99 0 0 0-6-8.47v2.06A6.99 6.99 0 0 1 19 12zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73 12 10.73 4.27 3zM12 4 9.91 6.09 12 8.18V4z"/>',
  fullscreen: '<path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/>',
  exitFullscreen: '<path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/>',
  loader: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-dasharray="42 18"/>',
  check: '<path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>',
  subtitles: '<path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zM4 12h4v2H4v-2zm10 6H4v-2h10v2zm6 0h-4v-2h4v2zm0-4H10v-2h10v2z"/>',
  audio: '<path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/>',
  quality: '<path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7.03 7.03 0 0 0-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84a.48.48 0 0 0-.48.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87a.48.48 0 0 0 .12.61l2.03 1.58c-.05.3-.07.62-.07.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.48-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.49.49 0 0 0-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z"/>'
};

function icon(name, className = "") {
  return `<svg class="gp-icon ${className}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name] || ""}</svg>`;
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatTime(seconds) {
  const total = Number.isFinite(Number(seconds)) && Number(seconds) > 0 ? Math.floor(Number(seconds)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
    : `${minutes}:${String(secs).padStart(2, "0")}`;
}

function capitalizeLanguage(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (raw.length <= 3) {
    try {
      const display = new Intl.DisplayNames(["en"], { type: "language" }).of(raw.toLowerCase());
      if (display && display.toLowerCase() !== raw.toLowerCase()) return display;
    } catch (_) {}
    const map = { en: "English", hi: "Hindi", es: "Spanish", fr: "French", de: "German", it: "Italian", pt: "Portuguese", el: "Greek", ja: "Japanese", ko: "Korean", zh: "Chinese", ar: "Arabic", ru: "Russian", ta: "Tamil", te: "Telugu", ml: "Malayalam", kn: "Kannada", bn: "Bengali", pa: "Punjabi", mr: "Marathi", gu: "Gujarati", ur: "Urdu", und: "Unknown" };
    return map[raw.toLowerCase()] || raw.toUpperCase();
  }
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function prettyTrackName(track = {}, index = 0, kind = "audio") {
  const language = capitalizeLanguage(track.lang || track.language || track.srclang || "");
  const rawName = String(track.name || track.label || "").replace(/[_-]+/g, " ").trim();
  const cleanedName = rawName && !/^[a-z]{2,3}$/i.test(rawName) ? rawName : "";
  let label = language || cleanedName || `${kind === "audio" ? "Audio" : "Subtitle"} ${index + 1}`;
  if (cleanedName && language && cleanedName.toLowerCase() !== language.toLowerCase() && !/^track\s*\d+$/i.test(cleanedName)) {
    if (!cleanedName.toLowerCase().includes(language.toLowerCase())) label = `${cleanedName} (${language})`;
  }
  return label;
}

function trackDetail(track = {}, kind = "audio") {
  const bits = [];
  if (kind === "audio") {
    const channels = Number(track.channels || track.channelCount || 0);
    if (channels > 2) bits.push(`${channels} channels`);
    else if (channels === 1) bits.push("Mono");
    else if (channels === 2) bits.push("Stereo");
    const codec = String(track.audioCodec || track.codec || "").replace(/^mp4a\.\d+$/i, "AAC").trim();
    if (codec && !/^(aac|ac-3|ec-3|opus)$/i.test(codec) === false) bits.push(codec.toUpperCase().replace("EC-3", "E-AC-3"));
  } else if (track.forced) {
    bits.push("Forced");
  } else if (track.isAsr) {
    bits.push("Auto captions");
  }
  return bits.join(" • ");
}

function isHlsUrl(url = "") {
  return /\.m3u8(?:$|[?#])/i.test(String(url || ""));
}

function loadScriptOnce(src) {
  if (typeof document === "undefined") return Promise.reject(new Error("No document"));
  const existing = document.querySelector(`script[data-gp-lib="${src}"]`);
  if (existing?.dataset.loaded === "true") return Promise.resolve();
  if (existing?._gpPromise) return existing._gpPromise;
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  script.dataset.gpLib = src;
  const promise = new Promise((resolve, reject) => {
    script.addEventListener(
      "load",
      () => {
        script.dataset.loaded = "true";
        script._gpPromise = null;
        resolve();
      },
      { once: true }
    );
    script.addEventListener(
      "error",
      () => {
        script._gpPromise = null;
        reject(new Error("Player engine failed to load"));
      },
      { once: true }
    );
  });
  script._gpPromise = promise;
  document.head.appendChild(script);
  return promise;
}

export class GuestPlayer {
  constructor(layer, options = {}) {
    this.layer = layer;
    this.options = options;
    this.onClose = typeof options.onClose === "function" ? options.onClose : () => {};
    this.meta = null;
    this.hls = null;
    this.video = null;
    this.stage = null;
    this.isOpen = false;
    this.isHls = false;
    this.nativeHls = false;
    this.hlsSubtitleTracks = [];
    this.hlsAudioTracks = [];
    this.levels = [];
    this.sidecarSubtitles = [];
    this.selectedSidecarId = null;
    this.selectedAudioIndex = -1;
    this.selectedSubtitleKey = "off";
    this.qualityIndex = -1;
    this.sidecarTrackNodes = [];
    this.hlsRetryCount = 0;
    this.mediaRecoveryCount = 0;
    this.toastTimer = null;
    this.seekDragging = false;
    this.initialPlayAttempted = false;
    this.boundHandlers = null;
  }

  open(meta = {}) {
    const url = String(meta.url || "").trim();
    if (!url) return false;
    this.close({ silent: true });
    this.meta = {
      title: String(meta.title || "Now Playing"),
      subtitle: String(meta.subtitle || ""),
      poster: String(meta.poster || ""),
      url,
      type: String(meta.type || "auto"),
      subtitles: Array.isArray(meta.subtitles) ? meta.subtitles.filter((entry) => entry?.url) : [],
      sourceLabel: String(meta.sourceLabel || "")
    };
    this.isHls = this.meta.type === "hls" || (this.meta.type === "auto" && isHlsUrl(url));
    this.isOpen = true;
    this.hlsRetryCount = 0;
    this.mediaRecoveryCount = 0;
    this.selectedSidecarId = null;
    this.selectedAudioIndex = -1;
    this.selectedSubtitleKey = "off";
    this.qualityIndex = -1;
    this.hlsSubtitleTracks = [];
    this.hlsAudioTracks = [];
    this.levels = [];
    this.sidecarSubtitles = this.meta.subtitles.map((entry, index) => ({
      id: String(entry.id || `sidecar-${index}`),
      url: String(entry.url),
      label: String(entry.label || entry.name || capitalizeLanguage(entry.lang) || `Subtitle ${index + 1}`),
      lang: String(entry.lang || "en"),
      detail: entry.isAsr ? "Auto captions" : entry.fileName ? String(entry.fileName) : ""
    }));
    this.sidecarTrackNodes = [];
    this.render();
    this.startPlayback();
    return true;
  }

  render() {
    const meta = this.meta;
    this.layer.innerHTML = `
      <div class="gp-layer" role="dialog" aria-modal="true" aria-label="${escapeHtml(meta.title)}">
        <div class="gp-stage" data-gp-stage>
          <video class="gp-video" data-gp-video playsinline webkit-playsinline preload="auto" ${meta.poster ? `poster="${escapeHtml(meta.poster)}"` : ""}></video>
          <div class="gp-top-shade"></div>
          <header class="gp-topbar">
            <button type="button" class="gp-icon-btn gp-back" data-gp-action="close" aria-label="Close player">${icon("back")}</button>
            <div class="gp-heading">
              <div class="gp-title">${escapeHtml(meta.title)}</div>
              <div class="gp-sub">${escapeHtml(meta.subtitle || meta.sourceLabel || "")}</div>
            </div>
            <span class="gp-source-pill">${escapeHtml(meta.sourceLabel || "Playing")}</span>
          </header>
          <div class="gp-loading" data-gp-loading>
            <span class="gp-loader">${icon("loader")}</span>
            <span class="gp-loading-text">Starting playback…</span>
          </div>
          <button type="button" class="gp-big-play" data-gp-action="toggle-play" aria-label="Play">${icon("play")}</button>
          <div class="gp-error" data-gp-error hidden>
            <div class="gp-error-title">Playback failed</div>
            <div class="gp-error-detail" data-gp-error-detail></div>
            <div class="gp-error-actions">
              <button type="button" class="gp-btn" data-gp-action="retry">Retry</button>
              <button type="button" class="gp-btn gp-btn-ghost" data-gp-action="close">Close</button>
            </div>
          </div>
          <div class="gp-toast" data-gp-toast role="status" aria-live="polite"></div>
          <div class="gp-bottom-shade"></div>
          <div class="gp-controls" data-gp-controls>
            <div class="gp-progress-row">
              <span class="gp-time" data-gp-current>0:00</span>
              <input class="gp-seek" data-gp-seek type="range" min="0" max="1000" value="0" step="1" aria-label="Seek">
              <span class="gp-time" data-gp-duration>0:00</span>
            </div>
            <div class="gp-button-row">
              <button type="button" class="gp-icon-btn" data-gp-action="toggle-play" aria-label="Play">${icon("play", "gp-play-icon")}</button>
              <div class="gp-volume-wrap">
                <button type="button" class="gp-icon-btn" data-gp-action="toggle-mute" aria-label="Mute">${icon("volume", "gp-volume-icon")}</button>
                <input class="gp-volume" data-gp-volume type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume">
              </div>
              <div class="gp-controls-spacer"></div>
              <div class="gp-menu-wrap" data-gp-menu-wrap="audio">
                <button type="button" class="gp-pill-btn" data-gp-menu-toggle="audio" aria-haspopup="menu" aria-expanded="false">${icon("audio")}<span class="gp-pill-label">Audio</span><span class="gp-pill-value" data-gp-audio-current></span></button>
                <div class="gp-menu" data-gp-menu="audio" role="menu" hidden></div>
              </div>
              <div class="gp-menu-wrap" data-gp-menu-wrap="subs">
                <button type="button" class="gp-pill-btn" data-gp-menu-toggle="subs" aria-haspopup="menu" aria-expanded="false">${icon("subtitles")}<span class="gp-pill-label">Subtitles</span><span class="gp-pill-value" data-gp-subs-current>Off</span></button>
                <div class="gp-menu" data-gp-menu="subs" role="menu" hidden></div>
              </div>
              <div class="gp-menu-wrap" data-gp-menu-wrap="quality">
                <button type="button" class="gp-pill-btn" data-gp-menu-toggle="quality" aria-haspopup="menu" aria-expanded="false">${icon("quality")}<span class="gp-pill-label">Quality</span><span class="gp-pill-value" data-gp-quality-current>Auto</span></button>
                <div class="gp-menu" data-gp-menu="quality" role="menu" hidden></div>
              </div>
              <button type="button" class="gp-icon-btn gp-fullscreen" data-gp-action="fullscreen" aria-label="Fullscreen">${icon("fullscreen", "gp-fullscreen-icon")}</button>
            </div>
          </div>
        </div>
      </div>
    `;
    this.root = this.layer.querySelector(".gp-layer");
    this.stage = this.layer.querySelector("[data-gp-stage]");
    this.video = this.layer.querySelector("[data-gp-video]");
    this.loadingEl = this.layer.querySelector("[data-gp-loading]");
    this.errorEl = this.layer.querySelector("[data-gp-error]");
    this.errorDetailEl = this.layer.querySelector("[data-gp-error-detail]");
    this.bigPlayEl = this.layer.querySelector(".gp-big-play");
    this.toastEl = this.layer.querySelector("[data-gp-toast]");
    this.seekEl = this.layer.querySelector("[data-gp-seek]");
    this.currentEl = this.layer.querySelector("[data-gp-current]");
    this.durationEl = this.layer.querySelector("[data-gp-duration]");
    this.volumeEl = this.layer.querySelector("[data-gp-volume]");
    this.audioCurrentEl = this.layer.querySelector("[data-gp-audio-current]");
    this.subsCurrentEl = this.layer.querySelector("[data-gp-subs-current]");
    this.qualityCurrentEl = this.layer.querySelector("[data-gp-quality-current]");
    this.qualityWrapEl = this.layer.querySelector('[data-gp-menu-wrap="quality"]');
    this.bindEvents();
    document.documentElement.classList.add("gp-open");
    document.body.classList.add("gp-open");
    this.refreshMenu();
  }

  bindEvents() {
    const layer = this.layer;
    const onClick = (event) => {
      const toggle = event.target.closest?.("[data-gp-menu-toggle]");
      if (toggle) {
        event.stopPropagation();
        this.toggleMenu(toggle.dataset.gpMenuToggle);
        return;
      }
      const menuItem = event.target.closest?.("[data-gp-menu-item]");
      if (menuItem) {
        event.stopPropagation();
        this.handleMenuItem(menuItem);
        return;
      }
      const actionEl = event.target.closest?.("[data-gp-action]");
      if (actionEl) {
        event.stopPropagation();
        this.handleAction(actionEl.dataset.gpAction);
        return;
      }
      if (event.target.closest?.(".gp-menu")) return;
      this.closeMenus();
      if (event.target === this.video) {
        this.togglePlay();
      }
    };
    const onDblClick = (event) => {
      if (event.target === this.video) this.toggleFullscreen();
    };
    const onVideoClick = (event) => {
      if (event.target === this.video) this.togglePlay();
    };
    const onKeyDown = (event) => {
      if (!this.isOpen) return;
      if (event.key === "Escape") {
        if (this.openMenuName) {
          this.closeMenus();
        } else {
          event.preventDefault();
          event.stopPropagation();
          this.close();
        }
        return;
      }
      const tag = String(event.target?.tagName || "").toLowerCase();
      const isRange = tag === "input" || tag === "textarea";
      if (event.key === " " || event.key === "k") {
        if (isRange) return;
        event.preventDefault();
        event.stopPropagation();
        this.togglePlay();
      } else if (event.key === "ArrowRight") {
        if (isRange) return;
        event.preventDefault();
        this.seekBy(10);
      } else if (event.key === "ArrowLeft") {
        if (isRange) return;
        event.preventDefault();
        this.seekBy(-10);
      } else if (event.key === "m" || event.key === "M") {
        this.toggleMute();
      } else if (event.key === "f" || event.key === "F") {
        this.toggleFullscreen();
      }
    };
    const onSeekInput = () => {
      const duration = Number(this.video?.duration || 0);
      if (!Number.isFinite(duration) || duration <= 0) return;
      this.seekDragging = true;
      const target = (Number(this.seekEl.value) / 1000) * duration;
      this.video.currentTime = target;
      this.currentEl.textContent = formatTime(target);
    };
    const onSeekChange = () => {
      this.seekDragging = false;
    };
    const onVolumeInput = () => {
      if (!this.video) return;
      this.video.volume = Math.max(0, Math.min(1, Number(this.volumeEl.value)));
      this.video.muted = this.video.volume === 0;
      this.syncVolumeUi();
    };
    const onFullscreenChange = () => {
      this.syncFullscreenUi();
    };
    const videoHandlers = {
      loadedmetadata: () => {
        this.durationEl.textContent = formatTime(this.video.duration);
        this.refreshNativeTracks();
      },
      durationchange: () => {
        this.durationEl.textContent = formatTime(this.video.duration);
      },
      timeupdate: () => {
        this.syncTimeUi();
      },
      play: () => {
        this.setLoading(false);
        this.syncPlayUi();
      },
      playing: () => {
        this.setLoading(false);
        this.hideError();
        this.syncPlayUi();
      },
      pause: () => {
        this.syncPlayUi();
      },
      waiting: () => {
        if (!this.video.paused) this.setLoading(true, "Buffering…");
      },
      canplay: () => {
        this.setLoading(false);
        this.tryPlay();
      },
      ended: () => {
        this.syncPlayUi();
        this.bigPlayEl.classList.add("is-visible");
      },
      error: () => {
        this.showError(this.describeMediaError());
      },
      volumechange: () => {
        this.syncVolumeUi();
      }
    };
    layer.addEventListener("click", onClick);
    layer.addEventListener("dblclick", onDblClick);
    this.video.addEventListener("click", onVideoClick);
    Object.entries(videoHandlers).forEach(([name, handler]) => this.video.addEventListener(name, handler));
    this.seekEl.addEventListener("input", onSeekInput);
    this.seekEl.addEventListener("change", onSeekChange);
    this.volumeEl.addEventListener("input", onVolumeInput);
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("webkitfullscreenchange", onFullscreenChange);
    this.boundHandlers = { onClick, onKeyDown, onFullscreenChange };
    this.videoHandlers = videoHandlers;
  }

  unbindEvents() {
    const layer = this.layer;
    if (!layer) return;
    if (this.boundHandlers?.onClick) layer.removeEventListener("click", this.boundHandlers.onClick);
    if (this.video && this.videoHandlers) {
      Object.entries(this.videoHandlers).forEach(([name, handler]) =>
        this.video.removeEventListener(name, handler)
      );
    }
    if (this.boundHandlers?.onKeyDown) window.removeEventListener("keydown", this.boundHandlers.onKeyDown, true);
    if (this.boundHandlers?.onFullscreenChange) {
      document.removeEventListener("fullscreenchange", this.boundHandlers.onFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", this.boundHandlers.onFullscreenChange);
    }
    this.boundHandlers = null;
    this.videoHandlers = null;
  }

  async startPlayback() {
    const { url } = this.meta;
    this.initialPlayAttempted = false;
    this.setLoading(true, "Starting playback…");
    this.hideError();
    try {
      if (this.isHls) {
        await this.startHls(url);
      } else {
        this.isHls = false;
        this.video.src = url;
        this.video.load();
        this.refreshMenu();
        this.tryPlay();
      }
    } catch (error) {
      this.showError(error?.message || "This stream could not be started.");
    }
  }

  async ensureHlsLibrary() {
    if (globalThis.Hls) return globalThis.Hls;
    const src = new URL("assets/libs/hls.min.js", document.baseURI).href;
    await loadScriptOnce(src);
    if (!globalThis.Hls) throw new Error("HLS playback engine is unavailable.");
    return globalThis.Hls;
  }

  async startHls(url) {
    const Hls = await this.ensureHlsLibrary();
    if (Hls.isSupported()) {
      this.nativeHls = false;
      this.createHlsInstance(Hls, url);
      return;
    }
    if (this.video.canPlayType("application/vnd.apple.mpegurl")) {
      // Safari / iPadOS: use native HLS and let the text/audio track lists drive the menus.
      this.nativeHls = true;
      this.video.src = url;
      this.video.load();
      this.refreshMenu();
      this.tryPlay();
      return;
    }
    throw new Error("HLS playback is not supported on this browser.");
  }

  createHlsInstance(Hls, url) {
    if (this.hls) {
      try {
        this.hls.destroy();
      } catch (_) {}
      this.hls = null;
    }
    const hls = new Hls({
      enableWorker: true,
      lowLatencyMode: false,
      backBufferLength: 90,
      capLevelToPlayerSize: true,
      startLevel: -1,
      subtitleDisplay: true,
      renderTextTracksNatively: true,
      maxBufferLength: 30
    });
    this.hls = hls;
    hls.on(Hls.Events.MEDIA_ATTACHED, () => {
      hls.loadSource(url);
    });
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      this.levels = Array.isArray(hls.levels) ? hls.levels.slice() : [];
      this.refreshAudioTracks();
      this.refreshSubtitleTracks();
      this.refreshQualityTracks();
      this.refreshMenu();
      this.setLoading(false);
      this.tryPlay();
    });
    hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
      this.refreshAudioTracks();
      this.refreshMenu();
    });
    hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, () => {
      this.refreshAudioTracks();
      this.refreshMenu();
    });
    hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
      this.hlsSubtitleTracks = Array.isArray(hls.subtitleTracks)
        ? hls.subtitleTracks.slice()
        : Array.isArray(hls.subtitleTracks)
          ? hls.subtitleTracks
          : [];
      // hls.js exposes subtitleTracks as an array; refreshSubtitleTracks
      // reads it directly and mounts no tracks until one is selected.
      this.refreshSubtitleTracks();
      this.refreshMenu();
    });
    hls.on(Hls.Events.SUBTITLE_TRACK_SWITCH, () => {
      this.refreshMenu();
    });
    hls.on(Hls.Events.LEVEL_SWITCHED, () => {
      this.updateQualityLabel();
    });
    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (!data?.fatal) return;
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR && this.hlsRetryCount < 2) {
        this.hlsRetryCount += 1;
        this.setLoading(true, "Reconnecting…");
        try {
          hls.startLoad();
          return;
        } catch (_) {}
      }
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR && this.mediaRecoveryCount < 2) {
        this.mediaRecoveryCount += 1;
        try {
          hls.recoverMediaError();
          return;
        } catch (_) {}
      }
      this.showError("The stream could not be loaded. It may be offline or blocked by the source.");
    });
    hls.attachMedia(this.video);
  }

  refreshNativeTracks() {
    if (this.isHls && !this.nativeHls) return;
    this.refreshAudioTracks();
    this.refreshSubtitleTracks();
    this.refreshQualityTracks();
    this.refreshMenu();
  }

  readNativeAudioTracks() {
    const list = this.video?.audioTracks || this.video?.webkitAudioTracks || null;
    if (!list) return [];
    try {
      return Array.from(list).map((track, index) => ({
        label: prettyTrackName(track, index, "audio"),
        detail: trackDetail(track, "audio"),
        lang: track.lang || track.language || "",
        enabled: Boolean(track.enabled)
      }));
    } catch (_) {
      return [];
    }
  }

  readNativeTextTracks() {
    const list = this.video?.textTracks || null;
    if (!list) return [];
    try {
      return Array.from(list)
        .map((track, index) => ({ track, index }))
        .filter(({ track }) => ["subtitles", "captions"].includes(String(track.kind || "").toLowerCase()))
        .filter(({ track }) => !track.label?.startsWith("__gp_"));
    } catch (_) {
      return [];
    }
  }

  refreshAudioTracks() {
    if (this.hls && !this.nativeHls) {
      const tracks = Array.isArray(this.hls.audioTracks) ? this.hls.audioTracks.slice() : [];
      this.hlsAudioTracks = tracks;
      const active = Number(this.hls.audioTrack);
      this.selectedAudioIndex = Number.isInteger(active) && active >= 0 && active < tracks.length ? active : this.selectedAudioIndex;
      return;
    }
    this.hlsAudioTracks = [];
  }

  refreshSubtitleTracks() {
    if (this.hls && !this.nativeHls) {
      this.hlsSubtitleTracks = Array.isArray(this.hls.subtitleTracks) ? this.hls.subtitleTracks.slice() : [];
    }
  }

  refreshQualityTracks() {
    if (!(this.hls && !this.nativeHls)) {
      this.levels = [];
      return;
    }
    this.levels = Array.isArray(this.hls.levels) ? this.hls.levels.slice() : [];
  }

  buildAudioOptions() {
    const options = [];
    if (this.hls && !this.nativeHls) {
      const tracks = this.hlsAudioTracks;
      let active = Number(this.hls.audioTrack);
      if (!Number.isInteger(active) || active < 0) {
        active = tracks.length ? 0 : -1;
        if (tracks.length) {
          try {
            this.hls.audioTrack = 0;
          } catch (_) {}
        }
      }
      this.selectedAudioIndex = active;
      tracks.forEach((track, index) => {
        options.push({
          key: `hls-audio-${index}`,
          label: prettyTrackName(track, index, "audio"),
          detail: trackDetail(track, "audio"),
          selected: index === active,
          data: { kind: "hls-audio", index: String(index) }
        });
      });
      if (!options.length) {
        options.push({ key: "audio-default", label: "Default audio", detail: "Single audio program", selected: true, disabled: true });
      }
      return options;
    }
    const nativeTracks = this.nativeHls ? this.readNativeAudioTracks() : this.readNativeAudioTracks();
    if (nativeTracks.length) {
      const active = Math.max(0, nativeTracks.findIndex((track) => track.enabled));
      this.selectedAudioIndex = active;
      nativeTracks.forEach((track, index) => {
        options.push({
          key: `native-audio-${index}`,
          label: track.label,
          detail: track.detail,
          selected: index === active,
          data: { kind: "native-audio", index: String(index) }
        });
      });
      return options;
    }
    options.push({ key: "audio-original", label: "Original audio", detail: "Default stereo mix", selected: true, disabled: true });
    return options;
  }

  buildSubtitleOptions() {
    const options = [
      { key: "off", label: "Off", detail: "", selected: this.selectedSubtitleKey === "off" && !this.selectedSidecarId, data: { kind: "subs-off" } }
    ];
    if (this.hls && !this.nativeHls) {
      const tracks = this.hlsSubtitleTracks;
      tracks.forEach((track, index) => {
        const key = `hls-${index}`;
        options.push({
          key,
          label: prettyTrackName(track, index, "subtitle"),
          detail: [trackDetail(track, "subtitle"), track.lang ? String(track.lang).toUpperCase() : ""].filter(Boolean).join(" • "),
          selected: !this.selectedSidecarId && this.selectedSubtitleKey === key,
          data: { kind: "hls-subs", index: String(index) }
        });
      });
    } else if (this.nativeHls || !this.isHls) {
      this.readNativeTextTracks().forEach(({ track, index }) => {
        const key = `native-${index}`;
        options.push({
          key,
          label: prettyTrackName(track, index, "subtitle"),
          detail: "",
          selected: !this.selectedSidecarId && this.selectedSubtitleKey === key,
          data: { kind: "native-subs", index: String(index) }
        });
      });
    }
    this.sidecarSubtitles.forEach((subtitle) => {
      options.push({
        key: `sidecar-${subtitle.id}`,
        label: subtitle.label,
        detail: subtitle.detail || "External subtitle",
        selected: this.selectedSidecarId === subtitle.id,
        data: { kind: "sidecar-subs", id: subtitle.id }
      });
    });
    return options;
  }

  buildQualityOptions() {
    const options = [
      { key: "auto", label: "Auto", detail: "Adaptive bitrate", selected: this.qualityIndex === -1, data: { kind: "quality", index: "-1" } }
    ];
    const levels = this.levels || [];
    const seenHeights = new Set();
    levels
      .map((level, index) => ({ level, index }))
      .sort((a, b) => Number(b.level?.height || 0) - Number(a.level?.height || 0))
      .forEach(({ level, index }) => {
        const height = Number(level?.height || 0);
        const key = `${height}-${index}`;
        const label = height ? `${height}p` : `${Math.round(Number(level?.bitrate || 0) / 1000)} kbps`;
        if (seenHeights.has(label)) return;
        seenHeights.add(label);
        options.push({
          key,
          label,
          detail: height && level?.bitrate ? `${(Number(level.bitrate) / 1_000_000).toFixed(1)} Mbps` : "",
          selected: this.qualityIndex === index,
          data: { kind: "quality", index: String(index) }
        });
      });
    return options;
  }

  renderMenuItems(container, items) {
    if (!container) return;
    container.innerHTML = items
      .map((item) => {
        const attrs = [
          `type="button"`,
          `class="gp-menu-item${item.selected ? " is-selected" : ""}${item.disabled ? " is-disabled" : ""}"`,
          `role="menuitemradio"`,
          `aria-checked="${item.selected ? "true" : "false"}"`,
          item.disabled ? `disabled` : "",
          `data-gp-menu-item`
        ].join(" ");
        const dataAttrs = Object.entries(item.data || {})
          .map(([key, value]) => `data-gp-${key}="${escapeHtml(value)}"`)
          .join(" ");
        return `<button ${attrs} ${dataAttrs}>
          <span class="gp-menu-copy"><span class="gp-menu-label">${escapeHtml(item.label)}</span>${item.detail ? `<span class="gp-menu-detail">${escapeHtml(item.detail)}</span>` : ""}</span>
          ${item.selected ? `<span class="gp-menu-check">${icon("check")}</span>` : ""}
        </button>`;
      })
      .join("");
  }

  refreshMenu() {
    if (!this.isOpen || !this.layer) return;
    const audioItems = this.buildAudioOptions();
    const subtitleItems = this.buildSubtitleOptions();
    const qualityItems = this.buildQualityOptions();
    this.currentMenuItems = { audio: audioItems, subs: subtitleItems, quality: qualityItems };
    this.renderMenuItems(this.layer.querySelector('[data-gp-menu="audio"]'), audioItems);
    this.renderMenuItems(this.layer.querySelector('[data-gp-menu="subs"]'), subtitleItems);
    this.renderMenuItems(this.layer.querySelector('[data-gp-menu="quality"]'), qualityItems);

    const selectedAudio = audioItems.find((item) => item.selected);
    if (this.audioCurrentEl) this.audioCurrentEl.textContent = selectedAudio ? selectedAudio.label : "Default";
    const selectedSubs = subtitleItems.find((item) => item.selected);
    if (this.subsCurrentEl) this.subsCurrentEl.textContent = selectedSubs ? selectedSubs.label : "Off";
    if (this.qualityWrapEl) {
      this.qualityWrapEl.hidden = !(this.levels && this.levels.length > 1);
    }
    this.updateQualityLabel();
    if (this.openMenuName) this.toggleMenu(this.openMenuName, true);
  }

  updateQualityLabel() {
    if (!this.qualityCurrentEl) return;
    if (!this.hls || this.nativeHls) {
      this.qualityCurrentEl.textContent = "Auto";
      return;
    }
    if (this.qualityIndex >= 0) {
      const level = this.levels[this.qualityIndex];
      this.qualityCurrentEl.textContent = level?.height ? `${level.height}p` : `Level ${this.qualityIndex + 1}`;
      return;
    }
    const activeLevel = Number(this.hls.currentLevel);
    const height = activeLevel >= 0 ? this.levels[activeLevel]?.height : 0;
    this.qualityCurrentEl.textContent = height ? `Auto • ${height}p` : "Auto";
  }

  toggleMenu(name, forceOpen = false) {
    if (!name) return;
    const shouldOpen = forceOpen || this.openMenuName !== name;
    this.closeMenus();
    if (!shouldOpen) return;
    const menu = this.layer.querySelector(`[data-gp-menu="${name}"]`);
    const toggle = this.layer.querySelector(`[data-gp-menu-toggle="${name}"]`);
    if (!menu) return;
    menu.hidden = false;
    toggle?.setAttribute("aria-expanded", "true");
    toggle?.closest(".gp-menu-wrap")?.classList.add("is-open");
    this.openMenuName = name;
  }

  closeMenus() {
    if (!this.layer) return;
    this.layer.querySelectorAll(".gp-menu").forEach((menu) => {
      menu.hidden = true;
    });
    this.layer.querySelectorAll(".gp-menu-wrap").forEach((wrap) => wrap.classList.remove("is-open"));
    this.layer.querySelectorAll("[data-gp-menu-toggle]").forEach((toggle) => {
      toggle.setAttribute("aria-expanded", "false");
    });
    this.openMenuName = null;
  }

  handleMenuItem(item) {
    if (item.disabled) return;
    const dataset = item.dataset;
    if (dataset.gpKind === "hls-audio") {
      const index = Number(dataset.gpIndex);
      if (this.hls && Number.isInteger(index)) {
        try {
          this.hls.audioTrack = index;
          this.hls.startLoad?.();
        } catch (_) {}
      }
      this.selectedAudioIndex = index;
      this.showToast(`Audio: ${this.currentMenuItems?.audio?.[index]?.label || `Track ${index + 1}`}`);
    } else if (dataset.gpKind === "native-audio") {
      const index = Number(dataset.gpIndex);
      const list = this.video?.audioTracks || this.video?.webkitAudioTracks || null;
      if (list && list[index]) {
        try {
          for (let i = 0; i < list.length; i += 1) list[i].enabled = i === index;
        } catch (_) {}
      }
      this.selectedAudioIndex = index;
    } else if (dataset.gpKind === "subs-off") {
      this.applySubtitleOff();
    } else if (dataset.gpKind === "hls-subs") {
      this.applyHlsSubtitle(Number(dataset.gpIndex));
    } else if (dataset.gpKind === "native-subs") {
      this.applyNativeSubtitle(Number(dataset.gpIndex));
    } else if (dataset.gpKind === "sidecar-subs") {
      this.applySidecarSubtitle(dataset.gpId);
    } else if (dataset.gpKind === "quality") {
      const index = Number(dataset.gpIndex);
      this.qualityIndex = Number.isInteger(index) && index >= 0 ? index : -1;
      if (this.hls) {
        try {
          this.hls.currentLevel = this.qualityIndex;
        } catch (_) {}
      }
    }
    this.refreshMenu();
    this.closeMenus();
  }

  clearSidecarTrackNodes() {
    this.sidecarTrackNodes.forEach((node) => {
      try {
        if (node.parentNode) node.parentNode.removeChild(node);
      } catch (_) {}
    });
    this.sidecarTrackNodes = [];
  }

  setNativeSubtitleModes(activeIndex = -1) {
    const tracks = this.video?.textTracks;
    if (!tracks) return;
    for (let index = 0; index < tracks.length; index += 1) {
      const track = tracks[index];
      if (!["subtitles", "captions"].includes(String(track.kind || "").toLowerCase())) continue;
      try {
        track.mode = index === activeIndex ? "showing" : "disabled";
      } catch (_) {}
    }
  }

  applySubtitleOff() {
    this.selectedSidecarId = null;
    this.selectedSubtitleKey = "off";
    this.clearSidecarTrackNodes();
    if (this.hls && !this.nativeHls) {
      try {
        this.hls.subtitleDisplay = false;
        this.hls.subtitleTrack = -1;
      } catch (_) {}
    }
    this.setNativeSubtitleModes(-1);
  }

  applyHlsSubtitle(index) {
    if (!this.hls || this.nativeHls) return;
    this.clearSidecarTrackNodes();
    this.selectedSidecarId = null;
    this.selectedSubtitleKey = `hls-${index}`;
    this.setNativeSubtitleModes(-1);
    try {
      this.hls.subtitleTrack = Number.isInteger(index) && index >= 0 ? index : -1;
      this.hls.subtitleDisplay = true;
    } catch (_) {}
    const label = this.hlsSubtitleTracks[index] ? prettyTrackName(this.hlsSubtitleTracks[index], index, "subtitle") : "";
    if (label) this.showToast(`Subtitles: ${label}`);
  }

  applyNativeSubtitle(index) {
    this.selectedSidecarId = null;
    this.selectedSubtitleKey = `native-${index}`;
    this.clearSidecarTrackNodes();
    if (this.hls && !this.nativeHls) {
      try {
        this.hls.subtitleDisplay = false;
        this.hls.subtitleTrack = -1;
      } catch (_) {}
    }
    this.setNativeSubtitleModes(index);
    this.refreshMenu();
  }

  applySidecarSubtitle(id) {
    const subtitle = this.sidecarSubtitles.find((entry) => entry.id === id);
    if (!subtitle) return;
    if (this.selectedSidecarId === id && this.sidecarTrackNodes.length > 0) return;
    this.clearSidecarTrackNodes();
    this.selectedSidecarId = id;
    this.selectedSubtitleKey = "off";
    if (this.hls && !this.nativeHls) {
      try {
        this.hls.subtitleDisplay = false;
        this.hls.subtitleTrack = -1;
      } catch (_) {}
    }
    this.setNativeSubtitleModes(-1);
    // Native <track> elements override the native text tracks; HLS's own
    // subtitle track is switched off first so both never draw at once.
    try {
      const trackEl = document.createElement("track");
      trackEl.kind = "subtitles";
      trackEl.label = subtitle.label;
      trackEl.srclang = String(subtitle.lang || "en").slice(0, 5);
      trackEl.src = subtitle.url;
      trackEl.default = true;
      trackEl.setAttribute("data-gp-sidecar", "true");
      trackEl.addEventListener("load", () => {
        try {
          if (trackEl.track) trackEl.track.mode = "showing";
        } catch (_) {}
      });
      trackEl.addEventListener("error", () => {
        if (this.selectedSidecarId === id) {
          this.showToast("Subtitle could not be loaded");
        }
      });
      this.video.appendChild(trackEl);
      this.sidecarTrackNodes.push(trackEl);
      // Hide native tracks other than the one we just mounted.
      requestAnimationFrame(() => {
        const list = this.video?.textTracks;
        if (!list) return;
        for (let index = 0; index < list.length; index += 1) {
          const track = list[index];
          if (!["subtitles", "captions"].includes(String(track.kind || "").toLowerCase())) continue;
          try {
            track.mode = track.label === subtitle.label ? "showing" : "disabled";
          } catch (_) {}
        }
      });
      this.showToast(`Subtitles: ${subtitle.label}`);
    } catch (_) {}
  }

  tryPlay() {
    if (!this.isOpen || !this.video) return;
    if (this.errorEl && !this.errorEl.hidden) return;
    if (this.initialPlayAttempted && !this.video.paused) return;
    this.initialPlayAttempted = true;
    const playPromise = this.video.play();
    if (playPromise?.catch) {
      playPromise
        .then(() => {
          this.bigPlayEl.classList.remove("is-visible");
          this.setLoading(false);
        })
        .catch(() => {
          // Autoplay might be blocked (or the media isn't ready yet). Keep the
          // big play button visible so one tap starts playback with sound.
          this.setLoading(false);
          this.bigPlayEl.classList.add("is-visible");
          this.syncPlayUi();
        });
    }
  }

  togglePlay() {
    if (!this.video) return;
    this.hideBigPlay();
    if (this.video.paused || this.video.ended) {
      if (this.video.ended) this.video.currentTime = 0;
      const promise = this.video.play();
      promise?.catch?.(() => {
        this.showBigPlay();
      });
    } else {
      this.video.pause();
    }
  }

  seekBy(seconds) {
    if (!this.video) return;
    const duration = Number(this.video.duration || 0);
    if (!Number.isFinite(duration) || duration <= 0) return;
    this.video.currentTime = Math.max(0, Math.min(duration, this.video.currentTime + seconds));
  }

  toggleMute() {
    if (!this.video) return;
    this.video.muted = !this.video.muted;
    this.syncVolumeUi();
  }

  toggleFullscreen() {
    const stage = this.stage;
    if (!stage) return;
    const fullscreenEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fullscreenEl) {
      (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
      return;
    }
    if (stage.requestFullscreen) {
      stage.requestFullscreen().catch(() => {
        const video = this.video;
        if (video?.webkitEnterFullscreen) video.webkitEnterFullscreen();
      });
    } else if (stage.webkitRequestFullscreen) {
      stage.webkitRequestFullscreen();
    } else if (this.video?.webkitEnterFullscreen) {
      this.video.webkitEnterFullscreen();
    }
  }

  syncPlayUi() {
    if (!this.layer) return;
    const paused = !this.video || this.video.paused;
    this.layer.querySelectorAll(".gp-play-icon").forEach((svg) => {
      svg.innerHTML = paused ? ICONS.play : ICONS.pause;
    });
    this.layer.querySelectorAll('[data-gp-action="toggle-play"]').forEach((btn) => {
      btn.setAttribute("aria-label", paused ? "Play" : "Pause");
    });
    if (this.bigPlayEl) {
      if (!paused) this.bigPlayEl.classList.remove("is-visible");
    }
  }

  syncTimeUi() {
    if (!this.video) return;
    const current = Number(this.video.currentTime || 0);
    const duration = Number(this.video.duration || 0);
    this.currentEl.textContent = formatTime(current);
    if (Number.isFinite(duration) && duration > 0) {
      this.durationEl.textContent = formatTime(duration);
      if (!this.seekDragging) {
        this.seekEl.value = String(Math.round((current / duration) * 1000));
      }
    }
  }

  syncVolumeUi() {
    if (!this.video || !this.layer) return;
    const muted = Boolean(this.video.muted) || Number(this.video.volume) === 0;
    if (this.volumeEl) this.volumeEl.value = String(muted ? 0 : this.video.volume);
    const svg = this.layer.querySelector(".gp-volume-icon");
    if (svg) svg.innerHTML = muted ? ICONS.mute : ICONS.volume;
  }

  syncFullscreenUi() {
    if (!this.layer) return;
    const isFullscreen = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    this.layer.classList.toggle("is-fullscreen", isFullscreen);
    const svg = this.layer.querySelector(".gp-fullscreen-icon");
    if (svg) svg.innerHTML = isFullscreen ? ICONS.exitFullscreen : ICONS.fullscreen;
  }

  showBigPlay() {
    if (this.bigPlayEl) this.bigPlayEl.classList.add("is-visible");
  }

  hideBigPlay() {
    if (this.bigPlayEl) this.bigPlayEl.classList.remove("is-visible");
  }

  setLoading(show, text = "") {
    if (!this.loadingEl) return;
    this.loadingEl.hidden = !show;
    const label = this.loadingEl.querySelector(".gp-loading-text");
    if (label && text) label.textContent = text;
  }

  showError(message) {
    if (!this.errorEl) return;
    this.setLoading(false);
    this.errorEl.hidden = false;
    this.errorDetailEl.textContent = message || "Something went wrong while loading this stream.";
    this.hideBigPlay();
  }

  hideError() {
    if (this.errorEl) this.errorEl.hidden = true;
  }

  describeMediaError() {
    const code = this.video?.error?.code;
    if (code === 1) return "Playback was interrupted.";
    if (code === 2) return "A network error interrupted the video download.";
    if (code === 3) return "The video could not be decoded by this browser.";
    if (code === 4) return "This video format or source is not supported by this browser.";
    return "The video could not be played.";
  }

  showToast(message) {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.classList.add("is-visible");
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastEl?.classList.remove("is-visible");
    }, 2200);
  }

  handleAction(action) {
    if (action === "close") {
      this.close();
    } else if (action === "toggle-play") {
      this.togglePlay();
    } else if (action === "toggle-mute") {
      this.toggleMute();
    } else if (action === "fullscreen") {
      this.toggleFullscreen();
    } else if (action === "retry") {
      this.initialPlayAttempted = false;
      this.hideError();
      this.startPlayback();
    }
  }

  close({ silent = false } = {}) {
    if (!this.isOpen && !this.layer?.firstChild) return;
    this.isOpen = false;
    this.closeMenus();
    try {
      if (this.video) {
        this.video.pause();
        this.video.removeAttribute("src");
        try {
          this.video.load();
        } catch (_) {}
      }
    } catch (_) {}
    if (this.hls) {
      try {
        this.hls.destroy();
      } catch (_) {}
      this.hls = null;
    }
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      try {
        (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
      } catch (_) {}
    }
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.unbindEvents();
    this.sidecarTrackNodes = [];
    this.layer.innerHTML = "";
    this.video = null;
    this.stage = null;
    this.root = null;
    document.documentElement.classList.remove("gp-open");
    document.body.classList.remove("gp-open");
    if (!silent) this.onClose();
  }

  destroy() {
    this.close({ silent: true });
  }
}
