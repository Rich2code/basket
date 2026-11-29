#!/usr/bin/env python3
"""Build catalog.js from the open UK supermarket price parquet.

Source: Rif-SQL/time-series-uk-retail-supermarket-price-data (Apache-2.0),
originally Declan McAlinden's Time Series UK Supermarket Data.

Usage:
  python3 scripts/build-catalog.py [path/to/base_retail_gb_snappy.parquet]
"""

from __future__ import annotations

import collections
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PARQUET = ROOT / "tmp" / "uk-retail.parquet"
OUT = ROOT / "catalog.js"

SHOP_MAP = {
    "Tesco": "tesco",
    "Aldi": "aldi",
    "ASDA": "asda",
    "Sains": "sainsburys",
    "Morrisons": "morrisons",
}

DROP_WORDS = [
    "gift card",
    "carrier bag",
    "lottery",
    "magazine",
    "newspaper",
    "cigarette",
    "tobacco",
    "vape",
    "shoe care",
]


def slug(s: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return (s[:60] or "item")


def normalize(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]+", " ", s.lower())).strip()


def simplify_label(name: str) -> str:
    n = name.strip()
    for p in [
        "Sainsbury's ",
        "Sainsburys ",
        "Tesco ",
        "ASDA ",
        "Asda ",
        "Morrisons ",
        "Aldi ",
    ]:
        if n.lower().startswith(p.lower()):
            return n[len(p) :].strip()
    return n


def main() -> None:
    import duckdb

    parquet = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_PARQUET
    if not parquet.exists():
        raise SystemExit(f"Missing parquet: {parquet}")

    con = duckdb.connect()
    rows = con.execute(
        f"""
        WITH cleaned AS (
          SELECT
            supermarket_name,
            trim(product_name) AS product_name,
            TRY_CAST(price_gbp AS DOUBLE) AS price,
            lower(coalesce(category_name,'')) AS category_name,
            unit,
            capture_date
          FROM '{parquet.as_posix()}'
          WHERE product_name IS NOT NULL
            AND length(trim(product_name)) BETWEEN 4 AND 78
            AND TRY_CAST(price_gbp AS DOUBLE) BETWEEN 0.2 AND 40
        ),
        latest AS (
          SELECT *, ROW_NUMBER() OVER (
            PARTITION BY supermarket_name, lower(product_name)
            ORDER BY capture_date DESC
          ) AS rn
          FROM cleaned
        )
        SELECT supermarket_name, product_name, price, category_name, unit
        FROM latest
        WHERE rn = 1
        """
    ).fetchall()

    by_norm = collections.defaultdict(
        lambda: {
            "labels": collections.Counter(),
            "prices": {},
            "categories": collections.Counter(),
            "units": collections.Counter(),
        }
    )

    for supermarket, product_name, price, category, unit in rows:
        shop = SHOP_MAP.get(supermarket)
        if not shop:
            continue
        n = normalize(product_name)
        if len(n) < 4 or any(x in n for x in DROP_WORDS):
            continue
        g = by_norm[n]
        g["labels"][product_name] += 1
        g["prices"][shop] = round(float(price), 2)
        if category:
            g["categories"][category] += 1
        if unit:
            g["units"][str(unit)] += 1

    items = []
    for n, g in by_norm.items():
        shops = g["prices"]
        cat = g["categories"].most_common(1)[0][0] if g["categories"] else ""
        if "household" in cat and "food" not in cat:
            continue
        foodish = (not cat) or any(
            k in cat
            for k in [
                "food",
                "drink",
                "bakery",
                "dairy",
                "meat",
                "fruit",
                "veg",
                "frozen",
                "chilled",
                "cupboard",
                "grocery",
                "fresh",
                "free-from",
            ]
        )
        score = len(shops) * 12 + min(sum(g["labels"].values()), 15) + (5 if foodish else 0)
        label = g["labels"].most_common(1)[0][0]
        simple = simplify_label(label)
        unit = g["units"].most_common(1)[0][0] if g["units"] else "each"
        aliases = []
        if simple and normalize(simple) != n and len(simple) > 3:
            aliases.append(simple[:70])
        short = re.sub(
            r"\b(\d+([.,]\d+)?\s?(g|kg|ml|cl|l|pack|pk|x)\b.*)$",
            "",
            simple,
            flags=re.I,
        ).strip(" -")
        if short and normalize(short) not in {n, normalize(simple)} and 3 < len(short) <= 50:
            aliases.append(short)
        items.append(
            {
                "score": score,
                "shop_count": len(shops),
                "key": slug(n)[:48],
                "label": label[:78],
                "aliases": list(dict.fromkeys(a for a in aliases if a))[:3],
                "unit": unit[:12],
                "category": cat or None,
                "prices": shops,
            }
        )

    items.sort(key=lambda x: (-x["shop_count"], -x["score"], x["label"]))
    seen_keys = set()
    final = []
    for it in items:
        key = it["key"]
        base = key
        i = 2
        while key in seen_keys:
            key = f"{base}-{i}"
            i += 1
        seen_keys.add(key)
        it["key"] = key
        final.append(
            {
                "key": it["key"],
                "label": it["label"],
                "aliases": it["aliases"],
                "unit": it["unit"],
                "category": it["category"],
                "prices": it["prices"],
            }
        )
        if len(final) >= 10000:
            break

    payload = (
        "/** Auto-generated from Apache-2.0 UK supermarket price dataset. */\n"
        "/** Source: Declan McAlinden / Rif-SQL time-series UK retail prices. */\n"
        f"window.BASKET_CATALOG = {json.dumps(final, separators=(',', ':'))};\n"
    )
    OUT.write_text(payload)
    print(f"Wrote {OUT.relative_to(ROOT)} ({len(final)} items, {OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
