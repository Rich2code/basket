import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd());
const outFile = path.join(ROOT, "live-data.js");

const STORES = {
  tesco: {
    query: "tesco",
    aliases: ["tesco", "tesco organic"],
  },
  asda: {
    query: "asda",
    aliases: ["asda"],
  },
  aldi: {
    query: "aldi",
    aliases: ["aldi", "cowbelle", "merevale", "specially selected", "everyday essentials", "the pantry"],
  },
  lidl: {
    query: "lidl",
    aliases: ["lidl", "dairy pride", "creamfields", "newgate", "chef select", "freshona", "belbake"],
  },
};

const SEEDS = [
  { key: "milk", query: "semi skimmed milk", must: ["milk"], avoid: ["chocolate", "goats", "lactose", "biscuit", "milkshake"], units: ["2l", "4pt", "4pts", "1.13l", "1136ml", "2 pints", "1l"] },
  { key: "eggs", query: "free range eggs", must: ["egg"], avoid: ["chocolate"], units: ["6", "6 pack", "6 eggs"] },
  { key: "bread", query: "white bread", must: ["bread"], avoid: ["sauce", "mix", "breadcrumb", "flour"], units: ["loaf", "800g"] },
  { key: "butter", query: "butter", must: ["butter"], avoid: ["spread"], units: ["250g"] },
  { key: "cheese", query: "cheddar cheese", must: ["cheddar"], avoid: ["sauce"], units: ["350g", "400g"] },
  { key: "yogurt", query: "greek yogurt", must: ["yogurt", "yoghurt"], avoid: ["drink"], units: ["4", "4 pack", "4pk"] },
  { key: "bananas", query: "bananas", must: ["banana"], avoid: ["smoothie", "shrimp", "milkshake", "milk"], units: ["5", "6", "7", "pack"] },
  { key: "apples", query: "apples", must: ["apple"], avoid: ["juice"], units: ["6", "bag", "pack"] },
  { key: "potatoes", query: "potatoes", must: ["potato"], avoid: ["crisps"], units: ["2kg", "2.5kg"] },
  { key: "onions", query: "onions", must: ["onion"], avoid: ["pickle"], units: ["1kg", "bag"] },
  { key: "tomatoes", query: "tomatoes", must: ["tomato"], avoid: ["soup", "tin", "chopped"], units: ["pack", "vine"] },
  { key: "chicken", query: "chicken breast", must: ["chicken", "breast"], avoid: ["slice", "sandwich", "cat food", "mini", "cooked", "style"], units: ["500g", "fillets"] },
  { key: "mince", query: "beef mince", must: ["beef", "mince"], avoid: ["pie"], units: ["500g", "5%"] },
  { key: "salmon", query: "salmon fillets", must: ["salmon"], avoid: ["smoked"], units: ["2", "240g", "fillets"] },
  { key: "pasta", query: "penne pasta", must: ["pasta", "penne", "spaghetti", "fusilli"], avoid: ["sauce", "bake", "salad", "meal"], units: ["500g"] },
  { key: "rice", query: "basmati rice", must: ["rice"], avoid: ["pudding"], units: ["1kg"] },
  { key: "orange juice", query: "orange juice", must: ["orange", "juice"], avoid: ["smoothie"], units: ["1l"] },
  { key: "toilet roll", query: "toilet roll", must: ["toilet"], avoid: ["kitchen"], units: ["9", "9 roll", "9 rolls"] },
];

function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/&amp;/g, "&")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function fetchHtml(query) {
  const url = `https://www.trolley.co.uk/search/?from=search&q=${encodeURIComponent(query)}`;
  return execFileSync("curl", ["-kLs", "--max-time", "20", url], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
}

function parseBlocks(html) {
  const blocks = html.match(/<div class="product-item .*?<\/a><\/div>/gs) || [];
  return blocks.map((block) => {
    const brand = block.match(/<div class="_brand">(.*?)<\/div>/)?.[1] || "";
    const desc = block.match(/<div class="_desc">(.*?)<\/div>/)?.[1] || "";
    const price = Number(block.match(/&pound;([0-9]+(?:\.[0-9]{2})?)/)?.[1] || NaN);
    const size = block.match(/<div class="_size"><div>(.*?)<\/div>/)?.[1] || "";
    const href = block.match(/href="([^"]+)"/)?.[1] || "";
    return { brand, desc, price, size, href };
  });
}

function scoreResult(item, store, row) {
  if (!Number.isFinite(row.price)) return -1e9;
  const text = normalize(`${row.brand} ${row.desc} ${row.size} ${row.href}`);
  let score = 0;
  let aliasHits = 0;

  for (const alias of store.aliases) {
    if (text.includes(normalize(alias))) {
      score += 14;
      aliasHits += 1;
    }
  }
  if (!aliasHits) score -= 15;
  for (const token of item.must) {
    if (text.includes(normalize(token))) score += 5;
    else score -= 6;
  }
  for (const token of item.avoid) {
    if (text.includes(normalize(token))) score -= 10;
  }
  for (const unit of item.units) {
    if (text.includes(normalize(unit))) score += 4;
  }
  if (text.includes("organic")) score -= 2;
  if (text.includes("taste the difference") || text.includes("finest")) score -= 2;
  if (text.includes("meal") || text.includes("sauce")) score -= 8;
  if (row.price > 9) score -= 8;

  return score;
}

function pickBest(item, store, rows) {
  const scored = rows
    .map((row) => ({ row, score: scoreResult(item, store, row) }))
    .sort((a, b) => b.score - a.score || a.row.price - b.row.price);
  const best = scored[0];
  if (!best || best.score < 20) return null;
  return {
    price: Number(best.row.price.toFixed(2)),
    title: `${best.row.brand} ${best.row.desc}`.trim(),
    size: best.row.size || null,
    score: best.score,
    href: best.row.href ? `https://www.trolley.co.uk${best.row.href}` : null,
  };
}

const priceOverrides = {};
const meta = {};

for (const item of SEEDS) {
  for (const [storeId, store] of Object.entries(STORES)) {
    try {
      const html = fetchHtml(`${item.query} ${store.query}`);
      const rows = parseBlocks(html);
      const best = pickBest(item, store, rows);
      if (!best) continue;
      priceOverrides[item.key] ||= {};
      meta[item.key] ||= {};
      priceOverrides[item.key][storeId] = best.price;
      meta[item.key][storeId] = {
        source: "trolley",
        title: best.title,
        size: best.size,
        href: best.href,
        score: best.score,
      };
    } catch (err) {
      meta[item.key] ||= {};
      meta[item.key][storeId] = { error: String(err?.message || err) };
    }
  }
}

const payload = {
  generatedAt: new Date().toISOString(),
  source: "trolley",
  note: "Public comparison prices for Tesco/Aldi/Asda/Lidl where a confident match was found. Basket falls back to built-in estimates otherwise.",
  priceOverrides,
  meta,
};

const output =
  "/** Generated by scripts/refresh-trolley.mjs */\n" +
  `window.BASKET_LIVE_DATA = ${JSON.stringify(payload, null, 2)};\n`;

fs.writeFileSync(outFile, output);

const summary = Object.fromEntries(
  Object.entries(priceOverrides).map(([key, prices]) => [key, Object.keys(prices).length])
);
console.log(`Wrote ${path.relative(ROOT, outFile)}`);
console.log(summary);
