import { fetchArchiveSubtitleVtt } from "../server-lib/iaSubtitle.js";

// Same-origin WebVTT proxy for Internet Archive subtitle sidecars.
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== "GET") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }
  const id = String(req.query?.id || "").trim();
  const file = String(req.query?.file || "").trim();
  try {
    const { vtt } = await fetchArchiveSubtitleVtt(id, file);
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/vtt; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
    res.end(vtt);
  } catch (error) {
    res.statusCode = Number(error?.statusCode || 502);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: error?.message || "Subtitle unavailable" }));
  }
}
