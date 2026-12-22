// Диагностика дверей: достижимость точки взаимодействия и логика открытия.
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
const { KEYS, LOCKED_DOORS, START } = await import('../src/layout.js');

const world = buildWorld({ add() {} });

const hud = { foundKeys: new Set(), foundNotes: new Set(), openedDoors: new Set() };

function findInteract(px, py, pz) {
  let best = null;
  let bestD = Infinity;
  const eye = py + 0.9;
  for (const it of world.interactables) {
    if (it.type === 'key' && hud.foundKeys.has(it.id)) continue;
    if (it.type === 'note' && hud.foundNotes.has(it.id)) continue;
    if (it.type === 'door' && it.door.open) continue;
    const dx = it.pos.x - px, dz = it.pos.z - pz, dy = it.pos.y - eye;
    if (Math.abs(dy) > 2.1) continue;
    const d = Math.hypot(dx, dz);
    if (d < it.radius && d < bestD) { bestD = d; best = it; }
  }
  return best ? { type: best.type, id: best.id || best.door?.id, d: bestD } : null;
}

console.log('--- двери ---');
for (const d of world.doors) {
  console.log(`id=${d.id} locked=${d.locked} leaves=${d.leaves.length} collider=${d.collider ? 'да' : 'НЕТ'} open=${d.open}`);
}
console.log('интерактивов дверей:', world.interactables.filter((i) => i.type === 'door').map((i) => `${i.door.id}@${i.pos.x.toFixed(1)},${i.pos.y.toFixed(1)},${i.pos.z.toFixed(1)} r=${i.radius}`));

const spots = [
  ['главный вход (снаружи)', 30, 0, 38.6],
  ['главный вход (внутри)', 30, 0, 37.4],
  ['склад (из коридора)', 47.4, 0, 29.5],
  ['серверная (из коридора)', 12.7, 3.5, 33.5],
  ['хоры (из коридора)', 47.4, 3.5, 35.5],
  ['туалет', 12.7, 0, 36.75],
  ['медпункт', 12.7, 0, 33.75],
  ['раздевалки', 47.4, 0, 24],
  ['мастерская', 47.4, 0, 35],
  ['столовая', 12.7, 0, 5],
];
console.log('--- что находится рядом ---');
for (const [name, x, y, z] of spots) {
  console.log(name.padEnd(26), JSON.stringify(findInteract(x, y, z)));
}

console.log('--- открытие главной двери ---');
const main = world.doors.find((d) => d.id === 'main');
const it = world.interactables.find((i) => i.door === main);
console.log('до: open=', main.open, 'collider.active=', main.collider.active);
// эмулируем interact()
main.open = true;
main.collider.active = false;
console.log('после: open=', main.open, 'collider.active=', main.collider.active);

console.log('--- запертые двери без ключа ---');
for (const d of world.doors.filter((q) => q.locked)) {
  const key = KEYS.find((k) => k.id === d.keyId);
  console.log(`${d.id}: ключ ${d.keyId} найден=${hud.foundKeys.has(d.keyId)} -> ${hud.foundKeys.has(d.keyId) ? 'откроется' : 'заперто'}`);
}
