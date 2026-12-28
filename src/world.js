// Построение мира: стены с дверными проёмами, перекрытия, лестницы, мебель, двор.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  ROOMS, CORRIDORS, STAIRS, SLAB_HOLES, ROOF_HOLES, RAILINGS, KEYS, NOTES,
  LOCKED_DOORS, CAT, FLOOR_H, DOOR_H, ARCH_H, MAIN_DOOR_H, GROUNDS,
} from './layout.js';

const WALL_T = 0.2;

function mergeIntervals(segs) {
  if (!segs.length) return [];
  const s = segs.slice().sort((a, b) => a[0] - b[0]);
  const out = [s[0].slice()];
  for (let i = 1; i < s.length; i++) {
    const last = out[out.length - 1];
    if (s[i][0] <= last[1] + 0.011) last[1] = Math.max(last[1], s[i][1]);
    else out.push(s[i].slice());
  }
  return out;
}

function subtractIntervals(base, cuts) {
  let res = base;
  for (const [ca, cb] of cuts) {
    const next = [];
    for (const [a, b] of res) {
      if (cb <= a || ca >= b) { next.push([a, b]); continue; }
      if (ca > a) next.push([a, ca]);
      if (cb < b) next.push([cb, b]);
    }
    res = next;
  }
  return res;
}

// Разрезание прямоугольника на ячейки без учёта отверстий + слияние соседей
function decompose(x0, z0, x1, z1, holes) {
  const xs = new Set([x0, x1]);
  const zs = new Set([z0, z1]);
  for (const h of holes) {
    if (h.x0 > x0 && h.x0 < x1) xs.add(h.x0);
    if (h.x1 > x0 && h.x1 < x1) xs.add(h.x1);
    if (h.z0 > z0 && h.z0 < z1) zs.add(h.z0);
    if (h.z1 > z0 && h.z1 < z1) zs.add(h.z1);
  }
  const X = [...xs].sort((a, b) => a - b);
  const Z = [...zs].sort((a, b) => a - b);
  const cells = [];
  for (let i = 0; i < X.length - 1; i++) {
    for (let j = 0; j < Z.length - 1; j++) {
      const cx = (X[i] + X[i + 1]) / 2;
      const cz = (Z[j] + Z[j + 1]) / 2;
      if (holes.some((h) => cx > h.x0 && cx < h.x1 && cz > h.z0 && cz < h.z1)) continue;
      cells.push([X[i], Z[j], X[i + 1], Z[j + 1]]);
    }
  }
  // слияние в строки, затем столбцы
  const rows = new Map();
  for (const c of cells) {
    const k = `${c[1]}:${c[3]}`;
    if (!rows.has(k)) rows.set(k, []);
    rows.get(k).push([c[0], c[2]]);
  }
  const mergedRows = [];
  for (const [k, ivs] of rows) {
    const [za, zb] = k.split(':').map(Number);
    for (const [a, b] of mergeIntervals(ivs.map((v) => [v[0], v[1]]))) mergedRows.push([a, za, b, zb]);
  }
  const cols = new Map();
  for (const r of mergedRows) {
    const k = `${r[0]}:${r[2]}`;
    if (!cols.has(k)) cols.set(k, []);
    cols.get(k).push([r[1], r[3]]);
  }
  const out = [];
  for (const [k, ivs] of cols) {
    const [xa, xb] = k.split(':').map(Number);
    for (const [a, b] of mergeIntervals(ivs)) out.push([xa, a, xb, b]);
  }
  return out;
}

export function buildWorld(scene) {
  const group = new THREE.Group();
  const colliders = [];      // {box, active}
  const groundBoxes = [];    // Box3 — для определения пола
  const interactables = [];
  const doors = [];
  const lights = [];
  const buckets = new Map();      // color -> geometry[]
  const basicBuckets = new Map(); // emissive color -> geometry[]
  const signTextures = [];

  const mat4 = new THREE.Matrix4();
  let yOff = 0; // сдвиг по этажу для мебели (0 — строительные конструкции)

  function pushGeo(map, key, geo) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(geo);
  }

  // Прямоугольник по диагонали (x0,z0)-(x1,z1), низ y0, высота h
  function put(x0, z0, x1, z1, y0, h, color, opts = {}) {
    y0 += yOff;
    const w = Math.abs(x1 - x0), d = Math.abs(z1 - z0);
    if (w < 0.0001 || d < 0.0001 || h < 0.0001) return null;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, cy = y0 + h / 2;
    const geo = new THREE.BoxGeometry(w, h, d);
    geo.translate(cx, cy, cz);
    const em = opts.emissive;
    pushGeo(em ? basicBuckets : buckets, em || color, geo);
    if (opts.solid) {
      const ch = opts.cH || h;
      colliders.push({
        box: new THREE.Box3(
          new THREE.Vector3(Math.min(x0, x1), y0, Math.min(z0, z1)),
          new THREE.Vector3(Math.max(x0, x1), y0 + ch, Math.max(z0, z1)),
        ),
        active: true,
      });
    }
    if (opts.ground !== false && h > 0.05) {
      groundBoxes.push(new THREE.Box3(
        new THREE.Vector3(Math.min(x0, x1), y0, Math.min(z0, z1)),
        new THREE.Vector3(Math.max(x0, x1), y0 + h, Math.max(z0, z1)),
      ));
    }
    return geo;
  }

  function solid(x0, z0, x1, z1, y0, h, color, opts = {}) {
    return put(x0, z0, x1, z1, y0, h, color, { ...opts, solid: true });
  }

  // ---------- Стены ----------
  const lines = new Map(); // "axis:pos:y0:h" -> {axis,pos,y0,h,segs:[]}
  const gapsByLine = new Map(); // "axis:pos:y0" -> [{a,b,top}]

  function addSeg(axis, pos, y0, h, a, b) {
    if (b - a < 0.02) return;
    const k = `${axis}:${pos}:${y0}:${h}`;
    if (!lines.has(k)) lines.set(k, { axis, pos, y0, h, segs: [] });
    lines.get(k).segs.push([a, b]);
  }

  function addGap(axis, pos, y0, a, b, top) {
    const k = `${axis}:${pos}:${y0}`;
    if (!gapsByLine.has(k)) gapsByLine.set(k, []);
    gapsByLine.get(k).push({ a, b, top });
  }

  const isPerim = (axis, pos) =>
    (axis === 'x' && (pos === 0 || pos === 60)) || (axis === 'z' && (pos === 0 || pos === 38));

  // Периметр (оба этажа)
  for (let f = 0; f < 2; f++) {
    const y0 = f * FLOOR_H;
    addSeg('x', 0, y0, FLOOR_H, 0, 38);
    addSeg('x', 60, y0, FLOOR_H, 0, 38);
    addSeg('z', 0, y0, FLOOR_H, 0, 60);
    addSeg('z', 38, y0, FLOOR_H, 0, 60);
  }

  // Комната -> стены с проёмами
  for (const r of ROOMS) {
    const y0 = r.f * FLOOR_H;
    const h = r.h || FLOOR_H;
    const sides = [
      { side: 'N', axis: 'z', pos: r.z0, a: r.x0, b: r.x1, out: -1 },
      { side: 'S', axis: 'z', pos: r.z1, a: r.x0, b: r.x1, out: 1 },
      { side: 'W', axis: 'x', pos: r.x0, a: r.z0, b: r.z1, out: -1 },
      { side: 'E', axis: 'x', pos: r.x1, a: r.z0, b: r.z1, out: 1 },
    ];
    for (const s of sides) {
      if (isPerim(s.axis, s.pos)) continue;
      addSeg(s.axis, s.pos, y0, h, s.a, s.b);
    }
    for (const d of r.doors || []) {
      const s = sides.find((q) => q.side === d.side);
      const a = d.at - d.w / 2, b = d.at + d.w / 2;
      const top = d.main ? MAIN_DOOR_H : d.arch ? ARCH_H : DOOR_H;
      addGap(s.axis, s.pos, y0, a, b, top);
      if (isPerim(s.axis, s.pos)) addSeg(s.axis, s.pos, y0, h, s.a, s.b); // периметр с проёмом
    }
  }

  // Высокие стены спортзала (2 света) — вручную, чтобы не задеть лестничную клетку
  addSeg('x', 48, 0, 7, 0, 15);
  addSeg('z', 15, 0, 7, 48, 60);

  // Сборка: объединение, вычитание более высоких стен, пробивка проёмов
  const byPos = new Map();
  for (const [k, g] of lines) {
    const pk = `${g.axis}:${g.pos}`;
    if (!byPos.has(pk)) byPos.set(pk, []);
    byPos.get(pk).push(g);
  }
  const headers = []; // проёмы: перемычки
  for (const [pk, groups] of byPos) {
    groups.sort((a, b) => b.h - a.h);
    // более высокая стена покрывает нижнюю (одинаковый y0)
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        if (groups[j].y0 === groups[i].y0 && groups[j].h < groups[i].h) {
          groups[j].segs = subtractIntervals(mergeIntervals(groups[j].segs), mergeIntervals(groups[i].segs));
        }
      }
    }
    // проёмы
    const gk = `${pk}:`;
    for (const [gk2, gaps] of gapsByLine) {
      if (!gk2.startsWith(gk)) continue;
      const y0 = Number(gk2.split(':')[2]);
      const applicable = groups.filter((g) => g.y0 === y0);
      if (!applicable.length) continue;
      const maxH = Math.max(...applicable.map((g) => g.h));
      for (const gp of gaps) {
        for (const g of applicable) g.segs = subtractIntervals(g.segs, [[gp.a, gp.b]]);
        const [axis, pos] = pk.split(':');
        headers.push({ axis, pos: Number(pos), y0, top: gp.top, h: maxH, a: gp.a, b: gp.b });
      }
    }
    // эмиссия коробок
    for (const g of groups) {
      for (const [a, b] of mergeIntervals(g.segs)) {
        if (g.axis === 'x') put(g.pos - WALL_T / 2, a, g.pos + WALL_T / 2, b, g.y0, g.h, '#3a4150', { solid: true, ground: false });
        else put(a, g.pos - WALL_T / 2, b, g.pos + WALL_T / 2, g.y0, g.h, '#3a4150', { solid: true, ground: false });
      }
    }
  }
  // перемычки над проёмами
  for (const h of headers) {
    const hh = h.y0 + h.h - h.top;
    if (hh < 0.03) continue;
    if (h.axis === 'x') put(h.pos - WALL_T / 2, h.a, h.pos + WALL_T / 2, h.b, h.top, hh, '#3a4150', { solid: false, ground: false });
    else put(h.a, h.pos - WALL_T / 2, h.b, h.pos + WALL_T / 2, h.top, hh, '#3a4150', { solid: false, ground: false });
  }

  // ---------- Полы, перекрытия, крыша ----------
  // Этаж 1: сплошная плита
  put(-0.1, -0.1, 60.1, 38.1, -0.12, 0.12, '#2e323a', { solid: false });
  // Грунт вокруг здания (полосами, без захода под фундамент)
  const G = GROUNDS;
  put(G.x0, G.z0, G.x1, 0, -0.12, 0.12, '#23262d', { solid: false });
  put(G.x0, 0, 0, 38, -0.12, 0.12, '#23262d', { solid: false });
  put(60, 0, G.x1, 38, -0.12, 0.12, '#23262d', { solid: false });
  put(G.x0, 38, G.x1, G.z1, -0.12, 0.12, '#23262d', { solid: false });

  // Плиты перекрытия (2 этаж) и потолок под ним
  for (const [x0, z0, x1, z1] of decompose(0, 0, 60, 38, SLAB_HOLES)) {
    put(x0, z0, x1, z1, FLOOR_H - 0.15, 0.15, '#2e323a', { solid: false });
  }
  // Крыша
  const roofHoles = [...ROOF_HOLES, ...SLAB_HOLES.filter((h) => h.x0 === 22.5 || h.x0 === 24)];
  for (const [x0, z0, x1, z1] of decompose(0, 0, 60, 38, roofHoles)) {
    put(x0, z0, x1, z1, 7, 0.16, '#262a31', { solid: false, ground: false });
  }
  // Стекло над вторым светом
  for (const h of SLAB_HOLES.filter((q) => q.x0 >= 22 && q.z0 >= 26)) {
    put(h.x0, h.z0, h.x1, h.z1, 7, 0.1, '#8fb6d8', { emissive: '#3d5a74', solid: false, ground: false });
  }

  // Покрытие полов по зонам
  function plate(rect, f, color) {
    const y0 = f * FLOOR_H;
    const holes = f === 1 ? SLAB_HOLES : [];
    for (const [x0, z0, x1, z1] of decompose(rect.x0, rect.z0, rect.x1, rect.z1, holes)) {
      put(x0 + 0.02, z0 + 0.02, x1 - 0.02, z1 - 0.02, y0, 0.02, color, { solid: false });
    }
  }
  for (const r of ROOMS) {
    if (r.id === 'court') continue;
    plate(r, r.f, r.cat === 'sport' ? '#4a382b' : CAT[r.cat]);
  }
  for (const c of CORRIDORS) plate(c, c.f, CAT.corr);
  plate({ x0: 16, z0: 26, x1: 44, z1: 38 }, 1, CAT.service); // галерея над фойе
  // Двор: газон
  put(16, 0, 44, 14, 0.0, 0.03, CAT.yard, { solid: false });
  // Тропинки и площади снаружи
  put(14, 38, 46, 52, 0.0, 0.02, '#33373f', { solid: false });   // входная площадь
  put(27, 38, 33, 56, 0.0, 0.03, '#3d4149', { solid: false });   // дорожка к воротам
  put(-6, 40, 12, 54, 0.0, 0.02, '#26402f', { solid: false });   // сквер
  put(48, 40, 66, 54, 0.0, 0.02, '#2c2f36', { solid: false });   // спортплощадка

  // ---------- Лестницы ----------
  for (const st of STAIRS) {
    const rise = (st.topY - st.floorY) / st.steps;
    const run = st.steps * st.depth;
    const xEnd = st.dir > 0 ? st.x0 + run : st.x0 - run;

    // ступени (сплошные — боковина выглядит как единый марш)
    for (let i = 0; i < st.steps; i++) {
      const a = st.dir > 0 ? st.x0 + i * st.depth : st.x0 - (i + 1) * st.depth;
      const top = st.floorY + (i + 1) * rise;
      put(a, st.z, a + st.depth, st.z + st.width, st.floorY, top - st.floorY, '#454b57', { solid: true });
    }

    // перила: наклонный поручень + стойки по ступеням
    const ang = Math.atan2(st.topY - st.floorY, run) * (st.dir > 0 ? 1 : -1);
    for (const zz of [st.z - 0.09, st.z + st.width + 0.09]) {
      const rail = new THREE.BoxGeometry(run + 0.5, 0.08, 0.08);
      rail.rotateZ(ang);
      rail.translate((st.x0 + xEnd) / 2, (st.floorY + st.topY) / 2 + 1.02, zz);
      pushGeo(buckets, '#9aa2ae', rail);
      for (let i = 0; i <= st.steps; i += 3) {
        const px = st.dir > 0 ? st.x0 + i * st.depth : st.x0 - i * st.depth;
        const stepTop = st.floorY + Math.min(i + 1, st.steps) * rise;
        put(px - 0.035, zz - 0.035, px + 0.035, zz + 0.035, stepTop, 1.0, '#9aa2ae', { solid: false, ground: false });
      }
    }
  }

  // ---------- Ограждения проёмов (2 этаж) ----------
  for (const r of RAILINGS) {
    const y0 = FLOOR_H;
    const horiz = Math.abs(r.x1 - r.x0) > Math.abs(r.z1 - r.z0);
    if (horiz) {
      put(r.x0, r.z0 - 0.02, r.x1, r.z0 + 0.02, y0, 1.05, '#6d7686', { solid: true, ground: false, cH: 1.05 });
      put(r.x0, r.z0 - 0.03, r.x1, r.z0 + 0.03, y0 + 1.05, 0.06, '#aab2c0', { solid: false, ground: false });
    } else {
      put(r.x0 - 0.02, r.z0, r.x0 + 0.02, r.z1, y0, 1.05, '#6d7686', { solid: true, ground: false, cH: 1.05 });
      put(r.x0 - 0.03, r.z0, r.x0 + 0.03, r.z1, y0 + 1.05, 0.06, '#aab2c0', { solid: false, ground: false });
    }
  }

  // ---------- Двери ----------
  function makeSignTexture(line1, line2) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = line2 ? 160 : 110;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#171b23';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = line2 ? '#ff6a6a' : '#b9c0cc';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, cv.width - 8, cv.height - 8);
    ctx.textAlign = 'center';
    ctx.fillStyle = line2 ? '#ff8a8a' : '#e8ecf2';
    let fontPx = 48;
    ctx.font = `bold ${fontPx}px system-ui, sans-serif`;
    const maxW = cv.width - 60;
    if (ctx.measureText(line1).width > maxW) {
      fontPx = Math.max(24, Math.floor((fontPx * maxW) / ctx.measureText(line1).width));
      ctx.font = `bold ${fontPx}px system-ui, sans-serif`;
    }
    ctx.fillText(line1, cv.width / 2, line2 ? 66 : 70);
    if (line2) {
      ctx.font = 'bold 36px system-ui, sans-serif';
      ctx.fillStyle = '#ffb3b3';
      ctx.fillText(line2, cv.width / 2, 126);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    signTextures.push(tex);
    return tex;
  }

  function sideInfo(r, d) {
    switch (d.side) {
      case 'N': return { axis: 'z', pos: r.z0, out: -1, at: d.at };
      case 'S': return { axis: 'z', pos: r.z1, out: 1, at: d.at };
      case 'W': return { axis: 'x', pos: r.x0, out: -1, at: d.at };
      default: return { axis: 'x', pos: r.x1, out: 1, at: d.at };
    }
  }

  function addDoor(r, d) {
    const s = sideInfo(r, d);
    const y0 = r.f * FLOOR_H;
    const h = d.main ? MAIN_DOOR_H : d.arch ? ARCH_H : DOOR_H;
    const w = d.w;
    const a = d.at - w / 2, b = d.at + w / 2;
    const leafColor = d.locked ? '#6e3530' : d.main ? '#4e5a68' : '#6b5744';

    // направление наружу (в коридор) и «в комнату»
    const outX = s.axis === 'x' ? s.out : 0;
    const outZ = s.axis === 'z' ? s.out : 0;
    const dIn = { x: -outX, z: -outZ }; // в комнату

    // Петлю выносим на внутреннюю (комнатную) грань стены, а створку в ней —
    // на ту же величину назад. Закрытая створка остаётся по центру проёма,
    // а распахнутая ложится вплотную к стене и не тонет в её текстуре.
    const hingeOff = WALL_T / 2 + 0.012;
    const hX = s.axis === 'x' ? dIn.x * hingeOff : 0;
    const hZ = s.axis === 'z' ? dIn.z * hingeOff : 0;

    // створки (обычные — распахнуты, запертые — закрыты)
    const leaves = [];
    const mkLeaf = (edge, width) => {
      const hinge = new THREE.Group();
      const dirToOther = edge === a ? 1 : -1;
      let mesh;
      if (s.axis === 'x') {
        hinge.position.set(s.pos + hX, y0, edge);
        mesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.05, h - 0.06, width),
          new THREE.MeshLambertMaterial({ color: leafColor }),
        );
        mesh.position.set(-hX, (h - 0.06) / 2, dirToOther * width / 2);
      } else {
        hinge.position.set(edge, y0, s.pos + hZ);
        mesh = new THREE.Mesh(
          new THREE.BoxGeometry(width, h - 0.06, 0.05),
          new THREE.MeshLambertMaterial({ color: leafColor }),
        );
        mesh.position.set(dirToOther * width / 2, (h - 0.06) / 2, -hZ);
      }
      hinge.add(mesh);
      group.add(hinge);
      leaves.push(hinge);
      return { hinge, dirToOther, mesh };
    };

    const openAngle = (leaf) => {
      let c;
      if (s.axis === 'x') c = { x: 0, z: leaf.dirToOther };
      else c = { x: leaf.dirToOther, z: 0 };
      return Math.atan2(c.z * dIn.x - c.x * dIn.z, c.x * dIn.x + c.z * dIn.z);
    };

    if (d.main) {
      const half = w / 2;
      const l1 = mkLeaf(a, half);
      const l2 = mkLeaf(b, half);
      const door = {
        id: 'main', name: 'Главный вход', locked: false, open: false, p: 0, target: 0, angle: 0,
        leaves: [
          { g: l1.hinge, t: openAngle(l1) },
          { g: l2.hinge, t: openAngle(l2) },
        ],
        collider: null,
      };
      const cb = s.axis === 'x'
        ? new THREE.Box3(new THREE.Vector3(s.pos - 0.1, y0, a), new THREE.Vector3(s.pos + 0.1, y0 + h, b))
        : new THREE.Box3(new THREE.Vector3(a, y0, s.pos - 0.1), new THREE.Vector3(b, y0 + h, s.pos + 0.1));
      door.collider = { box: cb, active: true };
      colliders.push(door.collider);
      doors.push(door);
      const px = s.axis === 'x' ? s.pos + outX * 1.1 : d.at;
      const pz = s.axis === 'x' ? d.at : s.pos + outZ * 1.1;
      interactables.push({ type: 'door', door, pos: new THREE.Vector3(px, y0 + 1, pz), radius: 2.6, label: 'открыть дверь' });
      return;
    }

    if (d.locked || !d.arch) {
      const leaf = mkLeaf(d.locked ? a : a, w);
      const ang = openAngle(leaf);
      if (d.locked) {
        const door = {
          id: d.keyId, name: r.name, locked: true, keyId: d.keyId, open: false, p: 0, target: 0, angle: 0,
          leaves: [{ g: leaf.hinge, t: ang }], collider: null,
        };
        const cb = s.axis === 'x'
          ? new THREE.Box3(new THREE.Vector3(s.pos - 0.1, y0, a), new THREE.Vector3(s.pos + 0.1, y0 + h, b))
          : new THREE.Box3(new THREE.Vector3(a, y0, s.pos - 0.1), new THREE.Vector3(b, y0 + h, s.pos + 0.1));
        door.collider = { box: cb, active: true };
        colliders.push(door.collider);
        doors.push(door);
        // замок — светящаяся пластина
        const lockGeo = new THREE.BoxGeometry(0.07, 0.22, 0.14);
        const lx = s.axis === 'x' ? s.pos + outX * 0.12 : d.at + (w / 2 - 0.13);
        const lz = s.axis === 'x' ? d.at + (w / 2 - 0.13) : s.pos + outZ * 0.12;
        lockGeo.translate(lx, y0 + 1.0, lz);
        pushGeo(basicBuckets, '#ff4d4d', lockGeo);
        const px = s.axis === 'x' ? s.pos + outX * 1.0 : d.at;
        const pz = s.axis === 'x' ? d.at : s.pos + outZ * 1.0;
        interactables.push({
          type: 'door', door, pos: new THREE.Vector3(px, y0 + 1, pz), radius: 2.4,
          label: `открыть (${r.name})`,
        });
      } else {
        // обычная дверь: распахнута на старте, но игрок может закрыть/открыть её
        leaf.hinge.rotation.y = ang;
        const door = {
          id: `${r.id}:${d.side}:${d.at}`, name: r.name, locked: false,
          open: true, p: 1, target: 1, angle: ang,
          leaves: [{ g: leaf.hinge, t: ang }], collider: null,
        };
        const cb = s.axis === 'x'
          ? new THREE.Box3(new THREE.Vector3(s.pos - 0.1, y0, a), new THREE.Vector3(s.pos + 0.1, y0 + h, b))
          : new THREE.Box3(new THREE.Vector3(a, y0, s.pos - 0.1), new THREE.Vector3(b, y0 + h, s.pos + 0.1));
        door.collider = { box: cb, active: false };
        colliders.push(door.collider);
        doors.push(door);
        // точка взаимодействия — в проёме, чтобы дверь открывалась с обеих сторон
        const px = s.axis === 'x' ? s.pos : d.at;
        const pz = s.axis === 'x' ? d.at : s.pos;
        interactables.push({
          type: 'door', door, pos: new THREE.Vector3(px, y0 + 1, pz), radius: 2.2,
          label: `открыть: ${r.name}`,
        });
      }
    }

    // табличка над дверью
    const signName = d.main ? 'ГЛАВНЫЙ ВХОД' : r.name.toUpperCase();
    const tex = makeSignTexture(signName, d.locked ? '🔒 нужен ключ' : null);
    const tw = Math.min(3.4, Math.max(1.4, signName.length * 0.135));
    const th = d.locked ? 0.52 : 0.4;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(tw, th),
      new THREE.MeshBasicMaterial({ map: tex }),
    );
    const sy = y0 + 2.36 + th / 2;
    if (s.axis === 'x') {
      sign.position.set(s.pos + outX * 0.13, sy, d.at);
      sign.rotation.y = outX > 0 ? Math.PI / 2 : -Math.PI / 2;
    } else {
      sign.position.set(d.at, sy, s.pos + outZ * 0.13);
      sign.rotation.y = outZ > 0 ? 0 : Math.PI;
    }
    group.add(sign);
  }

  for (const r of ROOMS) for (const d of r.doors || []) addDoor(r, d);

  // ---------- Окна по периметру ----------
  const winWarm = '#ffd9a4', winCool = '#9fb6d8';
  function windowsFor(axis, pos, out, len) {
    for (let f = 0; f < 2; f++) {
      const y0 = f * FLOOR_H;
      const gaps = gapsByLine.get(`${axis}:${pos}:${y0}`) || [];
      let i = 0;
      for (let t = 3; t < len - 3; t += 4, i++) {
        if (t > 26 && t < 34 && axis === 'z' && pos === 38 && f === 0) continue; // вход
        if (gaps.some((g) => t > g.a - 1.4 && t < g.b + 1.4)) continue;
        const color = (i + f) % 3 === 0 ? winCool : winWarm;
        let geo;
        if (axis === 'x') {
          geo = new THREE.PlaneGeometry(1.6, 1.25);
          geo.rotateY(out > 0 ? Math.PI / 2 : -Math.PI / 2);
          geo.translate(pos + out * 0.115, y0 + 1.8, t);
        } else {
          geo = new THREE.PlaneGeometry(1.6, 1.25);
          geo.rotateY(out > 0 ? 0 : Math.PI);
          geo.translate(t, y0 + 1.8, pos + out * 0.115);
        }
        pushGeo(basicBuckets, color, geo);
      }
    }
  }
  windowsFor('x', 0, -1, 38);
  windowsFor('x', 60, 1, 38);
  windowsFor('z', 0, -1, 60);
  windowsFor('z', 38, 1, 60);

  // ---------- Освещение (лампы-плашки) ----------
  // Потолки: низ плиты перекрытия (3.35) и низ крыши (7.0).
  // Лампы вешаем только туда, где над точкой реально есть потолок.
  const ceilings = [];
  for (const [x0, z0, x1, z1] of decompose(0, 0, 60, 38, SLAB_HOLES)) {
    ceilings.push({ x0, z0, x1, z1, y: FLOOR_H - 0.15 });
  }
  const roofOpenings = [...ROOF_HOLES, ...SLAB_HOLES.filter((h) => h.x0 === 22.5 || h.x0 === 24)];
  for (const [x0, z0, x1, z1] of decompose(0, 0, 60, 38, roofOpenings)) {
    ceilings.push({ x0, z0, x1, z1, y: 7 });
  }
  function ceilY(x, z, minY) {
    let best = null;
    for (const c of ceilings) {
      if (x < c.x0 || x > c.x1 || z < c.z0 || z > c.z1) continue;
      if (c.y < minY) continue;
      if (best === null || c.y < best) best = c.y;
    }
    return best;
  }

  function lampRect(x0, z0, x1, z1, f) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const horiz = (x1 - x0) >= (z1 - z0);
    const w = horiz ? Math.min(4, (x1 - x0) * 0.5) : 1.1;
    const d = horiz ? 1.1 : Math.min(4, (z1 - z0) * 0.5);
    const cy = ceilY(cx, cz, f * FLOOR_H + 2.5);
    if (cy === null) return; // над проёмом — лампу не вешаем
    put(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2, cy - 0.06, 0.06, '#ffe7c4',
      { emissive: '#ffe7c4', solid: false, ground: false });
  }
  for (const c of CORRIDORS) {
    const horiz = (c.x1 - c.x0) >= (c.z1 - c.z0);
    if (horiz) for (let x = c.x0 + 3; x < c.x1; x += 6) lampRect(x - 1, c.z0 + 1.2, x + 1, c.z1 - 1.2, c.f);
    else for (let z = c.z0 + 3; z < c.z1; z += 6) lampRect(c.x0 + 1.2, z - 1, c.x1 - 1.2, z + 1, c.f);
  }
  for (const r of ROOMS) {
    if (r.id === 'court') continue;
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    const w = Math.min(1.8, (r.x1 - r.x0) * 0.3), d = Math.min(0.7, (r.z1 - r.z0) * 0.2);
    lampRect(cx - w, cz - d, cx + w, cz + d, r.f);
    if ((r.x1 - r.x0) > 8) {
      lampRect(cx - 3.5, cz - d, cx - 1.7, cz + d, r.f);
      lampRect(cx + 1.7, cz - d, cx + 3.5, cz + d, r.f);
    }
  }

  // Точечные источники: только в крупных помещениях, на уровне потолка
  const pointDefs = [
    [30, 34, 0, '#ffd9a8', 26, 14], // фойе (второй свет)
    [30, 16, 0, '#ffd9a8', 24, 14], // северный коридор
    [14, 23, 0, '#ffd9a8', 22, 13], // западный коридор
    [46, 23, 0, '#ffd9a8', 22, 13], // восточный коридор
    [30, 22, 0, '#ffd9a8', 20, 11], // гардероб
    [30, 16, 1, '#ffd9a8', 24, 14],
    [14, 25, 1, '#ffd9a8', 20, 12],
    [46, 30, 1, '#ffd9a8', 20, 12],
    [6, 7, 1, '#ffd9a8', 22, 12],   // актовый зал
    [54, 7, 0, '#ffd9a8', 24, 12],  // спортзал (двойной свет)
    [6, 29, 1, '#ffd9a8', 20, 11],  // библиотека
  ];
  for (const [x, z, f, c, int, dist] of pointDefs) {
    const cy = ceilY(x, z, f * FLOOR_H + 2.5);
    if (cy === null) continue;
    const l = new THREE.PointLight(c, int, dist, 2);
    l.position.set(x, cy - 0.35, z);
    group.add(l);
    lights.push(l);
  }

  // ---------- Мебель и декор по комнатам ----------
  const bookColors = ['#8a4a4a', '#4a6a8a', '#8a7a4a', '#4a8a6a', '#7a4a8a'];

  function deskRows(x0, z0, x1, z1, cols, rows, deskW, deskD, color = '#5a4a3a') {
    const mx = (x1 - x0 - cols * deskW) / (cols + 1);
    const mz = (z1 - z0 - rows * deskD) / (rows + 1);
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const ax = x0 + mx + i * (deskW + mx);
        const az = z0 + mz + j * (deskD + mz);
        solid(ax, az, ax + deskW, az + deskD, 0, 0.75, color);
        // стул
        solid(ax + deskW / 2 - 0.2, az + deskD + 0.12, ax + deskW / 2 + 0.2, az + deskD + 0.55, 0, 0.45, '#3c4250', { cH: 0.7 });
      }
    }
  }

  function board(x0, z0, x1, z1, y) { // на стене: тонкая плашка по диагонали
    put(Math.min(x0, x1) - 0.03, Math.min(z0, z1), Math.max(x0, x1) + 0.03, Math.max(z0, z1), y, 1.15, '#27402f', { solid: false, ground: false });
  }

  const furn = {
    canteen() {
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const ax = 1.6 + i * 3.2, az = 1.6 + j * 2.6;
        solid(ax, az, ax + 1.7, az + 0.9, 0, 0.75, '#6a5138');
        solid(ax, az - 0.5, ax + 1.7, az - 0.1, 0, 0.45, '#4a3b2c', { cH: 0.7 });
        solid(ax, az + 1.0, ax + 1.7, az + 1.4, 0, 0.45, '#4a3b2c', { cH: 0.7 });
      }
      solid(0.3, 0.3, 9.5, 1.0, 0, 0.9, '#5a4a36'); // раздача
    },
    kitchen() {
      solid(0.3, 10.3, 1.0, 13.7, 0, 0.9, '#6a6f78'); // столы
      solid(2.0, 13.2, 9.0, 13.7, 0, 0.9, '#6a6f78');
      solid(10.0, 10.0, 11.6, 11.0, 0, 1.9, '#8a9099'); // холодильник
      solid(10.0, 12.0, 11.5, 13.5, 0, 0.9, '#5a6069');
    },
    lk3() { /* лестница */ },
    lkv() { /* лестница */ },
    a101() {
      solid(1.6, 21.2, 4.2, 22.4, 0, 0.85, '#4a5560');
      solid(5.4, 21.2, 8.0, 22.4, 0, 0.85, '#4a5560');
      solid(1.6, 23.6, 4.2, 24.8, 0, 0.85, '#4a5560');
      solid(5.4, 23.6, 8.0, 24.8, 0, 0.85, '#4a5560');
      solid(8.6, 20.4, 11.2, 21.3, 0, 0.8, '#5a4a3a'); // стол учителя
      solid(0.3, 20.4, 1.6, 22.6, 0, 1.9, '#7a828c'); // вытяжной шкаф
      board(4, 20.05, 9, 20.05, 1.35);
    },
    a102() {
      deskRows(0.6, 20.6, 11.4, 31.4, 3, 4, 1.3, 0.6);
      solid(8.6, 20.3, 11.4, 21.2, 0, 0.8, '#5a4a3a');
      board(3, 20.05, 8, 20.05, 1.35);
      solid(0.4, 30.6, 2.4, 31.5, 0, 1.2, '#4a5560');
    },
    med() {
      solid(0.5, 32.5, 2.6, 34.6, 0, 0.6, '#d8dde4'); // кушетка у зап. стены
      solid(3.4, 32.4, 5.2, 33.0, 0, 0.9, '#c5ccd4'); // столик
      solid(8.6, 32.3, 11.4, 32.9, 0, 2.0, '#aeb6c0'); // шкаф у сев. стены
      solid(9.2, 34.4, 11.4, 35.2, 0, 0.85, '#c5ccd4'); // тумба у юж. стены
      put(0.6, 34.7, 2.4, 35.2, 1.2, 0.9, '#7a828c', { solid: false, ground: false }); // экран
    },
    wc0() {
      // кабинки у западной стены — проход от двери свободен
      for (let i = 0; i < 3; i++) {
        const zz = 35.75 + i * 0.72;
        solid(0.12, zz, 1.7, zz + 0.1, 0, 1.9, '#5a6069', { ground: false });
        solid(1.6, zz, 1.72, zz + 0.72, 0, 1.9, '#6a7280', { ground: false });
      }
      solid(3.0, 37.45, 11.6, 37.9, 0, 0.85, '#b9c0c9'); // раковины
    },
    sport() {
      // разметка
      put(49.5, 7.35, 58.5, 7.45, 0.04, 0.02, '#e8e2d0', { solid: false, ground: false });
      put(53.95, 1.0, 54.05, 14.0, 0.04, 0.02, '#e8e2d0', { solid: false, ground: false });
      const circle = new THREE.TorusGeometry(1.8, 0.05, 6, 40);
      circle.rotateX(Math.PI / 2);
      circle.translate(54, 0.05, 7.5);
      pushGeo(buckets, '#e8e2d0', circle);
      // кольца
      for (const zz of [2.5, 12.5]) {
        solid(53.85, zz - 0.1, 54.15, zz + 0.1, 0, 3.0, '#5a6069', { ground: false });
        solid(53.7, zz - 0.9, 53.8, zz + 0.9, 2.9, 1.0, '#dfe4ea', { ground: false });
        const ring = new THREE.TorusGeometry(0.23, 0.03, 6, 20);
        ring.rotateX(Math.PI / 2);
        ring.translate(53.4, 3.05, zz);
        pushGeo(buckets, '#e07a3a', ring);
      }
      // скамьи
      solid(48.4, 3.0, 48.9, 7.4, 0, 0.45, '#4a3b2c', { cH: 0.7 });
      solid(48.4, 10.0, 48.9, 14.0, 0, 0.45, '#4a3b2c', { cH: 0.7 });
      // стенка-брусья
      for (let y = 0.5; y < 3; y += 0.45) put(59.7, 4, 59.9, 11, y, 0.09, '#8a6a4a', { solid: false, ground: false });
      put(59.7, 4, 59.9, 11, 0.3, 0.1, '#8a6a4a', { solid: false, ground: false });
      put(59.7, 4, 59.9, 11, 3.2, 0.1, '#8a6a4a', { solid: false, ground: false });
      // табло
      put(48.15, 5.5, 48.25, 8.5, 4.6, 1.0, '#ffca7a', { emissive: '#ff9a4a', solid: false, ground: false });
    },
    dress() {
      for (const zz of [21.5, 26.3]) {
        for (let x = 49; x < 59.4; x += 0.72) {
          solid(x, zz, x + 0.66, zz + 0.55, 0, 1.8, zz < 23 ? '#4a6a7a' : '#54606e');
        }
      }
      solid(49.5, 23.4, 55.5, 23.9, 0, 0.45, '#4a3b2c', { cH: 0.7 });
      solid(49.5, 24.6, 55.5, 25.1, 0, 0.45, '#4a3b2c', { cH: 0.7 });
      solid(57.5, 22.0, 57.7, 26.0, 0, 2.2, '#7a828c'); // душевые
    },
    sklad() {
      for (const zz of [28.3, 29.9, 31.5 - 0.4]) {
        solid(51.5, zz, 59.2, zz + 0.9, 0, 2.2, '#5a6069');
        for (let x = 51.8; x < 59; x += 1.3) {
          const h = 0.5 + ((x * 7 + zz * 13) % 3) * 0.25;
          solid(x, zz + 0.1, x + 0.9, zz + 0.8, 0.6, h, '#7a6a4f');
          solid(x, zz + 0.1, x + 0.9, zz + 0.8, 1.5, 0.45, '#6a5a44');
        }
      }
      solid(49.6, 31.0, 50.8, 31.9, 0, 1.2, '#7a6a4f');
      solid(49.6, 31.0, 50.8, 31.9, 1.2, 0.9, '#8a7a5c');
    },
    workshop() {
      solid(52.5, 33.2, 58.5, 34.3, 0, 0.9, '#5a4a3a');
      solid(52.5, 35.6, 58.5, 36.7, 0, 0.9, '#5a4a3a');
      solid(52.7, 33.5, 53.3, 34.1, 0.9, 0.35, '#4a5560');
      put(53, 32.15, 57, 32.25, 1.4, 1.1, '#3a4150', { solid: false, ground: false }); // доска инструментов
      for (let x = 53.3; x < 57; x += 0.8) put(x, 32.05, x + 0.15, 32.3, 1.5, 0.7, '#8a9099', { solid: false, ground: false });
      solid(49.4, 37.0, 50.6, 37.7, 0, 1.1, '#4a5560');
    },
    foye() {
      // доска объявлений
      put(16.1, 26.8, 16.2, 29.4, 1.2, 1.5, '#6a5138', { solid: false, ground: false });
      for (let i = 0; i < 6; i++) put(16.21, 27.0 + (i % 3) * 0.75, 16.23, 27.5 + (i % 3) * 0.75, 1.35 + Math.floor(i / 3) * 0.6, 0.5, '#e8e4d8', { solid: false, ground: false });
      // автоматы
      for (const xx of [36.2, 37.6]) {
        solid(xx, 37.1, xx + 1.2, 37.8, 0, 1.9, '#3a4150');
        put(xx + 0.1, 37.05, xx + 1.1, 37.09, 0.5, 1.2, '#7ad0ff', { emissive: '#3fa8dd', solid: false, ground: false });
      }
      solid(41.5, 36.6, 43.3, 37.3, 0, 0.45, '#4a3b2c', { cH: 0.7 }); // скамья
      // растения
      solid(22.6, 36.6, 23.6, 37.6, 0, 0.5, '#5a4a3a');
      put(22.7, 36.7, 23.5, 37.5, 0.5, 0.9, '#3f7a4a', { solid: false, ground: false });
      solid(42.6, 26.6, 43.6, 27.6, 0, 0.5, '#5a4a3a');
      put(42.7, 26.7, 43.5, 27.5, 0.5, 0.9, '#3f7a4a', { solid: false, ground: false });
    },
    guard() {
      solid(17.7, 33.4, 20.0, 34.2, 0, 0.8, '#5a4a3a');
      put(17.6, 34.4, 19.8, 34.5, 0.9, 0.6, '#7ad0ff', { emissive: '#3fa8dd', solid: false, ground: false });
      solid(17.9, 32.9, 18.7, 33.5, 0, 0.5, '#3c4250', { cH: 0.7 });
      solid(20.2, 36.2, 20.7, 37.6, 0, 1.9, '#4a5560');
    },
    cloak() {
      for (const zz of [20.2, 22.6, 25.0]) {
        solid(26.0, zz, 34.0, zz + 0.1, 1.6, 0.08, '#8a9099', { solid: false, ground: false });
        for (let x = 26.4; x < 33.8; x += 0.55) {
          const col = (Math.round(x * 10) % 3 === 0) ? '#37414e' : (Math.round(x * 10) % 3 === 1) ? '#4d5a6b' : '#5a4a5a';
          solid(x, zz - 0.18, x + 0.3, zz + 0.24, 0.7, 0.9, col, { ground: false });
        }
        solid(26.0, zz - 0.05, 26.15, zz + 0.15, 0, 1.65, '#6a707a');
        solid(33.85, zz - 0.05, 34.0, zz + 0.15, 0, 1.65, '#6a707a');
      }
      solid(26.2, 18.4, 28.8, 19.2, 0, 0.9, '#5a4a3a'); // стойка
      solid(30.6, 25.1, 34.4, 25.6, 0, 0.5, '#4a3b2c', { cH: 0.7 });
    },
    a103() {
      deskRows(16.6, 19.0, 24.4, 25.4, 2, 3, 1.3, 0.6);
      board(18, 25.9, 23.5, 25.9, 1.35);
      solid(23.0, 19.1, 24.4, 19.9, 0, 0.8, '#5a4a3a');
    },
    office() {
      solid(36.4, 19.6, 38.4, 20.5, 0, 0.78, '#5a4a3a');
      solid(41.0, 22.6, 43.0, 23.5, 0, 0.78, '#5a4a3a');
      solid(36.7, 20.6, 37.5, 21.3, 0, 0.45, '#3c4250', { cH: 0.7 });
      solid(42.9, 19.0, 43.7, 21.6, 0, 1.9, '#4a5560'); // шкаф
      solid(36.0, 24.4, 41.0, 25.0, 0, 0.9, '#5a4a3a');
      put(36.3, 24.5, 36.9, 24.9, 0.9, 0.15, '#e8e4d8', { solid: false, ground: false });
    },
    assembly() {
      solid(0.4, 0.4, 11.6, 3.0, 0, 0.6, '#5a4a3a'); // сцена
      put(0.5, 0.15, 11.5, 0.25, 0.7, 2.6, '#6a2f3a', { solid: false, ground: false }); // занавес
      for (let i = 0; i < 8; i++) {
        for (let j = 0; j < 6; j++) {
          const ax = 1.4 + i * 1.1, az = 4.6 + j * 1.35;
          solid(ax, az, ax + 0.5, az + 0.5, 0, 0.45, '#4a3b5a', { cH: 0.7 });
          solid(ax, az + 0.44, ax + 0.5, az + 0.5, 0.45, 0.5, '#4a3b5a', { ground: false });
        }
      }
    },
    a201() {
      for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
        const ax = 1.6 + i * 4.0, az = 20.8 + j * 1.9;
        solid(ax, az, ax + 2.4, az + 0.7, 0, 0.75, '#5a4a3a');
        put(ax + 0.4, az + 0.1, ax + 1.4, az + 0.16, 0.78, 0.6, '#1a2a3a', { emissive: '#2a5a8a', solid: false, ground: false });
        put(ax + 1.5, az + 0.15, ax + 2.2, az + 0.2, 0.78, 0.04, '#c5ccd4', { solid: false, ground: false });
        solid(ax + 0.9, az + 0.9, ax + 1.5, az + 1.4, 0, 0.45, '#3c4250', { cH: 0.7 });
      }
      solid(0.5, 24.9, 3.5, 25.6, 0, 0.8, '#5a4a3a');
      board(4, 20.05, 9, 20.05, 1.35);
    },
    library() {
      for (const zz of [26.8, 28.6, 30.4]) {
        solid(1.4, zz, 9.4, zz + 0.9, 0, 2.1, '#4a3a2a');
        for (let x = 1.6; x < 9.2; x += 0.34) {
          const c = bookColors[Math.round(x * 10 + zz) % bookColors.length];
          put(x, zz + 0.05, x + 0.26, zz + 0.3, 0.5, 0.55, c, { solid: false, ground: false });
          put(x, zz + 0.05, x + 0.26, zz + 0.3, 1.2, 0.55, c, { solid: false, ground: false });
        }
      }
      solid(1.6, 31.1, 4.4, 32.0, 0, 0.75, '#5a4a3a');
      solid(5.6, 31.1, 8.4, 32.0, 0, 0.75, '#5a4a3a');
      solid(2.4, 30.5, 3.0, 31.0, 0, 0.45, '#3c4250', { cH: 0.7 });
      solid(6.4, 30.5, 7.0, 31.0, 0, 0.45, '#3c4250', { cH: 0.7 });
      solid(10.4, 26.2, 11.6, 28.0, 0, 0.9, '#5a4a3a');
    },
    server() {
      for (const zz of [32.6, 34.2]) {
        for (const xx of [1.2, 3.4, 5.6, 7.8]) {
          solid(xx, zz, xx + 1.4, zz + 1.0, 0, 2.3, '#23262d');
          for (let y = 0.3; y < 2.2; y += 0.3) {
            put(xx + 0.1, zz - 0.03, xx + 1.3, zz - 0.01, y, 0.06, '#4a8aff', { emissive: '#3a6ae0', solid: false, ground: false });
          }
        }
      }
    },
    wc1() {
      for (let i = 0; i < 3; i++) {
        const zz = 35.75 + i * 0.72;
        solid(0.12, zz, 1.7, zz + 0.1, 0, 1.9, '#5a6069', { ground: false });
        solid(1.6, zz, 1.72, zz + 0.72, 0, 1.9, '#6a7280', { ground: false });
      }
      solid(3.0, 37.45, 11.6, 37.9, 0, 0.85, '#b9c0c9');
    },
    lk3u() {}, lkvu() {},
    a202() {
      deskRows(16.6, 19.0, 24.4, 25.4, 2, 3, 1.3, 0.6);
      board(18, 25.9, 23.5, 25.9, 1.35);
      solid(23.0, 19.1, 24.4, 19.9, 0, 0.8, '#5a4a3a');
    },
    teachers() {
      solid(27.4, 21.6, 32.6, 22.9, 0, 0.78, '#5a4a3a'); // общий стол
      for (let i = 0; i < 4; i++) {
        solid(27.8 + i * 1.3, 20.8, 28.4 + i * 1.3, 21.4, 0, 0.45, '#3c4250', { cH: 0.7 });
        solid(27.8 + i * 1.3, 23.1, 28.4 + i * 1.3, 23.7, 0, 0.45, '#3c4250', { cH: 0.7 });
      }
      solid(26.4, 24.6, 29.4, 25.4, 0, 0.7, '#3f5a4a'); // диван
      solid(30.2, 24.7, 32.0, 25.4, 0, 0.5, '#5a4a3a');
      solid(33.9, 18.8, 34.6, 21.0, 0, 1.9, '#4a5560');
      put(26.6, 18.5, 27.4, 18.9, 0.9, 0.5, '#e8e4d8', { solid: false, ground: false });
    },
    director() {
      solid(37.6, 20.6, 42.0, 21.8, 0, 0.8, '#4a3626'); // стол
      solid(39.2, 19.7, 40.2, 20.5, 0, 0.5, '#3c4250', { cH: 0.75 });
      solid(38.4, 22.1, 39.2, 22.8, 0, 0.45, '#5a4a5a', { cH: 0.7 });
      solid(40.4, 22.1, 41.2, 22.8, 0, 0.45, '#5a4a5a', { cH: 0.7 });
      solid(42.9, 24.6, 43.7, 25.4, 0, 0.9, '#4a5560'); // сейф
      solid(35.6, 18.8, 36.4, 19.6, 0, 0.5, '#5a4a3a');
      put(35.65, 18.85, 36.35, 19.55, 0.5, 1.0, '#3f7a4a', { solid: false, ground: false });
      solid(36.2, 24.8, 41.2, 25.4, 0, 0.9, '#4a5560');
    },
    a203() {
      deskRows(49.6, 21.8, 59.4, 26.4, 3, 3, 1.4, 0.65);
      board(53, 21.05, 58, 21.05, 1.35);
      solid(49.8, 25.8, 51.6, 26.3, 0, 0.8, '#5a4a3a');
    },
    a204() {
      deskRows(49.6, 27.8, 59.4, 32.4, 3, 3, 1.4, 0.65);
      board(53, 27.05, 58, 27.05, 1.35);
      solid(49.8, 31.8, 51.6, 32.3, 0, 0.8, '#5a4a3a');
    },
    choir() {
      solid(51.0, 33.4, 59.0, 36.0, 0, 0.45, '#5a4a3a'); // подиум
      for (let i = 0; i < 10; i++) {
        const x = 51.6 + (i % 5) * 1.6, z = 36.4 + Math.floor(i / 5) * 0.9;
        solid(x, z, x + 0.06, z + 0.06, 0.45, 1.0, '#3a4150', { ground: false });
        put(x - 0.16, z, x + 0.22, z + 0.05, 1.4, 0.3, '#2c3038', { solid: false, ground: false });
      }
      solid(56.8, 36.6, 58.6, 37.6, 0, 0.75, '#2c2c30'); // рояль
      solid(51.4, 34.0, 53.4, 35.4, 0.45, 0.4, '#4a3b5a');
    },
  };

  // Двор
  function courtyard() {
    // дорожки
    put(18, 5.5, 42, 7.5, 0.03, 0.02, '#3a3f46', { solid: false, ground: false });
    put(28.5, 0.5, 31.5, 13.5, 0.03, 0.02, '#3a3f46', { solid: false, ground: false });
    // деревья
    const trees = [[19.5, 2.2], [40.5, 2.2], [19.5, 11.5], [40.5, 11.5], [24, 9.8], [36, 9.8], [24, 3.4], [36, 3.4]];
    for (const [x, z] of trees) tree(x, z, 0.03);
    // скамьи
    for (const [x, z, rot] of [[22, 6.0, 0], [38, 6.0, 0], [30, 12.6, 0], [26.6, 8.6, 1], [33.4, 8.6, 1]]) {
      if (rot === 0) {
        solid(x - 0.9, z, x + 0.9, z + 0.45, 0, 0.45, '#5a4632', { cH: 0.7 });
        solid(x - 0.9, z + 0.4, x + 0.9, z + 0.48, 0.45, 0.4, '#5a4632', { ground: false });
      } else {
        solid(x, z - 0.9, x + 0.45, z + 0.9, 0, 0.45, '#5a4632', { cH: 0.7 });
        solid(x + 0.4, z - 0.9, x + 0.48, z + 0.9, 0.45, 0.4, '#5a4632', { ground: false });
      }
    }
    // урны
    for (const [x, z] of [[17.4, 7.5], [42.6, 7.5], [27, 13.2]]) {
      solid(x, z, x + 0.5, z + 0.5, 0, 0.8, '#4a5560');
    }
    // фонарь
    lampPost(30, 8.6);
    lampPost(21, 7.5);
    lampPost(39, 7.5);
  }

  function tree(x, z, y0 = 0) {
    solid(x - 0.16, z - 0.16, x + 0.16, z + 0.16, y0, 1.9, '#4a3a2a');
    put(x - 0.95, z - 0.95, x + 0.95, z + 0.95, y0 + 1.7, 1.5, '#2f5d3f');
    put(x - 0.7, z - 0.7, x + 0.7, z + 0.7, y0 + 3.0, 1.1, '#37694a');
    put(x - 0.4, z - 0.4, x + 0.4, z + 0.4, y0 + 3.9, 0.7, '#2f5d3f');
  }

  function lampPost(x, z) {
    solid(x - 0.07, z - 0.07, x + 0.07, z + 0.07, 0, 3.4, '#3a4150', { ground: false });
    put(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 3.4, 0.25, '#ffe7c4', { emissive: '#ffe7c4', solid: false, ground: false });
  }

  // Внешняя территория
  function grounds() {
    // забор
    const fence = (x0, z0, x1, z1) => {
      const horiz = Math.abs(x1 - x0) > Math.abs(z1 - z0);
      const len = horiz ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
      const n = Math.max(1, Math.round(len / 3));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t;
        solid(px - 0.08, pz - 0.08, px + 0.08, pz + 0.08, 0, 1.7, '#3a4150', { ground: false });
      }
      const y0 = 0.5;
      put(Math.min(x0, x1) - 0.03, Math.min(z0, z1) - 0.03, Math.max(x0, x1) + 0.03, Math.max(z0, z1) + 0.03, y0, 0.09, '#4a5261', { solid: true, ground: false, cH: 1.4 });
      put(Math.min(x0, x1) - 0.03, Math.min(z0, z1) - 0.03, Math.max(x0, x1) + 0.03, Math.max(z0, z1) + 0.03, 1.15, 0.09, '#4a5261', { solid: false, ground: false });
    };
    fence(G.x0, G.z0, G.x1, G.z0);
    fence(G.x0, G.z0, G.x0, G.z1);
    fence(G.x1, G.z0, G.x1, G.z1);
    fence(G.x0, G.z1, 26, G.z1);
    fence(34, G.z1, G.x1, G.z1);
    // столбы ворот
    solid(25.7, G.z1 - 0.25, 26.3, G.z1 + 0.25, 0, 2.1, '#3a4150');
    solid(33.7, G.z1 - 0.25, 34.3, G.z1 + 0.25, 0, 2.1, '#3a4150');
    // стартовый маркер
    const startDisc = new THREE.CircleGeometry(1.1, 32);
    startDisc.rotateX(-Math.PI / 2);
    startDisc.translate(30, 0.05, 52.6);
    pushGeo(basicBuckets, '#39d97a', startDisc);

    // сквер
    for (const [x, z] of [[-3, 43], [2, 44.5], [-4, 50], [7, 49], [9, 43.5]]) tree(x, z);
    for (const [x, z] of [[1, 47.5], [6.5, 46.5]]) {
      solid(x - 0.9, z, x + 0.9, z + 0.45, 0, 0.45, '#5a4632', { cH: 0.7 });
      solid(x - 0.9, z + 0.4, x + 0.9, z + 0.48, 0.45, 0.4, '#5a4632', { ground: false });
    }
    // спортплощадка
    put(56.95, 42, 57.05, 52, 0.03, 0.02, '#c8cdd6', { solid: false, ground: false });
    put(51, 46.95, 63, 47.05, 0.03, 0.02, '#c8cdd6', { solid: false, ground: false });
    solid(61.4, 46.9, 61.6, 47.1, 0, 3.0, '#5a6069', { ground: false });
    solid(61.3, 46.4, 61.45, 47.6, 2.9, 1.0, '#dfe4ea', { ground: false });
    const ring2 = new THREE.TorusGeometry(0.23, 0.03, 6, 20);
    ring2.rotateX(Math.PI / 2);
    ring2.translate(61.0, 2.95, 47.0);
    pushGeo(buckets, '#e07a3a', ring2);
    for (const [x, z] of [[51, 42.5], [51, 51.5]]) tree(x, z);
    // фонари у дорожки
    for (const z of [42, 47, 52]) { lampPost(25.6, z); lampPost(34.4, z); }
    // урны и скамьи на площади
    solid(17.5, 44, 18.1, 44.6, 0, 0.8, '#4a5560');
    solid(42, 44, 42.6, 44.6, 0, 0.8, '#4a5560');
    solid(20, 49.5, 22.4, 50.0, 0, 0.45, '#5a4632', { cH: 0.7 });
    solid(37.6, 49.5, 40, 50.0, 0, 0.45, '#5a4632', { cH: 0.7 });
  }

  for (const r of ROOMS) {
    if (r.id === 'court') continue;
    const fn = furn[r.id];
    if (fn) {
      yOff = r.f * FLOOR_H; // мебель ставим на свой этаж
      fn();
      yOff = 0;
    }
  }
  courtyard();
  grounds();

  // ---------- Ключи и записки ----------
  function makeKeyMesh(color) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.028, 8, 24), mat);
    ring.rotation.y = Math.PI / 2;
    g.add(ring);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.26), mat);
    shaft.position.z = 0.2;
    g.add(shaft);
    for (const [dz, w] of [[0.28, 0.09], [0.36, 0.07]]) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(w, 0.035, 0.05), mat);
      tooth.position.set(w / 2 - 0.01, 0, dz);
      g.add(tooth);
    }
    return g;
  }

  for (const k of KEYS) {
    const mesh = makeKeyMesh(k.color);
    mesh.position.set(...k.pos);
    group.add(mesh);
    interactables.push({
      type: 'key', id: k.id, key: k, mesh,
      pos: new THREE.Vector3(...k.pos),
      radius: 1.9, label: `взять: ${k.name}`,
    });
  }

  for (const n of NOTES) {
    const g = new THREE.Group();
    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(0.26, 0.34),
      new THREE.MeshBasicMaterial({ color: '#f2efe4', side: THREE.DoubleSide }),
    );
    g.add(paper);
    const dot = new THREE.Mesh(
      new THREE.CircleGeometry(0.06, 16),
      new THREE.MeshBasicMaterial({ color: '#4db8ff' }),
    );
    dot.position.set(0, 0.26, 0.01);
    g.add(dot);
    g.position.set(...n.pos);
    group.add(g);
    interactables.push({
      type: 'note', id: n.id, note: n, mesh: g,
      pos: new THREE.Vector3(...n.pos),
      radius: 1.7, label: 'прочитать записку',
    });
  }

  // ---------- Сборка мешей из бакетов (цвет -> геометрии) ----------
  for (const [color, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    group.add(new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ color })));
  }
  for (const [color, geos] of basicBuckets) {
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    group.add(new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ color })));
  }

  scene.add(group);

  return { group, colliders, groundBoxes, interactables, doors, lights, signTextures };
}
