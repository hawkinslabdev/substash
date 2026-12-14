// Astro's node adapter writes response chunks without waiting for drain, so an
// open-ended `bytes=N-` on a 1.5 GB file gets pulled into memory as fast as
// Stash sends it. Capping each answer keeps buffering bounded; the video
// element asks for the next range itself.
const MAX_CHUNK = 8 * 1024 * 1024;

export function clampRange(range: string | null): string | null {
  const m = range?.match(/^bytes=(\d+)-(\d*)$/);
  if (!m) return range;
  const start = Number(m[1]);
  const cap = start + MAX_CHUNK - 1;
  const end = m[2] ? Math.min(Number(m[2]), cap) : cap;
  return `bytes=${start}-${end}`;
}
