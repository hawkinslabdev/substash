export type Attempts = Record<string, { count: number; until: number }>;

const MAX_PER_IP = 3;
// Stops guessing from many addresses at once
const MAX_TOTAL = 30;
const TOTAL = "total";
const banMs = () => (15 + Math.random() * 15) * 60_000;

/** Counts a login attempt and returns whether it is blocked */
export function recordAttempt(
  attempts: Attempts,
  ip: string,
  now = Date.now(),
): boolean {
  for (const key in attempts)
    if (attempts[key].until < now) delete attempts[key];

  const count = (key: string) => attempts[key]?.count ?? 0;
  const ipKey = `ip:${ip}`;
  if (count(ipKey) >= MAX_PER_IP || count(TOTAL) >= MAX_TOTAL) return true;
  for (const key of [ipKey, TOTAL])
    attempts[key] = { count: count(key) + 1, until: now + banMs() };
  return false;
}

/** Undoes the count after a correct PIN */
export function clearAttempts(attempts: Attempts, ip: string): void {
  delete attempts[`ip:${ip}`];
  if (attempts[TOTAL]) attempts[TOTAL].count--;
}
