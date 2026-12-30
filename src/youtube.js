// Zero-dependency YouTube search & direct playback resolver for SkyMate (v3.2.0).
// Extracts real videoIds and titles from YouTube search HTML so "song lagao" /
// "dusre number wala open karo" actually PLAYS https://www.youtube.com/watch?v=...
// instead of looping back to search results pages!

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function extractVideosFromInitialData(data, limit = 8) {
  const items = [];
  const seen = new Set();

  function walk(node) {
    if (!node || typeof node !== "object" || items.length >= limit) return;
    if (node.videoRenderer && node.videoRenderer.videoId) {
      const vr = node.videoRenderer;
      const id = String(vr.videoId);
      if (VIDEO_ID_RE.test(id) && !seen.has(id)) {
        seen.add(id);
        const title =
          vr.title?.runs?.map((r) => r.text).join("") ||
          vr.title?.simpleText ||
          "YouTube Video";
        const channel =
          vr.ownerText?.runs?.[0]?.text ||
          vr.longBylineText?.runs?.[0]?.text ||
          "";
        items.push({
          id,
          title: String(title).trim(),
          channel: String(channel).trim(),
          url: `https://www.youtube.com/watch?v=${id}`,
        });
      }
      return;
    }
    for (const val of Object.values(node)) {
      walk(val);
    }
  }

  walk(data);
  return items;
}

function parseYouTubeSearchHtml(html, limit = 8) {
  const raw = String(html || "");
  const marker = "var ytInitialData = ";
  const start = raw.indexOf(marker);
  if (start !== -1) {
    const end = raw.indexOf(";</script>", start);
    if (end > start) {
      try {
        const data = JSON.parse(raw.slice(start + marker.length, end));
        const videos = extractVideosFromInitialData(data, limit);
        if (videos.length) return videos;
      } catch {
        // Fallback below
      }
    }
  }
  // Lightweight regex fallback for videoIds if script JSON wrapper changes
  const ids = [...new Set((raw.match(/"videoId":"([a-zA-Z0-9_-]{11})"/g) || []).map((m) => m.slice(11, 22)))];
  return ids.slice(0, limit).map((id, idx) => ({
    id,
    title: `YouTube Result #${idx + 1}`,
    channel: "",
    url: `https://www.youtube.com/watch?v=${id}`,
  }));
}

async function searchYouTubeVideos(query, { limit = 8, fetchFn = fetch, signal } = {}) {
  const q = String(query || "").trim();
  if (!q) return [];
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
  const res = await fetchFn(searchUrl, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
    },
    signal,
  });
  if (!res.ok) throw new Error(`YouTube search HTTP ${res.status}`);
  const html = await res.text();
  return parseYouTubeSearchHtml(html, limit);
}

function parseOrdinalIndex(text) {
  const lower = String(text || "").toLowerCase();
  if (/\b(1st|first|pehla|pehle|pahla|pahle|ek|one|number\s*1|no\.?\s*1|1\s*number|1\s*wala)\b/.test(lower)) return 1;
  if (/\b(2nd|second|dusra|dosra|dusre|dosre|doosra|doosre|two|number\s*2|no\.?\s*2|2\s*number|2\s*wala)\b/.test(lower)) return 2;
  if (/\b(3rd|third|teesra|teesre|tisra|tisre|three|number\s*3|no\.?\s*3|3\s*number|3\s*wala)\b/.test(lower)) return 3;
  if (/\b(4th|fourth|chautha|chauthe|chotha|chothe|four|number\s*4|no\.?\s*4|4\s*number|4\s*wala)\b/.test(lower)) return 4;
  if (/\b(5th|fifth|panchwa|panchwe|paanchwa|five|number\s*5|no\.?\s*5|5\s*number|5\s*wala)\b/.test(lower)) return 5;
  if (/\b(6th|sixth|chhata|chhatha|six|number\s*6|no\.?\s*6|6\s*number|6\s*wala)\b/.test(lower)) return 6;
  const digit = /\b(\d{1,2})\s*(?:nd|rd|th|st)?\s*(?:number|no\.?|wala|song|video)\b/.exec(lower);
  if (digit) {
    const n = Number(digit[1]);
    if (n >= 1 && n <= 10) return n;
  }
  return null;
}

function extractYouTubeSearchQuery(url) {
  try {
    const u = new URL(String(url || ""));
    if (!/(^|\.)youtube\.com$/i.test(u.hostname)) return "";
    return u.searchParams.get("search_query") || "";
  } catch {
    return "";
  }
}

module.exports = {
  extractVideosFromInitialData,
  parseYouTubeSearchHtml,
  searchYouTubeVideos,
  parseOrdinalIndex,
  extractYouTubeSearchQuery,
};
