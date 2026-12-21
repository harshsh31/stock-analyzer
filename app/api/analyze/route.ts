import Anthropic from "@anthropic-ai/sdk";
import { rsi, sma } from "@/lib/indicators";
import { allow, cached, store } from "@/lib/limits";

const SYMBOL = /^[A-Z.]{1,10}$/;

export async function POST(req: Request) {
  const symbol = String((await req.json()).symbol ?? "").toUpperCase();
  if (!SYMBOL.test(symbol))
    return Response.json({ error: "Bad symbol" }, { status: 400 });

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (!allow(ip))
    return Response.json({ error: "Too many requests" }, { status: 429 });

  // Cache the whole result: protects the 25/day Alpha Vantage quota and Claude spend.
  const hit = cached<object>(symbol);
  if (hit) return Response.json(hit);

  const r = await fetch(
    `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${symbol}&apikey=${process.env.ALPHAVANTAGE_API_KEY}`,
  );
  const series = (await r.json())["Time Series (Daily)"] as
    Record<string, Record<string, string>> | undefined;
  // Free tier is 25 req/day; a missing series means rate-limited or unknown symbol.
  if (!series)
    return Response.json(
      { error: "No data (unknown symbol or rate limit)" },
      { status: 502 },
    );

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

  const msg = await new Anthropic().messages.create({
    model: "claude-haiku-5-5",
    max_tokens: 500,
    system:
      "You are a market-data explainer. Use ONLY the numbers in the JSON provided; never invent figures. Give 4 short bullets (trend, momentum, range, caveat). This is not financial advice.",
    messages: [{ role: "user", content: JSON.stringify(facts) }],
  });
  const text = msg.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("");

  const result = { facts, closes, analysis: text };
  store(symbol, result);
  return Response.json(result);
}
