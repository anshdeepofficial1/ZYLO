// Converts Internet Archive subtitle sidecars to WebVTT and serves them from
// our own origin. The Archive does not send CORS headers for .srt downloads,
// so the browser player cannot fetch them directly.

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const FILE_PATTERN = /^[^/\\\u0000-\u001f]{1,200}\.(?:srt|vtt)$/i;
const MAX_SUBTITLE_BYTES = 4 * 1024 * 1024;

export function isSafeArchiveIdentifier(value) {
  return ID_PATTERN.test(String(value || ""));
}

export function isSafeSubtitleFile(value) {
  const file = String(value || "");
  return FILE_PATTERN.test(file) && !file.includes("..");
}

function normalizeVttTimestamp(raw) {
  const match = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/.exec(String(raw || "").trim());
  if (!match) return String(raw || "").trim().replace(",", ".");
  const hours = String(Number(match[1] || 0)).padStart(2, "0");
  const minutes = String(Number(match[2])).padStart(2, "0");
  const seconds = String(Number(match[3])).padStart(2, "0");
  const millis = match[4].padEnd(3, "0").slice(0, 3);
  return `${hours}:${minutes}:${seconds}.${millis}`;
}

export function srtToVtt(input = "") {
  let text = String(input || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (/^\s*WEBVTT\b/i.test(text)) {
    return text;
  }
  // Timestamp lines become strict WebVTT (`HH:MM:SS.mmm --> HH:MM:SS.mmm`);
  // everything else stays untouched so cue text is not altered.
  const converted = text.replace(
    /(^|\n)(\s*)((?:\d{1,2}:)?\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*((?:\d{1,2}:)?\d{1,2}:\d{2}[,.]\d{1,3})([^\n]*)/g,
    (match, lead, indent, start, end, tail) =>
      `${lead}${indent}${normalizeVttTimestamp(start)} --> ${normalizeVttTimestamp(end)}${tail}`
  );
  return `WEBVTT\n\n${converted.trimStart()}`;
}

export async function fetchArchiveSubtitleVtt(identifier, file, options = {}) {
  if (!isSafeArchiveIdentifier(identifier) || !isSafeSubtitleFile(file)) {
    const error = new Error("Invalid subtitle reference");
    error.statusCode = 400;
    throw error;
  }
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const url = `https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(file)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(options.timeoutMs || 12000));
  try {
    const response = await fetchImpl(url, {
      redirect: "follow",
      headers: { accept: "text/plain, text/vtt, */*" },
      signal: options.signal && AbortSignal.any ? AbortSignal.any([options.signal, controller.signal]) : controller.signal
    });
    if (!response.ok) {
      const error = new Error(`Subtitle download failed with HTTP ${response.status}`);
      error.statusCode = response.status === 404 ? 404 : 502;
      throw error;
    }
    const raw = await response.text();
    if (raw.length > MAX_SUBTITLE_BYTES) {
      const error = new Error("Subtitle file too large");
      error.statusCode = 413;
      throw error;
    }
    return {
      vtt: srtToVtt(raw),
      sourceUrl: url,
      fileName: file
    };
  } catch (error) {
    if (error?.statusCode) throw error;
    const wrapped = new Error(error?.name === "AbortError" ? "Subtitle download timed out" : "Subtitle download failed");
    wrapped.statusCode = 504;
    throw wrapped;
  } finally {
    clearTimeout(timer);
  }
}
