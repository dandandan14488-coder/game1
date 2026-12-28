// Простые звуки на WebAudio.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      this.enabled = false;
    }
  }

  tone(freq, dur, type = 'sine', vol = 0.16, delay = 0) {
    if (!this.enabled || !this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  pickup() {
    this.tone(660, 0.12, 'triangle', 0.14);
    this.tone(990, 0.18, 'triangle', 0.12, 0.08);
  }

  note() {
    this.tone(520, 0.1, 'sine', 0.1);
    this.tone(780, 0.14, 'sine', 0.09, 0.06);
  }

  buzz() {
    this.tone(140, 0.25, 'sawtooth', 0.1);
    this.tone(110, 0.3, 'sawtooth', 0.08, 0.05);
  }

  unlock() {
    this.tone(392, 0.14, 'triangle', 0.13);
    this.tone(523, 0.16, 'triangle', 0.13, 0.1);
    this.tone(659, 0.3, 'triangle', 0.13, 0.2);
  }

  openDoor() {
    this.tone(220, 0.18, 'square', 0.05);
    this.tone(300, 0.22, 'square', 0.04, 0.1);
  }

  step() {
    this.tone(90 + Math.random() * 30, 0.07, 'triangle', 0.05);
  }

  win() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.14, i * 0.16));
  }
}
