/* E85 Route Finder - pure geometry and analysis helpers (no network, no DOM). */
(function (root) {
  const R = 6371008.8;           // mean Earth radius, metres
  const MI = 1609.344;           // metres per mile
  const rad = d => d * Math.PI / 180;

  // Great-circle distance between [lon,lat] points, metres.
  function haversine(a, b) {
    const dLat = rad(b[1] - a[1]), dLon = rad(b[0] - a[0]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  // Cumulative distance (m) at each vertex of a [lon,lat] polyline.
  function cumulative(line) {
    const out = [0];
    for (let i = 1; i < line.length; i++) out.push(out[i - 1] + haversine(line[i - 1], line[i]));
    return out;
  }

  // Closest point on segment a-b to p, using a local equirectangular projection
  // centred on p (sub-metre error at the few-mile scales we care about).
  function projectOnSegment(p, a, b) {
    const k = Math.cos(rad(p[1]));
    const ax = (a[0] - p[0]) * k, ay = a[1] - p[1];
    const bx = (b[0] - p[0]) * k, by = b[1] - p[1];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? -(ax * dx + ay * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    return { t, point: q, dist: haversine(p, q) };
  }

  // Distance from p to the polyline and how far along the route that closest point is.
  function locateOnRoute(p, line, cum) {
    cum = cum || cumulative(line);
    let best = { dist: Infinity, along: 0, point: line[0] };
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      // cheap reject: bounding box padded by current best distance
      if (best.dist !== Infinity) {
        const padLat = best.dist / 111320, padLon = padLat / Math.max(0.05, Math.cos(rad(p[1])));
        if (p[0] < Math.min(a[0], b[0]) - padLon || p[0] > Math.max(a[0], b[0]) + padLon ||
            p[1] < Math.min(a[1], b[1]) - padLat || p[1] > Math.max(a[1], b[1]) + padLat) continue;
      }
      const s = projectOnSegment(p, a, b);
      if (s.dist < best.dist) best = { dist: s.dist, along: cum[i - 1] + (cum[i] - cum[i - 1]) * s.t, point: s.point };
    }
    return best;
  }

  // Douglas-Peucker in metres (iterative). Returns a subset of the input vertices.
  function simplify(line, tolM) {
    if (line.length < 3) return line.slice();
    const keep = new Uint8Array(line.length);
    keep[0] = keep[line.length - 1] = 1;
    const stack = [[0, line.length - 1]];
    while (stack.length) {
      const [s, e] = stack.pop();
      let maxD = 0, idx = -1;
      for (let i = s + 1; i < e; i++) {
        const d = projectOnSegment(line[i], line[s], line[e]).dist;
        if (d > maxD) { maxD = d; idx = i; }
      }
      if (maxD > tolM && idx > 0) { keep[idx] = 1; stack.push([s, idx], [idx, e]); }
    }
    return line.filter((_, i) => keep[i]);
  }

  // Simplify until the line has at most maxPts vertices. Returns the line and the
  // tolerance used, so the caller can widen the search corridor by that amount.
  function simplifyToLimit(line, maxPts) {
    let tol = 25, out = simplify(line, tol);
    while (out.length > maxPts) { tol *= 2; out = simplify(line, tol); }
    return { line: out, tolM: out.length === line.length ? 0 : tol };
  }

  // WKT LINESTRING for the AFDC API (longitude latitude order), 5 decimals (~1 m).
  function toWKT(line) {
    return 'LINESTRING(' + line.map(p => p[0].toFixed(5) + ' ' + p[1].toFixed(5)).join(', ') + ')';
  }

  // Attach exact route geometry to raw AFDC stations, filter to the corridor, sort by route order.
  function analyzeStations(stations, line, corridorMi) {
    const cum = cumulative(line);
    const seen = new Set();
    return stations
      .filter(s => s && isFinite(s.latitude) && isFinite(s.longitude) && !seen.has(s.id) && seen.add(s.id))
      .map(s => {
        const loc = locateOnRoute([+s.longitude, +s.latitude], line, cum);
        return Object.assign({}, s, { offRouteMi: loc.dist / MI, routeMi: loc.along / MI, routePoint: loc.point });
      })
      .filter(s => s.offRouteMi <= corridorMi + 1e-9)
      .sort((a, b) => a.routeMi - b.routeMi);
  }

  // Stretches of the route between usable E85 stops. Only stations open now
  // (status_code 'E') count as fuel. Each detour (there and back) is added to the gap it ends.
  function findGaps(stations, totalMi, rangeMi) {
    const usable = stations.filter(s => (s.status_code || 'E') === 'E');
    const marks = [{ mi: 0, label: 'Start', off: 0 }]
      .concat(usable.map(s => ({ mi: s.routeMi, label: s.station_name, off: s.offRouteMi, id: s.id })))
      .concat([{ mi: totalMi, label: 'Destination', off: 0 }]);
    const gaps = [];
    for (let i = 1; i < marks.length; i++) {
      const a = marks[i - 1], b = marks[i];
      const driving = (b.mi - a.mi) + a.off + b.off;   // leave previous station, reach next
      gaps.push({ fromMi: a.mi, toMi: b.mi, from: a.label, to: b.label, drivingMi: driving, tooLong: rangeMi > 0 && driving > rangeMi });
    }
    const longest = gaps.reduce((m, g) => (g.drivingMi > m.drivingMi ? g : m), gaps[0]);
    return { gaps, longest, usableCount: usable.length };
  }

  // Days since an ISO date (yyyy-mm-dd), or null.
  function daysSince(iso, now) {
    if (!iso) return null;
    const t = Date.parse(iso);
    return isNaN(t) ? null : Math.floor(((now || Date.now()) - t) / 86400000);
  }

  // Parse "41.59, -93.62" style input into [lon,lat], or null.
  function parseLatLon(text) {
    const m = String(text).trim().match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
    if (!m) return null;
    const lat = +m[1], lon = +m[2];
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lon, lat] : null;
  }

  // Portion of the polyline between two along-route distances (metres).
  function sliceLine(line, cum, fromM, toM) {
    const at = m => {
      let i = 1; while (i < cum.length - 1 && cum[i] < m) i++;
      const seg = cum[i] - cum[i - 1], t = seg ? Math.max(0, Math.min(1, (m - cum[i - 1]) / seg)) : 0;
      return { i, p: [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t] };
    };
    const a = at(fromM), b = at(toM);
    return [a.p].concat(line.slice(a.i, b.i)).concat([b.p]);
  }

  const api = { MI, sliceLine, haversine, cumulative, projectOnSegment, locateOnRoute, simplify, simplifyToLimit, toWKT, analyzeStations, findGaps, daysSince, parseLatLon };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.E85 = api;
})(typeof self !== 'undefined' ? self : this);
