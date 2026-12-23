import {
  availabilityInputFromItem,
  availabilityPresentation,
  checkOttAvailability,
  officialWatchLinks
} from "../../../core/availability/ottAvailabilityClient.js";
import { loadGuestDetail } from "./guestHomeData.js";

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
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
    external: '<path d="M14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7zM19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7z"/>'
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths[name] || ""}</svg>`;
}

// The guest sheet displays metadata and official watch links.
export class GuestDetailOverlay {
  constructor({ onClosed } = {}) {
    this.onClosed = typeof onClosed === "function" ? onClosed : null;
    this.root = null;
    this.item = null;
    this.meta = null;
    this.availability = null;
    this.availabilityState = "loading";
    this.abortController = null;
    this.returnFocus = null;
    this.boundKeyDown = (event) => {
      if (!this.root) return;
      if (event.key === "Escape") {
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
                <div class="gd-links" data-gd-links></div>
              </div>
              <div class="gd-notice" data-gd-notice></div>
            </div>
          </div>
        </div>
        <div class="gd-content">
          <p class="gd-overview" data-gd-overview></p>
          <div class="gd-facts" data-gd-facts></div>
          <p class="gd-source-note">Streaming availability is checked via JustWatch.</p>
        </div>
      </section>
    `;
    document.body.appendChild(root);
    this.root = root;
    root.addEventListener("click", (event) => {
      if (event.target.closest?.("[data-gd-close]")) {
        event.preventDefault();
        this.close();
      }
    });
    return root;
  }

  open(item = {}) {
    if (!item || !item.id) return;
    this.returnFocus = document.activeElement;
    this.item = item;
    this.meta = { ...item };
    this.availability = null;
    this.availabilityState = "loading";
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
  }

  close() {
    if (!this.root || this.root.hidden) return;
    this.abortController?.abort();
    this.abortController = null;
    this.root.hidden = true;
    document.documentElement.classList.remove("gd-open");
    document.body.classList.remove("gd-open");
    document.removeEventListener("keydown", this.boundKeyDown, true);
    this.item = null;
    this.meta = null;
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
    this.renderAll();
  }

  availabilityBadge() {
    if (this.availabilityState === "loading") {
      return `<span class="gd-badge is-loading">Checking OTT release…</span>`;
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
    q("[data-gd-kicker]").textContent = meta.type === "series" ? "Series" : "Movie";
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
    const noticeEl = q("[data-gd-notice]");
    const linksEl = q("[data-gd-links]");

    linksEl.innerHTML = links
      .slice(0, 3)
      .map(
        (link) =>
          `<a class="gd-link-btn" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">${renderIcon("external")}<span>Watch on ${escapeHtml(link.label)}</span></a>`
      )
      .join("");

    const presentation = availabilityPresentation(this.availability);
    noticeEl.innerHTML = this.availabilityState === "loading" ? "" :
      `<div class="gd-notice-card is-${presentation.tone === "available" ? "ok" : presentation.tone === "blocked" ? "blocked" : "neutral"}"><strong>${escapeHtml(presentation.label)}</strong><span>${escapeHtml(presentation.note)}</span></div>`;
  }
}
