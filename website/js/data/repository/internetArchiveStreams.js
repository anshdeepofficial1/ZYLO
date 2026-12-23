import { readJsonCache, writeJsonCache } from "../../core/storage/jsonCache.js";

// Legal, public-domain movie playback via the Internet Archive. Only direct
// MP4 derivatives with optional subtitle sidecars are returned; embed pages
// and HTML players are never accepted as streams.

const IA_SEARCH_URL = "https://archive.org/advancedsearch.php";
const IA_METADATA_URL = "https://archive.org/metadata/";
const IA_DOWNLOAD_URL = "https://archive.org/download/";
const METADATA_TTL_MS = 6 * 60 * 60 * 1000;
const SEARCH_TTL_MS = 60 * 60 * 1000;

export const INTERNET_ARCHIVE_ADDON = Object.freeze({
  id: "internet_archive",
  name: "Internet Archive",
  baseUrl: "https://archive.org"
});

// A curated, hand-checked shelf of well-known public-domain films. Keeping
// the shelf static means the guest home page can render it instantly without
// waiting on a third network request; the files themselves are resolved from
// the Archive only when someone presses Play.
export const CURATED_ARCHIVE_CLASSICS = Object.freeze([
  {
    identifier: "his_girl_friday",
    title: "His Girl Friday",
    year: "1940",
    blurb: "A fast-talking newspaper editor tries to keep his ace reporter ex-wife from remarrying."
  },
  {
    identifier: "Night.Of.The.Living.Dead_1080p",
    title: "Night of the Living Dead",
    year: "1968",
    blurb: "George A. Romero's landmark indie horror classic that defined the modern zombie film."
  },
  {
    identifier: "plan-9-from-outer-space",
    title: "Plan 9 from Outer Space",
    year: "1959",
    blurb: "Ed Wood's famously eccentric science-fiction cult classic."
  },
  {
    identifier: "Detour",
    title: "Detour",
    year: "1945",
    blurb: "A down-on-his-luck pianist hitchhikes cross-country and runs into trouble in this film-noir gem."
  },
  {
    identifier: "TheGeneral1926",
    title: "The General",
    year: "1926",
    blurb: "Buster Keaton's breathtaking silent-era action comedy about a stolen locomotive."
  },
  {
    identifier: "Nosferatu1922",
    title: "Nosferatu",
    year: "1922",
    blurb: "F. W. Murnau's unauthorized silent adaptation of Dracula and a cornerstone of horror cinema."
  },
  {
    identifier: "CarnivalOfSouls1962",
    title: "Carnival of Souls",
    year: "1962",
    blurb: "A haunting low-budget psychological horror film about a woman drawn to an abandoned pavilion."
  },
  {
    identifier: "the_phantom_of_the_opera_1925",
    title: "The Phantom of the Opera",
    year: "1925",
    blurb: "Lon Chaney's unforgettable silent-era performance as the masked phantom beneath the opera house."
  },
  {
    identifier: "house_on_haunted_hill_ipod",
    title: "House on Haunted Hill",
    year: "1959",
    blurb: "Vincent Price chews the scenery in William Castle's gimmick-loving haunted-house thriller."
  },
  {
    identifier: "safety-last-1923",
    title: "Safety Last!",
    year: "1923",
    blurb: "Harold Lloyd's clock-hanging stunt anchors one of the great silent comedies."
  },
  {
    identifier: "TheLittleShopOfHorrors1960_765",
    title: "The Little Shop of Horrors",
    year: "1960",
    blurb: "Roger Corman's rapid-fire black comedy about a florist's bloodthirsty plant."
  },
  {
    identifier: "sherlock-jr.-1924",
    title: "Sherlock Jr.",
    year: "1924",
    blurb: "Buster Keaton steps through the movie screen in this inventive, dreamlike comedy."
  },
  {
    identifier: "suddenly",
    title: "Suddenly",
    year: "1954",
    blurb: "Frank Sinatra stars as a cold-blooded assassin who takes over a small-town house."
  },
  {
    identifier: "dressed_to_kill",
    title: "Dressed to Kill",
    year: "1946",
    blurb: "Basil Rathbone's Sherlock Holmes hunts for stolen Bank of England printing plates."
  }
]);

function createLinkedController(signal, timeoutMs) {
  const controller = new AbortController();
  let timer = null;
  const abort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", abort, { once: true });
  }
  if (Number(timeoutMs) > 0) timer = setTimeout(() => controller.abort(), Number(timeoutMs));
  return {
    signal: controller.signal,
    cleanup() {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", abort);
    }
  };
}

async function fetchJson(url, { signal, timeoutMs = 8000, fetchImpl } = {}) {
  const fetcher = fetchImpl || globalThis.fetch;
  if (typeof fetcher !== "function") throw new Error("Fetch is unavailable");
  const { signal: requestSignal, cleanup } = createLinkedController(signal, timeoutMs);
  try {
    const response = await fetcher(url, { signal: requestSignal, headers: { accept: "application/json" } });
    if (!response.ok) throw new Error(`Archive request failed with HTTP ${response.status}`);
    return await response.json();
  } finally {
    cleanup();
  }
}

export function normalizeArchiveTitle(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/\b(19|20)\d{2}\b/g, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function significantTokens(value) {
  return normalizeArchiveTitle(value)
    .split(" ")
    .filter((word) => word && !["the", "a", "an", "of", "and", "full", "movie", "film"].includes(word));
}

export function isArchiveTitleMatch(candidateTitle, wantedTitle) {
  const candidate = normalizeArchiveTitle(candidateTitle);
  const wanted = normalizeArchiveTitle(wantedTitle);
  if (!candidate || !wanted) return false;
  if (candidate === wanted) return true;
  if (candidate.startsWith(wanted) || wanted.startsWith(candidate)) return true;
  const wantedTokens = significantTokens(wantedTitle);
  const candidateTokens = new Set(significantTokens(candidateTitle));
  if (!wantedTokens.length) return false;
  const matched = wantedTokens.filter((token) => candidateTokens.has(token)).length;
  return wantedTokens.length === 1 ? matched === 1 && candidateTokens.size <= 3 : matched / wantedTokens.length >= 0.8;
}

function numericYear(value) {
  const year = Number.parseInt(String(value ?? "").match(/\b(19|20)\d{2}\b/)?.[0] || "", 10);
  return Number.isFinite(year) ? year : null;
}

function isYearClose(candidateYear, wantedYear) {
  const wanted = numericYear(wantedYear);
  const candidate = numericYear(candidateYear);
  if (!wanted || !candidate) return true;
  return Math.abs(wanted - candidate) <= 1;
}

export function mapArchiveDocToItem(doc = {}) {
  const identifier = String(doc.identifier || doc.archiveItem?.identifier || "").trim();
  if (!identifier) return null;
  const title = String(doc.title || doc.archiveItem?.title || identifier).replace(/\s+/g, " ").trim();
  const year = String(doc.year || doc.archiveItem?.year || "").trim();
  const poster = `https://archive.org/services/img/${encodeURIComponent(identifier)}`;
  return {
    id: `ia:${identifier}`,
    imdbId: "",
    tmdbId: "",
    name: title,
    type: "movie",
    poster,
    background: poster,
    landscapePoster: poster,
    logo: "",
    description:
      String(doc.description || doc.archiveItem?.blurb || "").trim() ||
      "Public-domain film • Free to watch on Internet Archive",
    releaseInfo: year,
    released: year,
    rating: null,
    imdbRating: null,
    genres: [],
    source: "internet-archive",
    addonId: INTERNET_ARCHIVE_ADDON.id,
    addonName: INTERNET_ARCHIVE_ADDON.name,
    archiveItem: {
      identifier,
      title,
      year,
      blurb: String(doc.archiveItem?.blurb || "").trim()
    }
  };
}

export function getCuratedArchiveItems(limit = 12) {
  return CURATED_ARCHIVE_CLASSICS.slice(0, limit)
    .map((entry) => mapArchiveDocToItem(entry))
    .filter(Boolean);
}

function buildDownloadFileUrl(identifier, fileName) {
  const encodedFile = String(fileName || "")
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${IA_DOWNLOAD_URL}${encodeURIComponent(identifier)}/${encodedFile}`;
}

function fileSizeBytes(file) {
  const size = Number(file?.size || 0);
  return Number.isFinite(size) && size > 0 ? size : 0;
}

export function chooseArchiveVideoFile(files = []) {
  const candidates = (Array.isArray(files) ? files : []).filter((file) => {
    const name = String(file?.name || "");
    if (!/\.mp4$/i.test(name)) return false;
    if (/sample|trailer/i.test(name)) return false;
    const size = fileSizeBytes(file);
    return size === 0 || size >= 5 * 1024 * 1024;
  });
  if (!candidates.length) return null;

  const scored = candidates.map((file) => {
    const name = String(file.name || "");
    const lower = name.toLowerCase();
    const format = String(file.format || "").toLowerCase();
    const size = fileSizeBytes(file);
    let score = 0;
    if (/512kb|512 kb/.test(lower) || /512kb/.test(format)) score += 16;
    if (/h\.?264|mpeg4/.test(format)) score += 8;
    if (/ipod|iphone|psp/.test(lower)) score += 4;
    if (size >= 150 * 1024 * 1024 && size <= 850 * 1024 * 1024) score += 9;
    else if (size > 1600 * 1024 * 1024) score -= 10;
    else if (size < 80 * 1024 * 1024) score -= 5;
    if (/\b(1080p|720p)\b/.test(lower) && size < 900 * 1024 * 1024) score += 3;
    if (/\bia\b|_ia\.mp4/.test(lower)) score -= 12;
    return { file, score, size };
  });
  scored.sort((left, right) => right.score - left.score || left.size - right.size);
  return scored[0].file;
}

export function inferSubtitleLanguage(file = {}) {
  const raw = `${file.name || ""} ${file.language || ""} ${file.title || ""}`.toLowerCase();
  if (/\b(spanish|spa|es)\b/.test(raw) && !/english|\ben\b|\beng\b|asr/.test(raw)) return "Spanish";
  if (/\b(french|fre|fra|fr)\b/.test(raw) && !/english|\ben\b|\beng\b|asr/.test(raw)) return "French";
  if (/\b(german|ger|deu|de)\b/.test(raw) && !/english|\ben\b|\beng\b|asr/.test(raw)) return "German";
  if (/\b(hindi|hin|hi)\b/.test(raw) && !/english|\ben\b|\beng\b|asr/.test(raw)) return "Hindi";
  return "English";
}

// Subtitle files need a same-origin hop because archive.org does not send
// CORS headers on .srt downloads. In production /api/ia-subtitle is a Vercel
// function; locally scripts/serve.mjs serves the same path.
export function buildArchiveSubtitleProxyUrl(identifier, fileName) {
  return `/api/ia-subtitle?id=${encodeURIComponent(identifier)}&file=${encodeURIComponent(fileName)}`;
}

export function chooseArchiveSubtitleTracks(files = [], identifier = "") {
  const subtitleFiles = (Array.isArray(files) ? files : []).filter((file) =>
    /\.(srt|vtt)$/i.test(String(file?.name || ""))
  );
  // Prefer WebVTT when both formats exist for the same caption track.
  const byBase = new Map();
  for (const file of subtitleFiles) {
    const base = String(file.name || "")
      .replace(/\.(srt|vtt)$/i, "")
      .toLowerCase();
    const existing = byBase.get(base);
    if (!existing || /\.vtt$/i.test(String(file.name))) byBase.set(base, file);
  }
  const ordered = [...byBase.values()].sort((left, right) => {
    const leftAsr = /\.asr\./i.test(String(left.name || "")) ? 0 : 1;
    const rightAsr = /\.asr\./i.test(String(right.name || "")) ? 0 : 1;
    return leftAsr - rightAsr;
  });
  const seenLang = new Set();
  const tracks = [];
  for (const file of ordered) {
    const language = inferSubtitleLanguage(file);
    if (seenLang.has(language)) continue;
    seenLang.add(language);
    const isAsr = /\.asr\./i.test(String(file.name || ""));
    tracks.push({
      id: `ia-sub-${identifier}-${tracks.length}`,
      url: buildArchiveSubtitleProxyUrl(identifier, String(file.name || "")),
      lang: language.toLowerCase() === "english" ? "en" : language.slice(0, 2).toLowerCase(),
      label: language,
      fileName: String(file.name || ""),
      isAsr,
      format: "vtt",
      sourceType: "archive"
    });
    if (tracks.length >= 4) break;
  }
  return tracks;
}

export function qualityLabelForFile(file = {}) {
  const name = String(file.name || "").toLowerCase();
  const size = fileSizeBytes(file);
  if (/1080p/.test(name) || size >= 1300 * 1024 * 1024) return { label: "1080p", value: 1080 };
  if (/720p/.test(name) || /psp|iphone/.test(name) || size >= 500 * 1024 * 1024) return { label: "720p", value: 720 };
  return { label: "480p", value: 480 };
}

export function buildArchiveStreamFromMetadata(identifier, payload = {}) {
  const files = Array.isArray(payload?.files) ? payload.files : [];
  const videoFile = chooseArchiveVideoFile(files);
  if (!videoFile) return null;
  const metadata = payload?.metadata || {};
  const title = String(metadata.title || identifier).replace(/\s+/g, " ").trim();
  const year = String(metadata.year || metadata.date || "").match(/\b(19|20)\d{2}\b/)?.[0] || "";
  const quality = qualityLabelForFile(videoFile);
  const subtitles = chooseArchiveSubtitleTracks(files, identifier);
  const url = buildDownloadFileUrl(identifier, videoFile.name);
  const streamOrigin = {
    kind: "addon",
    addonId: INTERNET_ARCHIVE_ADDON.id,
    addonBaseUrl: INTERNET_ARCHIVE_ADDON.baseUrl,
    addonName: INTERNET_ARCHIVE_ADDON.name,
    addonOrderIndex: -0.5
  };
  return {
    id: `internet_archive_${identifier}`,
    name: INTERNET_ARCHIVE_ADDON.name,
    title: `${quality.label} • Public Domain • Free & Legal`,
    description: `${title}${year ? ` (${year})` : ""} • Direct MP4 from Internet Archive`,
    url,
    addonId: INTERNET_ARCHIVE_ADDON.id,
    addonName: INTERNET_ARCHIVE_ADDON.name,
    addonBaseUrl: INTERNET_ARCHIVE_ADDON.baseUrl,
    addonOrderIndex: -0.5,
    sourceName: INTERNET_ARCHIVE_ADDON.name,
    sourceProviderId: identifier,
    streamType: "direct",
    quality: quality.label,
    qualityValue: quality.value,
    behaviorHints: {
      filename: String(videoFile.name || ""),
      videoSize: fileSizeBytes(videoFile) || undefined
    },
    subtitles,
    externalUrl: null,
    externalFrameUrl: null,
    streamOrigin,
    archive: {
      identifier,
      title,
      year,
      fileName: videoFile.name,
      size: fileSizeBytes(videoFile)
    }
  };
}

export async function fetchArchiveMetadata(identifier, options = {}) {
  const cleanId = String(identifier || "").trim();
  if (!cleanId) throw new Error("Missing Archive identifier");
  const cacheKey = `zylo.archive.meta.v1:${cleanId}`;
  const cached = readJsonCache(cacheKey, { maxAgeMs: METADATA_TTL_MS });
  if (cached && Array.isArray(cached.files)) return cached;
  const payload = await fetchJson(`${IA_METADATA_URL}${encodeURIComponent(cleanId)}`, {
    signal: options.signal,
    timeoutMs: options.timeoutMs || 9000,
    fetchImpl: options.fetchImpl
  });
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.files)) {
    throw new Error("Archive metadata unavailable");
  }
  writeJsonCache(cacheKey, payload, { maxBytes: 120 * 1024 });
  return payload;
}

export async function resolveArchiveStreamById(identifier, options = {}) {
  const payload = await fetchArchiveMetadata(identifier, options);
  const stream = buildArchiveStreamFromMetadata(identifier, payload);
  return stream ? [stream] : [];
}

export function scoreArchiveSearchDoc(doc = {}, wantedTitle = "", wantedYear = "") {
  if (!doc.identifier) return -Infinity;
  const title = String(doc.title || "");
  if (!isArchiveTitleMatch(title, wantedTitle)) return -Infinity;
  if (!isYearClose(doc.year, wantedYear)) return -Infinity;
  let score = 0;
  if (normalizeArchiveTitle(title) === normalizeArchiveTitle(wantedTitle)) score += 30;
  const wanted = numericYear(wantedYear);
  const candidate = numericYear(doc.year);
  if (wanted && candidate && wanted === candidate) score += 35;
  else if (wanted && candidate) score += 12;
  const collections = Array.isArray(doc.collection) ? doc.collection : [doc.collection].filter(Boolean);
  if (collections.includes("feature_films")) score += 12;
  score += Math.min(10, Math.log10(Math.max(1, Number(doc.downloads || 1)) + 1) * 2);
  return score;
}

export async function searchArchiveMovieCandidates({ title, year = "", rows = 12, signal, fetchImpl, timeoutMs = 8000 } = {}) {
  const cleanTitle = String(title || "").replace(/["\\]/g, " ").replace(/\s+/g, " ").trim();
  if (!cleanTitle) return [];
  const cacheKey = `zylo.archive.search.v1:${normalizeArchiveTitle(cleanTitle)}:${numericYear(year) || ""}`;
  const cached = readJsonCache(cacheKey, { maxAgeMs: SEARCH_TTL_MS });
  if (Array.isArray(cached)) return cached;
  const params = new URLSearchParams();
  params.set("q", `title:("${cleanTitle}") AND mediatype:(movies)`);
  params.append("fl[]", "identifier");
  params.append("fl[]", "title");
  params.append("fl[]", "year");
  params.append("fl[]", "downloads");
  params.append("fl[]", "collection");
  params.set("rows", String(Math.max(4, Number(rows) || 12)));
  params.set("page", "1");
  params.set("output", "json");
  params.append("sort[]", "downloads desc");
  const payload = await fetchJson(`${IA_SEARCH_URL}?${params.toString()}`, {
    signal,
    timeoutMs,
    fetchImpl
  });
  const docs = Array.isArray(payload?.response?.docs) ? payload.response.docs : [];
  const ranked = docs
    .map((doc) => ({ doc, score: scoreArchiveSearchDoc(doc, cleanTitle, year) }))
    .filter((entry) => Number.isFinite(entry.score))
    .sort((left, right) => right.score - left.score)
    .slice(0, 3)
    .map((entry) => entry.doc);
  const result = ranked.map((doc) => ({
    identifier: String(doc.identifier),
    title: String(doc.title || ""),
    year: String(doc.year || "")
  }));
  writeJsonCache(cacheKey, result, { maxBytes: 8 * 1024 });
  return result;
}

export async function resolveInternetArchiveStreams({
  title = "",
  year = "",
  identifier = "",
  archiveItem = null,
  signal,
  fetchImpl,
  timeoutMs = 8500
} = {}) {
  if (identifier) {
    try {
      return await resolveArchiveStreamById(identifier, { signal, fetchImpl, timeoutMs });
    } catch (_) {
      return [];
    }
  }
  const curated = archiveItem?.identifier
    ? CURATED_ARCHIVE_CLASSICS.find((entry) => entry.identifier === archiveItem.identifier)
    : null;
  if (curated) {
    // Curated entries are guaranteed matches; no search call needed.
    try {
      const stream = await resolveArchiveStreamById(curated.identifier, { signal, fetchImpl, timeoutMs });
      if (stream.length) return stream;
    } catch (_) {}
  }
  const cleanTitle = String(title || "").trim();
  if (!cleanTitle) return [];
  let candidates = [];
  try {
    candidates = await searchArchiveMovieCandidates({
      title: cleanTitle,
      year,
      signal,
      fetchImpl,
      timeoutMs
    });
  } catch (_) {
    return [];
  }
  for (const candidate of candidates.slice(0, 1)) {
    try {
      const streams = await resolveArchiveStreamById(candidate.identifier, {
        signal,
        fetchImpl,
        timeoutMs
      });
      const matched = streams.find((stream) => stream?.url);
      if (matched) {
        // Double-check the metadata title/year before trusting search result.
        const candidateTitle = String(matched.archive?.title || candidate.title || "");
        if (isArchiveTitleMatch(candidateTitle, cleanTitle) && isYearClose(matched.archive?.year || candidate.year, year)) {
          return [matched];
        }
      }
    } catch (_) {}
  }
  return [];
}
