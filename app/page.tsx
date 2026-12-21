"use client";
import { useState } from "react";

type Result = {
  facts: Record<string, string | number>;
  closes: number[];
  analysis: string;
};

export default function Home() {
  const [symbol, setSymbol] = useState("AAPL");
  const [res, setRes] = useState<Result>();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true);
    setErr("");
    setRes(undefined);
    const r = await fetch("/api/analyze", {
      method: "POST",
      body: JSON.stringify({ symbol }),
    });
    const j = await r.json();
    r.ok ? setRes(j) : setErr(j.error);
    setBusy(false);
  }

  const pts =
    res &&
    (() => {
      const lo = Math.min(...res.closes),
        hi = Math.max(...res.closes);
      return res.closes
        .map(
          (c, i) =>
            `${(i / (res.closes.length - 1)) * 600},${100 - ((c - lo) / (hi - lo || 1)) * 100}`,
        )
        .join(" ");
    })();

  return (
    <main
      style={{
        maxWidth: 680,
        margin: "2rem auto",
        padding: "0 1rem",
        fontFamily: "system-ui",
      }}
    >
      <h1>AI Stock Analyzer</h1>
      <input
        value={symbol}
        onChange={(e) => setSymbol(e.target.value.toUpperCase())}
        aria-label="Ticker symbol"
      />
      <button onClick={go} disabled={busy}>
        {busy ? "Analyzing…" : "Analyze"}
      </button>
      {err && <p role="alert">{err}</p>}
      {res && (
        <>
          <svg
            viewBox="0 0 600 100"
            width="100%"
            role="img"
            aria-label={`${res.facts.symbol} 120-day close`}
          >
            <polyline points={pts} fill="none" stroke="currentColor" />
          </svg>
          <pre style={{ whiteSpace: "pre-wrap" }}>{res.analysis}</pre>
          <small>Not financial advice. Data: Alpha Vantage.</small>
        </>
      )}
    </main>
  );
}
