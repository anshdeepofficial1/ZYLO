import {
  fallbackCinemetaItems,
  fetchCinemetaCatalog,
  fetchCinemetaMeta,
  mapCinemetaCatalog,
  searchCinemeta
} from "../../../core/metadata/cinemetaClient.js";
import { readJsonCache, writeJsonCache } from "../../../core/storage/jsonCache.js";

export function isPublicHomeEntry(pathname) {
  return ["/", "/home"].includes(String(pathname || "/").replace(/\/+$/, "") || "/");
}

export function guestProfilePresentation() {
  return { guest: true, activeProfileName: "Sign In", activeProfileInitial: "", showProfileSelector: true };
}

const GUEST_HOME_CACHE_KEY = "zylo.guest.home.v3";
const GUEST_HOME_CACHE_FRESH_MS = 30 * 60 * 1000;
const GUEST_HOME_CACHE_STALE_MS = 7 * 24 * 60 * 60 * 1000;

const categories = [
  { key: "popular", title: "Popular Movies", catalogId: "top", limit: 20 },
  { key: "popular-series", title: "Popular Series", catalogId: "top", type: "series", limit: 20 },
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

function buildRow({ catalogId, title, items, type = "movie" }) {
  return {
    addonId: "cinemeta",
    addonBaseUrl: "https://v3-cinemeta.strem.io",
    catalogId,
    catalogName: title,
    type,
    result: { status: "success", data: { items } }
  };
}

export function buildFallbackGuestHomeRows() {
  return categories.slice(0, 2).map(({ key, title, type = "movie" }) =>
    buildRow({ catalogId: key, title, type, items: fallbackCinemetaItems(type) })
  );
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

async function loadSearchRow(query, { signal, onRow } = {}) {
  const types = ["movie", "series"];
  const results = await Promise.all(types.map((type) =>
    searchCinemeta({ type, query, limit: 20, signal, timeoutMs: 5000 })
      .catch(() => fallbackCinemetaItems(type, query))
  ));
  const rows = types.map((type, index) => buildRow({
    catalogId: `search-${type}`,
    title: `${type === "movie" ? "Movies" : "Series"} matching “${query}”`,
    items: results[index],
    type
  })).filter((row) => row.result.data.items.length);
  rows.forEach((row) => onRow?.(row));
  return rows;
}

export async function loadGuestHomeRows({ signal, query = "", onRow } = {}) {
  const cleanQuery = String(query || "").trim();
  if (cleanQuery) {
    return loadSearchRow(cleanQuery, { signal, onRow });
  }

  const rowsById = new Map(buildFallbackGuestHomeRows().map((row) => [row.catalogId, row]));

  const results = await Promise.allSettled(
    categories.map(async (category) => {
      const items = await fetchCinemetaCatalog({
        type: category.type || "movie",
        catalogId: category.catalogId,
        genre: category.genre || "",
        limit: category.limit || 20,
        signal,
        timeoutMs: 7500
      });
      const row = buildRow({
        catalogId: category.key,
        title: category.title,
        items,
        type: category.type || "movie"
      });
      if (signal?.aborted) throw new Error("Aborted");
      onRow?.(row);
      return row;
    })
  );
  const completedRows = results
    .filter((result) => result.status === "fulfilled" && result.value?.result?.data?.items?.length)
    .map((result) => result.value);
  completedRows.forEach((row) => rowsById.set(row.catalogId, row));
  const rows = [...rowsById.values()];
  if (completedRows.length && !signal?.aborted) writeGuestHomeCache(rows);
  return rows;
}

export async function loadGuestDetail(item = {}, { signal } = {}) {
  const base = { ...item };
  try {
    const meta = await fetchCinemetaMeta({ id: item.id, type: item.type || "movie", signal });
    return { ...base, ...meta, detailLoaded: true };
  } catch (_) {
    return { ...base, detailLoaded: false };
  }
}

// Re-exported so older imports of mapCinemetaCatalog-like helpers stay easy
// to discover from the guest data module.
export { mapCinemetaCatalog };
