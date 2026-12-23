import {
  queryJustWatchAvailability,
  buildUnknownAvailability,
  normalizeObjectType
} from "../../../server-lib/ottAvailability.js";
import { readJsonCache, writeJsonCache } from "../storage/jsonCache.js";

const CACHE_KEY = "zylo.ottAvailability.v1";
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const FAILURE_CACHE_TTL_MS = 5 * 60 * 1000;
const memory = new Map();

function browserCountry() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (zone === "Asia/Kolkata" || zone === "Asia/Calcutta") return "IN";
  for (const locale of globalThis.navigator?.languages || []) {
    const region = /^[a-z]{2,3}(?:-[a-z]{4})?-([a-z]{2})(?:-|$)/i.exec(locale)?.[1];
    if (region) return region.toUpperCase();
  }
  return "IN";
}

function isLocalBrowserHost() {
  const host = String(globalThis.location?.hostname || "").toLowerCase();
  return !host || host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
}

export function availabilityInputFromItem(item = {}, overrides = {}) {
  const yearMatch = String(item.releaseInfo || item.year || item.released || "").match(/\b(19|20)\d{2}\b/);
  return {
    title: String(item.name || item.title || "").trim(),
    year: Number(yearMatch?.[0] || item.year || 0) || "",
    imdbId: String(item.imdbId || (/^tt\d+$/i.test(String(item.id || "")) ? item.id : "")).trim(),
    tmdbId: String(item.tmdbId || item.moviedb_id || "").trim(),
    type: item.type === "series" || item.type === "show" ? "series" : "movie",
    country: browserCountry(),
    ...overrides
  };
}

export function availabilityCacheKey(input = {}) {
  const type = normalizeObjectType(input.type);
  const country = String(input.country || browserCountry()).toUpperCase();
  const imdbId = String(input.imdbId || "").trim().toLowerCase();
  const tmdbId = String(input.tmdbId || "").replace(/[^0-9]/g, "");
  const title = String(input.title || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const year = String(input.year || "").trim();
  if (imdbId) return `${CACHE_KEY}:${country}:${type}:imdb:${imdbId}`;
  if (tmdbId) return `${CACHE_KEY}:${country}:${type}:tmdb:${tmdbId}`;
  return `${CACHE_KEY}:${country}:${type}:title:${title}:${year}`;
}

export function getCachedOttAvailability(input = {}) {
  const key = availabilityCacheKey(input);
  const memoryHit = memory.get(key);
  if (memoryHit && Date.now() - memoryHit.savedAt <= memoryHit.ttlMs) return memoryHit.value;
  const stored = readJsonCache(key, { maxAgeMs: CACHE_TTL_MS });
  if (stored && stored.status) return stored;
  return null;
}

function storeAvailability(input, result, ttlMs) {
  const key = availabilityCacheKey(input);
  memory.set(key, { savedAt: Date.now(), ttlMs, value: result });
  writeJsonCache(key, result, { maxBytes: 16 * 1024 });
}

async function queryThroughApi(input, { signal, timeoutMs = 9000, fetchImpl } = {}) {
  const fetcher = fetchImpl || globalThis.fetch;
  const controller = new AbortController();
  let timer = null;
  const abort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", abort, { once: true });
  }
  timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher("/api/availability", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        title: input.title,
        year: input.year,
        imdbId: input.imdbId,
        tmdbId: input.tmdbId,
        type: input.type,
        country: input.country || "IN"
      }),
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!payload || typeof payload !== "object" || !payload.status) throw new Error("Invalid response");
    return payload;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", abort);
  }
}

export async function checkOttAvailability(input = {}, options = {}) {
  const normalized = {
    title: String(input.title || "").trim(),
    year: Number(input.year) || "",
    imdbId: String(input.imdbId || "").trim(),
    tmdbId: String(input.tmdbId || "").trim(),
    type: input.type === "series" || input.type === "show" ? "series" : "movie",
    country: String(input.country || browserCountry()).trim().toUpperCase().slice(0, 2) || "IN"
  };
  if (!normalized.title && !normalized.imdbId && !normalized.tmdbId) {
    return buildUnknownAvailability(normalized, "No title information to verify.");
  }
  if (!options.force) {
    const cached = getCachedOttAvailability(normalized);
    if (cached) return cached;
  }
  let result;
  try {
    const useApiProxy = Boolean(globalThis.location?.protocol?.startsWith("http")) && !isLocalBrowserHost() && !options.direct;
    if (useApiProxy) {
      result = await queryThroughApi(normalized, options);
    } else {
      result = await queryJustWatchAvailability(normalized, {
        timeoutMs: options.timeoutMs || 9000,
        signal: options.signal,
        fetchImpl: options.fetchImpl
      });
    }
  } catch (_) {
    result = buildUnknownAvailability(normalized, "Availability check failed; playback is not blocked.");
  }
  if (!result || typeof result !== "object" || !result.status) {
    result = buildUnknownAvailability(normalized, "Availability check failed; playback is not blocked.");
  }
  const failure = result.status === "unknown" && /failed|timed out|unavailable/i.test(String(result.reason || ""));
  storeAvailability(normalized, result, failure ? FAILURE_CACHE_TTL_MS : CACHE_TTL_MS);
  return result;
}

export function availabilityPresentation(availability) {
  const status = String(availability?.status || "unknown");
  const platforms = Array.isArray(availability?.platforms) ? availability.platforms.filter(Boolean) : [];
  if (status === "digital") {
    return {
      tone: "available",
      badge: "On OTT",
      label: platforms.length ? `Streaming on ${platforms.join(", ")}` : "Available on OTT",
      note: platforms.length
        ? `Digital release confirmed (${platforms.join(", ")}).`
        : "Digital release confirmed.",
      canPlay: true
    };
  }
  if (status === "theatrical") {
    return {
      tone: "blocked",
      badge: "In Cinemas",
      label: "Theatrical release only",
      note: "No digital / OTT release yet, so Play is disabled. CAM or theatrical prints are never offered.",
      canPlay: false
    };
  }
  if (status === "unreleased") {
    return {
      tone: "blocked",
      badge: "Upcoming",
      label: "Not released yet",
      note: "This title has not had a digital / OTT release yet, so Play is disabled.",
      canPlay: false
    };
  }
  return {
    tone: "neutral",
    badge: "Not verified",
    label: "OTT availability not verified",
    note: "No OTT listing was found for your region. Playback is only allowed from legal sources.",
    canPlay: true
  };
}

export function officialWatchLinks(availability) {
  const offers = Array.isArray(availability?.digitalOffers) ? availability.digitalOffers : [];
  const seen = new Set();
  const links = [];
  for (const offer of offers) {
    const url = String(offer?.url || "").trim();
    const label = String(offer?.packageName || "Watch officially").trim();
    const key = offer?.packageName ? label.toLowerCase() : url;
    if (!/^https?:\/\//i.test(url) || seen.has(key)) continue;
    seen.add(key);
    links.push({
      label,
      url,
      type: String(offer?.monetizationType || "")
    });
  }
  return links;
}
