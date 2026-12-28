// Игрок: ввод, физика (AABB-коллизии, ступеньки, прыжок), камера.
import * as THREE from 'three';
import { START } from './layout.js';

const GRAVITY = 20;
const STEP_H = 0.56;
const RADIUS = 0.3;
const HEIGHT = 1.72;
const EYE = 1.58;

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = new THREE.Vector3(...START.pos);
    this.vel = new THREE.Vector3();
    this.vy = 0;
    this.yaw = START.yaw;
    this.pitch = -0.08;
    this.grounded = true;
    this.fp = false;
    this.speed = 0;
    this.moving = false;
    this.stepDist = 0;
    this.onStep = null; // callback звука шага
    this.keys = new Set();
  }

  setKey(code, down) {
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }

  look(dx, dy) {
    this.yaw -= dx * 0.0022;
    this.pitch -= dy * 0.0022;
    this.pitch = Math.max(-1.15, Math.min(1.25, this.pitch));
  }

  forward() {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  groundAt(x, z, maxTop) {
    let best = -Infinity;
    for (const b of this.world.groundBoxes) {
      if (x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z) continue;
      const top = b.max.y;
      if (top <= maxTop && top > best) best = top;
    }
    return best;
  }

  resolveAxis(axis, delta) {
    if (delta === 0) return;
    const p = this.pos;
    const r = RADIUS;
    let v = (axis === 'x' ? p.x : p.z) + delta;
    for (const c of this.world.colliders) {
      if (!c.active) continue;
      const b = c.box;
      if (b.max.y <= p.y + STEP_H) continue;
      if (b.min.y >= p.y + HEIGHT) continue;
      const lo = (axis === 'x' ? b.min.x : b.min.z) - r;
      const hi = (axis === 'x' ? b.max.x : b.max.z) + r;
      const other = axis === 'x' ? p.z : p.x;
      const oLo = (axis === 'x' ? b.min.z : b.min.x) - r;
      const oHi = (axis === 'x' ? b.max.z : b.max.x) + r;
      if (other <= oLo || other >= oHi) continue;
      if (v > lo && v < hi) {
        // выталкиваем к ближайшему краю зоны
        if (v - lo < hi - v) v = lo;
        else v = hi;
      }
    }
    if (axis === 'x') p.x = v;
    else p.z = v;
  }

  update(dt) {
    const k = this.keys;
    const f = this.forward();
    const right = new THREE.Vector3(-f.z, 0, f.x);
    const wish = new THREE.Vector3();
    if (k.has('KeyW') || k.has('ArrowUp')) wish.add(f);
    if (k.has('KeyS') || k.has('ArrowDown')) wish.sub(f);
    if (k.has('KeyD') || k.has('ArrowRight')) wish.add(right);
    if (k.has('KeyA') || k.has('ArrowLeft')) wish.sub(right);
    const running = k.has('ShiftLeft') || k.has('ShiftRight');
    const target = running ? 6.2 : 3.4;
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(target);

    const accel = this.grounded ? 12 : 4;
    const t = Math.min(1, dt * accel);
    this.vel.x += (wish.x - this.vel.x) * t;
    this.vel.z += (wish.z - this.vel.z) * t;
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.moving = this.speed > 0.3;

    // прыжок
    if ((k.has('Space')) && this.grounded) {
      this.vy = 5.4;
      this.grounded = false;
    }

    // горизонталь по осям
    this.resolveAxis('x', this.vel.x * dt);
    this.resolveAxis('z', this.vel.z * dt);

    // вертикаль
    if (!this.grounded || this.vy > 0) this.vy -= GRAVITY * dt;
    this.pos.y += this.vy * dt;

    const feet = this.pos.y;
    const top = this.groundAt(this.pos.x, this.pos.z, feet + STEP_H);
    const hasGround = top > -Infinity;
    if (this.vy > 0) {
      if (hasGround && top > feet && top <= feet + STEP_H) {
        this.pos.y = top; this.vy = 0;
      }
      this.grounded = false;
    } else if (hasGround && top >= feet - 0.2) {
      this.pos.y = top;
      this.vy = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    // шаги
    if (this.grounded && this.moving) {
      this.stepDist += this.speed * dt;
      if (this.stepDist > 1.9) {
        this.stepDist = 0;
        if (this.onStep) this.onStep();
      }
    }

    // поворачиваем модель в сторону движения
    return {
      speed: this.speed,
      moving: this.moving,
      grounded: this.grounded,
      vy: this.vy,
    };
  }

  eyePos() {
    return new THREE.Vector3(this.pos.x, this.pos.y + EYE, this.pos.z);
  }

  viewDir() {
    const cp = Math.cos(this.pitch);
    return new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
  }

  // пересечение отрезка с AABB (для камеры) — возвращает t ближайшего пересечения [0..1]
  segmentHit(a, b) {
    const d = new THREE.Vector3().subVectors(b, a);
    let firstHit = Infinity;
    for (const c of this.world.colliders) {
      if (!c.active) continue;
      const box = c.box;
      if (box.max.y <= this.pos.y + 0.3) continue;   // низкие объекты — не мешают
      if (box.min.y >= this.pos.y + HEIGHT + 0.4) continue;
      let t0 = 0, t1 = 1, ok = true;
      for (const ax of ['x', 'y', 'z']) {
        const lo = box.min[ax] - (ax === 'y' ? 0 : 0.05);
        const hi = box.max[ax] + (ax === 'y' ? 0 : 0.05);
        const dd = d[ax];
        if (Math.abs(dd) < 1e-9) {
          if (a[ax] < lo || a[ax] > hi) { ok = false; break; }
        } else {
          let n0 = (lo - a[ax]) / dd;
          let n1 = (hi - a[ax]) / dd;
          if (n0 > n1) { const tmp = n0; n0 = n1; n1 = tmp; }
          t0 = Math.max(t0, n0);
          t1 = Math.min(t1, n1);
          if (t0 > t1) { ok = false; break; }
        }
      }
      if (ok && t0 < firstHit) firstHit = t0;
    }
    return firstHit === Infinity ? 1 : firstHit;
  }

  updateCamera(camera, dist = 4.4) {
    const eye = this.eyePos();
    const dir = this.viewDir();
    if (this.fp) {
      camera.position.copy(eye);
      camera.lookAt(eye.clone().add(dir));
      return;
    }
    const desired = eye.clone().addScaledVector(dir, -dist);
    desired.y += 0.18;
    // подтягиваем камеру при препятствиях
    const t = this.segmentHit(eye, desired);
    if (t !== null && t < 1 && t > 0) {
      desired.copy(eye).addScaledVector(dir, -dist * Math.max(0.12, t - 0.06));
      desired.y += 0.18 * Math.max(0.12, t - 0.06);
    }
    // не уходить под пол
    const g = this.groundAt(desired.x, desired.z, eye.y + 0.5);
    if (g > -Infinity) desired.y = Math.max(desired.y, g + 0.35);
    camera.position.copy(desired);
    camera.lookAt(eye.x, eye.y + 0.1, eye.z);
  }
}
