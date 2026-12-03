#!/usr/bin/env python3
"""Refresh data/racetrac.json from RaceTrac's public store locator.

RaceTrac embeds its full store list (with each store's fuel products and
prices) as JSON in https://www.racetrac.com/locations. Browsers on other
sites can't read that page, so this script saves a compact copy that the
app loads from its own site. Run daily by .github/workflows/racetrac.yml.

Usage: python3 scripts/update_racetrac.py data/racetrac.json
"""
import json, re, sys, urllib.request
from datetime import datetime, timezone

URL = "https://www.racetrac.com/locations"
MIN_STORES, MIN_E85 = 500, 150     # refuse to overwrite good data with a broken scrape

STATES = {"Alabama": "AL", "Alaska": "AK", "Arizona": "AZ", "Arkansas": "AR", "California": "CA", "Colorado": "CO",
    "Connecticut": "CT", "Delaware": "DE", "Florida": "FL", "Georgia": "GA", "Hawaii": "HI", "Idaho": "ID", "Illinois": "IL",
    "Indiana": "IN", "Iowa": "IA", "Kansas": "KS", "Kentucky": "KY", "Louisiana": "LA", "Maine": "ME", "Maryland": "MD",
    "Massachusetts": "MA", "Michigan": "MI", "Minnesota": "MN", "Mississippi": "MS", "Missouri": "MO", "Montana": "MT",
    "Nebraska": "NE", "Nevada": "NV", "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY",
    "North Carolina": "NC", "North Dakota": "ND", "Ohio": "OH", "Oklahoma": "OK", "Oregon": "OR", "Pennsylvania": "PA",
    "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", "Tennessee": "TN", "Texas": "TX", "Utah": "UT",
    "Vermont": "VT", "Virginia": "VA", "Washington": "WA", "West Virginia": "WV", "Wisconsin": "WI", "Wyoming": "WY"}


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; e85-route-finder data refresh)"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8", "replace")


def extract_stores(page):
    m = re.search(r'\[\{"StoreNumber"', page)
    if not m:
        raise SystemExit("Store list not found on the page; RaceTrac may have changed its site.")
    stores, _ = json.JSONDecoder().raw_decode(page, m.start())
    return stores


def compact(s):
    prices = {f.get("ProductName"): f.get("Price") for f in (s.get("FuelPrices") or [])}
    e85 = "E85 Gas" in prices
    phone = (s.get("Phone") or "").strip()
    out = {
        "n": s["StoreNumber"], "b": s.get("Brand") or "RaceTrac",
        "lat": round(s["StoreLatitude"], 6), "lon": round(s["StoreLongitude"], 6), "e85": e85,
    }
    if e85:   # full details only where the app shows the store
        out.update({
            "addr": (s.get("StoreAddress1") or "").strip(), "city": (s.get("StoreCity") or "").strip(),
            "st": STATES.get(s.get("StoreState"), s.get("StoreState")), "zip": (s.get("StoreZipCode") or "").strip(),
            "phone": phone if len(re.sub(r"\D", "", phone)) >= 10 else None,
            "h24": bool(s.get("Is24Hours")), "url": "https://www.racetrac.com" + s["StoreUrl"] if s.get("StoreUrl") else None,
            "price": prices.get("E85 Gas"),
        })
    return out


def main(path):
    stores = [compact(s) for s in extract_stores(fetch(URL)) if s.get("StoreLatitude") and s.get("StoreLongitude")]
    e85 = sum(s["e85"] for s in stores)
    if len(stores) < MIN_STORES or e85 < MIN_E85:
        raise SystemExit(f"Only {len(stores)} stores / {e85} with E85 found; keeping the previous file.")
    stores.sort(key=lambda s: s["n"])
    data = {"source": URL, "updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
            "stores_total": len(stores), "stores_e85": e85, "stores": stores}
    with open(path, "w") as f:
        json.dump(data, f, separators=(",", ":"))
        f.write("\n")
    print(f"Saved {len(stores)} stores, {e85} with E85, to {path}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data/racetrac.json")
