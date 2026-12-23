// Server-side OTT availability checks backed by JustWatch's public GraphQL
// catalogue. The browser client talks to /api/availability so the request is
// same-origin on every deployment (JustWatch does not send CORS headers for
// arbitrary origins).

const JUSTWATCH_GRAPHQL_URL = "https://apis.justwatch.com/graphql";
const DIGITAL_MONETIZATION_TYPES = new Set(["FLATRATE", "FREE", "ADS", "RENT", "BUY"]);
const DEFAULT_COUNTRY = "IN";

const AVAILABILITY_QUERY = `query ZyloAvailability($country: Country!, $language: Language!, $filter: TitleFilter) {
  popularTitles(country: $country, first: 8, filter: $filter) {
    edges {
      node {
        id
        objectType
        content(country: $country, language: $language) {
          title
          originalReleaseYear
          isReleasedV2(country: $country)
          externalIds {
            imdbId
            tmdbId
          }
        }
        offers(country: $country, platform: WEB) {
          monetizationType
          presentationType
          standardWebURL
          availableFromTime
          package {
            clearName
            technicalName
          }
        }
      }
    }
  }
}`;

export function normalizeAvailabilityTitle(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function digitsOnly(value) {
  return String(value ?? "").replace(/[^0-9]/g, "");
}

function numericYear(value) {
  const year = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(year) && year > 1800 && year < 2200 ? year : null;
}

export function normalizeObjectType(value) {
  const raw = String(value || "").trim().toLowerCase();
  return raw === "series" || raw === "show" || raw === "tv" || raw === "show" ? "SHOW" : "MOVIE";
}

function scoreCandidate(node, input, titleKey, year) {
  const content = node?.content || {};
  const externalIds = content.externalIds || {};
  let score = 0;

  const wantedImdb = String(input.imdbId || "").trim();
  const candidateImdb = String(externalIds.imdbId || "").trim();
  if (wantedImdb && candidateImdb && wantedImdb.toLowerCase() === candidateImdb.toLowerCase()) {
    score += 120;
  }

  const wantedTmdb = digitsOnly(input.tmdbId);
  const candidateTmdb = digitsOnly(externalIds.tmdbId);
  if (wantedTmdb && candidateTmdb && wantedTmdb === candidateTmdb) {
    score += 100;
  }

  const candidateKey = normalizeAvailabilityTitle(content.title);
  if (titleKey && candidateKey) {
    if (candidateKey === titleKey) score += 50;
    else if (candidateKey.startsWith(titleKey) || titleKey.startsWith(candidateKey)) score += 24;
    else {
      const wantedWords = new Set(titleKey.split(" ").filter(Boolean));
      const candidateWords = candidateKey.split(" ").filter(Boolean);
      const shared = candidateWords.filter((word) => wantedWords.has(word)).length;
      const ratio = shared / Math.max(1, wantedWords.size);
      if (ratio >= 0.75) score += 18;
      else if (ratio >= 0.5) score += 6;
    }
  }

  const candidateYear = numericYear(content.originalReleaseYear);
  if (year && candidateYear) {
    const diff = Math.abs(candidateYear - year);
    if (diff === 0) score += 22;
    else if (diff <= 1) score += 8;
    else if (diff > 2) score -= 30;
  }

  if (normalizeObjectType(node?.objectType) === normalizeObjectType(input.type)) {
    score += 12;
  } else {
    score -= 24;
  }

  return score;
}

export function evaluateAvailabilityNode(node, input = {}) {
  const country = String(input.country || DEFAULT_COUNTRY).toUpperCase();
  const currentYear = new Date().getFullYear();
  const rawOffers = Array.isArray(node?.offers) ? node.offers : [];
  const offers = rawOffers
    .filter((offer) => offer && typeof offer === "object")
    .map((offer) => ({
      monetizationType: String(offer.monetizationType || "").toUpperCase(),
      presentationType: String(offer.presentationType || ""),
      url: String(offer.standardWebURL || ""),
      availableFromTime: offer.availableFromTime || null,
      packageName: String(offer.package?.clearName || offer.package?.technicalName || "").trim()
    }))
    .filter((offer) => offer.monetizationType);

  const digitalOffers = offers.filter((offer) =>
    DIGITAL_MONETIZATION_TYPES.has(offer.monetizationType)
  );
  const cinemaOffers = offers.filter((offer) => offer.monetizationType === "CINEMA");
  const content = node?.content || {};
  const year = numericYear(content.originalReleaseYear);
  const isReleased = content.isReleasedV2;

  let status = "unknown";
  let canPlay = true;
  let reason = "No OTT listing found for this region; playback is not blocked.";

  if (digitalOffers.length) {
    status = "digital";
    canPlay = true;
    reason = "Available on digital / OTT.";
  } else if (isReleased === false) {
    status = "unreleased";
    canPlay = false;
    reason = "Not released yet.";
  } else if (cinemaOffers.length) {
    status = "theatrical";
    canPlay = false;
    reason = "Currently in cinemas only; no digital / OTT release found.";
  } else if (year && year > currentYear) {
    status = "unreleased";
    canPlay = false;
    reason = "Upcoming release; no digital / OTT release found.";
  }

  const platforms = [];
  const seenPlatforms = new Set();
  for (const offer of digitalOffers) {
    const name = offer.packageName || "OTT";
    if (!name || seenPlatforms.has(name)) continue;
    seenPlatforms.add(name);
    platforms.push(name);
  }

  return {
    status,
    canPlay,
    reason,
    matched: true,
    country,
    objectType: normalizeObjectType(node?.objectType),
    title: String(content.title || ""),
    year,
    offers,
    digitalOffers,
    cinemaOffers,
    platforms,
    checkedAt: Date.now()
  };
}

export function buildUnknownAvailability(input = {}, reason = "") {
  const year = numericYear(input.year);
  const currentYear = new Date().getFullYear();
  if (year && year > currentYear) {
    return {
      status: "unreleased",
      canPlay: false,
      reason: "Upcoming release; no digital / OTT release found yet.",
      matched: false,
      country: String(input.country || DEFAULT_COUNTRY).toUpperCase(),
      objectType: normalizeObjectType(input.type),
      title: String(input.title || ""),
      year,
      offers: [],
      digitalOffers: [],
      cinemaOffers: [],
      platforms: [],
      checkedAt: Date.now()
    };
  }
  return {
    status: "unknown",
    canPlay: true,
    reason: reason || "OTT availability could not be verified; playback is not blocked.",
    matched: false,
    country: String(input.country || DEFAULT_COUNTRY).toUpperCase(),
    objectType: normalizeObjectType(input.type),
    title: String(input.title || ""),
    year,
    offers: [],
    digitalOffers: [],
    cinemaOffers: [],
    platforms: [],
    checkedAt: Date.now()
  };
}

export function pickBestAvailabilityNode(nodes = [], input = {}) {
  const titleKey = normalizeAvailabilityTitle(input.title);
  const year = numericYear(input.year);
  let best = null;
  let bestScore = -Infinity;
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || typeof node !== "object") continue;
    const score = scoreCandidate(node, input, titleKey, year);
    if (score > bestScore) {
      bestScore = score;
      best = node;
    }
  }
  if (!best) return null;
  // A weak match (wrong title / wrong year) must not block a title just
  // because a different movie with a similar name is theatrical-only.
  const content = best.content || {};
  const externalIds = content.externalIds || {};
  const idMatched =
    (input.imdbId &&
      externalIds.imdbId &&
      String(input.imdbId).toLowerCase() === String(externalIds.imdbId).toLowerCase()) ||
    (digitsOnly(input.tmdbId) && digitsOnly(input.tmdbId) === digitsOnly(externalIds.tmdbId));
  const titleMatched = titleKey && normalizeAvailabilityTitle(content.title) === titleKey;
  const yearClose =
    !year ||
    !numericYear(content.originalReleaseYear) ||
    Math.abs(numericYear(content.originalReleaseYear) - year) <= 1;
  if (!idMatched && !(titleMatched && yearClose)) {
    return null;
  }
  return best;
}

export async function queryJustWatchAvailability(input = {}, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const title = String(input.title || "").trim();
  const imdbId = String(input.imdbId || "").trim();
  const tmdbId = digitsOnly(input.tmdbId);
  if (!title && !imdbId && !tmdbId) {
    return buildUnknownAvailability(input, "No title information to verify.");
  }
  if (typeof fetchImpl !== "function") {
    return buildUnknownAvailability(input, "Availability service unavailable.");
  }

  const country = String(input.country || DEFAULT_COUNTRY)
    .trim()
    .toUpperCase()
    .slice(0, 2) || DEFAULT_COUNTRY;
  const objectType = normalizeObjectType(input.type);
  const searchQuery = title || imdbId || tmdbId;
  const body = {
    query: AVAILABILITY_QUERY,
    variables: {
      country,
      language: "en",
      filter: { searchQuery, objectTypes: [objectType] }
    }
  };

  const timeoutMs = Number(options.timeoutMs || 8000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(JUSTWATCH_GRAPHQL_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36"
      },
      body: JSON.stringify(body),
      signal: options.signal ? AbortSignal.any?.([options.signal, controller.signal]) || controller.signal : controller.signal
    });
    if (!response.ok) {
      return buildUnknownAvailability(input, `Availability provider returned HTTP ${response.status}.`);
    }
    const payload = await response.json();
    const edges = payload?.data?.popularTitles?.edges;
    const nodes = Array.isArray(edges) ? edges.map((edge) => edge?.node).filter(Boolean) : [];
    const best = pickBestAvailabilityNode(nodes, {
      title,
      year: input.year,
      imdbId,
      tmdbId,
      type: input.type
    });
    if (!best) {
      return buildUnknownAvailability(
        input,
        nodes.length
          ? "Title not matched in OTT catalogue; playback is not blocked."
          : "Title not found in OTT catalogue; playback is not blocked."
      );
    }
    const result = evaluateAvailabilityNode(best, { ...input, country });
    result.justwatchId = best.id || null;
    return result;
  } catch (error) {
    return buildUnknownAvailability(
      input,
      error?.name === "AbortError"
        ? "Availability check timed out; playback is not blocked."
        : "Availability check failed; playback is not blocked."
    );
  } finally {
    clearTimeout(timer);
  }
}
