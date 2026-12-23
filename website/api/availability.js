import { queryJustWatchAvailability } from "../server-lib/ottAvailability.js";

// Same-origin OTT availability lookup. JustWatch does not send CORS headers for
// arbitrary origins, so the browser asks this endpoint instead.
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }
  try {
    const input = req.method === "GET" ? req.query || {} : parseBody(req.body);
    const title = String(input.title || "").trim().slice(0, 200);
    const imdbId = String(input.imdbId || "").trim().slice(0, 32);
    const tmdbId = String(input.tmdbId || "").trim().slice(0, 32);
    if (!title && !imdbId && !tmdbId) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: "title or id required" }));
      return;
    }
    const result = await queryJustWatchAvailability({
      title,
      imdbId,
      tmdbId,
      year: input.year,
      type: input.type,
      country: input.country || "IN"
    });
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=86400");
    res.end(JSON.stringify(result));
  } catch (error) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Availability lookup failed" }));
  }
}

function parseBody(body) {
  if (!body) return {};
  if (typeof body === "object") return body;
  try {
    return JSON.parse(String(body));
  } catch {
    return {};
  }
}
