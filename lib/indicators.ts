export const sma = (xs: number[], n: number) =>
  xs.length < n ? null : xs.slice(-n).reduce((a, b) => a + b, 0) / n;

// Simple-average RSI (not Wilder smoothing). ponytail: upgrade if exact parity with charting tools matters.
export function rsi(xs: number[], n = 14) {
  if (xs.length <= n) return null;
  const d = xs
    .slice(-n - 1)
    .map((x, i, a) => (i ? x - a[i - 1] : 0))
    .slice(1);
  const up = d.filter((x) => x > 0).reduce((a, b) => a + b, 0);
  const down = -d.filter((x) => x < 0).reduce((a, b) => a + b, 0);
  return down === 0 ? 100 : 100 - 100 / (1 + up / down);
}

if (process.argv[1]?.endsWith("indicators.ts")) {
  console.assert(sma([1, 2, 3, 4], 2) === 3.5);
  console.assert(sma([1], 2) === null);
  console.assert(rsi(Array.from({ length: 20 }, (_, i) => i)) === 100);
  console.log("indicators ok");
}
