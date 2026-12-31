// View-only web drawing of Cloud Me > Heritage (HeritageModel.kt / HeritageScreen.kt): the same tree and fan layouts over heritage.data.json.
type Person = any;
type Family = { id: string; father: string | null; mother: string | null; children: string[] };
type Pt = { x: number; y: number };
type Edge = { couple: boolean; father: string | null; mother: string | null; child: string | null; family: string; collateral?: boolean };

const CARD_W = 174, CARD_H = 142, H_GAP = 18, SIB_GAP = 24, V_GAP = 196, PAD = 90;
const FAN_START = -200, FAN_SPAN = 220;
const FAN_RINGS = [[0, 84], [84, 160], [160, 236], [236, 314], [314, 394], [394, 476], [476, 558]];
// per ring: name size, mark size, line height, name chars, place chars
const RING_TEXT = [[10, 8.2, 11.5, 22, 22], [9, 7.5, 10.2, 18, 19], [7.8, 6.5, 9, 15, 16], [6.8, 5.7, 7.8, 13, 14], [5.8, 4.9, 6.7, 11, 13], [4.9, 4.2, 5.6, 9, 11]];
const AMBER = '#f59e0b', LINE = '#334155', SUB = '#94a3b8', MALE = '#38bdf8', FEMALE = '#f472b6';
const PRESETS = [['Ocean Blue & Rose', '#0ea5e9', '#f43f5e'], ['Emerald & Amber', '#10b981', '#f59e0b'], ['Indigo & Coral', '#6366f1', '#fb7185'],
  ['Teal & Violet', '#14b8a6', '#a855f7'], ['Cobalt & Gold', '#3b82f6', '#eab308']];

const $ = (s: string) => document.querySelector(s) as any;
const stage = $('#stage'), world = $('#world');

let data: any, people: Record<string, Person> = {}, families: Family[] = [], focusId = '';
let view = 'tree', gens = 6, colorMode = false, father = PRESETS[0][1], mother = PRESETS[0][2], hit = '';
let tf = { x: 0, y: 0, s: 1 };
let box = { w: 0, h: 0 }, nodes: Record<string, Pt> = {};

const has = (id: any): boolean => !!id && !!people[id];
const parentFamily = (id: string) => families.find((f) => f.children.includes(id));
const spouseFamilies = (id: string) => families.filter((f) => f.father === id || f.mother === id);
const str = (p: Person, k: string) => String(p[k] ?? '').trim();
const short = (p: Person) => str(p, 'firstName') || str(p, 'name');
const label = (p: Person) => str(p, 'name') || str(p, 'firstName') || p.id;
const female = (p: Person) => p.gender === 'F';
const alive = (p: Person) => String(p.alive) === 'true';
const flag = (iso: any) => /^[A-Z]{2}$/.test(String(iso ?? '').trim().toUpperCase())
  ? String.fromCodePoint(...[...String(iso).trim().toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '';
const flags = (p: Person) => (p.citizenships ?? []).map(flag).join('') || '🏳';
const place = (city: string, country: string) => (city || 'City') + '/' + (flag(country) || 'Country');
const born = (p: Person) => str(p, 'birthYear') || 'YYYY';
const died = (p: Person) => (alive(p) ? '—' : str(p, 'deathYear') || 'YYYY');
const birthPlace = (p: Person) => place(str(p, 'birthCity'), str(p, 'birthCountry'));
const deathPlace = (p: Person) => (alive(p) ? '—' : place(str(p, 'deathCity'), str(p, 'deathCountry')));
const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const initials = (p: Person) => {
  const clean = short(p).replace(/<[^>]*>/g, '').trim();
  const parts = clean.split(/\s+/);
  return clean ? (parts.length > 1 ? parts[0][0] + parts[1][0] : clean.slice(0, 2)).toUpperCase() : 'P';
};
const esc = (s: any) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function hsl(hex: string) {
  const v = parseInt(hex.slice(1), 16);
  const r = ((v >> 16) & 255) / 255, g = ((v >> 8) & 255) / 255, b = (v & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return { h: 0, s: 0, l: l * 100 };
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

/** The father / mother branch shade of a pedigree path; the focus itself is amber. */
function shadeOf(path: string) {
  if (!path) return { h: 38, s: 92, l: 54 };
  const base = hsl(path[0] === 'M' ? mother : father);
  let dl = 0, ds = 0, dh = 0;
  for (let i = 1; i < path.length; i++) {
    const w = 1 / Math.pow(1.6, i - 1);
    if (path[i] === 'F') { dl -= 12 * w; ds += 5 * w; dh -= 4 * w; } else { dl += 12 * w; ds -= 4 * w; dh += 4 * w; }
  }
  return { h: (base.h + clamp(dh, -14, 14) + 360) % 360, s: clamp(base.s + ds, 40, 96), l: clamp(clamp(base.l, 46, 62) + dl, 35, 80) };
}
const color = (c: any) => `hsl(${c.h},${c.s}%,${c.l}%)`;
const fill = (c: any) => `hsl(${c.h},${Math.min(65, c.s * 0.65)}%,${clamp(c.l * 0.35, 14, 25)}%)`;

function pedigree() {
  const paths: Record<string, string> = {};
  const fams = new Set<string>();
  const up = (id: any, path: string, seen: string[]) => {
    if (!has(id) || seen.includes(id)) return;
    paths[id] = path;
    const pf = parentFamily(id);
    if (!pf) return;
    fams.add(pf.id);
    up(pf.father, path + 'F', [...seen, id]);
    up(pf.mother, path + 'M', [...seen, id]);
  };
  up(focusId, '', []);
  return { paths, fams };
}

/** Ancestors as a pyramid above the focus, descendants below, siblings right, collaterals left. */
function treeLayout() {
  const pos = new Map<string, Pt>();
  const edges: Edge[] = [];
  const edge = (couple: boolean, f: any, m: any, child: any, family: string, collateral = false) => edges.push({ couple, father: f, mother: m, child, family, collateral });
  const focus = focusId;
  if (!has(focus)) return { nodes: {}, edges, w: 0, h: 0 };

  const widthUp = (id: string, seen: Set<string>): number => {
    if (seen.has(id) || !has(id)) return 0;
    const pf = parentFamily(id);
    if (!pf || (!has(pf.father) && !has(pf.mother))) return CARD_W;
    const nv = new Set(seen).add(id);
    const fw = has(pf.father) ? widthUp(pf.father!, nv) : 0;
    const mw = has(pf.mother) ? widthUp(pf.mother!, nv) : 0;
    return Math.max(CARD_W, fw > 0 && mw > 0 ? fw + H_GAP + mw : fw > 0 ? fw : mw);
  };

  const placeUp = (id: string, cx: number, y: number, seen: Set<string>) => {
    if (seen.has(id) || !has(id)) return;
    const nv = new Set(seen).add(id);
    if (!pos.has(id)) pos.set(id, { x: cx, y });
    const pf = parentFamily(id);
    if (!pf) return;
    const f = has(pf.father) ? pf.father : null;
    const m = has(pf.mother) ? pf.mother : null;
    const py = y - V_GAP;
    if (f && m) {
      const fw = widthUp(f, nv), mw = widthUp(m, nv), left = cx - (fw + H_GAP + mw) / 2;
      placeUp(f, left + fw / 2, py, nv);
      placeUp(m, left + fw + H_GAP + mw / 2, py, nv);
      edge(true, f, m, null, pf.id);
      edge(false, f, m, id, pf.id);
    } else if (f || m) {
      placeUp((f ?? m)!, cx, py, nv);
      edge(false, f, m, id, pf.id);
    }
  };

  const widthDown = (id: string, seen: Set<string>): number => {
    if (seen.has(id) || !has(id)) return 0;
    const nv = new Set(seen).add(id);
    const sf = spouseFamilies(id)[0];
    if (!sf) return CARD_W;
    const sp = sf.father === id ? sf.mother : sf.father;
    const couple = has(sp) && !nv.has(sp!);
    const coupleW = couple ? CARD_W * 2 + H_GAP : CARD_W;
    if (couple) nv.add(sp!);
    const kids = sf.children.filter((k) => has(k) && !nv.has(k));
    if (!kids.length) return coupleW;
    return Math.max(coupleW, kids.reduce((sum, k) => sum + widthDown(k, nv), SIB_GAP * (kids.length - 1)));
  };

  const placeDown = (id: string, cx: number, y: number, seen: Set<string>) => {
    if (seen.has(id) || !has(id)) return;
    const nv = new Set(seen).add(id);
    const sf = spouseFamilies(id)[0];
    const sp = sf ? (sf.father === id ? sf.mother : sf.father) : null;
    if (sf && has(sp) && !pos.has(sp!)) {
      nv.add(sp!);
      const left = sf.father === id ? id : sp!;
      const right = sf.father === id ? sp! : id;
      if (!pos.has(left)) pos.set(left, { x: cx - (CARD_W + H_GAP) / 2, y });
      if (!pos.has(right)) pos.set(right, { x: cx + (CARD_W + H_GAP) / 2, y });
      edge(true, sf.father, sf.mother, null, sf.id);
    } else if (!pos.has(id)) pos.set(id, { x: cx, y });
    if (!sf) return;
    const kids = sf.children.filter((k) => has(k) && !pos.has(k) && !nv.has(k));
    if (!kids.length) return;
    const ws = kids.map((k) => widthDown(k, nv));
    let cur = cx - (ws.reduce((a, b) => a + b, 0) + SIB_GAP * (kids.length - 1)) / 2;
    kids.forEach((k, i) => {
      placeDown(k, cur + ws[i] / 2, y + V_GAP, nv);
      edge(false, sf.father, sf.mother, k, sf.id);
      cur += ws[i] + SIB_GAP;
    });
  };

  const placed = () => new Set(pos.keys());
  const all = () => [...pos.values()];
  // A) the focus and the whole ancestor pyramid
  placeUp(focus, 0, 0, new Set());
  // B) the focus's spouse and descendants
  const sf = spouseFamilies(focus)[0];
  if (sf) {
    const sp = sf.father === focus ? sf.mother : sf.father;
    let union = 0;
    if (has(sp) && !pos.has(sp!)) {
      pos.set(sp!, { x: CARD_W + H_GAP, y: 0 });
      edge(true, sf.father, sf.mother, null, sf.id);
      union = (CARD_W + H_GAP) / 2;
    }
    const kids = sf.children.filter((k) => has(k) && !pos.has(k));
    if (kids.length) {
      const ws = kids.map((k) => widthDown(k, placed()));
      let cur = union - (ws.reduce((a, b) => a + b, 0) + SIB_GAP * (kids.length - 1)) / 2;
      kids.forEach((k, i) => {
        placeDown(k, cur + ws[i] / 2, V_GAP, placed());
        edge(false, sf.father, sf.mother, k, sf.id);
        cur += ws[i] + SIB_GAP;
      });
    }
  }
  // C) the focus's siblings, right of the focus
  const own = parentFamily(focus);
  if (own) {
    const sibs = own.children.filter((k) => k !== focus && has(k) && !pos.has(k));
    if (sibs.length) {
      let cur = Math.max(0, ...all().filter((p) => Math.abs(p.y) < 10).map((p) => p.x + CARD_W / 2)) + SIB_GAP;
      for (const sid of sibs) {
        const w = widthDown(sid, placed());
        placeDown(sid, cur + w / 2, 0, placed());
        edge(false, own.father, own.mother, sid, own.id);
        cur += w + SIB_GAP;
      }
    }
  }
  // D) the collateral branches of every ancestor union, left of the pyramid
  for (const aid of Object.keys(pedigree().paths)) {
    if (aid === focus) continue;
    const pf = parentFamily(aid);
    if (!pf) continue;
    const others = pf.children.filter((k) => k !== aid && has(k) && !pos.has(k));
    if (!others.length) continue;
    const childY = pos.get(aid)?.y ?? 0;
    let right = Math.min(...all().map((p) => p.x - CARD_W / 2)) - SIB_GAP * 2.2;
    for (const cid of [...others].reverse()) {
      const w = widthDown(cid, placed());
      placeDown(cid, right - w / 2, childY, placed());
      edge(false, pf.father, pf.mother, cid, pf.id, true);
      right -= w + SIB_GAP * 1.5;
    }
  }
  // E) people linked to nobody above
  let maxRight = Math.max(...all().map((p) => p.x + CARD_W / 2));
  for (const id of Object.keys(people)) {
    if (pos.has(id)) continue;
    maxRight += SIB_GAP + CARD_W;
    pos.set(id, { x: maxRight - CARD_W / 2, y: 0 });
  }
  const minX = Math.min(...all().map((p) => p.x - CARD_W / 2)), maxX = Math.max(...all().map((p) => p.x + CARD_W / 2));
  const minY = Math.min(...all().map((p) => p.y)), maxY = Math.max(...all().map((p) => p.y + CARD_H));
  const out: Record<string, Pt> = {};
  pos.forEach((p, id) => (out[id] = { x: p.x - minX + PAD, y: p.y - minY + PAD }));
  return { nodes: out, edges, w: maxX - minX + PAD * 2, h: maxY - minY + PAD * 2 };
}

const text = (x: number, y: number, s: string, size: number, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" ${extra}>${esc(s)}</text>`;
const marks = (x: number, y: number, p: Person, size: number) => `<text x="${x}" y="${y}" font-size="${size}">`
  + `<tspan style="fill:${female(p) ? FEMALE : MALE}" font-weight="700">${female(p) ? '♀' : '♂'} </tspan>`
  + `<tspan style="fill:${alive(p) ? '#10b981' : SUB}">${alive(p) ? '●' : '✝'} </tspan>${flags(p)}</text>`;

function drawTree() {
  const layout = treeLayout();
  const ped = pedigree();
  nodes = {};
  box = { w: layout.w, h: layout.h };
  let out = '';
  const shade = (id: any, fallback: string) => color(shadeOf(ped.paths[id] ?? fallback));
  const line = (d: string, c: string, on: boolean) => on
    ? `<path d="${d}" fill="none" stroke="${c}" stroke-opacity=".22" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${c}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`
    : `<path d="${d}" fill="none" stroke="${LINE}" stroke-width="1.5"/>`;
  const drawn = new Set<string>();
  // the uncoloured lines first, so a pedigree line is never crossed out
  for (const e of [...layout.edges].sort((a, b) => Number(ped.fams.has(a.family)) - Number(ped.fams.has(b.family)))) {
    const f = e.father ? layout.nodes[e.father] : undefined;
    const m = e.mother ? layout.nodes[e.mother] : undefined;
    const inPed = ped.fams.has(e.family);
    if (e.couple) {
      const key = `cp:${e.father}:${e.mother}`;
      if (!f || !m || drawn.has(key)) continue;
      drawn.add(key);
      const y = f.y + CARD_H / 2, x1 = Math.min(f.x, m.x) + CARD_W / 2, x2 = Math.max(f.x, m.x) - CARD_W / 2;
      if (inPed) {
        const mid = (x1 + x2) / 2, cf = shade(e.father, 'F');
        out += line(`M${x1} ${y}H${mid}`, cf, true) + line(`M${mid} ${y}H${x2}`, shade(e.mother, 'M'), true)
          + `<circle cx="${mid}" cy="${y}" r="3.4" fill="#f8fafc" stroke="${cf}" stroke-width="1.5"/>`;
      } else out += line(`M${x1} ${y}H${x2}`, LINE, false);
    } else {
      const c = e.child ? layout.nodes[e.child] : undefined;
      const key = `ch:${e.family}:${e.child}`;
      if (!c || (!f && !m) || drawn.has(key)) continue;
      drawn.add(key);
      const one = (f ?? m)!;
      const sx = f && m ? (f.x + m.x) / 2 : one.x;
      const sy = f && m ? f.y + CARD_H / 2 : one.y + CARD_H;
      const my = e.collateral ? c.y - 22 : sy + (c.y - sy) * 0.56;
      const on = inPed && e.child! in ped.paths;
      const col = e.child === focusId ? AMBER : shade(e.child, 'F');
      out += line(`M${sx} ${sy}V${my}H${c.x}V${c.y}`, col, on) + (on ? `<circle cx="${c.x}" cy="${c.y}" r="3" fill="${col}"/>` : '');
    }
  }
  for (const [id, at] of Object.entries(layout.nodes) as [string, Pt][]) {
    const p = people[id];
    const focus = id === focusId, path = ped.paths[id], inPed = path !== undefined, gender = female(p) ? FEMALE : MALE;
    const edge = id === hit || focus ? AMBER : inPed ? gender : LINE;
    nodes[id] = { x: at.x, y: at.y + CARD_H / 2 };
    out += `<g data-id="${esc(id)}" transform="translate(${at.x - CARD_W / 2} ${at.y})">`
      + `<rect width="${CARD_W}" height="${CARD_H}" rx="10" fill="${focus ? '#1a2336' : inPed ? '#151d2e' : '#121824'}" stroke="${edge}" stroke-width="${id === hit || focus ? 2.5 : 1.5}" ${String(p.isUnknownAncestor) === 'true' ? 'stroke-dasharray="8 5"' : ''}/>`
      + (inPed ? `<path d="M10 1.5H${CARD_W - 10}" stroke="${color(shadeOf(path))}" stroke-width="3"/>` : '')
      + `<circle cx="87" cy="22" r="13" fill="#0f172a" stroke="${focus ? AMBER : inPed ? gender : LINE}" stroke-width="2"/>`
      + text(87, 23, initials(p), 10, 'font-weight="700"')
      + text(87, 46, truncate(short(p), 24), 12, 'font-weight="700"')
      + marks(87, 64, p, 11)
      + text(45, 84, '★ ' + born(p), 9.8) + text(129, 84, '✝ ' + died(p), 9.8)
      + text(45, 101, truncate('📍' + birthPlace(p), 17), 9.8) + text(129, 101, truncate('🪦' + deathPlace(p), 17), 9.8)
      + `</g>`;
  }
  return out;
}

/** Ahnentafel slots (1 = focus, 2n = father, 2n+1 = mother) up to [gens]. */
function fanSlots() {
  const slots: Record<number, string> = {};
  const go = (id: any, ahn: number, g: number, seen: string[]) => {
    if (!has(id) || g > gens || seen.includes(id)) return;
    slots[ahn] = id;
    const pf = parentFamily(id);
    if (!pf) return;
    go(pf.father, ahn * 2, g + 1, [...seen, id]);
    go(pf.mother, ahn * 2 + 1, g + 1, [...seen, id]);
  };
  go(focusId, 1, 1, []);
  return slots;
}
const ahnPath = (ahn: number) => ahn.toString(2).slice(1).replace(/0/g, 'F').replace(/1/g, 'M');

function drawFan() {
  const slots = fanSlots();
  const outer = FAN_RINGS[gens - 1][1], c = outer + 50;
  box = { w: c * 2, h: outer + 220 };
  nodes = {};
  const at = (r: number, deg: number) => ({ x: c + r * Math.cos((deg * Math.PI) / 180), y: c + r * Math.sin((deg * Math.PI) / 180) });
  let out = '';
  for (let g = gens; g >= 2; g--) {
    const [r0, r1] = FAN_RINGS[g - 1];
    const count = 1 << (g - 1), span = FAN_SPAN / count;
    const [nameSize, markSize, lh, nameChars, placeChars] = RING_TEXT[g - 2];
    for (let i = 0; i < count; i++) {
      const ahn = count + i, id = slots[ahn], p = id ? people[id] : null;
      const shade = shadeOf(ahnPath(ahn));
      const a0 = FAN_START + i * span, a1 = a0 + span, mid = a0 + span / 2;
      const pt = (r: number, a: number) => `${at(r, a).x} ${at(r, a).y}`;
      const d = `M${pt(r1, a0)}A${r1} ${r1} 0 0 1 ${pt(r1, a1)}L${pt(r0, a1)}A${r0} ${r0} 0 0 0 ${pt(r0, a0)}Z`;
      const paint = !p ? '#0f1523' : colorMode ? color(shade) : fill(shade);
      out += `<g ${id ? `data-id="${esc(id)}"` : ''}><path d="${d}" fill="${paint}" stroke="${id && id === hit ? AMBER : '#0b0f17'}" stroke-width="${id && id === hit ? 3 : 1.5}"/>`;
      if (p) {
        const m = at((r0 + r1) / 2, mid);
        nodes[id] = m;
        // tangential in the inner rings, radial in the narrow outer ones
        let turn = g <= 3 ? mid + 90 : mid;
        if (((turn % 360) + 360) % 360 > 90 && ((turn % 360) + 360) % 360 < 270) turn += 180;
        const rows = [
          (y: number) => text(0, y, truncate(short(p), nameChars), nameSize, 'font-weight="700" style="fill:#fff"'),
          (y: number) => marks(0, y, p, markSize),
          (y: number) => text(0, y, `★${born(p)} ✝${died(p)}`, markSize),
          (y: number) => text(0, y, truncate('📍' + birthPlace(p), placeChars), markSize),
        ];
        const fit = g >= 7 ? 2 : rows.length;
        out += `<g transform="translate(${m.x} ${m.y}) rotate(${turn})">${rows.slice(0, fit).map((row, k) => row((k - (fit - 1) / 2) * lh)).join('')}</g>`;
      }
      out += '</g>';
    }
  }
  const p = people[focusId];
  if (p) {
    nodes[focusId] = { x: c, y: c };
    out += `<g data-id="${esc(focusId)}"><circle cx="${c}" cy="${c}" r="${FAN_RINGS[0][1]}" fill="#1a2336" stroke="${AMBER}" stroke-width="2.5"/>`
      + text(c, c - 18, truncate(short(p), 20), 13, 'font-weight="700"') + marks(c, c, p, 11) + text(c, c + 18, `★${born(p)} ✝${died(p)}`, 10) + '</g>';
  }
  return out;
}

function apply() {
  world.setAttribute('transform', `translate(${tf.x} ${tf.y}) scale(${tf.s})`);
  const pct = tf.s * 100;
  $('#pct').textContent = `${pct >= 10 ? Math.round(pct) : pct.toFixed(2)}%`;
}
function draw() {
  if (view !== 'json') world.innerHTML = view === 'fan' ? drawFan() : drawTree();
  apply();
}
function fit() {
  const w = stage.clientWidth, h = stage.clientHeight, bw = Math.max(120, box.w), bh = Math.max(120, box.h);
  const s = Math.max(0.0005, Math.min(1.2, (w - 32) / bw, (h - 32) / bh));
  tf = { x: w / 2 - (box.w / 2) * s, y: h / 2 - (box.h / 2) * s, s };
  apply();
}
function center(id: string, s: number) {
  const p = nodes[id];
  if (!p) return;
  tf = { x: stage.clientWidth / 2 - p.x * s, y: stage.clientHeight / 2 - p.y * s, s };
  apply();
}
function zoom(k: number, x = stage.clientWidth / 2, y = stage.clientHeight / 2) {
  const s = clamp(tf.s * k, 0.0005, 4);
  tf = { x: x - ((x - tf.x) * s) / tf.s, y: y - ((y - tf.y) * s) / tf.s, s };
  apply();
}

function load() {
  const tree = data.trees[data.activeFamilyId];
  people = {};
  for (const [id, p] of Object.entries<any>(tree.people)) people[id] = { ...p, id };
  families = Object.entries<any>(tree.families ?? {}).map(([id, f]) => ({ id: f.id ?? id, father: f.father || null, mother: f.mother || null, children: f.children ?? [] }));
  focusId = has(tree.focusId) ? tree.focusId : Object.keys(people)[0];
  hit = '';
  $('#count').textContent = `${Object.keys(people).length} people`;
  $('#family').innerHTML = Object.entries<any>(data.trees).map(([id, t]) => `<option value="${esc(id)}">${esc(t.name || id)}</option>`).join('');
  $('#family').value = data.activeFamilyId;
  $('#focus').innerHTML = Object.values(people).sort((a, b) => label(a).localeCompare(label(b))).map((p) => `<option value="${esc(p.id)}">${esc(label(p))}</option>`).join('');
  $('#focus').value = focusId;
  redraw();
}
function redraw() {
  $('#person').hidden = true;
  draw();
  fit();
}
function show(next: string) {
  view = next;
  document.querySelectorAll<HTMLElement>('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  document.querySelectorAll<HTMLElement>('.fanonly').forEach((e) => (e.hidden = view !== 'fan'));
  $('#json').hidden = view !== 'json';
  $('#dock').hidden = view === 'json';
  $('#palette').hidden = true;
  if (data) redraw();
}
const focusOn = (id: string) => {
  focusId = id;
  $('#focus').value = id;
  redraw();
};

function details(id: string) {
  const p = people[id], box2 = $('#person');
  box2.innerHTML = `<strong>${esc(label(p))}</strong><p>${female(p) ? '♀' : '♂'} ${alive(p) ? '● Alive' : '✝ Deceased'} ${flags(p)}</p>`
    + `<p>★${esc(born(p))} ✝${esc(died(p))}</p><p>📍${esc(birthPlace(p))} 🪦${esc(deathPlace(p))}</p>`
    + (p.notes ? `<p>${esc(p.notes)}</p>` : '') + `<div class="row"><button data-focus>Set as Focus</button><button data-close>Close</button></div>`;
  box2.querySelector('[data-focus]').onclick = () => focusOn(id);
  box2.querySelector('[data-close]').onclick = () => (box2.hidden = true);
  box2.hidden = false;
}

function palette() {
  const box2 = $('#palette');
  const preset = PRESETS.findIndex((p) => p[1] === father && p[2] === mother);
  box2.innerHTML = `<strong>Lineage Color Palette</strong><select>${preset < 0 ? '<option>Custom</option>' : ''}${PRESETS.map((p, i) => `<option value="${i}" ${i === preset ? 'selected' : ''}>${esc(p[0])}</option>`).join('')}</select>`
    + `<label><input type="color" data-side="F" value="${father}">Father's Line</label><label><input type="color" data-side="M" value="${mother}">Mother's Line</label>`;
  box2.querySelector('select').onchange = (e: any) => { [, father, mother] = PRESETS[e.target.value]; draw(); palette(); };
  box2.querySelectorAll('input').forEach((input: any) => (input.onchange = () => {
    if (input.dataset.side === 'F') father = input.value; else mother = input.value;
    draw();
    palette();
  }));
}

document.querySelectorAll<HTMLElement>('[data-view]').forEach((b) => (b.onclick = () => show(b.dataset.view!)));
$('#family').onchange = (e: any) => { data.activeFamilyId = e.target.value; load(); };
$('#focus').onchange = (e: any) => focusOn(e.target.value);
$('#gens').onchange = (e: any) => { gens = Number(e.target.value); redraw(); };
$('#color').onclick = () => {
  colorMode = !colorMode;
  $('#color').textContent = colorMode ? 'Color Mode' : 'Classic';
  $('#color').classList.toggle('on', colorMode);
  draw();
};
$('#copy').onclick = () => navigator.clipboard.writeText($('#json pre').textContent);
$('#dock').onclick = (e: any) => {
  const act = e.target.dataset?.dock;
  if (act === 'palette') { $('#palette').hidden = !$('#palette').hidden; palette(); }
  if (act === 'center') center(focusId, 0.9);
  if (act === 'fit') fit();
  if (act === 'in') zoom(1.25);
  if (act === 'out') zoom(0.8);
};
$('#search').oninput = () => {
  const q = $('#search').value.trim().toLowerCase();
  if (!q) { hit = ''; draw(); }
  const found = q ? Object.values(people).filter((p) => `${str(p, 'name')} ${str(p, 'firstName')}`.toLowerCase().includes(q)).slice(0, 12) : [];
  $('#hits').innerHTML = found.map((p) => `<div data-hit="${esc(p.id)}">${esc(label(p))}<span>${esc(str(p, 'birthYear') || (alive(p) ? 'Alive' : 'Deceased'))}</span></div>`).join('');
};
$('#hits').onclick = (e: any) => {
  const id = e.target.closest('[data-hit]')?.dataset.hit;
  if (!id) return;
  $('#search').value = label(people[id]);
  $('#hits').innerHTML = '';
  if (view === 'json') show('tree');
  hit = id;
  draw();
  center(id, Math.max(tf.s, 0.85));
};

// drag to pan, wheel or two fingers to zoom, tap a person for the details
const pointers = new Map<number, Pt>();
let moved = 0, pressed: any = null;
const local = (e: any) => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
stage.addEventListener('pointerdown', (e: any) => {
  if (!pointers.size) { moved = 0; pressed = e.target.closest('[data-id]'); }
  pointers.set(e.pointerId, local(e));
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', (e: any) => {
  const was = pointers.get(e.pointerId);
  if (!was) return;
  const now = local(e);
  pointers.set(e.pointerId, now);
  moved += Math.hypot(now.x - was.x, now.y - was.y);
  const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)?.[1];
  if (other) {
    const before = Math.hypot(was.x - other.x, was.y - other.y);
    if (before) zoom(Math.hypot(now.x - other.x, now.y - other.y) / before, (now.x + other.x) / 2, (now.y + other.y) / 2);
    moved += 10;
  } else {
    tf.x += now.x - was.x;
    tf.y += now.y - was.y;
    apply();
  }
});
const up = (e: any) => {
  if (!pointers.delete(e.pointerId) || pointers.size) return;
  if (e.type === 'pointerup' && moved < 6 && pressed) details(pressed.dataset.id);
};
stage.addEventListener('pointerup', up);
stage.addEventListener('pointercancel', up);
stage.addEventListener('wheel', (e: any) => {
  e.preventDefault();
  const at = local(e);
  zoom(e.deltaY < 0 ? 1.13 : 0.88, at.x, at.y);
}, { passive: false });

show('tree');
fetch('heritage.data.json').then((r) => {
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}).then((raw) => {
  data = JSON.parse(raw);
  if (!data.trees[data.activeFamilyId]) data.activeFamilyId = Object.keys(data.trees)[0];
  $('#json pre').textContent = JSON.stringify(data, null, 2);
  $('#status').hidden = true;
  load();
}).catch((e) => ($('#status').textContent = `The family tree did not load: ${e.message}`));
