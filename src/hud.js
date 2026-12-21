// HUD: локация, ключи, записки, подсказки, мини-карта по плану.
import {
  ROOMS, CORRIDORS, KEYS, NOTES, LOCKED_DOORS, CAT, SLAB_HOLES, STAIRS, GROUNDS,
} from './layout.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = {
      loc: $('locName'), floor: $('locFloor'),
      keys: $('keysList'), notes: $('notesCount'),
      prompt: $('prompt'), toast: $('toast'),
      obj: $('objList'), minimap: $('minimap'),
      win: $('win'), winStats: $('winStats'),
    };
    this.ctx = this.el.minimap.getContext('2d');
    this.foundKeys = new Set();
    this.foundNotes = new Set();
    this.openedDoors = new Set();
    this.lastLoc = '';
    this.toastTimer = 0;
    this.won = false;
  }

  floorOf(y) { return y > 1.75 ? 1 : 0; }

  locationName(x, z, f) {
    for (const r of ROOMS) {
      if (r.f === f && x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r.name;
    }
    for (const c of CORRIDORS) {
      if (c.f === f && x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1) return c.name;
    }
    if (f === 1 && x >= 16 && x <= 44 && z >= 26 && z <= 38) return 'Второй свет над фойе';
    if (f === 0) {
      if (z > 38) {
        if (x >= 14 && x <= 46) return 'Входная площадь';
        if (x < 14) return 'Сквер у колледжа';
        return 'Спортивная площадка';
      }
      if (z < 0) return 'Северная сторона';
      return 'Территория колледжа';
    }
    return 'Крыша / тех. зона';
  }

  update(player) {
    const f = this.floorOf(player.pos.y);
    const name = this.locationName(player.pos.x, player.pos.z, f);
    if (name !== this.lastLoc) {
      this.lastLoc = name;
      this.el.loc.textContent = name;
    }
    this.el.floor.textContent = f === 0 ? '1 этаж' : '2 этаж';

    // ключи
    this.el.keys.innerHTML = KEYS.map((k) => {
      const got = this.foundKeys.has(k.id);
      return `<span class="keychip ${got ? 'got' : ''}" style="--kc:${k.color}">${got ? '🔑' : '○'} ${k.name.replace('Ключ от ', '')}</span>`;
    }).join('');

    this.el.notes.textContent = `Записки: ${this.foundNotes.size} / ${NOTES.length}`;

    // цели
    this.el.obj.innerHTML = LOCKED_DOORS.map((d) => {
      const opened = this.openedDoors.has(d.keyId);
      const key = KEYS.find((k) => k.id === d.keyId);
      const have = this.foundKeys.has(d.keyId);
      const state = opened ? '<b class="ok">открыто</b>' : have ? '<b class="have">ключ есть</b>' : `<span>ключ: ${key.room}</span>`;
      return `<div class="obj ${opened ? 'done' : ''}"><span class="dot ${opened ? 'd-ok' : have ? 'd-have' : 'd-no'}"></span>${d.room} — ${state}</div>`;
    }).join('');

    if (this.foundKeys.size === KEYS.length && !this.hintAllKeys) {
      this.hintAllKeys = true;
      this.showToast('Все ключи найдены! Осталось открыть запертые двери.');
    }
    if (this.openedDoors.size === LOCKED_DOORS.length && !this.won) {
      this.won = true;
      this.el.winStats.textContent = `Найдено записок: ${this.foundNotes.size} из ${NOTES.length}. Ключей: ${this.foundKeys.size} из ${KEYS.length}.`;
      setTimeout(() => this.el.win.classList.remove('hidden'), 600);
    }
  }

  prompt(text) {
    if (text) {
      this.el.prompt.innerHTML = `<span class="key">E</span> ${text}`;
      this.el.prompt.classList.add('show');
    } else {
      this.el.prompt.classList.remove('show');
    }
  }

  showToast(text, ms = 5200) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('show'), ms);
  }

  // ---------- мини-карта ----------
  drawMinimap(player) {
    const cv = this.el.minimap;
    const ctx = this.ctx;
    const W = cv.width, H = cv.height;
    const f = this.floorOf(player.pos.y);
    const s = 9.4, m = 34;
    const X = (x) => m + x * s;
    const Z = (z) => m + z * s;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(14,17,23,0.92)';
    ctx.fillRect(0, 0, W, H);

    // фон здания
    ctx.fillStyle = '#1c222c';
    ctx.fillRect(X(0), Z(0), 60 * s, 38 * s);

    // зоны
    const zones = [];
    for (const c of CORRIDORS) if (c.f === f) zones.push({ ...c, color: CAT.corr });
    for (const r of ROOMS) if (r.f === f) zones.push({ ...r, color: r.id === 'court' ? CAT.yard : CAT[r.cat] });
    if (f === 1) zones.push({ x0: 16, z0: 26, x1: 44, z1: 38, color: CAT.service });
    for (const z of zones) {
      ctx.fillStyle = z.color;
      ctx.fillRect(X(z.x0), Z(z.z0), (z.x1 - z.x0) * s, (z.z1 - z.z0) * s);
    }

    // проёмы в перекрытии (2 этаж)
    if (f === 1) {
      ctx.fillStyle = '#0d1015';
      for (const h of SLAB_HOLES) {
        ctx.fillRect(X(h.x0), Z(h.z0), (h.x1 - h.x0) * s, (h.z1 - h.z0) * s);
      }
      ctx.strokeStyle = '#59616f';
      ctx.lineWidth = 1;
      for (const h of SLAB_HOLES) {
        ctx.strokeRect(X(h.x0), Z(h.z0), (h.x1 - h.x0) * s, (h.z1 - h.z0) * s);
      }
    }

    // лестницы
    ctx.fillStyle = '#6a7280';
    for (const st of STAIRS) {
      const x0 = st.dir > 0 ? st.x0 : st.x0 - st.steps * st.depth;
      const w = st.steps * st.depth;
      ctx.fillRect(X(x0), Z(st.z), w * s, st.width * s);
      ctx.strokeStyle = '#2c313b';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 6; i++) {
        const xx = X(x0 + (w * i) / 6);
        ctx.beginPath();
        ctx.moveTo(xx, Z(st.z));
        ctx.lineTo(xx, Z(st.z + st.width));
        ctx.stroke();
      }
    }

    // двери
    for (const r of ROOMS) {
      if (r.f !== f) continue;
      for (const d of r.doors || []) {
        const a = d.at - d.w / 2, b = d.at + d.w / 2;
        const locked = d.locked && !this.openedDoors.has(d.keyId);
        ctx.strokeStyle = d.locked ? (locked ? '#ff5555' : '#55dd88') : d.main ? '#ffb35c' : '#ffa94d';
        ctx.lineWidth = d.locked || d.main ? 4 : 3;
        ctx.beginPath();
        if (d.side === 'N' || d.side === 'S') {
          const zz = d.side === 'N' ? r.z0 : r.z1;
          ctx.moveTo(X(a), Z(zz));
          ctx.lineTo(X(b), Z(zz));
        } else {
          const xx = d.side === 'W' ? r.x0 : r.x1;
          ctx.moveTo(X(xx), Z(a));
          ctx.lineTo(X(xx), Z(b));
        }
        ctx.stroke();
      }
    }

    // незабранные ключи и записки
    for (const k of KEYS) {
      if (this.foundKeys.has(k.id) || k.floor !== f) continue;
      ctx.fillStyle = k.color;
      ctx.beginPath();
      ctx.arc(X(k.pos[0]), Z(k.pos[2]), 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    for (const n of NOTES) {
      if (this.foundNotes.has(n.id) || n.floor !== f) continue;
      ctx.fillStyle = '#4db8ff';
      ctx.fillRect(X(n.pos[0]) - 3, Z(n.pos[2]) - 3, 6, 6);
    }

    // игрок
    const px = X(player.pos.x), pz = Z(player.pos.z);
    const fx = Math.sin(player.yaw), fz = Math.cos(player.yaw);
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(Math.atan2(fx, fz));
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, 9);
    ctx.lineTo(-6, -5);
    ctx.lineTo(6, -5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // рамка, север, этаж
    ctx.strokeStyle = '#3d4654';
    ctx.lineWidth = 2;
    ctx.strokeRect(X(0), Z(0), 60 * s, 38 * s);
    ctx.fillStyle = '#e8ecf2';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('С', X(60) - 6, Z(0) - 8);
    ctx.fillText(f === 0 ? '1 ЭТАЖ' : '2 ЭТАЖ', 14, 22);
    ctx.fillStyle = '#8a93a3';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('Tab — закрыть', W - 110, H - 12);
    ctx.fillText('● ключ   ■ записка', 14, H - 12);
  }
}
