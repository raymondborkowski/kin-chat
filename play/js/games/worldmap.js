// The world as SVG paths for Hot & Cold's map. Country shapes come from data/countries-110m.json, the
// world-atlas package's 1:110m countries (TopoJSON, ISC license; the shapes are Natural Earth's, public
// domain), decoded here and drawn in the Equal Earth projection. Loaded once, the first time a map shows.

// Equal Earth (Šavrič, Patterson & Jenny 2018), in map units: 100 to a radian at the equator's scale.
const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2, R = 100;

/** [x, y] for a longitude and latitude in degrees, y growing southward like SVG. */
export function project(lon, lat) {
  const l = (lon * Math.PI) / 180;
  const t = Math.asin(M * Math.sin((lat * Math.PI) / 180));
  const t2 = t * t, t6 = t2 * t2 * t2;
  const x = (l * Math.cos(t)) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)));
  const y = t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
  return [x * R, -y * R];
}

const r1 = (n) => Math.round(n * 10) / 10;
const line = (points) => points.map(([lon, lat], i) => { const [x, y] = project(lon, lat); return `${i ? 'L' : 'M'}${r1(x)} ${r1(y)}`; }).join('');

/** TopoJSON arcs back to longitude/latitude: each arc is quantized and delta-encoded. */
function decodeArcs(topology) {
  const [sx, sy] = topology.transform.scale, [tx, ty] = topology.transform.translate;
  return topology.arcs.map((arc) => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty]; });
  });
}

/** A ring from its arcs; a negative index (~i) is arc i walked backwards. Arcs share their end points. */
function ring(indices, arcs) {
  const points = [];
  for (const i of indices) {
    const arc = i < 0 ? [...arcs[~i]].reverse() : arcs[i];
    points.push(...(points.length ? arc.slice(1) : arc));
  }
  return points;
}

/** A ring that crosses the 180th meridian (Russia, Fiji) would draw a line across the whole map. Drawn twice
    instead, once kept on each side: unwrapped so it's continuous, then pinned to the edge it ran past. */
function sides(points) {
  if (!points.some((p, i) => i && Math.abs(p[0] - points[i - 1][0]) > 180)) return [points];
  const unwrap = (east) => points.map(([lon, lat]) => [Math.max(-180, Math.min(180, east ? (lon < 0 ? lon + 360 : lon) : (lon > 0 ? lon - 360 : lon))), lat]);
  return [unwrap(true), unwrap(false)];
}

function pathOf(geometry, arcs) {
  const polygons = geometry.type === 'Polygon' ? [geometry.arcs] : geometry.type === 'MultiPolygon' ? geometry.arcs : [];
  return polygons.map((rings) => rings.flatMap((r) => sides(ring(r, arcs))).map((points) => `${line(points)}Z`).join('')).join('');
}

/** Meridians every 30° and parallels every 30°, and the outline of the whole earth. */
function graticule() {
  const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  const meridians = steps(-180, 180, 12).slice(1, -1).map((lon) => line(steps(-90, 90, 36).map((lat) => [lon, lat])));
  const parallels = [-60, -30, 0, 30, 60].map((lat) => line(steps(-180, 180, 72).map((lon) => [lon, lat])));
  const outline = `${line([...steps(-90, 90, 36).map((lat) => [180, lat]), ...steps(90, -90, 36).map((lat) => [-180, lat])])}Z`;
  return { lines: [...meridians, ...parallels].join(''), outline };
}

let world = null;
let loading = null;

/** The world once loaded (null before). */
export const loadedWorld = () => world;

/** Loads and draws the countries once: { shapes: Map(game name → path), land: [paths of other land], lines, outline }.
    `rename` maps an atlas name to the game's name for the same country (or several atlas shapes to one). */
export function loadWorld(rename) {
  loading ||= fetch(new URL('../../data/countries-110m.json', import.meta.url))
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((topology) => {
      const arcs = decodeArcs(topology);
      const shapes = new Map(), land = [];
      for (const g of topology.objects.countries.geometries) {
        const atlasName = g.properties?.name;
        if (atlasName === 'Antarctica') continue; // off the bottom of every view, and no country in the game
        const d = pathOf(g, arcs);
        if (!d) continue;
        const name = rename(atlasName);
        if (name) shapes.set(name, (shapes.get(name) || '') + d);
        else land.push(d);
      }
      world = { shapes, land, ...graticule() };
      return world;
    });
  loading.catch(() => { loading = null; });
  return loading;
}
