import {
  fetchCinemetaCatalog,
  fetchCinemetaMeta,
  mapCinemetaCatalog,
  searchCinemeta
} from "../../../core/metadata/cinemetaClient.js";
import { readJsonCache, writeJsonCache } from "../../../core/storage/jsonCache.js";
import {
  fetchArchiveMetadata,
  getCuratedArchiveItems,
  isArchiveTitleMatch
} from "../../../data/repository/internetArchiveStreams.js";

export function isPublicHomeEntry(pathname) {
  return ["/", "/home"].includes(String(pathname || "/").replace(/\/+$/, "") || "/");
}

export function guestProfilePresentation() {
  return { guest: true, activeProfileName: "Sign In", activeProfileInitial: "", showProfileSelector: true };
}

const GUEST_HOME_CACHE_KEY = "zylo.guest.home.v2";
const GUEST_HOME_CACHE_FRESH_MS = 30 * 60 * 1000;
const GUEST_HOME_CACHE_STALE_MS = 7 * 24 * 60 * 60 * 1000;

const categories = [
  { key: "popular", title: "Popular Movies", catalogId: "top", limit: 20 },
  { key: "action", title: "Action & Adventure", catalogId: "top", genre: "Action", limit: 20 },
  { key: "comedy", title: "Comedy", catalogId: "top", genre: "Comedy", limit: 20 },
  { key: "horror", title: "Horror", catalogId: "top", genre: "Horror", limit: 20 },
  { key: "animation", title: "Animation & Family", catalogId: "top", genre: "Animation", limit: 20 },
  { key: "scifi", title: "Sci-Fi", catalogId: "top", genre: "Sci-Fi", limit: 20 }
];

function tmdbImage(path, size) {
  return typeof path === "string" && /^\/[a-zA-Z0-9_.-]+$/.test(path)
    ? "https://image.tmdb.org/t/p/" + size + path
    : "";
}

// Kept for the legacy TMDB mapper test and any older callers. New browsing
// uses Cinemeta items, which already carry IMDb ids and artwork URLs.
export function mapPublicMovie(item) {
  if (!/^\d+$/.test(String(item?.id || ""))) return null;
  return {
    id: "tmdb:" + item.id,
    name: item.title || item.original_title || "Untitled",
    type: "movie",
    poster: tmdbImage(item.poster_path, "w500"),
    background: tmdbImage(item.backdrop_path, "w1280"),
    backdrop: tmdbImage(item.backdrop_path, "w1280"),
    landscapePoster: tmdbImage(item.backdrop_path, "w1280"),
    description: item.overview || "",
    releaseInfo: String(item.release_date || "").slice(0, 4),
    released: item.release_date || "",
    rating: typeof item.vote_average === "number" ? item.vote_average : null
  };
}

function buildRow({ addonId = "cinemeta", catalogId, title, items, type = "movie", addonBaseUrl }) {
  return {
    addonId,
    addonBaseUrl:
      addonBaseUrl ||
      (addonId === "internet_archive"
        ? "https://archive.org"
        : "https://v3-cinemeta.strem.io"),
    catalogId,
    catalogName: title,
    type,
    result: { status: "success", data: { items } }
  };
}

export function buildClassicsRow(limit = 14) {
  const items = getCuratedArchiveItems(limit);
  return items.length ? buildRow({
    addonId: "internet_archive",
    catalogId: "free-classics",
    title: "Free Classics • Play Instantly",
    items,
    addonBaseUrl: "https://archive.org"
  }) : null;
}

export function readGuestHomeCache({ allowStale = true } = {}) {
  const cached = readJsonCache(GUEST_HOME_CACHE_KEY, {
    maxAgeMs: allowStale ? GUEST_HOME_CACHE_STALE_MS : GUEST_HOME_CACHE_FRESH_MS,
    allowStale
  });
  if (!cached || !Array.isArray(cached.rows) || !cached.rows.length) return null;
  const validRows = cached.rows.filter(
    (row) => row && Array.isArray(row?.result?.data?.items) && row.result.data.items.length
  );
  if (!validRows.length) return null;
  return {
    rows: validRows,
    savedAt: Number(cached.savedAt || 0),
    stale: Date.now() - Number(cached.savedAt || 0) > GUEST_HOME_CACHE_FRESH_MS
  };
}

export function writeGuestHomeCache(rows = []) {
  const compactRows = (Array.isArray(rows) ? rows : [])
    .filter((row) => row && Array.isArray(row?.result?.data?.items) && row.result.data.items.length)
    .map((row) => ({
      addonId: row.addonId,
      addonBaseUrl: row.addonBaseUrl,
      catalogId: row.catalogId,
      catalogName: row.catalogName,
      type: row.type,
      result: { status: "success", data: { items: row.result.data.items } }
    }));
  if (!compactRows.length) return;
  writeJsonCache(
    GUEST_HOME_CACHE_KEY,
    { savedAt: Date.now(), rows: compactRows },
    { maxBytes: 900 * 1024 }
  );
}

function withTimeoutSignal(signal, timeoutMs) {
  const controller = new AbortController();
  let timer = null;
  const abort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", abort, { once: true });
  }
  timer = setTimeout(() => controller.abort(), timeoutMs);
  return {
    signal: controller.signal,
    cleanup() {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", abort);
    }
  };
}

async function loadSearchRow(query, { signal, onRow } = {}) {
  const [cinemetaOutcome, classics] = await Promise.all([
    searchCinemeta({ query, limit: 48, signal, timeoutMs: 8000 }).catch(() => []),
    Promise.resolve(getCuratedArchiveItems(50).filter((item) => isArchiveTitleMatch(item.name, query)))
  ]);
  const seen = new Set();
  const items = [];
  for (const item of [...cinemetaOutcome, ...classics]) {
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  const result = buildRow({
    catalogId: "search",
    title: `Results for “${query}”`,
    items
  });
  onRow?.(result);
  return [result];
}

export async function loadGuestHomeRows({ signal, query = "", onRow } = {}) {
  const cleanQuery = String(query || "").trim();
  if (cleanQuery) {
    return loadSearchRow(cleanQuery, { signal, onRow });
  }

  const classicsRow = buildClassicsRow(14);
  if (classicsRow) onRow?.(classicsRow);

  const results = await Promise.allSettled(
    categories.map(async (category) => {
      const items = await fetchCinemetaCatalog({
        type: "movie",
        catalogId: category.catalogId,
        genre: category.genre || "",
        limit: category.limit || 20,
        signal,
        timeoutMs: 7500
      });
      const row = buildRow({
        catalogId: category.key,
        title: category.title,
        items
      });
      if (signal?.aborted) throw new Error("Aborted");
      onRow?.(row);
      return row;
    })
  );
  const completedRows = results
    .filter((result) => result.status === "fulfilled" && result.value?.result?.data?.items?.length)
    .map((result) => result.value);
  const rows = [classicsRow, ...completedRows].filter(Boolean);
  if (!rows.length) throw new Error("Public catalog unavailable");
  if (completedRows.length && !signal?.aborted) {
    writeGuestHomeCache(rows);
  }
  return rows;
}

function stripHtmlToText(value) {
  return String(value || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export async function loadGuestDetail(item = {}, { signal } = {}) {
  const base = { ...item };
  try {
    let meta;
    if (item.source === "internet-archive" || String(item.id || "").startsWith("ia:")) {
      const identifier = item.archiveItem?.identifier || String(item.id || "").replace(/^ia:/, "");
      const payload = await fetchArchiveMetadata(identifier, { signal, timeoutMs: 8500 });
      const metadata = payload?.metadata || {};
      const description = stripHtmlToText(metadata.description || item.description || "");
      meta = {
        ...base,
        name: String(metadata.title || item.name || identifier).replace(/\s+/g, " ").trim(),
        description: description || item.description || "Public-domain film • Free to watch on Internet Archive",
        releaseInfo:
          String(metadata.year || metadata.date || item.releaseInfo || "").match(/\b(19|20)\d{2}\b/)?.[0] ||
          item.releaseInfo ||
          "",
        genres: Array.isArray(metadata.subject)
          ? metadata.subject.slice(0, 4)
          : String(metadata.subject || "")
              .split(/[,;]/)
              .map((entry) => entry.trim())
              .filter(Boolean)
              .slice(0, 4),
        cast: [metadata.creator || metadata.director || ""].flat().filter(Boolean).slice(0, 6),
        archiveItem: { ...(item.archiveItem || {}), identifier }
      };
    } else {
      const fetched = await fetchCinemetaMeta({ id: item.id, type: item.type || "movie", signal });
      meta = { ...base, ...fetched, archiveItem: null };
    }
    return { ...meta, detailLoaded: true };
  } catch (_) {
    return { ...base, detailLoaded: false };
  }
}

// Re-exported so older imports of mapCinemetaCatalog-like helpers stay easy
// to discover from the guest data module.
export { mapCinemetaCatalog };
