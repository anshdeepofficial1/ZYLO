import {
  availabilityInputFromItem,
  availabilityPresentation,
  checkOttAvailability,
  officialWatchLinks
} from "../../../core/availability/ottAvailabilityClient.js";
import { resolveInternetArchiveStreams } from "../../../data/repository/internetArchiveStreams.js";
import { GuestPlayer } from "./guestPlayer.js";
import { loadGuestDetail } from "./guestHomeData.js";

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function isArchiveItem(item = {}) {
  return item?.source === "internet-archive" || String(item?.id || "").startsWith("ia:");
}

function yearOf(entity = {}) {
  return (
    String(entity.releaseInfo || entity.year || entity.released || "").match(/\b(19|20)\d{2}\b/)?.[0] ||
    ""
  );
}

function metaTokens(entity = {}) {
  const tokens = [];
  const year = yearOf(entity);
  if (year) tokens.push(year);
  if (entity.runtime) tokens.push(String(entity.runtime));
  if (Array.isArray(entity.genres)) {
    entity.genres.slice(0, 3).forEach((genre) => genre && tokens.push(String(genre)));
  }
  if (Number.isFinite(Number(entity.rating)) && Number(entity.rating) > 0) {
    tokens.push(`★ ${Number(entity.rating).toFixed(1)}`);
  }
  if (entity.type === "series") tokens.push("Series");
  return tokens.filter(Boolean);
}

function renderIcon(name) {
  const paths = {
    close: '<path d="M18.3 5.71 12 12l6.3 6.29-1.42 1.42L10.59 13.4 4.3 19.7 2.88 18.3 9.17 12 2.88 5.7 4.3 4.29l6.29 6.3 6.3-6.3z"/>',
    play: '<path d="M8 5v14l11-7z"/>',
    external: '<path d="M14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7zM19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7z"/>',
    archive: '<path d="M4 4h16v4H4V4zm1 6h14v10H5V10zm4 2v2h6v-2H9z"/>'
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths[name] || ""}</svg>`;
}

// Guest title sheet. Renders instantly from the catalogue item, then enriches
// from Cinemeta / Internet Archive, checks OTT availability, and only offers
// Play when a legal direct stream is actually ready.
export class GuestDetailOverlay {
  constructor({ onClosed } = {}) {
    this.onClosed = typeof onClosed === "function" ? onClosed : null;
    this.root = null;
    this.item = null;
    this.meta = null;
    this.availability = null;
    this.stream = null;
    this.streamState = "idle";
    this.availabilityState = "loading";
    this.playerHost = null;
    this.player = null;
    this.abortController = null;
    this.returnFocus = null;
    this.boundKeyDown = (event) => {
      if (!this.root) return;
      if (event.key === "Escape") {
        if (this.player?.isOpen) return;
        event.preventDefault();
        this.close();
      }
    };
  }

  ensureRoot() {
    if (this.root) return this.root;
    const root = document.createElement("div");
    root.className = "gd-root";
    root.setAttribute("data-guest-detail", "");
    root.hidden = true;
    root.innerHTML = `
      <div class="gd-backdrop" data-gd-close></div>
      <section class="gd-sheet" role="dialog" aria-modal="true" aria-labelledby="gdTitle" tabindex="-1">
        <button class="gd-close" type="button" data-gd-close aria-label="Close details">${renderIcon("close")}</button>
        <div class="gd-hero">
          <div class="gd-hero-backdrop" data-gd-backdrop></div>
          <div class="gd-hero-shade"></div>
          <div class="gd-hero-body">
            <div class="gd-poster-wrap"><img class="gd-poster" data-gd-poster alt="" decoding="async" /></div>
            <div class="gd-hero-copy">
              <div class="gd-kicker" data-gd-kicker>Movie</div>
              <h2 class="gd-title" id="gdTitle" data-gd-title></h2>
              <div class="gd-meta" data-gd-meta></div>
              <div class="gd-badges" data-gd-badges></div>
              <div class="gd-actions" data-gd-actions>
                <button class="gd-play-btn" type="button" data-gd-play disabled>
                  ${renderIcon("play")}<span data-gd-play-label>Checking availability…</span>
                </button>
                <div class="gd-links" data-gd-links></div>
              </div>
              <div class="gd-notice" data-gd-notice></div>
            </div>
          </div>
        </div>
        <div class="gd-content">
          <p class="gd-overview" data-gd-overview></p>
          <div class="gd-facts" data-gd-facts></div>
          <div class="gd-source-note" data-gd-source-note></div>
        </div>
      </section>
    `;
    document.body.appendChild(root);
    this.root = root;
    root.addEventListener("click", (event) => {
      if (event.target.closest?.("[data-gd-close]")) {
        event.preventDefault();
        this.close();
        return;
      }
      if (event.target.closest?.("[data-gd-play]")) {
        event.preventDefault();
        this.startPlayback();
      }
    });
    return root;
  }

  ensurePlayerHost() {
    if (this.playerHost) return this.playerHost;
    const host = document.createElement("div");
    host.className = "gp-layer-host";
    host.setAttribute("data-guest-player", "");
    document.body.appendChild(host);
    this.playerHost = host;
    this.player = new GuestPlayer(host, {
      onClose: () => {
        host.hidden = true;
      }
    });
    return host;
  }

  open(item = {}, options = {}) {
    if (!item || !item.id) return;
    this.returnFocus = document.activeElement;
    this.item = item;
    this.meta = { ...item };
    this.availability = null;
    this.availabilityState = "loading";
    this.stream = null;
    this.streamState = "idle";
    this.autoPlay = Boolean(options?.autoPlay);
    this.abortController?.abort();
    const controller = new AbortController();
    this.abortController = controller;

    const root = this.ensureRoot();
    root.hidden = false;
    document.documentElement.classList.add("gd-open");
    document.body.classList.add("gd-open");
    this.renderAll();
    root.querySelector(".gd-sheet")?.focus?.({ preventScroll: true });
    document.addEventListener("keydown", this.boundKeyDown, true);

    void this.loadDetail(controller.signal);
    void this.loadAvailability(controller.signal);
    this.maybeResolveStream();
  }

  close() {
    if (!this.root || this.root.hidden) return;
    if (this.player?.isOpen) {
      this.player.close();
      return;
    }
    this.abortController?.abort();
    this.abortController = null;
    this.root.hidden = true;
    document.documentElement.classList.remove("gd-open");
    document.body.classList.remove("gd-open");
    document.removeEventListener("keydown", this.boundKeyDown, true);
    this.item = null;
    this.meta = null;
    this.stream = null;
    try {
      if (this.returnFocus && typeof this.returnFocus.focus === "function") {
        this.returnFocus.focus({ preventScroll: true });
      }
    } catch (_) {}
    this.returnFocus = null;
    this.onClosed?.();
  }

  destroy() {
    this.abortController?.abort();
    document.removeEventListener("keydown", this.boundKeyDown, true);
    this.player?.destroy?.();
    this.playerHost?.remove?.();
    this.playerHost = null;
    this.player = null;
    this.root?.remove?.();
    this.root = null;
    document.documentElement.classList.remove("gd-open");
    document.body.classList.remove("gd-open");
  }

  isOpen() {
    return Boolean(this.root && !this.root.hidden);
  }

  async loadDetail(signal) {
    const item = this.item;
    try {
      const detail = await loadGuestDetail(item, { signal });
      if (signal.aborted || this.item !== item || !detail) return;
      this.meta = { ...this.meta, ...detail };
      this.renderAll();
      // A title matched to the Internet Archive can start preparing its
      // public-domain stream as soon as it is known to be playable.
      this.maybeResolveStream();
    } catch (_) {}
  }

  async loadAvailability(signal) {
    const item = this.item;
    const input = availabilityInputFromItem(this.meta || item);
    try {
      const result = await checkOttAvailability(input, { signal });
      if (signal.aborted || this.item !== item) return;
      this.availability = result;
      this.availabilityState = "ready";
    } catch (_) {
      if (signal.aborted || this.item !== item) return;
      this.availabilityState = "error";
    }
    if (this.availability?.canPlay === false) this.autoPlay = false;
    this.maybeResolveStream();
    this.maybeAutoPlay();
    this.renderAll();
  }

  canPlay() {
    if (!this.item) return false;
    if (isArchiveItem(this.item)) return true;
    if (this.availabilityState === "loading") return false;
    return this.availability?.canPlay !== false;
  }

  maybeResolveStream() {
    if (this.streamState !== "idle") return;
    if (this.availabilityState === "loading" && !isArchiveItem(this.item)) return;
    if (!this.canPlay()) {
      this.streamState = "blocked";
      this.renderAll();
      return;
    }
    this.resolveStream();
  }

  async resolveStream() {
    if (this.streamState === "loading") return;
    const item = this.item;
    this.streamState = "loading";
    this.renderAll();
    const meta = this.meta || item;
    try {
      const streams = await resolveInternetArchiveStreams({
        title: meta.name || item.name || "",
        year: yearOf(meta) || yearOf(item),
        archiveItem: meta.archiveItem || item.archiveItem || null,
        signal: this.abortController?.signal,
        timeoutMs: 8500
      });
      if (this.item !== item || this.abortController?.signal?.aborted) return;
      const stream = Array.isArray(streams) ? streams.find((entry) => entry?.url) : null;
      this.stream = stream || null;
      this.streamState = stream ? "ready" : "unavailable";
    } catch (_) {
      if (this.item !== item) return;
      this.stream = null;
      this.streamState = "unavailable";
    }
    this.renderAll();
    if (this.stream?.url) this.maybeAutoPlay();
  }

  maybeAutoPlay() {
    if (!this.autoPlay || !this.stream?.url) return;
    if (this.availabilityState === "loading" && !isArchiveItem(this.item)) return;
    if (!this.canPlay()) {
      this.autoPlay = false;
      return;
    }
    this.autoPlay = false;
    this.openStream(this.stream);
  }

  startPlayback() {
    if (!this.canPlay()) return;
    if (this.stream?.url) {
      this.openStream(this.stream);
      return;
    }
    if (this.streamState !== "loading") {
      this.resolveStream();
    }
  }

  openStream(stream) {
    if (!stream?.url) return;
    this.autoPlay = false;
    const meta = this.meta || this.item || {};
    const host = this.ensurePlayerHost();
    host.hidden = false;
    const opened = this.player.open({
      url: stream.url,
      type: /\.m3u8(?:$|[?#])/i.test(stream.url) ? "hls" : "auto",
      title: meta.name || this.item?.name || "Now Playing",
      subtitle: [yearOf(meta), stream.quality].filter(Boolean).join(" • "),
      poster: meta.poster || this.item?.poster || "",
      subtitles: Array.isArray(stream.subtitles) ? stream.subtitles : [],
      sourceLabel: stream.addonName || "Internet Archive"
    });
    if (!opened) {
      host.hidden = true;
    }
  }

  availabilityBadge() {
    if (this.availabilityState === "loading") {
      return `<span class="gd-badge is-loading">Checking OTT release…</span>`;
    }
    if (isArchiveItem(this.item)) {
      return `<span class="gd-badge is-ok">Public Domain • Free & Legal</span>`;
    }
    if (!this.availability) {
      return `<span class="gd-badge">Release status unavailable</span>`;
    }
    const presentation = availabilityPresentation(this.availability);
    const cls =
      presentation.tone === "available"
        ? "is-ok"
        : presentation.tone === "blocked"
          ? "is-blocked"
          : "is-neutral";
    return `<span class="gd-badge ${cls}">${escapeHtml(presentation.badge)}</span>`;
  }

  renderAll() {
    if (!this.root || !this.item) return;
    const item = this.item;
    const meta = this.meta || item;
    const q = (selector) => this.root.querySelector(selector);
    const title = meta.name || item.name || "Untitled";
    const backdrop = meta.background || meta.backdrop || item.background || item.backdrop || item.poster || "";
    const poster = meta.poster || item.poster || backdrop;

    q("[data-gd-backdrop]").style.backgroundImage = backdrop ? `url("${String(backdrop).replaceAll('"', "%22")}")` : "";
    const posterEl = q("[data-gd-poster]");
    if (poster) {
      posterEl.src = poster;
      posterEl.alt = title;
      posterEl.hidden = false;
    } else {
      posterEl.hidden = true;
    }
    q("[data-gd-kicker]").textContent = isArchiveItem(item)
      ? "Internet Archive • Public Domain"
      : meta.type === "series"
        ? "Series"
        : "Movie";
    q("[data-gd-title]").textContent = title;

    const tokens = metaTokens(meta);
    q("[data-gd-meta]").innerHTML = tokens.map((token) => `<span>${escapeHtml(token)}</span>`).join("");
    q("[data-gd-badges]").innerHTML = this.availabilityBadge();
    q("[data-gd-overview]").textContent =
      meta.description || item.description || "No overview is available for this title yet.";

    const facts = [];
    if (meta.director?.length) facts.push(["Director", meta.director.join(", ")]);
    else if (typeof meta.director === "string" && meta.director) facts.push(["Director", meta.director]);
    if (meta.cast?.length) facts.push(["Cast", meta.cast.slice(0, 5).join(", ")]);
    if (meta.country) facts.push(["Country", meta.country]);
    if (meta.runtime) facts.push(["Runtime", meta.runtime]);
    q("[data-gd-facts]").innerHTML = facts
      .map(
        ([label, value]) =>
          `<div class="gd-fact"><span class="gd-fact-label">${escapeHtml(label)}</span><span class="gd-fact-value">${escapeHtml(value)}</span></div>`
      )
      .join("");

    const links = officialWatchLinks(this.availability);
    const playButton = q("[data-gd-play]");
    const playLabel = q("[data-gd-play-label]");
    const noticeEl = q("[data-gd-notice]");
    const linksEl = q("[data-gd-links]");
    const sourceNote = q("[data-gd-source-note]");

    linksEl.innerHTML = links
      .slice(0, 3)
      .map(
        (link) =>
          `<a class="gd-link-btn" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">${renderIcon("external")}<span>${escapeHtml(link.label)}</span></a>`
      )
      .join("");

    const blocked = !this.canPlay();
    const ready = !blocked && this.streamState === "ready" && Boolean(this.stream?.url);
    playButton.hidden = !ready;
    playButton.disabled = !ready;
    playButton.classList.toggle("is-ready", ready);
    if (ready) {
      playLabel.textContent = isArchiveItem(item) ? "Play Free" : "Play";
      playButton.setAttribute(
        "aria-label",
        `Play ${title} from Internet Archive${this.stream.quality ? ` (${this.stream.quality})` : ""}`
      );
    }

    let notice = "";
    if (blocked && this.availability) {
      const presentation = availabilityPresentation(this.availability);
      notice = `<div class="gd-notice-card is-blocked"><strong>${escapeHtml(presentation.label)}</strong><span>${escapeHtml(presentation.note)}</span></div>`;
    } else if (!blocked && this.streamState === "unavailable") {
      notice = `<div class="gd-notice-card"><strong>No free legal stream found</strong><span>${
        links.length
          ? "This title is not in the public-domain library. Watch it on its official OTT platform:"
          : "This title is not in the public-domain library and no OTT platform was found for your region."
      }</span></div>`;
    } else if (!blocked && this.streamState === "ready" && this.stream) {
      notice = `<div class="gd-notice-card is-ready"><strong>${escapeHtml(this.stream.title || "Direct stream ready")}</strong><span>${escapeHtml(
        this.stream.description || "Plays instantly in your browser."
      )}</span></div>`;
    } else if (blocked === false && this.availability?.status === "digital" && links.length) {
      notice = `<div class="gd-notice-card is-ok"><strong>${escapeHtml(
        availabilityPresentation(this.availability).label
      )}</strong><span>${escapeHtml(availabilityPresentation(this.availability).note)}</span></div>`;
    }
    noticeEl.innerHTML = notice;

    sourceNote.innerHTML = isArchiveItem(item)
      ? `${renderIcon("archive")}<span>Streaming a public-domain film directly from the Internet Archive. Subtitles are converted to WebVTT by ZYLO.</span>`
      : `<span>Release status checked via JustWatch for your region. ZYLO only plays legal direct streams and never offers CAM or theatrical prints.</span>`;
  }
}
