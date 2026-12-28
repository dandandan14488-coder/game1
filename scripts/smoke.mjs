// Смоук-тест мира и физики в Node (без WebGL).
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
const { Player } = await import('../src/player.js');
const { ROOMS, KEYS, LOCKED_DOORS, START } = await import('../src/layout.js');

const fakeScene = { add() {} };
const world = buildWorld(fakeScene);

let fails = 0;
function check(name, cond, extra = '') {
  if (cond) console.log(`  ok  ${name}`);
  else { fails++; console.log(`FAIL  ${name} ${extra}`); }
}

console.log('--- статистика мира ---');
console.log(`коллайдеров: ${world.colliders.length}, зон пола: ${world.groundBoxes.length}, дверей: ${world.doors.length}, интерактивов: ${world.interactables.length}`);
check('3 запертые двери + главная', world.doors.filter(d => d.locked).length === 3 && world.doors.some(d => d.id === 'main'));
check('3 ключа', world.interactables.filter(i => i.type === 'key').length === KEYS.length);
check('8 записок', world.interactables.filter(i => i.type === 'note').length === 8);
check('у всех запертых дверей есть коллайдер', world.doors.filter(d => d.locked).every(d => d.collider && d.collider.active));
check('у главной двери есть коллайдер', world.doors.find(d => d.id === 'main').collider.active);

// проходимость: пол под стартом
{
  const p = new Player(world);
  p.pos.set(...START.pos);
  p.update(1 / 60);
  check('старт стоит на земле', p.grounded && Math.abs(p.pos.y - 0.03) < 0.1, `y=${p.pos.y.toFixed(3)}`);
}

// ходьба на север до закрытой двери
{
  const p = new Player(world);
  p.pos.set(...START.pos);
  p.setKey('KeyW', true);
  for (let i = 0; i < 60 * 8; i++) p.update(1 / 60);
  check('дошёл до главной двери и остановился', p.pos.z > 37.9 && p.pos.z < 39.5, `z=${p.pos.z.toFixed(2)}`);
  check('по X у входа (не ушёл вбок)', Math.abs(p.pos.x - 30) < 1.5, `x=${p.pos.x.toFixed(2)}`);
  // открываем дверь и идём дальше
  const main = world.doors.find(d => d.id === 'main');
  main.open = true; main.collider.active = false;
  for (let i = 0; i < 60 * 6; i++) p.update(1 / 60);
  check('прошёл в фойе', p.pos.z < 34, `z=${p.pos.z.toFixed(2)}`);
  check('в фойе на полу', p.grounded && p.pos.y < 0.1, `y=${p.pos.y.toFixed(2)}`);
}

// лестница ЛК-3: подъём на 2 этаж (низ марша у зап. стены)
{
  const p = new Player(world);
  p.pos.set(0.7, 0, 15.4);
  p.yaw = Math.PI / 2; // на восток
  p.setKey('KeyW', true);
  for (let i = 0; i < 60 * 14; i++) p.update(1 / 60);
  check('поднялся по ЛК-3 на 2 этаж', p.pos.y > 3.4, `y=${p.pos.y.toFixed(2)} x=${p.pos.x.toFixed(2)}`);
  check('вышел на площадку 2 этажа', p.pos.x > 10.5, `x=${p.pos.x.toFixed(2)}`);
}

// лестница ЛК-В (зеркальная): подъём на 2 этаж
{
  const p = new Player(world);
  p.pos.set(59.3, 0, 16.4);
  p.yaw = -Math.PI / 2; // на запад
  p.setKey('KeyW', true);
  for (let i = 0; i < 60 * 14; i++) p.update(1 / 60);
  check('поднялся по ЛК-В на 2 этаж', p.pos.y > 3.4, `y=${p.pos.y.toFixed(2)} x=${p.pos.x.toFixed(2)}`);
  check('вышел на площадку 2 этажа', p.pos.x < 50.5, `x=${p.pos.x.toFixed(2)}`);
}

// ГЛ. лестница: подъём из фойе на 2 этаж
{
  const p = new Player(world);
  p.pos.set(24.5, 0, 27);
  p.yaw = Math.PI / 2;
  p.setKey('KeyW', true);
  let maxY = 0;
  for (let i = 0; i < 60 * 10; i++) { p.update(1 / 60); maxY = Math.max(maxY, p.pos.y); }
  check('ГЛ. лестница: подъём на 2 этаж', p.pos.y > 3.3, `y=${p.pos.y.toFixed(2)} x=${p.pos.x.toFixed(2)}`);
  check('вышел из колодца на перекрытие', p.pos.x > 33.4, `x=${p.pos.x.toFixed(2)}`);
  check('на перекрытии стоит', p.grounded, `grounded=${p.grounded}`);
}

// запертая дверь склада блокирует
{
  const p = new Player(world);
  p.pos.set(46.5, 0, 29.5);
  p.yaw = Math.PI / 2;
  p.setKey('KeyW', true);
  for (let i = 0; i < 60 * 4; i++) p.update(1 / 60);
  check('склад заперт — не проходит', p.pos.x < 47.8, `x=${p.pos.x.toFixed(2)}`);
  const dr = world.doors.find(d => d.id === 'sklad');
  dr.open = true; dr.collider.active = false;
  for (let i = 0; i < 60 * 4; i++) p.update(1 / 60);
  check('склад открыт — проходит', p.pos.x > 48.5, `x=${p.pos.x.toFixed(2)}`);
  check('внутри склада', p.pos.x > 49 && p.pos.x < 59.9 && p.pos.z > 27.5 && p.pos.z < 31.5,
    `x=${p.pos.x.toFixed(2)} z=${p.pos.z.toFixed(2)}`);
}

// 2 этаж: коридор и перила галереи (двор)
{
  const p = new Player(world);
  p.pos.set(30, 3.52, 16);
  p.update(1 / 60);
  check('2 этаж: стоит на перекрытии', p.grounded && Math.abs(p.pos.y - 3.52) < 0.05, `y=${p.pos.y.toFixed(3)}`);
  p.pos.set(20, 3.52, 15.5);
  p.yaw = Math.PI; // на север
  p.setKey('KeyW', true);
  for (let i = 0; i < 60 * 3; i++) p.update(1 / 60);
  check('перила галереи не дают упасть во двор', p.pos.z > 14.15, `z=${p.pos.z.toFixed(2)}`);
}

// колодец ГЛ. лестницы: не проваливаемся
{
  const p = new Player(world);
  p.pos.set(23, 3.52, 29);
  p.yaw = 0; // на юг, к проёму второго света? на восток к лестнице
  p.yaw = Math.PI / 2;
  p.setKey('KeyW', true);
  for (let i = 0; i < 60 * 4; i++) p.update(1 / 60);
  check('вокруг проёма ходит по полу', p.grounded && p.pos.y > 3.4, `y=${p.pos.y.toFixed(2)} x=${p.pos.x.toFixed(2)}`);
}

// прыжок
{
  const p = new Player(world);
  p.pos.set(30, 0.03, 45);
  p.update(1 / 60);
  p.setKey('Space', true);
  let maxY = 0;
  for (let i = 0; i < 40; i++) { p.update(1 / 60); maxY = Math.max(maxY, p.pos.y); }
  check('прыжок вверх > 0.4 м', maxY > 0.45, `maxY=${maxY.toFixed(2)}`);
  p.setKey('Space', false);
  for (let i = 0; i < 90; i++) p.update(1 / 60);
  check('приземлился', p.grounded && p.pos.y < 0.1, `y=${p.pos.y.toFixed(2)}`);
}

// все ключи достижимы: телепорт в каждую комнату — ключ под ногами, пол есть
{
  let ok = true;
  for (const k of KEYS) {
    const p = new Player(world);
    p.pos.set(k.pos[0], k.pos[1] + 1.0, k.pos[2]);
    let grounded = false;
    for (let i = 0; i < 30; i++) { const s = p.update(1 / 60); if (s.grounded) grounded = true; }
    if (!grounded) { ok = false; console.log(`   ключ ${k.id} — не нашёл пол`); }
  }
  check('пол есть под всеми ключами', ok);
}

// комнаты не пересекают колодцы лестниц (нет «мостов» через проём)
{
  const holes = (await import('../src/layout.js')).SLAB_HOLES;
  const stairRooms = new Set(['lk3u', 'lkvu']); // лестничные клетки — их пол это колодец
  let ok = true;
  for (const r of ROOMS.filter(r => r.f === 1 && !stairRooms.has(r.id))) {
    for (const h of holes) {
      const ix = Math.max(0, Math.min(r.x1, h.x1) - Math.max(r.x0, h.x0));
      const iz = Math.max(0, Math.min(r.z1, h.z1) - Math.max(r.z0, h.z0));
      if (ix > 0.05 && iz > 0.05) {
        // допустимо только если комната целиком в проёме (лестничная клетка)
        const inside = r.x0 >= h.x0 - 0.01 && r.x1 <= h.x1 + 0.01 && r.z0 >= h.z0 - 0.01 && r.z1 <= h.z1 + 0.01;
        if (!inside) { ok = false; console.log(`   ${r.id} пересекает проём ${JSON.stringify(h)}`); }
      }
    }
  }
  check('комнаты 2 этажа не нависают над проёмами', ok);
}

// NaN
{
  const p = new Player(world);
  p.pos.set(...START.pos);
  p.setKey('KeyW', true);
  p.setKey('Space', true);
  let ok = true;
  for (let i = 0; i < 60 * 30; i++) {
    p.update(1 / 60);
    if (!Number.isFinite(p.pos.x + p.pos.y + p.pos.z)) { ok = false; break; }
  }
  check('30 сек симуляции без NaN', ok);
}

console.log(fails === 0 ? '\nВСЕ ТЕСТЫ ПРОЙДЕНЫ' : `\nПРОВАЛЕНО: ${fails}`);
process.exit(fails ? 1 : 0);
