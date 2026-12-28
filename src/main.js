// Точка входа: сцена, управление, взаимодействие, игровой цикл.
import * as THREE from 'three';
import { buildWorld } from './world.js';
import { createCharacter } from './character.js';
import { Player } from './player.js';
import { Hud } from './hud.js';
import { Sfx } from './audio.js';
import { KEYS } from './layout.js';

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#141a26');
scene.fog = new THREE.FogExp2('#141a26', 0.0075);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 400);

// ---- фонарик (спотлайт, закреплён на камере) ----
const flashlight = new THREE.SpotLight('#ffe6bd', 0, 34, 0.62, 0.55, 1.35);
flashlight.position.set(0.14, -0.18, 0.04);
flashlight.target.position.set(0, -0.06, -1);
camera.add(flashlight);
camera.add(flashlight.target);
scene.add(camera);
let torchOn = false;

// ---- небо (градиент) ----
{
  const cv = document.createElement('canvas');
  cv.width = 4; cv.height = 256;
  const ctx = cv.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#0b1018');
  g.addColorStop(0.55, '#1c2436');
  g.addColorStop(0.8, '#333d54');
  g.addColorStop(1, '#1a1f2b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(280, 24, 16),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false }),
  );
  scene.add(sky);
}

// ---- свет ----
scene.add(new THREE.HemisphereLight('#66779c', '#2b2e36', 0.85));
const sun = new THREE.DirectionalLight('#c9d4ea', 0.55);
sun.position.set(50, 80, 40);
scene.add(sun);

// ---- мир ----
const world = buildWorld(scene);

// ---- персонаж ----
const loader = new THREE.TextureLoader();
const faceTex = loader.load('./assets/face.png');
const hairTex = loader.load('./assets/hair.png');
const packTex = loader.load('./assets/pack.png');
for (const t of [faceTex, hairTex, packTex]) t.colorSpace = THREE.SRGBColorSpace;
const character = createCharacter({ faceTex, hairTex, packTex });
scene.add(character.root);

// ---- игрок, HUD, звук ----
const player = new Player(world);
const hud = new Hud();
const sfx = new Sfx();
player.onStep = () => sfx.step();

let charYaw = Math.PI;
let started = false;
let current = null;
let minimapOn = false;
let lastHud = 0;
let lastMap = 0;
let exitedForWin = false;

// ---- ввод ----
const isLocked = () => document.pointerLockElement === canvas;

document.addEventListener('keydown', (e) => {
  if (e.code === 'Tab' || e.code === 'KeyM') {
    e.preventDefault();
    minimapOn = !minimapOn;
    document.getElementById('minimapWrap').classList.toggle('hidden', !minimapOn);
    return;
  }
  if (e.code === 'KeyF' && isLocked()) {
    player.fp = !player.fp;
    character.root.visible = !player.fp;
    hud.showToast(player.fp ? 'Вид от первого лица' : 'Вид от третьего лица', 1600);
    return;
  }
  if (e.code === 'KeyL' && isLocked()) {
    torchOn = !torchOn;
    flashlight.intensity = torchOn ? 22 : 0;
    hud.showToast(torchOn ? 'Фонарик включён' : 'Фонарик выключен', 1200);
    return;
  }
  if (e.code === 'KeyE' && isLocked()) {
    interact();
    return;
  }
  if (isLocked()) player.setKey(e.code, true);
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});

document.addEventListener('keyup', (e) => player.setKey(e.code, false));

document.addEventListener('mousemove', (e) => {
  if (isLocked()) player.look(e.movementX, e.movementY);
});

// ---- pointer lock / меню ----
const startEl = document.getElementById('start');
const pauseEl = document.getElementById('pause');
const winEl = document.getElementById('win');

function lock() {
  try {
    const p = canvas.requestPointerLock();
    if (p && typeof p.catch === 'function') {
      p.catch(() => setTimeout(() => { try { canvas.requestPointerLock(); } catch { /* noop */ } }, 1400));
    }
  } catch {
    /* noop */
  }
}

// подстраховка: клик по сцене возвращает управление
canvas.addEventListener('click', () => {
  if (started && !isLocked() && pauseEl.classList.contains('hidden') && winEl.classList.contains('hidden')) lock();
});

document.getElementById('startBtn').addEventListener('click', () => {
  sfx.init();
  started = true;
  lock();
  hud.showToast('Найдите ключи и откройте три запертые двери. Подсказки — в записках и на карте (Tab).', 7000);
});

document.getElementById('resumeBtn').addEventListener('click', lock);
document.getElementById('continueBtn').addEventListener('click', () => {
  winEl.classList.add('hidden');
  lock();
});

document.addEventListener('pointerlockchange', () => {
  if (isLocked()) {
    startEl.classList.add('hidden');
    pauseEl.classList.add('hidden');
  } else if (started && winEl.classList.contains('hidden')) {
    pauseEl.classList.remove('hidden');
    player.keys.clear();
  }
});

// ---- взаимодействие ----
function findInteract() {
  let best = null;
  let bestD = Infinity;
  const px = player.pos.x, pz = player.pos.z, py = player.pos.y + 0.9;
  for (const it of world.interactables) {
    if (it.type === 'key' && hud.foundKeys.has(it.id)) continue;
    if (it.type === 'note' && hud.foundNotes.has(it.id)) continue;
    // двери можно и закрыть, поэтому открытые тоже в списке
    const dx = it.pos.x - px, dz = it.pos.z - pz, dy = it.pos.y - py;
    if (Math.abs(dy) > 2.1) continue;
    const d = Math.hypot(dx, dz);
    if (d < it.radius && d < bestD) { bestD = d; best = it; }
  }
  return best;
}

function doorLabel(it) {
  const dr = it.door;
  const verb = dr.open ? 'закрыть' : 'открыть';
  if (dr.locked && !dr.open) return `открыть: ${dr.name} (нужен ключ)`;
  if (dr.id === 'main') return dr.open ? 'закрыть главный вход' : 'открыть главный вход';
  return `${verb}: ${dr.name}`;
}

function interact() {
  if (!current) return;
  const it = current;
  if (it.type === 'key') {
    hud.foundKeys.add(it.id);
    it.mesh.visible = false;
    sfx.pickup();
    const key = KEYS.find((k) => k.id === it.id);
    const map = { sklad: 'Склад / инвентарь', server: 'Серверная', hory: 'Вход на хоры' };
    const hint = map[it.id] ? ` Теперь можно открыть: ${map[it.id]}.` : '';
    hud.showToast(`🔑 Получен ${key.name}!${hint}`);
  } else if (it.type === 'note') {
    hud.foundNotes.add(it.id);
    it.mesh.visible = false;
    sfx.note();
    hud.showToast(it.note.text, 7000);
  } else if (it.type === 'door') {
    const dr = it.door;
    if (dr.locked && !dr.open && !hud.foundKeys.has(dr.keyId)) {
      const key = KEYS.find((k) => k.id === dr.keyId);
      sfx.buzz();
      hud.showToast(`🔒 Заперто. ${key.name} — он в комнате «${key.room}».`);
      return;
    }
    dr.open = !dr.open;
    dr.target = dr.open ? 1 : 0;
    dr.collider.active = !dr.open;
    sfx.openDoor();
    if (dr.locked && dr.open) {
      hud.openedDoors.add(dr.keyId);
      sfx.unlock();
      hud.showToast(`🔓 ${dr.name} — открыта!`);
    } else if (!dr.locked) {
      hud.showToast(dr.open ? `🚪 ${dr.name} — открыта` : `🚪 ${dr.name} — закрыта`, 1400);
    }
  }
}

// ---- цикл ----
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  let state = { speed: 0, moving: false, grounded: true };
  if (isLocked()) state = player.update(dt);

  // персонаж
  character.root.position.copy(player.pos);
  if (state.moving && state.speed > 0.4) {
    charYaw = Math.atan2(player.vel.x, player.vel.z);
  }
  let dy = charYaw - character.root.rotation.y;
  dy = ((dy + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  character.root.rotation.y += dy * Math.min(1, dt * 10);
  character.update(dt, state);

  // анимация дверей (открытие и закрытие)
  for (const dr of world.doors) {
    if (dr.p === undefined) dr.p = dr.open ? 1 : 0;
    const target = dr.open ? 1 : 0;
    if (dr.p !== target) {
      dr.p += Math.sign(target - dr.p) * dt * 2.4;
      if ((target === 1 && dr.p > 1) || (target === 0 && dr.p < 0)) dr.p = target;
      for (const lf of dr.leaves) lf.g.rotation.y = dr.p * lf.t;
    }
  }

  // ключи и записки
  let ki = 0;
  for (const it of world.interactables) {
    if (it.type === 'key') {
      if (it.mesh.visible) {
        it.mesh.position.y = it.pos.y + Math.sin(t * 2.2 + ki) * 0.07;
        it.mesh.rotation.y = t * 1.8 + ki;
        ki++;
      }
    } else if (it.type === 'note') {
      if (it.mesh.visible) {
        it.mesh.position.y = it.pos.y + Math.sin(t * 1.7 + it.pos.x) * 0.05;
        it.mesh.rotation.y = Math.sin(t * 0.9 + it.pos.z) * 0.55;
      }
    }
  }

  // подсказка взаимодействия
  current = isLocked() ? findInteract() : null;
  const label = current
    ? (current.type === 'door' ? doorLabel(current) : current.label)
    : null;
  if (label !== hud.lastLabel) {
    hud.lastLabel = label;
    hud.prompt(label);
  }

  // HUD
  if (t - lastHud > 0.25) {
    lastHud = t;
    hud.update(player);
  }
  if (hud.won && !exitedForWin) {
    exitedForWin = true;
    setTimeout(() => document.exitPointerLock(), 750);
  }
  if (minimapOn && t - lastMap > 0.1) {
    lastMap = t;
    hud.drawMinimap(player);
  }

  player.updateCamera(camera);
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

hud.update(player);
animate();

// отладочный доступ (скриншоты/тесты)
window.__game = { THREE, scene, camera, renderer, world, player, character, hud, sfx };
