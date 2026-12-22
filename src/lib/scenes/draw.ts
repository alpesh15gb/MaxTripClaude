// Drawing kit for the destination scenes: small functions that return SVG markup.
// Everything is drawn y-up from the ground: (0, 0) is the middle of a monument's base and y grows
// towards the sky (the scene flips it once). x is always the middle of a shape, y its bottom edge.

const n = (v: number) => String(Math.round(v * 10) / 10);

export const path = (d: string, fill: string, extra = "") => `<path d="${d}" fill="${fill}"${extra && ` ${extra}`}/>`;
export const stroke = (d: string, color: string, w = 1.5, extra = "") =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra && ` ${extra}`}/>`;
export const g = (cls: string, inner: string) => `<g class="${cls}">${inner}</g>`;
export const at = (x: number, y: number, inner: string, s = 1, sy = s) => `<g transform="translate(${n(x)} ${n(y)}) scale(${s} ${sy})">${inner}</g>`;

export const box = (x: number, y: number, w: number, h: number, fill: string, rx = 0) =>
  `<rect x="${n(x - w / 2)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"${rx ? ` rx="${rx}"` : ""}/>`;
const shade = (x: number, y: number, w: number, h: number) => `<rect class="ds-s" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"/>`;
/** A box lit from the left. */
export const block = (x: number, y: number, w: number, h: number, fill: string) => box(x, y, w, h, fill) + shade(x + w * 0.16, y, w * 0.34, h);
export const circle = (x: number, y: number, r: number, fill: string) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"/>`;
export const ellipse = (x: number, y: number, rx: number, ry: number, fill: string) =>
  `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}"/>`;

/** Wider (or narrower) at the bottom than at the top. */
export const taper = (x: number, y: number, bottom: number, top: number, h: number, fill: string) =>
  path(`M${n(x - bottom / 2)} ${n(y)}L${n(x - top / 2)} ${n(y + h)}H${n(x + top / 2)}L${n(x + bottom / 2)} ${n(y)}Z`, fill) +
  path(`M${n(x + bottom * 0.16)} ${n(y)}L${n(x + top * 0.16)} ${n(y + h)}H${n(x + top / 2)}L${n(x + bottom / 2)} ${n(y)}Z`, "", 'class="ds-s"');
export const tri = (x: number, y: number, w: number, h: number, fill: string) => taper(x, y, w, 0, h, fill);

/** Pointed Mughal arch, as path data so it can also be cut out of a wall. */
const archD = (x: number, y: number, w: number, h: number) =>
  `M${n(x - w / 2)} ${n(y)}V${n(y + h * 0.58)}Q${n(x - w / 2)} ${n(y + h * 0.86)} ${n(x)} ${n(y + h)}Q${n(x + w / 2)} ${n(y + h * 0.86)} ${n(x + w / 2)} ${n(y + h * 0.58)}V${n(y)}Z`;
export const arch = (x: number, y: number, w: number, h: number, fill: string) => path(archD(x, y, w, h), fill);
/** Repeats a shape n times, `gap` apart, centred on x. */
export const row = (x: number, count: number, gap: number, draw: (x: number, i: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(x + (i - (count - 1) / 2) * gap, i)).join("");
/** A wall you can see through, with [x, width, height] openings standing on its base. */
export const wall = (x: number, y: number, w: number, h: number, fill: string, holes: [number, number, number][]) =>
  path(
    `M${n(x - w / 2)} ${n(y)}V${n(y + h)}H${n(x + w / 2)}V${n(y)}Z` + holes.map(([hx, hw, hh]) => archD(x + hx, y, hw, hh)).join(""),
    fill,
    'fill-rule="evenodd"',
  ) + shade(x + w / 2 - w * 0.08, y, w * 0.08, h);

/** Window that lights up as the evening comes in. */
export const win = (x: number, y: number, w: number, h: number) =>
  `<rect class="ds-w" x="${n(x - w / 2)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(Math.min(w, h) * 0.3)}"/>`;
export const awin = (x: number, y: number, w: number, h: number) => path(archD(x, y, w, h), "", 'class="ds-w"');
export const wins = (x: number, y: number, cols: number, rows: number, dx: number, dy: number, w = 3, h = 4) =>
  Array.from({ length: rows }, (_, r) => row(x, cols, dx, (cx) => win(cx, y + r * dy, w, h))).join("");

export const finial = (x: number, y: number, h: number, c = "#e0a526") => stroke(`M${n(x)} ${n(y)}V${n(y + h)}`, c, 1.4) + circle(x, y + h * 0.45, Math.max(1, h * 0.14), c);

/** Onion dome. */
export function dome(x: number, y: number, w: number, h: number, fill: string, tip = "#e0a526") {
  const half = (s: 1 | -1) =>
    `C${n(x + s * w * 0.6)} ${n(y + h * 0.32)} ${n(x + s * w * 0.46)} ${n(y + h * 0.66)} ${n(x + s * w * 0.16)} ${n(y + h * 0.84)}Q${n(x + s * w * 0.04)} ${n(y + h * 0.92)} ${n(x)} ${n(y + h)}`;
  return (
    path(`M${n(x)} ${n(y)}H${n(x - w * 0.42)}${half(-1)}Z`, fill) +
    path(`M${n(x)} ${n(y)}H${n(x + w * 0.42)}${half(1)}Z`, fill) +
    path(`M${n(x + w * 0.12)} ${n(y)}H${n(x + w * 0.42)}${half(1)}Q${n(x + w * 0.26)} ${n(y + h * 0.5)} ${n(x + w * 0.12)} ${n(y)}Z`, "", 'class="ds-s"') +
    (tip ? finial(x, y + h * 0.97, Math.max(5, h * 0.28), tip) : "")
  );
}
/** Half-round dome. */
export const hemi = (x: number, y: number, w: number, h: number, fill: string) =>
  path(`M${n(x - w / 2)} ${n(y)}A${n(w / 2)} ${n(h)} 0 0 0 ${n(x + w / 2)} ${n(y)}Z`, fill) +
  path(`M${n(x + w * 0.14)} ${n(y)}Q${n(x + w * 0.2)} ${n(y + h * 0.7)} ${n(x)} ${n(y + h)}A${n(w / 2)} ${n(h)} 0 0 0 ${n(x + w / 2)} ${n(y)}Z`, "", 'class="ds-s"');

/** Row of battlements on top of a wall. */
export const battlements = (x: number, y: number, w: number, count: number, fill: string, h = 5) => {
  const step = w / count;
  return row(x, count, step, (cx) => path(archD(cx, y, step * 0.68, h), fill));
};
export const minaret = (x: number, y: number, w: number, h: number, fill: string, cap = fill, rings = 3) =>
  taper(x, y, w, w * 0.72, h, fill) +
  Array.from({ length: rings }, (_, i) => box(x, y + (h * (i + 1)) / rings - 2, w * 1.25, 3, cap)).join("") +
  box(x, y + h, w * 0.6, w * 0.7, fill) +
  dome(x, y + h + w * 0.7, w * 0.95, w * 1.05, cap);
/** Open pillared kiosk with a dome. */
export const chhatri = (x: number, y: number, w: number, fill: string, cap = fill) =>
  row(x, 3, w * 0.4, (cx) => box(cx, y, w * 0.12, w * 0.55, fill)) + box(x, y + w * 0.55, w * 1.15, w * 0.12, cap) + dome(x, y + w * 0.67, w * 0.85, w * 0.62, cap);

/** Dravidian temple gateway: shrinking painted tiers under a barrel roof. */
export function gopuram(x: number, y: number, w: number, h: number, tiers: number, colors: string[], body = "#e9c9a0") {
  const base = h * 0.18;
  const cap = h * 0.13;
  const th = (h - base - cap) / tiers;
  let out = block(x, y, w, base, body) + arch(x, y, w * 0.2, base * 0.86, "#5a2f38");
  for (let i = 0; i < tiers; i++) {
    const a = w * (0.94 - (i * 0.5) / tiers);
    const b = w * (0.94 - ((i + 0.8) * 0.5) / tiers);
    const ty = y + base + i * th;
    out += taper(x, ty, a, b, th * 0.78, colors[i % colors.length]) + box(x, ty + th * 0.78, a * 0.98, th * 0.24, body);
    const k = Math.max(3, 7 - i);
    out += row(x, k, (b * 0.92) / k, (cx, j) => (j === (k - 1) / 2 ? awin(cx, ty + 1, a * 0.1, th * 0.68) : arch(cx, ty + 1, (b * 0.5) / k, th * 0.6, colors[(i + j + 1) % colors.length])));
  }
  const top = y + h - cap;
  const tw = w * 0.46;
  out += path(`M${n(x - tw / 2)} ${n(top)}C${n(x - tw * 0.62)} ${n(top + cap)} ${n(x - tw * 0.3)} ${n(top + cap)} ${n(x)} ${n(top + cap)}S${n(x + tw * 0.62)} ${n(top + cap)} ${n(x + tw / 2)} ${n(top)}Z`, colors[0]);
  return out + row(x, 5, tw * 0.19, (cx) => finial(cx, top + cap * 0.92, 7));
}
/** North Indian curved temple tower, with its ribs, ringed cap and flag. */
export function shikhara(x: number, y: number, w: number, h: number, fill: string, flagColor = "#ff7b3e", ribs = "#00000022") {
  const side = (k: number, s: 1 | -1) => `C${n(x + s * w * 0.5 * k)} ${n(y + h * 0.5)} ${n(x + s * w * 0.36 * k)} ${n(y + h * 0.8)} ${n(x + s * w * 0.15 * k)} ${n(y + h * 0.9)}`;
  return (
    path(`M${n(x)} ${n(y)}H${n(x - w / 2)}${side(1, -1)}H${n(x)}Z`, fill) +
    path(`M${n(x)} ${n(y)}H${n(x + w / 2)}${side(1, 1)}H${n(x)}Z`, fill) +
    path(`M${n(x)} ${n(y)}H${n(x + w / 2)}${side(1, 1)}H${n(x)}Z`, "", 'class="ds-s"') +
    [0.33, 0.66].map((k) => ([-1, 1] as const).map((s) => stroke(`M${n(x + (s * w * k) / 2)} ${n(y)}${side(k, s)}`, ribs, 1.2)).join("")).join("") +
    ellipse(x, y + h * 0.925, w * 0.21, h * 0.035, fill) +
    finial(x, y + h * 0.95, h * 0.1) +
    (flagColor ? flag(x, y + h * 1.03, flagColor, 11) : "")
  );
}
export const flag = (x: number, y: number, c: string, s = 14) =>
  stroke(`M${n(x)} ${n(y)}V${n(y + s)}`, "#7a6a72", 1.2) + g("ds-flag", path(`M${n(x)} ${n(y + s)}Q${n(x + s * 0.4)} ${n(y + s * 1.1)} ${n(x + s * 0.95)} ${n(y + s * 0.78)}L${n(x)} ${n(y + s * 0.5)}Z`, c));

/** Tiered Asian roofs, each with turned-up eaves. */
export function pagoda(x: number, y: number, w: number, h: number, tiers: number, roof: string, body: string, shrink = 0.6) {
  const th = h / tiers;
  let out = "";
  for (let i = 0; i < tiers; i++) {
    const k = 1 - (i * shrink) / tiers;
    const ry = y + i * th + th * 0.45;
    out += block(x, y + i * th, w * 0.56 * k, th * 0.5, body) + row(x, 3, w * 0.17 * k, (cx) => win(cx, y + i * th + th * 0.1, w * 0.08 * k, th * 0.26));
    out += path(
      `M${n(x - w * 0.52 * k)} ${n(ry + th * 0.08)}Q${n(x - w * 0.34 * k)} ${n(ry + th * 0.02)} ${n(x - w * 0.3 * k)} ${n(ry)}H${n(x + w * 0.3 * k)}Q${n(x + w * 0.34 * k)} ${n(ry + th * 0.02)} ${n(x + w * 0.52 * k)} ${n(ry + th * 0.08)}Q${n(x + w * 0.28 * k)} ${n(ry + th * 0.2)} ${n(x + w * 0.2 * k)} ${n(ry + th * 0.55)}H${n(x - w * 0.2 * k)}Q${n(x - w * 0.28 * k)} ${n(ry + th * 0.2)} ${n(x - w * 0.52 * k)} ${n(ry + th * 0.08)}Z`,
      roof,
    );
  }
  return out + finial(x, y + h, h * 0.13);
}
/** Seated Buddha, 100 tall. */
export const buddha = (x: number, y: number, s: number, fill: string) =>
  at(
    x,
    y,
    path("M-40 0Q-46 9 -34 11H34Q46 9 40 0Z", fill) +
      row(0, 7, 11, (cx) => path(`M${cx - 6} 10Q${cx} 20 ${cx + 6} 10Z`, fill)) +
      path("M-40 14C-46 28 -22 34 0 32S46 28 40 14Q0 6 -40 14Z", fill) +
      path("M-24 26C-26 48 -28 62 -14 68Q0 73 14 68C28 62 26 48 24 26Z", fill) +
      path("M4 26C10 44 14 56 8 70L14 68C28 62 26 48 24 26Z", "", 'class="ds-s"') +
      stroke("M-22 60C-18 44 0 40 18 30", "#00000026", 1.6) +
      box(0, 66, 12, 9, fill) +
      ellipse(0, 81, 11, 12.5, fill) +
      ellipse(4.5, 81, 6, 11, "#00000014") +
      ellipse(0, 93, 6, 5, fill) +
      tri(0, 96, 5, 9, fill) +
      stroke("M-6 82Q-4 80 -2 82M2 82Q4 80 6 82M-3 75Q0 73 3 75", "#00000055", 1),
    s,
  );

/** Lattice of X bracing between two uprights. */
export const lattice = (x: number, y: number, w: number, h: number, count: number, c: string, sw = 1.2) =>
  stroke(
    Array.from({ length: count }, (_, i) => {
      const a = n(y + (h * i) / count);
      const b = n(y + (h * (i + 1)) / count);
      return `M${n(x - w / 2)} ${a}L${n(x + w / 2)} ${b}M${n(x + w / 2)} ${a}L${n(x - w / 2)} ${b}`;
    }).join(""),
    c,
    sw,
  );
export const lighthouse = (x: number, y: number, w: number, h: number, a: string, b: string, bands = 6) => {
  const bh = h / bands;
  return (
    Array.from({ length: bands }, (_, i) => taper(x, y + i * bh, w * (1 - (i * 0.45) / bands), w * (1 - ((i + 1) * 0.45) / bands), bh, i % 2 ? b : a)).join("") +
    box(x, y + h, w * 0.8, 3, "#3b3553") +
    win(x, y + h + 3, w * 0.42, 9) +
    hemi(x, y + h + 12, w * 0.55, 6, b) +
    g("ds-beam", path(`M${n(x)} ${n(y + h + 7.5)}l-120 20v-34z`, "#ffe9a8", 'opacity=".5"') + path(`M${n(x)} ${n(y + h + 7.5)}l120 20v-34z`, "#ffe9a8", 'opacity=".5"'))
  );
};

export const palm = (x: number, h: number, lean = 8, c = "#1f7a5a") => {
  const tx = x + lean;
  const leaf = (dx: number, dy: number) => path(`M${n(tx)} ${n(h)}Q${n(tx + dx * 0.5)} ${n(h + dy + 9)} ${n(tx + dx)} ${n(h + dy)}Q${n(tx + dx * 0.5)} ${n(h + dy + 2)} ${n(tx)} ${n(h)}Z`, c);
  return stroke(`M${n(x)} 0Q${n(x + lean * 0.2)} ${n(h * 0.6)} ${n(tx)} ${n(h)}`, "#8a6248", 3) + g("ds-sway", [[-22, -7], [-19, 4], [-9, 12], [9, 12], [19, 4], [22, -7]].map(([a, b]) => leaf(a, b)).join(""));
};
export const tree = (x: number, s: number, c = "#4f9d69") => box(x, 0, s * 0.14, s * 0.5, "#7a5a48") + ellipse(x, s * 0.72, s * 0.36, s * 0.4, c) + ellipse(x + s * 0.12, s * 0.68, s * 0.2, s * 0.32, "#00000014");
export const pine = (x: number, s: number, c = "#2f6b5b") => box(x, 0, s * 0.1, s * 0.2, "#6b4a3a") + tri(x, s * 0.15, s * 0.5, s * 0.45, c) + tri(x, s * 0.38, s * 0.4, s * 0.38, c) + tri(x, s * 0.6, s * 0.28, s * 0.4, c);
/** Small rowing boat that rocks on the water. */
export const boat = (x: number, y: number, s: number, hull = "#8a4b32", canopy = "") =>
  g("ds-bob", at(x, y, path("M-22 6Q-14 -3 0 -3T22 6Q0 2 -22 6Z", hull) + (canopy ? stroke("M-9 2V13M9 2V13", "#6b4a3a", 1.2) + path("M-13 12Q0 20 13 12Z", canopy) : ""), s));
