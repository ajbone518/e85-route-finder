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

Listings are flagged when they were last confirmed more than a year ago, are unverified, are planned or temporarily closed, or are likely duplicates (two listings within 60 m).

## API key

The shared `DEMO_KEY` allows about 10 station searches per hour per IP address. Get a free key (1,000 per hour) at https://developer.nlr.gov/signup/ and paste it under **API key and data source**. Results are cached in the browser for 6 hours.

NREL is now the National Laboratory of the Rockies, and the API moved from `developer.nrel.gov` (no longer resolves) to `developer.nlr.gov`. You can change the host in settings if it moves again.

## Files

- `index.html`: the user interface (Leaflet map, strip map, station list)
- `e85-core.js`: geometry and gap analysis, with no network or DOM code, so it can be unit-tested in Node
- `manifest.webmanifest`, `sw.js`, `icons/`: what makes the app installable, plus its offline app shell
