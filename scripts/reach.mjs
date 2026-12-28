// Проверка проходимости: сетка + BFS с реальными коллайдерами и зонами пола.
// Гарантирует, что все ключи достижимы, а с открытыми дверями — все комнаты.
globalThis.document = {
  createElement: () => ({
    width: 0, height: 0,
    getContext: () => new Proxy({}, {
      get: (t, p) => {
        if (p === 'measureText') return () => ({ width: 100 });
        if (p === 'createLinearGradient') return () => ({ addColorStop() {} });
        return () => {};
      },
      set: () => true,
    }),
  }),
};

const THREE = await import('three');
const { buildWorld } = await import('../src/world.js');
const { ROOMS, KEYS, NOTES, LOCKED_DOORS, START } = await import('../src/layout.js');

const world = buildWorld({ add() {} });

const CELL = 0.25;
const X0 = -8, X1 = 68, Z0 = -8, Z1 = 56;
const NX = Math.round((X1 - X0) / CELL), NZ = Math.round((Z1 - Z0) / CELL);
const STEP = 0.56, HEIGHT = 1.72, R = 0.28;

const idx = (i, j) => j * NX + i;
const cellX = (i) => X0 + (i + 0.5) * CELL;
const cellZ = (j) => Z0 + (j + 0.5) * CELL;

function groundTopAt(x, z, maxTop) {
  let best = -Infinity;
  for (const b of world.groundBoxes) {
    if (x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z) continue;
    if (b.max.y <= maxTop && b.max.y > best) best = b.max.y;
  }
  return best;
}

// Препятствие для капсулы высотой HEIGHT над уровнем feet
function blockedAt(x, z, feet, doorsOpen) {
  const xlo = x - R, xhi = x + R, zlo = z - R, zhi = z + R;
  const ylo = feet + 0.05, yhi = feet + HEIGHT;
  for (const c of world.colliders) {
    if (!c.active) continue;
    if (c.doorBlock && (doorsOpen || c.isMain)) continue;
    const b = c.box;
    if (b.max.y <= feet + STEP) continue;      // можно ступить
    if (b.min.y >= yhi) continue;              // высоко над головой
    if (b.max.x <= xlo || b.min.x >= xhi) continue;
    if (b.max.z <= zlo || b.min.z >= zhi) continue;
    return true;
  }
  return false;
}

// Помечаем коллайдеры дверей
for (const d of world.doors) {
  if (!d.collider) continue;
  d.collider.doorBlock = true;
  if (!d.locked) d.collider.isMain = true; // главный вход открывается без ключа
}

function buildGrid(doorsOpen) {
  const top = new Float32Array(NX * NZ).fill(-Infinity);
  const free = new Uint8Array(NX * NZ);
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const x = cellX(i), z = cellZ(j);
      const t = groundTopAt(x, z, 4.0);
      if (t === -Infinity) continue;
      top[idx(i, j)] = t;
      free[idx(i, j)] = blockedAt(x, z, t, doorsOpen) ? 0 : 1;
    }
  }
  return { top, free };
}

function bfs(grid, sx, sz, doorsOpen = false) {
  const { top, free } = grid;
  const si = Math.round((sx - X0) / CELL - 0.5), sj = Math.round((sz - Z0) / CELL - 0.5);
  const start = idx(Math.max(0, Math.min(NX - 1, si)), Math.max(0, Math.min(NZ - 1, sj)));
  const seen = new Uint8Array(NX * NZ);
  const q = [start];
  seen[start] = 1;
  for (let h = 0; h < q.length; h++) {
    const cur = q[h];
    const ci = cur % NX, cj = (cur / NX) | 0;
    const cx = cellX(ci), cz = cellZ(cj), ct = top[cur];
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = ci + di, nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= NX || nj >= NZ) continue;
      const n = idx(ni, nj);
      if (seen[n] || !free[n]) continue;
      const nt = top[n];
      if (nt === -Infinity) continue;
      if (nt - ct > STEP) continue;                 // круче ступеньки
      // проверяем промежуточные точки (стены тоньше клетки)
      let ok = true;
      for (const k of [0.25, 0.5, 0.75, 1]) {
        const px = cx + (cellX(ni) - cx) * k, pz = cz + (cellZ(nj) - cz) * k;
        const pf = groundTopAt(px, pz, Math.max(ct, nt) + STEP);
        if (pf === -Infinity) { ok = false; break; }
        if (blockedAt(px, pz, pf, doorsOpen)) { ok = false; break; }
      }      if (!ok) continue;
      seen[n] = 1;
      q.push(n);
    }
  }
  return seen;
}

// Достижность в терминах игры: есть ли достижимая клетка в радиусе интерактивности.
// (Высоту проверяем отдельно по реальным groundBoxes — grid.top там может быть
//  плитой следующего этажа, что давало ложные срабатывания.)
function reachable(grid, seen, it) {
  const r = it.radius;
  const i0 = Math.max(0, Math.floor((it.pos.x - r - X0) / CELL)), i1 = Math.min(NX - 1, Math.floor((it.pos.x + r - X0) / CELL));
  const j0 = Math.max(0, Math.floor((it.pos.z - r - Z0) / CELL)), j1 = Math.min(NZ - 1, Math.floor((it.pos.z + r - Z0) / CELL));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      if (!seen[idx(i, j)]) continue;
      const dx = cellX(i) - it.pos.x, dz = cellZ(j) - it.pos.z;
      if (Math.hypot(dx, dz) < r) return true;
    }
  }
  return false;
}

// есть ли хотя бы одна достижимая клетка внутри прямоугольника комнаты
function reachableInRect(seen, x0, z0, x1, z1) {
  const i0 = Math.max(0, Math.floor((x0 - X0) / CELL)), i1 = Math.min(NX - 1, Math.floor((x1 - X0) / CELL));
  const j0 = Math.max(0, Math.floor((z0 - Z0) / CELL)), j1 = Math.min(NZ - 1, Math.floor((z1 - Z0) / CELL));
  let n = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (seen[idx(i, j)]) n++;
  return n;
}

let fails = 0;
function check(name, cond, extra = '') {
  if (cond) console.log(`  ok  ${name}`);
  else { fails++; console.log(`FAIL  ${name} ${extra}`); }
}

console.log('--- проходимость (двери закрыты) ---');
const g1 = buildGrid(false);
const s1 = bfs(g1, START.pos[0], START.pos[2]);
console.log(`  достижимо клеток: ${s1.reduce((a, b) => a + b, 0)} / ${g1.free.reduce((a, b) => a + b, 0)}`);
for (const it of world.interactables) {
  if (it.type === 'key' || it.type === 'note') {
    check(`${it.type === 'key' ? 'ключ' : 'записка'} ${it.id} достижим(а)`, reachable(g1, s1, it));
  } else if (it.type === 'door') {
    check(`дверь ${it.door.id} достижима`, reachable(g1, s1, it));
  }
}

console.log('--- проходимость (запертые двери открыты) ---');
const g2 = buildGrid(true);
const s2 = bfs(g2, START.pos[0], START.pos[2], true);
for (const d of LOCKED_DOORS) {
  const r = ROOMS.find((q) => (q.doors || []).some((dd) => dd.keyId === d.keyId));
  const n = reachableInRect(s2, r.x0, r.z0, r.x1, r.z1);
  check(`комната «${d.room}» достижима после открытия`, n > 0, `клеток ${n}`);
}
for (const r of ROOMS) {
  if (r.id === 'court' || r.id === 'lk3u' || r.id === 'lkvu') continue;
  const n = reachableInRect(s2, r.x0, r.z0, r.x1, r.z1);
  check(`комната ${r.id} достижима`, n > 0, `клеток ${n}`);
}

console.log('--- высота интерактивных объектов ---');
for (const it of world.interactables) {
  const gs = world.groundBoxes
    .filter((b) => it.pos.x >= b.min.x && it.pos.x <= b.max.x && it.pos.z >= b.min.z && it.pos.z <= b.max.z)
    .map((b) => b.max.y);
  const ok = gs.some((t) => Math.abs(it.pos.y - (t + 0.9)) <= 2.1);
  check(`${it.type} ${it.id || ''} на достижимой высоте`, ok, `y=${it.pos.y.toFixed(2)} полы=${gs.join(',')}`);
}

console.log(fails === 0 ? '\nПРОХОДИМОСТЬ ОК' : `\nПРОВАЛЕНО: ${fails}`);
process.exit(fails ? 1 : 0);
