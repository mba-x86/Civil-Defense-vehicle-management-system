import 'server-only';

// Login throttling kept in this process's memory (the system runs as one app container). A restart clears it, which only
// ever gives an attacker a fresh budget, never locks anyone out for long. Three independent budgets per 15 minutes:
//   · the same account from the same address   5 failures  (a user mistyping, or a guesser on one machine)
//   · any account from one address            30 failures  (one machine trying many accounts)
//   · one account from anywhere               20 failures  (a distributed guesser; also the most an attacker can lock an admin out for)
const WINDOW_MS = 15 * 60_000;
type Budget = { n: number; first: number };
const g = globalThis as unknown as { __cdvmsLogin?: Map<string, Budget> };
const store = () => (g.__cdvmsLogin ??= new Map<string, Budget>());

/** The client address: the LAST x-forwarded-for entry. Caddy replaces the header with the real address and Cloudflare appends it,
 *  so a value the visitor typed can never be last. (cf-connecting-ip is not used: through Caddy it is client-controlled.) */
export function clientIp(h: { get(name: string): string | null }): string {
  const hops = h.get('x-forwarded-for')?.split(',').map(x => x.trim()).filter(Boolean) ?? [];
  return (hops[hops.length - 1] ?? 'unknown').slice(0, 64);
}

const keys = (email: string, ip: string): [string, number][] => [
  [`pair:${email}|${ip}`, 5], [`ip:${ip}`, 30], [`email:${email}`, 20],
];
const live = (b: Budget | undefined, now: number) => (b && now - b.first < WINDOW_MS ? b : undefined);

/** Seconds until the next attempt is allowed, or 0 when it may go ahead. */
export function loginWait(email: string, ip: string, now = Date.now()): number {
  let wait = 0;
  for (const [k, max] of keys(email.toLowerCase(), ip)) {
    const b = live(store().get(k), now);
    if (b && b.n >= max) wait = Math.max(wait, Math.ceil((b.first + WINDOW_MS - now) / 1000));
  }
  return wait;
}

/** Counts one attempt. Called BEFORE the password is checked, so a burst of parallel requests cannot all slip under the limit. */
export function loginFailed(email: string, ip: string, now = Date.now()): void {
  const s = store();
  if (s.size > 5000) for (const [k, b] of s) if (!live(b, now)) s.delete(k);
  for (const [k] of keys(email.toLowerCase(), ip)) {
    const b = live(s.get(k), now);
    s.set(k, b ? { n: b.n + 1, first: b.first } : { n: 1, first: now });
  }
}

/** A successful sign-in clears the account's own budgets and gives back its attempt on the address-wide one. */
export function loginSucceeded(email: string, ip: string): void {
  const s = store();
  s.delete(`pair:${email.toLowerCase()}|${ip}`);
  s.delete(`email:${email.toLowerCase()}`);
  const b = s.get(`ip:${ip}`);
  if (b && b.n > 0) s.set(`ip:${ip}`, { n: b.n - 1, first: b.first });
}

// Password checks (bcrypt, ~0.25 s each) run on pooled database connections shared with every page. Only a few at a time may
// run, so a flood of sign-in requests queues here instead of starving the rest of the system.
let active = 0;
const waiting: (() => void)[] = [];
export async function withLoginSlot<T>(fn: () => Promise<T>, max = 3): Promise<T> {
  while (active >= max) await new Promise<void>(r => waiting.push(r));
  active++;
  try { return await fn(); } finally { active--; waiting.shift()?.(); }
}
