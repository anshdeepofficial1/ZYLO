import { readJsonCache, writeJsonCache } from "../storage/jsonCache.js";

// Cinemeta is Stremio's public metadata addon. Its static catalogue host is
// fast and CORS-friendly, which makes it a reliable replacement for TMDB
// (which is unreachable from many networks, including the one this site was
// failing on). Search must go through the main v3 host: the static catalogue
// host ignores the `search=` extra.

export const CINEMETA_V3_BASE = "https://v3-cinemeta.strem.io";
export const CINEMETA_CATALOG_BASE = "https://cinemeta-catalogs.strem.io";
const CATALOG_CACHE_TTL_MS = 10 * 60 * 1000;
const META_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;

const memory = new Map();

function createLinkedController(signal, timeoutMs) {
  const controller = new AbortController();
  let timer = null;
  const abort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", abort, { once: true });
  }
  if (Number(timeoutMs) > 0) {
    timer = setTimeout(() => controller.abort(), Number(timeoutMs));
  }
  return {
    signal: controller.signal,
    cleanup() {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", abort);
    }
  };
}

export async function cinematicFetchJson(url, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== "function") throw new Error("Fetch is unavailable");
  const { signal, cleanup } = createLinkedController(options.signal, options.timeoutMs ?? 8000);
  try {
    const response = await fetchImpl(url, {
      signal,
      headers: { accept: "application/json" },
      ...(options.init || {})
    });
    if (!response.ok) {
      const error = new Error(`Request failed with HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return await response.json();
  } catch (error) {
    if (error?.name === "AbortError") {
      const aborted = new Error("Request timed out");
      aborted.code = "TIMEOUT";
      throw aborted;
    }
    throw error;
  } finally {
    cleanup();
  }
}

export function parseRuntimeMinutes(value) {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  const match = /\b(\d{1,3})\s*(?:min|mins|minute|minutes|m)\b/i.exec(String(value || ""));
  if (match) return Number(match[1]);
  const hoursMatch = /^(\d{1,2})h(?:\s*(\d{1,2})m?)?$/i.exec(String(value || "").trim());
  if (hoursMatch) return Number(hoursMatch[1]) * 60 + Number(hoursMatch[2] || 0);
  return null;
}

function metahubAsset(kind, id) {
  if (!/^tt\d+$/i.test(String(id || ""))) return "";
  return `https://images.metahub.space/${kind}/medium/${String(id).toLowerCase()}/img`;
}

export function mapCinemetaMeta(meta = {}, fallbackType = "movie") {
  const id = String(meta?.id || meta?.imdb_id || "").trim();
  if (!id) return null;
  const type = String(meta?.type || fallbackType || "movie").toLowerCase() === "series" ? "series" : "movie";
  const year =
    String(meta?.year || "").match(/\b(19|20)\d{2}\b/)?.[0] ||
    String(meta?.releaseInfo || "").match(/\b(19|20)\d{2}\b/)?.[0] ||
    String(meta?.released || "").match(/\b(19|20)\d{2}\b/)?.[0] ||
    "";
  const ratingNumber = Number.parseFloat(String(meta?.imdbRating ?? ""));
  const poster =
    String(meta?.poster || "").trim() ||
    metahubAsset("poster", id);
  const background =
    String(meta?.background || "").trim() ||
    metahubAsset("background", id) ||
    poster;
  const logo = String(meta?.logo || "").trim() || metahubAsset("logo", id);
  const genres = Array.isArray(meta?.genres)
    ? meta.genres.filter(Boolean)
    : String(meta?.genre || "")
        .split(",")
        .map((genre) => genre.trim())
        .filter(Boolean);
  const tmdbRaw = meta?.moviedb_id ?? meta?.tmdbId ?? meta?.tmdb_id ?? null;
  const tmdbId = /^\d+$/.test(String(tmdbRaw ?? "")) ? String(tmdbRaw) : "";
  const imdbId = /^tt\d+$/i.test(id) ? id : /^tt\d+$/i.test(String(meta?.imdb_id || "")) ? String(meta.imdb_id) : "";

  return {
    id,
    imdbId,
    tmdbId,
    name: String(meta?.name || meta?.title || "Untitled").trim() || "Untitled",
    type,
    poster,
    background,
    backdrop: background,
    landscapePoster: background,
    logo,
    description: String(meta?.description || meta?.overview || "").trim(),
    releaseInfo: String(year || meta?.releaseInfo || "").trim(),
    released: String(meta?.released || meta?.release_date || "").trim(),
    rating: Number.isFinite(ratingNumber) && ratingNumber > 0 ? ratingNumber : null,
    imdbRating: Number.isFinite(ratingNumber) && ratingNumber > 0 ? ratingNumber : null,
    runtime: String(meta?.runtime || "").trim(),
    runtimeMinutes: parseRuntimeMinutes(meta?.runtime),
    genres,
    cast: Array.isArray(meta?.cast) ? meta.cast.filter(Boolean).slice(0, 12) : [],
    director: Array.isArray(meta?.director)
      ? meta.director.filter(Boolean)
      : String(meta?.director || "")
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean),
    writer: Array.isArray(meta?.writer) ? meta.writer.filter(Boolean).slice(0, 6) : [],
    country: String(meta?.country || "").trim(),
    addonId: "cinemeta",
    addonName: "Cinemeta",
    catalogType: type,
    source: "cinemeta",
    rawCinemeta: optionsKeepRaw(meta)
  };
}

// Keep the raw payload out of the public object unless callers opt in; the
// raw Cinemeta meta is large and would bloat the cached catalogue snapshots.
function optionsKeepRaw() {
  return undefined;
}

export function mapCinemetaCatalog(payload, { type = "movie", limit = 0 } = {}) {
  const metas = Array.isArray(payload?.metas) ? payload.metas : [];
  const seen = new Set();
  const items = [];
  for (const meta of metas) {
    const mapped = mapCinemetaMeta(meta, type);
    if (!mapped || seen.has(mapped.id)) continue;
    seen.add(mapped.id);
    items.push(mapped);
    if (limit > 0 && items.length >= limit) break;
  }
  return items;
}

const FALLBACK_CATALOG = {
  movie: [
    ["tt15239678", "Dune: Part Two", 2024],
    ["tt15398776", "Oppenheimer", 2023],
    ["tt6264654", "Free Guy", 2021],
    ["tt6718170", "The Super Mario Bros. Movie", 2023],
    ["tt9362722", "Spider-Man: Across the Spider-Verse", 2023],
    ["tt15428134", "Dunki", 2023],
    ["tt8178634", "RRR", 2022],
    ["tt1262426", "Wicked", 2024]
  ],
  series: [
    ["tt3581920", "The Last of Us", 2023],
    ["tt11280740", "Severance", 2022],
    ["tt4236770", "Yellowstone", 2018],
    ["tt0903747", "Breaking Bad", 2008],
    ["tt4574334", "Stranger Things", 2016],
    ["tt11126994", "Arcane", 2021],
    ["tt2788316", "Shōgun", 2024],
    ["tt9544034", "The Family Man", 2019]
  ]
};

export function fallbackCinemetaItems(type, query = "") {
  const term = query.trim().toLowerCase();
  return (FALLBACK_CATALOG[type] || [])
    .filter(([, title]) => title.toLowerCase().includes(term))
    .map(([id, name, year]) => mapCinemetaMeta({ id, name, year, type }));
}

export function buildCinemetaCatalogUrl({ type = "movie", catalogId = "top", genre = "", skip = 0 } = {}) {
  const safeType = type === "series" ? "series" : "movie";
  const safeCatalogId = /^[a-z0-9_-]+$/i.test(String(catalogId)) ? String(catalogId) : "top";
  let path = `${CINEMETA_CATALOG_BASE}/${safeCatalogId}/catalog/${safeType}/${safeCatalogId}`;
  const extras = [];
  if (genre) extras.push(`genre=${encodeURIComponent(String(genre))}`);
  if (Number(skip) > 0) extras.push(`skip=${Math.floor(Number(skip))}`);
  if (extras.length) path += `/${extras.join("&")}`;
  return `${path}.json`;
}

export function buildCinemetaSearchUrl({ type = "movie", query = "" } = {}) {
  const safeType = type === "series" ? "series" : "movie";
  return `${CINEMETA_V3_BASE}/catalog/${safeType}/top/search=${encodeURIComponent(String(query || "").trim())}.json`;
}

export async function fetchCinemetaCatalog({
  type = "movie",
  catalogId = "top",
  genre = "",
  skip = 0,
  limit = 0,
  signal,
  fetchImpl,
  timeoutMs = 7000,
  cache = true
} = {}) {
  const url = buildCinemetaCatalogUrl({ type, catalogId, genre, skip });
  if (cache) {
    const cached = readJsonCache(`zylo.cinemeta.catalog.v1:${url}`, { maxAgeMs: CATALOG_CACHE_TTL_MS });
    if (Array.isArray(cached)) return cached;
    const memoryHit = memory.get(url);
    if (memoryHit && Date.now() - memoryHit.at < CATALOG_CACHE_TTL_MS) return memoryHit.value;
  }
  const payload = await cinematicFetchJson(url, { signal, fetchImpl, timeoutMs });
  const items = mapCinemetaCatalog(payload, { type, limit });
  memory.set(url, { at: Date.now(), value: items });
  if (cache) writeJsonCache(`zylo.cinemeta.catalog.v1:${url}`, items, { maxBytes: 40 * 1024 });
  if (!items.length) throw new Error("Catalogue returned no items");
  return items;
}

export async function searchCinemeta({
  query = "",
  type = "movie",
  limit = 48,
  signal,
  fetchImpl,
  timeoutMs = 8000,
  cache = true
} = {}) {
  const trimmed = String(query || "").trim();
  if (!trimmed) return [];
  const url = buildCinemetaSearchUrl({ type, query: trimmed });
  if (cache) {
    const cached = readJsonCache(`zylo.cinemeta.search.v1:${url}`, { maxAgeMs: SEARCH_CACHE_TTL_MS });
    if (Array.isArray(cached)) return cached.slice(0, limit);
  }
  const payload = await cinematicFetchJson(url, { signal, fetchImpl, timeoutMs });
  const items = mapCinemetaCatalog(payload, { type, limit });
  if (cache) writeJsonCache(`zylo.cinemeta.search.v1:${url}`, items, { maxBytes: 40 * 1024 });
  return items;
}

export async function fetchCinemetaMeta({
  id,
  type = "movie",
  signal,
  fetchImpl,
  timeoutMs = 8000,
  cache = true
} = {}) {
  const cleanId = String(id || "").trim();
  if (!cleanId) throw new Error("Missing title id");
  const safeType = type === "series" ? "series" : "movie";
  const cacheKey = `zylo.cinemeta.meta.v1:${safeType}:${cleanId}`;
  if (cache) {
    const cached = readJsonCache(cacheKey, { maxAgeMs: META_CACHE_TTL_MS });
    if (cached && cached.id) return cached;
  }
  const url = `${CINEMETA_V3_BASE}/meta/${safeType}/${encodeURIComponent(cleanId)}.json`;
  const payload = await cinematicFetchJson(url, { signal, fetchImpl, timeoutMs });
  const mapped = payload?.meta ? mapCinemetaMeta(payload.meta, safeType) : null;
  if (!mapped) throw new Error("Title metadata unavailable");
  if (cache) writeJsonCache(cacheKey, mapped, { maxBytes: 24 * 1024 });
  return mapped;
}
