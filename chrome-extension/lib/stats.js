// Time spent per category and site, per day. Pure module.
// Shape: { "2026-12-24": { "youtube.com": { "educational": 120, "entertainment": 300 }, … }, … }

export function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Add a stretch of time, splitting it at midnight so each day gets its share. */
export function addTime(stats, host, category, fromMs, toMs) {
  if (!host || toMs <= fromMs) return stats;
  let t = fromMs;
  while (t < toMs) {
    const d = new Date(t);
    const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const end = Math.min(toMs, midnight);
    const day = (stats[dayKey(t)] ||= {});
    const site = (day[host] ||= {});
    site[category] = (site[category] || 0) + Math.round((end - t) / 1000);
    t = end;
  }
  return stats;
}

export function prune(stats, keepDays, now) {
  const cutoff = dayKey(now - keepDays * 86400000);
  for (const k of Object.keys(stats)) if (k < cutoff) delete stats[k];
  return stats;
}

/** Totals for a list of days: per category, and the top sites inside each category. */
export function summarize(stats, days) {
  const byCategory = {};
  const sites = {};
  let total = 0;
  for (const d of days) {
    for (const [host, cats] of Object.entries(stats[d] || {})) {
      for (const [cat, sec] of Object.entries(cats)) {
        byCategory[cat] = (byCategory[cat] || 0) + sec;
        const key = `${cat}|${host}`;
        sites[key] = (sites[key] || 0) + sec;
        total += sec;
      }
    }
  }
  const topSites = {};
  for (const [key, sec] of Object.entries(sites)) {
    const [cat, host] = key.split('|');
    (topSites[cat] ||= []).push({ host, seconds: sec });
  }
  for (const list of Object.values(topSites)) list.sort((a, b) => b.seconds - a.seconds);
  return { total, byCategory, topSites };
}

export function lastDays(n, now) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(dayKey(now - i * 86400000));
  return out;
}

export function focusScore(byCategory) {
  const focus = (byCategory.educational || 0) + (byCategory.research || 0) + (byCategory.work || 0);
  const distract = (byCategory.entertainment || 0) + (byCategory.social || 0) + (byCategory.shopping || 0) + (byCategory.not_suitable || 0);
  return focus + distract ? Math.round((focus / (focus + distract)) * 100) : null;
}

export function formatDuration(sec) {
  if (!sec) return '0m';
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  if (h) return m ? `${h}h ${m}m` : `${h}h`;
  return sec < 60 ? `${sec}s` : `${m}m`;
}
