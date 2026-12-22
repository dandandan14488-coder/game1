// План колледжа: здание 60×38 м. X — с запада на восток, Z — с севера на юг.
// Этаж 0: Y=0, этаж 1: Y=3.5. Все размеры в метрах.

export const BUILDING = { w: 60, d: 38 };
export const FLOOR_H = 3.5;
export const WALL_H = 3.5;
export const DOOR_H = 2.1;
export const ARCH_H = 2.45;
export const MAIN_DOOR_H = 2.6;

// Цвета по легенде плана
export const CAT = {
  classroom: '#46617e',
  canteen: '#8a6a35',
  assembly: '#66568c',
  service: '#565d69',
  lab: '#2f6f74',
  sport: '#8a5533',
  admin: '#77373f',
  yard: '#2f5d3f',
  corr: '#343b48',
};

// Комната: side N=z0, S=z1, W=x0, E=x1. at — центр двери вдоль стены.
export const ROOMS = [
  // ---------- Этаж 1 (f:0) ----------
  { id: 'canteen', name: 'Столовая', f: 0, x0: 0, z0: 0, x1: 12, z1: 10, cat: 'canteen',
    doors: [{ side: 'E', at: 5, w: 1.6 }] },
  { id: 'kitchen', name: 'Кухня / раздача', f: 0, x0: 0, z0: 10, x1: 12, z1: 14, cat: 'canteen',
    doors: [{ side: 'N', at: 6, w: 2.4, arch: true }, { side: 'E', at: 12, w: 1.4 }] },
  { id: 'lk3', name: 'ЛК-3 · зап. лестница', f: 0, x0: 0, z0: 14, x1: 12, z1: 20, cat: 'service',
    doors: [{ side: 'E', at: 15.4, w: 1.8 }] },
  { id: 'a101', name: 'Ауд. 101 · Химия', f: 0, x0: 0, z0: 20, x1: 12, z1: 26, cat: 'lab',
    doors: [{ side: 'E', at: 23, w: 1.6 }] },
  { id: 'a102', name: 'Ауд. 102 · Физика', f: 0, x0: 0, z0: 26, x1: 12, z1: 32, cat: 'lab',
    doors: [{ side: 'E', at: 29, w: 1.6 }] },
  { id: 'med', name: 'Медпункт', f: 0, x0: 0, z0: 32, x1: 12, z1: 35.5, cat: 'service',
    doors: [{ side: 'E', at: 33.75, w: 1.4 }] },
  { id: 'wc0', name: 'Туалеты М/Ж', f: 0, x0: 0, z0: 35.5, x1: 12, z1: 38, cat: 'service',
    doors: [{ side: 'E', at: 36.75, w: 1.4 }] },

  { id: 'sport', name: 'Спортзал', f: 0, x0: 48, z0: 0, x1: 60, z1: 15, cat: 'sport', h: 7,
    doors: [{ side: 'W', at: 9, w: 2.4 }] },
  { id: 'lkv', name: 'ЛК-В · вост. лестница', f: 0, x0: 48, z0: 15, x1: 60, z1: 21, cat: 'service',
    doors: [{ side: 'W', at: 16.4, w: 1.8 }] },
  { id: 'dress', name: 'Раздевалки и душевые', f: 0, x0: 48, z0: 21, x1: 60, z1: 27, cat: 'service',
    doors: [{ side: 'W', at: 24, w: 1.6 }] },
  { id: 'sklad', name: 'Склад / инвентарь', f: 0, x0: 48, z0: 27, x1: 60, z1: 32, cat: 'service',
    doors: [{ side: 'W', at: 29.5, w: 1.4, locked: true, keyId: 'sklad' }] },
  { id: 'workshop', name: 'Ауд. 104 · Мастерская', f: 0, x0: 48, z0: 32, x1: 60, z1: 38, cat: 'lab',
    doors: [{ side: 'W', at: 35, w: 1.6 }] },

  { id: 'court', name: 'Внутренний двор', f: 0, x0: 16, z0: 0, x1: 44, z1: 14, cat: 'yard',
    doors: [
      { side: 'S', at: 21.5, w: 7, arch: true },
      { side: 'S', at: 30, w: 7, arch: true },
      { side: 'S', at: 38.5, w: 7, arch: true },
    ] },
  { id: 'a103', name: 'Ауд. 103', f: 0, x0: 16, z0: 18, x1: 25, z1: 26, cat: 'classroom',
    doors: [{ side: 'N', at: 20.5, w: 1.6 }] },
  { id: 'cloak', name: 'Гардероб', f: 0, x0: 25, z0: 18, x1: 35, z1: 26, cat: 'service',
    doors: [{ side: 'N', at: 30, w: 1.8 }] },
  { id: 'office', name: 'Канцелярия / кабинет зав.', f: 0, x0: 35, z0: 18, x1: 44, z1: 26, cat: 'admin',
    doors: [{ side: 'N', at: 39.5, w: 1.6 }] },
  { id: 'guard', name: 'Охрана / вахта', f: 0, x0: 16, z0: 32, x1: 21, z1: 38, cat: 'admin',
    doors: [{ side: 'E', at: 35, w: 1.4 }, { side: 'W', at: 34, w: 1.4 }] },
  { id: 'foye', name: 'Главный вестибюль / фойе', f: 0, x0: 16, z0: 26, x1: 44, z1: 38, cat: 'service',
    doors: [
      { side: 'W', at: 29, w: 6, arch: true },
      { side: 'E', at: 29, w: 6, arch: true },
      { side: 'S', at: 30, w: 4.4, main: true },
    ] },

  // ---------- Этаж 2 (f:1) ----------
  { id: 'assembly', name: 'Актовый зал', f: 1, x0: 0, z0: 0, x1: 12, z1: 14, cat: 'assembly',
    doors: [{ side: 'E', at: 7, w: 2.4 }] },
  { id: 'lk3u', name: 'ЛК-3 (зап. лестница)', f: 1, x0: 0, z0: 14, x1: 12, z1: 20, cat: 'service',
    doors: [{ side: 'E', at: 15.4, w: 1.8 }] },
  { id: 'a201', name: 'Ауд. 201 · ИГ-кабинет', f: 1, x0: 0, z0: 20, x1: 12, z1: 26, cat: 'lab',
    doors: [{ side: 'E', at: 23, w: 1.6 }] },
  { id: 'library', name: 'Библиотека и читальный зал', f: 1, x0: 0, z0: 26, x1: 12, z1: 32, cat: 'classroom',
    doors: [{ side: 'E', at: 29, w: 1.6 }] },
  { id: 'server', name: 'Серверная (тех. зона)', f: 1, x0: 0, z0: 32, x1: 12, z1: 35, cat: 'lab',
    doors: [{ side: 'E', at: 33.5, w: 1.4, locked: true, keyId: 'server' }] },
  { id: 'wc1', name: 'Туалеты М/Ж', f: 1, x0: 0, z0: 35, x1: 12, z1: 38, cat: 'service',
    doors: [{ side: 'E', at: 36.5, w: 1.4 }] },

  { id: 'lkvu', name: 'ЛК-В (вост. лестница)', f: 1, x0: 48, z0: 15, x1: 60, z1: 21, cat: 'service',
    doors: [{ side: 'W', at: 16.4, w: 1.8 }] },
  { id: 'a203', name: 'Ауд. 203 · История', f: 1, x0: 48, z0: 21, x1: 60, z1: 27, cat: 'classroom',
    doors: [{ side: 'W', at: 24, w: 1.6 }] },
  { id: 'a204', name: 'Ауд. 204 · Математика', f: 1, x0: 48, z0: 27, x1: 60, z1: 33, cat: 'classroom',
    doors: [{ side: 'W', at: 30, w: 1.6 }] },
  { id: 'choir', name: 'Вход на хоры / тех. зона', f: 1, x0: 48, z0: 33, x1: 60, z1: 38, cat: 'service',
    doors: [{ side: 'W', at: 35.5, w: 1.4, locked: true, keyId: 'hory' }] },

  { id: 'a202', name: 'Ауд. 202 · Яз. язык', f: 1, x0: 16, z0: 18, x1: 25, z1: 26, cat: 'classroom',
    doors: [{ side: 'N', at: 20.5, w: 1.6 }, { side: 'S', at: 20.5, w: 1.6 }] },
  { id: 'teachers', name: 'Учительская / диспетчерская', f: 1, x0: 25, z0: 18, x1: 35, z1: 26, cat: 'admin',
    doors: [{ side: 'N', at: 30, w: 1.6 }, { side: 'E', at: 22, w: 1.4 }] },
  { id: 'director', name: 'Кабинет директора', f: 1, x0: 35, z0: 18, x1: 44, z1: 26, cat: 'admin',
    doors: [{ side: 'N', at: 39.5, w: 1.6 }, { side: 'S', at: 42.5, w: 1.6 }] },
];

// Открытые коридоры (сквозные, 4 м)
export const CORRIDORS = [
  { f: 0, x0: 12, z0: 0, x1: 16, z1: 38, name: 'Западный коридор' },
  { f: 0, x0: 44, z0: 0, x1: 48, z1: 38, name: 'Восточный коридор' },
  { f: 0, x0: 12, z0: 14, x1: 48, z1: 18, name: 'Северный коридор' },
  { f: 1, x0: 12, z0: 0, x1: 16, z1: 38, name: 'Западный коридор' },
  { f: 1, x0: 44, z0: 0, x1: 48, z1: 38, name: 'Восточный коридор' },
  { f: 1, x0: 12, z0: 14, x1: 48, z1: 18, name: 'Галерея / северный коридор' },
];

// Лестницы: прямой марш. floorY — низ, topY — верх.
// x0 — низ марша (dir=1 подъём на восток, dir=-1 на запад), z — ближняя кромка
export const STAIRS = [
  { id: 'lk3', x0: 0.4, z: 14.4, dir: 1, width: 2, steps: 19, depth: 0.5, floorY: 0, topY: 3.5 },
  { id: 'lkv', x0: 59.6, z: 15.4, dir: -1, width: 2, steps: 19, depth: 0.5, floorY: 0, topY: 3.5 },
  { id: 'gl', x0: 24, z: 27, dir: 1, width: 4, steps: 20, depth: 0.5, floorY: 0, topY: 3.5 },
];

// Отверстия в плите перекрытия (2 этаж) и в крыше
export const SLAB_HOLES = [
  { x0: 16, z0: 0, x1: 44, z1: 14 },    // внутренний двор
  { x0: 48, z0: 0, x1: 60, z1: 15 },    // второй свет спортзала
  { x0: 0, z0: 14, x1: 9.9, z1: 20 },   // колодец ЛК-3 (выход на площадку x 9.9-12)
  { x0: 50.1, z0: 15, x1: 60, z1: 21 },  // колодец ЛК-В (выход на площадку x 48-50.1)
  { x0: 22.5, z0: 26, x1: 34, z1: 32 }, // марш ГЛ. лестницы
  { x0: 24, z0: 32, x1: 36, z1: 38 },   // второй свет над фойе
];
export const ROOF_HOLES = [
  { x0: 16, z0: 0, x1: 44, z1: 14 },    // двор под открытым небом
];

// Ограждения проёмов (2 этаж). Отрезки вдоль линий.
export const RAILINGS = [
  // двор: галерея и торцы
  { x0: 16, z0: 14, x1: 44, z1: 14 },
  { x0: 16, z0: 0, x1: 16, z1: 14 },
  { x0: 44, z0: 0, x1: 44, z1: 14 },
  // колодцы ЛК-3 и ЛК-В ограничены стенами комнат — перила не нужны
  // ГЛ. лестница + второй свет (единый проём)
  { x0: 22.5, z0: 26, x1: 34, z1: 26 },
  { x0: 22.5, z0: 32, x1: 24, z1: 32 },
  { x0: 34, z0: 32, x1: 36, z1: 32 },
  { x0: 22.5, z0: 26, x1: 22.5, z1: 32 },
  { x0: 34, z0: 26, x1: 34, z1: 27 },
  { x0: 34, z0: 31, x1: 34, z1: 32 },
  { x0: 24, z0: 32, x1: 24, z1: 38 },
  { x0: 36, z0: 32, x1: 36, z1: 38 },
];

// Ключи: где лежат и что открывают
export const KEYS = [
  { id: 'sklad', name: 'Ключ от склада', room: 'Гардероб', color: '#ffcc55',
    pos: [27.2, 1.05, 19.0], floor: 0 },
  { id: 'server', name: 'Ключ от серверной', room: 'Учительская', color: '#66c8ff',
    pos: [30, 4.45, 22.5], floor: 1 },
  { id: 'hory', name: 'Ключ от хоров', room: 'Библиотека', color: '#7dff9a',
    pos: [3, 4.45, 31.3], floor: 1 },
];

// Сюжетные записки (подсказки и атмосфера)
export const NOTES = [
  { id: 'n1', pos: [6, 1.25, 5], floor: 0, text: 'Записка на кухне: «Понедельник — пирожки. Не забыть!»' },
  { id: 'n2', pos: [54, 1.3, 12], floor: 0, text: 'Тренер: «Мячей нет — всё в складе. Ключ у гардеробщицы».' },
  { id: 'n3', pos: [24, 1.4, 36], floor: 0, text: 'Объявление: «В субботу — субботник во внутреннем дворе».' },
  { id: 'n4', pos: [6, 4.9, 3], floor: 1, text: 'Афиша: «Вечер поэзии» — в пятницу, 18:00, актовый зал.' },
  { id: 'n5', pos: [10.5, 4.9, 27], floor: 1, text: 'Библиотекарь: «Книги сдавать в окошко. И не шуметь».' },
  { id: 'n6', pos: [54, 1.35, 33.2], floor: 0, text: 'Чертёж на верстаке: «Серверная. Вход с 2 этажа».' },
  { id: 'n7', pos: [43, 4.9, 19], floor: 1, text: 'Директор уехал в министерство до четверга.' },
  { id: 'n8', pos: [33, 1.3, 24], floor: 0, text: 'Гардеробщица: «Ключ от склада у меня. Ищу меня!»' },
];

// Закрытые двери
export const LOCKED_DOORS = [
  { keyId: 'sklad', room: 'Склад / инвентарь', floor: 0, line: 'x', pos: 48, a: 28.8, b: 30.2 },
  { keyId: 'server', room: 'Серверная', floor: 1, line: 'x', pos: 12, a: 32.8, b: 34.2 },
  { keyId: 'hory', room: 'Вход на хоры', floor: 1, line: 'x', pos: 48, a: 34.8, b: 36.2 },
];

// Наружные зоны
export const GROUNDS = { x0: -8, x1: 68, z0: -8, z1: 56 };
export const START = { pos: [30, 0, 52], yaw: Math.PI };
