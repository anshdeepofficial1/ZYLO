import {
  buildCinemetaCatalogUrl, buildCinemetaSearchUrl, cinematicFetchJson, mapCinemetaMeta
} from "../js/core/metadata/cinemetaClient.js";
import { getCuratedArchiveItems } from "../js/data/repository/internetArchiveStreams.js";

function catalogResult(item) {
  return {
    id: item.id,
    title: item.name,
    name: item.name,
    poster_path: item.poster,
    poster: item.poster,
    backdrop_path: item.background,
    backdrop: item.background,
    release_date: item.released || item.releaseInfo,
    overview: item.description,
    vote_average: item.rating,
    media_type: item.type === "series" ? "tv" : "movie"
  };
}

// Public movie metadata only. No arbitrary URLs, video URLs or provider proxy.
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const incoming = new URL(req.url, "https://localhost").searchParams;
  const route = incoming.get("route");
  if (route !== "discover" && route !== "search") return res.status(400).json({ error: "Invalid catalog route" });
  const query = (incoming.get("query") || "").trim();
  const language = route === "discover" ? incoming.get("with_original_language") : null;
  if (route === "search" && (!query || query.length > 160)) {
    return res.status(400).json({ error: "Invalid search query" });
  }
  if (language && !["hi", "te", "ta", "ml", "kn", "pa"].includes(language)) {
    return res.status(400).json({ error: "Invalid language" });
  }
  const responses = await Promise.allSettled(["movie", "series"].map(async (type) => {
    const url = route === "search"
      ? buildCinemetaSearchUrl({ type, query })
      : buildCinemetaCatalogUrl({ type });
    const { metas } = await cinematicFetchJson(url, { timeoutMs: 4500 });
    return (Array.isArray(metas) ? metas : [])
      .filter((meta) => meta && !meta.adult && (!language || meta.original_language === language))
      .map((meta) => mapCinemetaMeta(meta, type))
      .filter(Boolean);
  }));
  const items = responses.flatMap((response) => response.status === "fulfilled" ? response.value : []);
  const classics = language ? [] : getCuratedArchiveItems(14);
  const fallback = route === "search"
    ? classics.filter((item) => item.name.toLowerCase().includes(query.toLowerCase()))
    : classics;
  const results = (items.length ? items : fallback).map(catalogResult);
  res.setHeader("Cache-Control", route === "discover" && items.length
    ? "public, s-maxage=300, stale-while-revalidate=600"
    : "no-store");
  return res.status(200).json({ results, page: 1, total_pages: 1 });
}
