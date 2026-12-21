// ponytail: in-memory, per-instance. Use Redis/Upstash if deployed on serverless with multiple instances.
const hits = new Map<string, number[]>();
const cache = new Map<string, { at: number; value: unknown }>();

export function allow(
  ip: string,
  max = 10,
  windowMs = 60_000,
  now = Date.now(),
) {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) return false;
  hits.set(ip, [...recent, now]);
  return true;
}

// Hard daily budget per upstream API. Returns false (caller must NOT call upstream) once spent.
// Day rolls over in `tz`: Google resets Gemini quota at Pacific midnight.
const spent = new Map<string, { day: string; n: number }>();
export function spend(name: string, max: number, tz = "UTC", now = Date.now()) {
  const day = new Date(now).toLocaleDateString("en-CA", { timeZone: tz });
  const s = spent.get(name);
  const n = s?.day === day ? s.n : 0;
  if (n >= max) return false;
  spent.set(name, { day, n: n + 1 });
  return true;
}

export function cached<T>(key: string, ttlMs = 3_600_000, now = Date.now()) {
  const e = cache.get(key);
  return e && now - e.at < ttlMs ? (e.value as T) : undefined;
}

export const store = (key: string, value: unknown, now = Date.now()) =>
  cache.set(key, { at: now, value });

if (process.argv[1]?.endsWith("limits.ts")) {
  for (let i = 0; i < 3; i++) console.assert(allow("a", 3, 1000, 0));
  console.assert(!allow("a", 3, 1000, 10));
  console.assert(allow("a", 3, 1000, 2000));
  store("k", 1, 0);
  console.assert(cached("k", 100, 50) === 1);
  console.assert(cached("k", 100, 200) === undefined);
  console.assert(spend("x", 2, "UTC", 0) && spend("x", 2, "UTC", 1));
  console.assert(!spend("x", 2, "UTC", 2));
  console.assert(spend("x", 2, "UTC", 86_400_000));
  console.log("limits ok");
}
