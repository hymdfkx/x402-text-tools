import express from "express";
import { createHash } from "node:crypto";
import { facilitator } from "@payai/facilitator";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { bazaarResourceServerExtension, declareDiscoveryExtension } from "@x402/extensions/bazaar";
import { getAddress } from "viem";

// Merchant receiving wallet (Base mainnet + Base Sepolia testnet, same address).
const MERCHANT = getAddress(process.env.MERCHANT_ADDRESS || "0xbD0D0321806b665Ed008C3a8E1b3b076579aA80D");
const PRICE_ATOMIC = "5000"; // 0.005 USDC per call

const NETWORKS = [
  {
    network: "eip155:8453",
    asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    extra: { name: "USD Coin", version: "2" },
  },
  {
    network: "eip155:84532",
    asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    extra: { name: "USDC", version: "2" },
  },
];

function textStats(text) {
  const t = typeof text === "string" ? text.slice(0, 2000) : "";
  const words = t.toLowerCase().match(/[a-z0-9]+(?:['-][a-z0-9]+)*/g) || [];
  const freq = new Map();
  for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
  const topWords = [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, 5)
    .map(([word, count]) => ({ word, count }));
  const sentences = t.split(/[.!?]+/).filter((s) => s.trim().length > 0).length;
  return {
    characters: t.length,
    charactersNoSpaces: t.replace(/\s/g, "").length,
    words: words.length,
    sentences,
    lines: t.length === 0 ? 0 : t.split(/\r\n|\r|\n/).length,
    readingTimeSeconds: Math.round((words.length / 200) * 60),
    uniqueWords: freq.size,
    topWords,
    sha256: createHash("sha256").update(t, "utf8").digest("hex"),
  };
}

const app = express();
app.set("case sensitive routing", true);
app.set("strict routing", true);

const resourceServer = new x402ResourceServer(new HTTPFacilitatorClient(facilitator));
for (const n of NETWORKS) resourceServer.register(n.network, new ExactEvmScheme());
resourceServer.registerExtension(bazaarResourceServerExtension);

app.get("/health", (_req, res) => res.json({ ok: true, service: "x402-text-tools" }));

app.use(
  paymentMiddleware(
    {
      "GET /api/text-stats": {
        accepts: NETWORKS.map((n) => ({
          scheme: "exact",
          network: n.network,
          payTo: MERCHANT,
          price: { amount: PRICE_ATOMIC, asset: n.asset, extra: n.extra },
          maxTimeoutSeconds: 60,
        })),
        description:
          "Deterministic text statistics: character/word/sentence counts, reading time, top words and SHA-256 of the input text. Pass ?text=... (max 2000 chars).",
        mimeType: "application/json",
        serviceName: "Text Stats API",
        tags: ["text", "utility", "json"],
        extensions: declareDiscoveryExtension({
          method: "GET",
          input: { text: "The quick brown fox jumps over the lazy dog." },
          inputSchema: {
            type: "object",
            properties: {
              text: {
                type: "string",
                description: "Text to analyze (max 2000 characters).",
                examples: ["The quick brown fox jumps over the lazy dog."],
              },
            },
            additionalProperties: false,
          },
          output: {
            example: {
              characters: 44,
              charactersNoSpaces: 35,
              words: 9,
              sentences: 1,
              lines: 1,
              readingTimeSeconds: 3,
              uniqueWords: 8,
              topWords: [{ word: "the", count: 2 }],
              sha256: "b37c2db47c0c8d0b1e9d5c3a2f1e0d9c8b7a6958473625140392817060504030201000",
            },
            schema: {
              type: "object",
              properties: {
                characters: { type: "number" },
                words: { type: "number" },
                sentences: { type: "number" },
                sha256: { type: "string" },
              },
            },
          },
        }),
      },
    },
    resourceServer,
  ),
);

app.get("/api/text-stats", (req, res) => {
  res.json(textStats(req.query.text));
});

app.get("/", (_req, res) =>
  res.json({
    service: "Text Stats API",
    paidEndpoint: "GET /api/text-stats?text=...",
    price: "0.005 USDC per call (x402, Base mainnet or Base Sepolia)",
    health: "GET /health",
  }),
);

import { fileURLToPath } from "node:url";
const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirectRun && process.env.VERCEL !== "1") {  const port = Number(process.env.PORT || 3000);
  app.listen(port, "127.0.0.1", () => console.log(`x402-text-tools listening on http://127.0.0.1:${port}`));
}

export default app;
