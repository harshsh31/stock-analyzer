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
  console.log("limits ok");
}
