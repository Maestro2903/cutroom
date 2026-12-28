export function rank(text: string, query: string): number {
  const t = text.toLowerCase();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  let total = 0;
  for (const w of words) {
    let i = t.indexOf(w);
    if (i < 0) {
      if (w.length < 3) return 0;
      let at = t.search(new RegExp(`(^|[^\\p{L}\\p{N}])${w[0]!.replace(/[^\p{L}\p{N}]/gu, "\\$&")}`, "u"));
      for (const ch of w) {
        at = at < 0 ? -1 : t.indexOf(ch, at);
        if (at < 0) return 0;
        at++;
      }
      total += 0.3;
      continue;
    }
    let best = 1;
    for (; i >= 0; i = t.indexOf(w, i + 1)) if (i === 0 || /[^\p{L}\p{N}]/u.test(t[i - 1]!)) best = Math.max(best, i === 0 ? 3 : 2);
    total += best;
  }
  return words.length ? total / words.length + Math.min(0.5, (query.length / Math.max(1, t.length)) * 0.5) : 1;
}
