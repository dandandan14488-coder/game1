// Программный рендер сцены в PNG (без WebGL) — для визуальной проверки мира.
import * as THREE from 'three';
import { PNG } from 'pngjs';
import fs from 'fs';

const ctxStub = new Proxy({}, {
  get(t, p) {
    if (p === 'measureText') return (s) => ({ width: String(s).length * 22 });
    if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => ({ addColorStop() {} });
    if (p === 'getImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
    if (p === 'canvas') return { width: 0, height: 0 };
    if (p in t) return t[p];
    return () => {};
  },
  set(t, p, v) { t[p] = v; return true; },
});
globalThis.document = {
  createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctxStub, addEventListener() {} }),
  getElementById: () => null,
};

const { buildWorld } = await import('../src/world.js');
const { createCharacter } = await import('../src/character.js');
const { Player } = await import('../src/player.js');
const { START } = await import('../src/layout.js');

function loadTex(path) {
  const png = PNG.sync.read(fs.readFileSync(path));
  return { width: png.width, height: png.height, data: png.data };
}
function sampleTex(tex, u, v) {
  const x = Math.min(tex.width - 1, Math.max(0, Math.floor(u * tex.width)));
  const y = Math.min(tex.height - 1, Math.max(0, Math.floor((1 - v) * tex.height)));
  const i = (y * tex.width + x) * 4;
  return [tex.data[i] / 255, tex.data[i + 1] / 255, tex.data[i + 2] / 255];
}

const scene = new THREE.Scene();
scene.background = new THREE.Color('#141a26');
scene.fog = new THREE.FogExp2('#141a26', 0.0075);
scene.add(new THREE.HemisphereLight('#66779c', '#2b2e36', 0.85));
const sun = new THREE.DirectionalLight('#c9d4ea', 0.55);
sun.position.set(50, 80, 40);
scene.add(sun);

const world = buildWorld(scene);
const faceTex = loadTex('public/assets/face.png');
const hairTex = loadTex('public/assets/hair.png');
const packTex = loadTex('public/assets/pack.png');
const character = createCharacter({ faceTex, hairTex, packTex });
scene.add(character.root);
character.root.position.set(START.pos[0], START.pos[1], START.pos[2]);
character.root.rotation.y = Math.PI;
character.update(1 / 60, { speed: 0, moving: false, grounded: true });

const W = 960, H = 540;
const colorBuf = new Float32Array(W * H * 3);
const zBuf = new Float32Array(W * H);

const gamma = (v) => Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2);
function hexRGB(hex) {
  const c = new THREE.Color(hex.startsWith('#') ? hex : '#' + hex);
  return [gamma(c.r), gamma(c.g), gamma(c.b)];
}

function render(cam, file) {
  const bg = hexRGB('#141a26');
  for (let i = 0; i < W * H; i++) {
    colorBuf[i * 3] = bg[0]; colorBuf[i * 3 + 1] = bg[1]; colorBuf[i * 3 + 2] = bg[2];
  }
  zBuf.fill(2);

  scene.updateMatrixWorld(true);
  cam.updateMatrixWorld(true);
  cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  cam.updateProjectionMatrix();
  const view = cam.matrixWorldInverse.elements;
  const proj = cam.projectionMatrix.elements;

  const meshes = [];
  scene.traverse((o) => { if (o.isMesh && o.visible) meshes.push(o); });

  const sunDir = new THREE.Vector3().setFromMatrixPosition(sun.matrixWorld).normalize();

  for (const m of meshes) {
    const g = m.geometry;
    const pos = g.attributes.position.array;
    const nrm = g.attributes.normal ? g.attributes.normal.array : null;
    const uv = g.attributes.uv ? g.attributes.uv.array : null;
    const idx = g.index ? g.index.array : null;
    const triCount = idx ? idx.length / 3 : pos.length / 9;
    const mw = m.matrixWorld.elements;
    const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld).elements;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    const base = mat.color ? hexRGB(mat.color.getHexString()) : [1, 1, 1];
    const isBasic = !!mat.isMeshBasicMaterial;

    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx[t * 3] : t * 3;
      const i1 = idx ? idx[t * 3 + 1] : t * 3 + 1;
      const i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      const sz = [];
      let ok = true;
      for (const vi of [i0, i1, i2]) {
        const x = pos[vi * 3], y = pos[vi * 3 + 1], z = pos[vi * 3 + 2];
        const wx = mw[0] * x + mw[4] * y + mw[8] * z + mw[12];
        const wy = mw[1] * x + mw[5] * y + mw[9] * z + mw[13];
        const wz = mw[2] * x + mw[6] * y + mw[10] * z + mw[14];
        const vx = view[0] * wx + view[4] * wy + view[8] * wz + view[12];
        const vy = view[1] * wx + view[5] * wy + view[9] * wz + view[13];
        const vz = view[2] * wx + view[6] * wy + view[10] * wz + view[14];
        if (vz > -0.08) { ok = false; break; }
        const cwx = proj[0] * vx + proj[4] * vy + proj[8] * vz + proj[12];
        const cwy = proj[1] * vx + proj[5] * vy + proj[9] * vz + proj[13];
        const cwz = proj[2] * vx + proj[6] * vy + proj[10] * vz + proj[14];
        const cww = proj[3] * vx + proj[7] * vy + proj[11] * vz + proj[15];
        sz.push([(cwx / cww * 0.5 + 0.5) * W, (1 - (cwy / cww * 0.5 + 0.5)) * H, cwz / cww, wx, wy, wz,
          uv ? uv[vi * 2] : 0, uv ? uv[vi * 2 + 1] : 0, vz]);
      }
      if (!ok) continue;
      const [a, b, c] = sz;
      const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
      const maxX = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
      const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
      const maxY = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
      if (minX > maxX || minY > maxY) continue;
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(area) < 1e-6) continue;

      let light = 1;
      if (!isBasic && nrm) {
        const nx = nrm[i0 * 3], ny = nrm[i0 * 3 + 1], nz = nrm[i0 * 3 + 2];
        const wnx = nm[0] * nx + nm[3] * ny + nm[6] * nz;
        const wny = nm[1] * nx + nm[4] * ny + nm[7] * nz;
        const wnz = nm[2] * nx + nm[5] * ny + nm[8] * nz;
        const len = Math.hypot(wnx, wny, wnz) || 1;
        const d = Math.max(0, (wnx * sunDir.x + wny * sunDir.y + wnz * sunDir.z) / len);
        light = Math.min(1.35, 0.62 + d * 0.6);
      }
      const wcx = (a[3] + b[3] + c[3]) / 3, wcy = (a[4] + b[4] + c[4]) / 3, wcz = (a[5] + b[5] + c[5]) / 3;
      const dist = Math.hypot(wcx - cam.position.x, wcy - cam.position.y, wcz - cam.position.z);
      const fogF = scene.fog ? 1 - Math.exp(-scene.fog.density * scene.fog.density * dist * dist) : 0;
      const r0 = base[0] * light, g0 = base[1] * light, b0 = base[2] * light;
      const r = r0 + (bg[0] - r0) * fogF;
      const gg = g0 + (bg[1] - g0) * fogF;
      const bb2 = b0 + (bg[2] - b0) * fogF;

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const px = x + 0.5, py = y + 0.5;
          const w0 = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) / area;
          const w1 = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) / area;
          const w2 = 1 - w0 - w1;
          const inside = (w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0);
          if (!inside) continue;
          const wa = w0 / -a[8], wb = w1 / -b[8], wc = w2 / -c[8];
          const inv = wa + wb + wc;
          const z = (wa * a[2] + wb * b[2] + wc * c[2]) / inv;
          const o = y * W + x;
          if (z >= zBuf[o]) continue;
          zBuf[o] = z;
          let cr = r, cg = gg, cb = bb2;
          if (mat.map && mat.map.width && uv) {
            const tu = (wa * a[6] + wb * b[6] + wc * c[6]) / inv;
            const tv = (wa * a[7] + wb * b[7] + wc * c[7]) / inv;
            const s = sampleTex(mat.map, tu, tv);
            cr = s[0] * light; cg = s[1] * light; cb = s[2] * light;
            if (fogF > 0) { cr += (bg[0] - cr) * fogF; cg += (bg[1] - cg) * fogF; cb += (bg[2] - cb) * fogF; }
          }
          colorBuf[o * 3] = cr; colorBuf[o * 3 + 1] = cg; colorBuf[o * 3 + 2] = cb;
        }
      }
    }
  }

  const png = new PNG({ width: W, height: H });
  for (let i = 0; i < W * H; i++) {
    png.data[i * 4] = Math.round(colorBuf[i * 3] * 255);
    png.data[i * 4 + 1] = Math.round(colorBuf[i * 3 + 1] * 255);
    png.data[i * 4 + 2] = Math.round(colorBuf[i * 3 + 2] * 255);
    png.data[i * 4 + 3] = 255;
  }
  fs.writeFileSync(file, PNG.sync.write(png));
  console.log('rendered', file);
}

const cam = new THREE.PerspectiveCamera(70, W / H, 0.1, 400);
const views = [
  { n: 'r01_spawn', p: [30, 1.6, 56], t: [30, 1.2, 40] },
  { n: 'r02_maindoor', p: [30, 1.7, 42], t: [30, 1.4, 37] },
  { n: 'r03_foye', p: [30, 1.7, 30], t: [30, 1.2, 22] },
  { n: 'r04_court', p: [30, 1.7, 26], t: [30, 1.5, 14] },
  { n: 'r05_corridor', p: [12.6, 1.7, 10], t: [16, 1.2, 16] },
  { n: 'r06_gym', p: [52, 1.7, 6], t: [45, 2.5, 8] },
  { n: 'r07_library_f2', p: [13, 5.2, 34], t: [20, 4.2, 30] },
  { n: 'r08_f2_corridor', p: [30, 5.2, 14], t: [30, 4.4, 24] },
  { n: 'r09_sklad', p: [53, 1.7, 29.5], t: [58, 1.2, 29.5] },
  { n: 'r10_top', p: [30, 34, 20], t: [30, 0, 20] },
  { n: 'r11_char', p: [27.5, 1.7, 49], t: [30, 1.2, 52] },
  { n: 'r12_face', p: [30, 1.6, 54.6], t: [30, 1.55, 52] },
  { n: 'r13_face_side', p: [31.4, 1.6, 53.2], t: [30, 1.5, 52] },
  { n: 'r14_back', p: [30, 1.6, 49.4], t: [30, 1.3, 52] },
  { n: 'r15_close', p: [30, 1.55, 50.1], t: [30, 1.5, 52] },
  { n: 'r16_close_side', p: [30.9, 1.55, 50.6], t: [30, 1.5, 52] },
  { n: 'r17_playercam', player: true },
  { n: 'r18_playercam_fp', player: true, fp: true },
  { n: 'd1_stair_lk3', p: [6, 1.4, 22.5], t: [6, 1.8, 16] },
  { n: 'd2_stair_lk3_side', p: [13.5, 1.6, 17], t: [0.5, 1.8, 17] },
  { n: 'd3_stair_gl', p: [29, 1.4, 23.5], t: [29, 2.2, 29.5] },
  { n: 'd4_wc_med', p: [14, 1.6, 36.5], t: [2, 1.3, 36.5] },
  { n: 'd5_wc_in', p: [10.5, 1.6, 36.8], t: [1, 1.3, 36.8] },
  { n: 'd6_med_in', p: [10.5, 1.6, 33.8], t: [1, 1.3, 33.8] },
  { n: 'd7_door_sklad', p: [45.5, 1.6, 29.5], t: [51, 1.3, 29.5] },
  { n: 'd8_door_server', p: [14.5, 5.2, 33.5], t: [9, 4.9, 33.5] },
  { n: 'd9_foye_up', p: [30, 1.2, 30], t: [30, 3.4, 32] },
  { n: 'd10_lk3u_up', p: [5.5, 5.0, 17], t: [5.5, 6.9, 17] },
  { n: 'd11_sklad_open', p: [44.6, 1.7, 25.6], t: [49, 1.3, 30.5], open: 'sklad' },
  { n: 'd12_main_open', p: [27.2, 1.7, 33.4], t: [31.5, 1.2, 38.6], open: 'main' },
  { n: 'd13_server_open', p: [15.4, 5.2, 37.2], t: [9.5, 4.8, 32.6], open: 'server' },
  { n: 'd14_f2_teachers_door', p: [30, 5.1, 15.2], t: [30, 4.5, 19.5] },
  { n: 'd15_f2_west_door', p: [14.2, 5.1, 17], t: [10.5, 4.5, 17] },
  { n: 'd16_f2_lk3_landing', p: [10.4, 5.1, 15.2], t: [13.5, 4.4, 17.5] },
  { n: 'd17_f2_gallery', p: [13.5, 5.1, 16], t: [40, 4.6, 16] },
  { n: 'p_f2_north', pp: [30, 3.5, 15.5], py: 0 },
  { n: 'p_f2_west', pp: [14.5, 3.5, 23], py: -Math.PI / 2 },
  { n: 'p_f2_gallery', pp: [30, 3.5, 34], py: Math.PI },
  { n: 'top_f2', p: [30, 45, 19], t: [30, 0, 19], top: true },
  { n: 'p_gal_west_n', pp: [19, 3.5, 30], py: Math.PI },
  { n: 'p_gal_east_n', pp: [40, 3.5, 30], py: Math.PI },
  { n: 'p_lk3_top_e', pp: [10.6, 3.5, 15.4], py: Math.PI / 2 },
  { n: 'p_lkv_top_w', pp: [49.4, 3.5, 16.4], py: -Math.PI / 2 },
];
fs.mkdirSync('shots', { recursive: true });
const player = new Player(world);
for (const v of views) {
  if (v.open) {
    const dr = world.doors.find((d) => d.id === v.open);
    if (dr) {
      dr.open = true;
      if (dr.collider) dr.collider.active = false;
      for (const lf of dr.leaves) lf.g.rotation.y = lf.t;
    }
  }
  if (v.top) {
    for (const m of world.group.children) {
      if (!m.isMesh) continue;
      m.geometry.computeBoundingBox();
      if (m.geometry.boundingBox.min.y > 6.4) m.visible = false;
    }
  }
  if (v.pp) {
    player.pos.set(v.pp[0], v.pp[1], v.pp[2]);
    player.yaw = v.py || 0;
    player.pitch = -0.05;
    player.fp = true;
    player.updateCamera(cam);
  } else if (v.player) {
    player.fp = !!v.fp;
    player.updateCamera(cam);
  } else {
    cam.position.set(...v.p);
    cam.lookAt(...v.t);
  }
  render(cam, `shots/${v.n}.png`);
}
console.log('готово');
