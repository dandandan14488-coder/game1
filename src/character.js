// Персонаж: подросток с рюкзаком и наушниками (по референсу).
import * as THREE from 'three';

const C = {
  skin: '#c9a38d',
  hair: '#25201d',
  hoodie: '#3f4c5e',
  hoodieDark: '#2e3846',
  hoodieLight: '#4d5d74',
  pants: '#26282e',
  shoe: '#e6e6e4',
  sole: '#17181a',
  pack: '#474e3a',
  packDark: '#3a4030',
  strap: '#161616',
  white: '#eceae4',
};

export function createCharacter({ faceTex, hairTex, packTex }) {
  const root = new THREE.Group();      // позиция = ноги
  const body = new THREE.Group();      // наклон/покачивание
  root.add(body);

  const lam = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, ...opts });

  const box = (w, h, d, color, x, y, z, parent = body, opts = {}) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), opts.mat || lam(color));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  // ---- ноги ----
  const legs = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.1, 0.9, 0);
    body.add(pivot);
    box(0.17, 0.76, 0.19, C.pants, 0, -0.4, 0, pivot);
    box(0.19, 0.13, 0.31, C.shoe, 0, -0.83, 0.05, pivot);
    box(0.2, 0.05, 0.32, C.sole, 0, -0.89, 0.05, pivot);
    legs.push(pivot);
  }

  // ---- корпус ----
  box(0.42, 0.54, 0.25, C.hoodie, 0, 1.17, 0);
  box(0.44, 0.09, 0.27, C.hoodieDark, 0, 0.93, 0);
  box(0.26, 0.15, 0.04, C.hoodieLight, 0, 1.0, 0.13);   // карман
  box(0.3, 0.17, 0.15, C.hoodieDark, 0, 1.47, -0.13);   // капюшон
  box(0.32, 0.08, 0.22, C.hoodieDark, 0, 1.44, 0.0);
  box(0.02, 0.19, 0.02, C.white, -0.045, 1.36, 0.13);   // шнурки
  box(0.02, 0.19, 0.02, C.white, 0.045, 1.36, 0.13);

  // ---- руки ----
  const arms = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.24, 1.39, 0);
    body.add(pivot);
    box(0.14, 0.46, 0.16, C.hoodie, 0, -0.25, 0, pivot);
    box(0.14, 0.07, 0.16, C.hoodieDark, 0, -0.5, 0, pivot);
    box(0.12, 0.1, 0.13, C.skin, 0, -0.57, 0, pivot);
    arms.push(pivot);
  }

  // ---- шея и голова ----
  box(0.12, 0.1, 0.12, C.skin, 0, 1.47, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 24, 18), lam(C.skin));
  head.scale.set(1, 1.08, 0.98);
  head.position.set(0, 1.63, 0);
  body.add(head);

  // лицо — фрагмент текстуры модели на изогнутой поверхности
  if (faceTex) {
    const face = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.27, 24, 1, true, -0.8, 1.6),
      new THREE.MeshLambertMaterial({ map: faceTex }),
    );
    face.position.set(0, 1.625, 0);
    body.add(face);
  }

  // ---- волосы ----
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 24, 16, 0, Math.PI * 2, 0, 1.3),
    hairTex
      ? new THREE.MeshLambertMaterial({ map: hairTex })
      : lam(C.hair),
  );
  cap.scale.set(1, 1.04, 1);
  cap.position.set(0, 1.63, 0);
  body.add(cap);
  box(0.27, 0.18, 0.07, C.hair, 0, 1.6, -0.115);          // затылок
  box(0.05, 0.15, 0.2, C.hair, -0.125, 1.62, 0.0);        // бок
  box(0.05, 0.15, 0.2, C.hair, 0.125, 1.62, 0.0);
  box(0.23, 0.07, 0.05, C.hair, 0, 1.73, 0.1);            // чёлка
  // уши
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), lam(C.skin));
    ear.position.set(sx * 0.132, 1.62, 0.005);
    body.add(ear);
  }

  // ---- наушники на шее ----
  box(0.3, 0.045, 0.05, C.strap, 0, 1.545, -0.095);
  for (const sx of [-1, 1]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 14), lam(C.strap));
    cup.rotation.z = Math.PI / 2;
    cup.position.set(sx * 0.135, 1.5, 0.04);
    body.add(cup);
  }

  // ---- рюкзак ----
  box(0.36, 0.4, 0.17, C.pack, 0, 1.15, -0.245);
  box(0.34, 0.11, 0.05, C.packDark, 0, 1.36, -0.31);
  if (packTex) {
    const pocket = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.27),
      new THREE.MeshLambertMaterial({ map: packTex }),
    );
    pocket.position.set(0, 1.1, -0.337);
    pocket.rotation.y = Math.PI;
    body.add(pocket);
  }
  box(0.05, 0.42, 0.03, C.strap, -0.1, 1.15, -0.335);
  box(0.05, 0.42, 0.03, C.strap, 0.1, 1.15, -0.335);
  for (const sx of [-1, 1]) box(0.07, 0.05, 0.42, C.strap, sx * 0.115, 1.44, -0.1);

  // ---- тень ----
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.34, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  let phase = 0;
  let t = 0;

  function update(dt, st) {
    t += dt;
    const { speed, moving, grounded } = st;
    const amp = Math.min(1, speed / 4) * 0.62;

    if (moving && grounded) phase += dt * (4 + speed * 1.6);
    const swing = Math.sin(phase) * amp;

    if (grounded) {
      legs[0].rotation.x = swing;
      legs[1].rotation.x = -swing;
      arms[0].rotation.x = -swing * 0.8;
      arms[1].rotation.x = swing * 0.8;
      body.position.y = moving ? Math.abs(Math.sin(phase * 2)) * 0.03 : Math.sin(t * 1.8) * 0.006;
      body.rotation.z = moving ? Math.sin(phase) * 0.04 : 0;
      body.rotation.x = moving ? 0.04 : 0;
    } else {
      legs[0].rotation.x = THREE.MathUtils.lerp(legs[0].rotation.x, 0.5, dt * 8);
      legs[1].rotation.x = THREE.MathUtils.lerp(legs[1].rotation.x, -0.25, dt * 8);
      arms[0].rotation.x = THREE.MathUtils.lerp(arms[0].rotation.x, -0.5, dt * 8);
      arms[1].rotation.x = THREE.MathUtils.lerp(arms[1].rotation.x, -0.4, dt * 8);
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, 0, dt * 6);
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, -0.06, dt * 6);
    }
  }

  return { root, body, update, legs, arms };
}
