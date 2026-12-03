# E85 Route Finder

Finds every public E85 station along a driving route and flags stretches longer than your E85 range.

**Live app:** https://ajbone518.github.io/e85-route-finder/

## Run it locally

```bash
cd e85-route-finder
python3 -m http.server 8000
```

Then open http://localhost:8000. Serve it over HTTP rather than opening the file directly, because OpenStreetMap's tile servers reject requests without a referrer.

## Install on your phone or computer

Tap **Add to Home Screen** at the top of the app.

- **Chrome and Edge** (Android, Windows, macOS, ChromeOS) show their install prompt.
- **iPhone, iPad, Safari on Mac and Firefox on Android** show step-by-step instructions instead, because those browsers don't let a page open the install prompt itself.

The installed app opens full screen from its own icon. If you lose signal, it still opens and asks you to reconnect before searching. Station data is never cached by the service worker; it is always fetched live.

## How it works

1. **Places**: Nominatim (OpenStreetMap) looks up addresses in the U.S. and Canada. You can also type `lat, lon` or use **My location**.
2. **Route**: OSRM returns the full driving geometry, including an optional via stop.
3. **Stations**: the U.S. DOE Alternative Fuels Data Center `nearby-route` API returns `fuel_type=E85`, `access=public` and `status=E` (open) by default.
   - The route is simplified to 800 points or fewer before it is sent. The search corridor is widened by the simplification error, so no station is missed.
   - Each station is then measured again against the **full** route geometry. Off-route distance and route mile are exact, and anything outside your chosen detour is dropped.
4. **Gaps**: driving distance between open stations, detours included, compared with your range.

5. **RaceTrac**: RaceTrac's own store locator lists E85 at about 400 of its roughly 860 RaceTrac and RaceWay stores. About 165 of those aren't in the DOE database, so the app adds them, with RaceTrac's posted E85 price. A DOE listing that is a RaceTrac store is matched to RaceTrac's entry by store number (or within 500 m) instead of being shown twice. It is flagged when RaceTrac's site doesn't list E85 there, when the store isn't on RaceTrac's current list, or when the two sources put it more than half a mile apart. Untick **Add RaceTrac stores that list E85** to use DOE data only.

   Every other RaceTrac and RaceWay near the route is shown too, in grey and tagged **Unconfirmed**, because RaceTrac's site doesn't list E85 there. Unconfirmed stores are left out of the gap check. Untick **Show other RaceTracs as unconfirmed** to hide them.
6. **Your confirmed stations**: `data/my-stations.json` holds stations you've confirmed yourself, such as RaceTrac #2517 in Gardendale (E85 pumps visible in Google Maps photo reviews, though RaceTrac's site doesn't list E85). They show as **Confirmed by you** and count in the gap check. To add one, copy an entry and change the name, address, `lat`/`lon` and note.
7. **Nearby stations**: the app always looks 10 miles out. Stations past your detour limit are listed under **Also within 10 mi of your route**, with a button that widens the limit without a new search. Detour limits go up to 15 miles.

Listings are flagged when they were last confirmed more than a year ago, are unverified, are planned or temporarily closed, or are likely duplicates (two listings within 60 m).

## RaceTrac data refresh

RaceTrac's site doesn't let other websites read its store list from the browser, so `scripts/update_racetrac.py` saves a compact copy to `data/racetrac.json`. The **Refresh RaceTrac E85 list** GitHub Action runs it daily at 09:17 UTC, commits the file if it changed, and rebuilds the site. You can also start it from the Actions tab, or run it locally:

```bash
python3 scripts/update_racetrac.py data/racetrac.json
```

The script won't overwrite the file if it finds fewer than 500 stores or 150 with E85, so a change to RaceTrac's site can't wipe the list. Prices are as of the last refresh.

## API key

The shared `DEMO_KEY` allows about 10 station searches per hour per IP address. Get a free key (1,000 per hour) at https://developer.nlr.gov/signup/ and paste it under **API key and data source**. Results are cached in the browser for 6 hours.

NREL is now the National Laboratory of the Rockies, and the API moved from `developer.nrel.gov` (no longer resolves) to `developer.nlr.gov`. You can change the host in settings if it moves again.

## Files

- `index.html`: the user interface (Leaflet map, strip map, station list)
- `e85-core.js`: geometry and gap analysis, with no network or DOM code, so it can be unit-tested in Node
- `data/racetrac.json`, `scripts/update_racetrac.py`, `.github/workflows/racetrac.yml`: RaceTrac's E85 store list and its daily refresh
- `manifest.webmanifest`, `sw.js`, `icons/`: what makes the app installable, plus its offline app shell
