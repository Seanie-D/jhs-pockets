// Pages like a forum's (the owner, 2026-11-24: "Pages like a forum, with 1-(finalpagenumber) and such and the
// number to jump 5 at a time"). The group board shows 10 threads a page; the page bar always shows the first and
// last page and two each side of the one open, with "…" for what is skipped.
export const PER_PAGE = 10;
export const JUMP = 5;

export const pageCount = (items: number, per = PER_PAGE) => Math.max(1, Math.ceil(items / per));

/** The page bar's numbers for page `at` of `last` (both from 1); null stands for a skipped run, drawn as "…". */
export function pageBar(at: number, last: number): (number | null)[] {
  const keep = new Set([1, last]);
  for (let p = at - 2; p <= at + 2; p++) if (p >= 1 && p <= last) keep.add(p);
  const out: (number | null)[] = [];
  let prev = 0;
  for (const p of [...keep].sort((a, b) => a - b)) {
    if (p - prev === 2) out.push(p - 1); // a gap of one page shows the page, not "…"
    else if (p - prev > 2) out.push(null);
    out.push(p);
    prev = p;
  }
  return out;
}
