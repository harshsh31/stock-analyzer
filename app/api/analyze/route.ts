import { rsi, sma } from "@/lib/indicators";
import { allow, cached, spend, store } from "@/lib/limits";

const SYMBOL = /^[A-Z.]{1,10}$/;
// Free-tier ceilings. Alpha Vantage: 25/day (documented). Gemini: Google no longer publishes
// free limits and Flash has been measured as low as 20/day, so stay at 20 (set GEMINI_MODEL to
// a different free model in .env.local if you want to check AI Studio and raise this).
const AV_DAILY = 25;
const GEMINI_DAILY = 20;
const MODEL = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";

const err = (error: string, status: number) =>
  Response.json({ error }, { status });

export async function POST(req: Request) {
  const symbol = String((await req.json()).symbol ?? "").toUpperCase();
  if (!SYMBOL.test(symbol)) return err("Bad symbol", 400);

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (!allow(ip)) return err("Too many requests", 429);

  // Cache the whole result: protects the free quotas of both upstream APIs.
  const hit = cached<object>(symbol);
  if (hit) return Response.json(hit);

  if (!spend("alphavantage", AV_DAILY))
    return err(
      "Daily free-tier limit reached (market data). Try tomorrow.",
      429,
    );
  const r = await fetch(
    `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${symbol}&apikey=${process.env.ALPHAVANTAGE_API_KEY}`,
  );
  const series = (await r.json())["Time Series (Daily)"] as
    Record<string, Record<string, string>> | undefined;
  if (!series) return err("No data (unknown symbol or rate limit)", 502);

  const days = Object.entries(series)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-120);
  const closes = days.map(([, v]) => +v["4. close"]);
  const facts = {
    symbol,
    asOf: days.at(-1)![0],
    close: closes.at(-1),
    sma20: sma(closes, 20),
    sma50: sma(closes, 50),
    rsi14: rsi(closes),
    high120: Math.max(...closes),
    low120: Math.min(...closes),
  };

  if (!spend("gemini", GEMINI_DAILY, "America/Los_Angeles"))
    return err(
      "Daily free-tier limit reached (AI analysis). Try tomorrow.",
      429,
    );
  const g = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY ?? "",
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: "You are a market-data explainer. Use ONLY the numbers in the JSON provided; never invent figures. Give 4 short bullets (trend, momentum, range, caveat). This is not financial advice.",
            },
          ],
        },
        contents: [{ role: "user", parts: [{ text: JSON.stringify(facts) }] }],
        generationConfig: { maxOutputTokens: 500 },
      }),
    },
  );
  // No retries: a 429 means Google's own free quota is spent, so we stop rather than keep hitting it.
  if (!g.ok)
    return err(
      g.status === 429 ? "AI free-tier quota reached" : "AI error",
      502,
    );
  const text: string =
    (await g.json()).candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text ?? "")
      .join("") ?? "";
  if (!text) return err("Empty AI response", 502);

  const result = { facts, closes, analysis: text };
  store(symbol, result);
  return Response.json(result);
}
