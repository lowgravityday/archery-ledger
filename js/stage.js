// A zoomable picture you can mark up with your finger: pinch or scroll to
// zoom, drag the background to pan, tap to add, drag a mark to move it (a
// magnifier shows what's under your finger while you do).
//
// Positions handed in and out are in the picture's own pixels.

export class Stage {
  constructor(host, opts) {
    this.host = host;
    this.o = { hit: 26, loupe: true, ...opts };
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'stage-canvas';
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.s = 1; this.tx = 0; this.ty = 0; this.fitS = 1;
    this.ptrs = new Map();
    this.mode = null;
    this.fitted = false;

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.down(e));
    // Holding a finger on the photo must never start text selection, the
    // magnifier-callout or the long-press menu.
    for (const ev of ['selectstart', 'contextmenu', 'dragstart']) host.addEventListener(ev, (e) => e.preventDefault());
    c.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('pointercancel', (e) => this.up(e, true));
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = this.local(e);
      this.zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    this.resize();
  }

  get image() { return this.o.image; }
  setImage(img) { this.o.image = img; this.fitted = false; this.resize(); }

  destroy() {
    this.ro.disconnect();
    this.canvas.remove();
  }

  resize() {
    const r = this.host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = window.devicePixelRatio || 1;
    this.W = r.width; this.H = r.height; this.dpr = dpr;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.canvas.style.width = r.width + 'px';
    this.canvas.style.height = r.height + 'px';
    const img = this.image;
    this.fitS = Math.min(r.width / img.width, r.height / img.height) * 0.94;
    // Refit when the space changes (e.g. the panel below grows), unless zoomed or panned.
    if (!this.fitted || this.atFit) this.fit();
    this.draw();
  }

  fit() {
    const img = this.image;
    this.s = this.fitS;
    this.tx = (this.W - img.width * this.s) / 2;
    this.ty = (this.H - img.height * this.s) / 2;
    this.fitted = true;
    this.atFit = true;
    this.draw();
  }

  zoomBy(f) { this.zoomAt(this.W / 2, this.H / 2, f); }

  zoomAt(x, y, f) {
    this.atFit = false;
    const s = clamp(this.s * f, this.fitS * 0.7, this.fitS * 14);
    this.tx = x - ((x - this.tx) / this.s) * s;
    this.ty = y - ((y - this.ty) / this.s) * s;
    this.s = s;
    this.draw();
  }

  toContent(p) { return { x: (p.x - this.tx) / this.s, y: (p.y - this.ty) / this.s }; }
  toScreen(p) { return { x: p.x * this.s + this.tx, y: p.y * this.s + this.ty }; }

  local(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  hitPoint(p) {
    const pts = this.o.points ? this.o.points() : [];
    let best = null, bd = this.o.hit;
    for (const q of pts) {
      if (q.fixed) continue;
      const s = this.toScreen(q);
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  down(e) {
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.local(e);
    this.ptrs.set(e.pointerId, p);
    if (this.ptrs.size === 1) {
      const hit = this.hitPoint(p);
      if (hit) {
        this.mode = 'drag';
        this.drag = { id: hit.id, from: { x: hit.x, y: hit.y }, finger: this.toContent(p), moved: false, start: p };
        this.o.onPress?.(hit.id);
      } else {
        this.mode = 'tap';
        this.tapStart = p;
      }
    } else if (this.ptrs.size === 2) {
      if (this.mode === 'drag') this.o.onDragEnd?.(this.drag.id, false);
      const [a, b] = [...this.ptrs.values()];
      this.mode = 'pinch';
      this.pinch = { d: dist(a, b), mid: mid(a, b), s: this.s, tx: this.tx, ty: this.ty };
    }
    this.draw();
  }

  move(e) {
    if (!this.ptrs.has(e.pointerId)) return;
    const prev = this.ptrs.get(e.pointerId);
    const p = this.local(e);
    this.ptrs.set(e.pointerId, p);
    if (this.mode === 'drag') {
      if (!this.drag.moved && dist(p, this.drag.start) < 4) return;
      this.drag.moved = true;
      const f = this.toContent(p);
      const img = this.image;
      const x = clamp(this.drag.from.x + f.x - this.drag.finger.x, 0, img.width);
      const y = clamp(this.drag.from.y + f.y - this.drag.finger.y, 0, img.height);
      this.o.onDrag?.(this.drag.id, x, y);
      this.draw();
    } else if (this.mode === 'tap') {
      if (dist(p, this.tapStart) > 8) this.mode = 'pan';
    } else if (this.mode === 'pan') {
      this.atFit = false;
      this.tx += p.x - prev.x;
      this.ty += p.y - prev.y;
      this.draw();
    } else if (this.mode === 'pinch' && this.ptrs.size >= 2) {
      const [a, b] = [...this.ptrs.values()];
      const P = this.pinch;
      const s = clamp(P.s * (dist(a, b) / P.d), this.fitS * 0.7, this.fitS * 14);
      const m = mid(a, b);
      this.tx = m.x - ((P.mid.x - P.tx) / P.s) * s;
      this.ty = m.y - ((P.mid.y - P.ty) / P.s) * s;
      this.s = s;
      this.draw();
    }
  }

  up(e, cancelled = false) {
    if (!this.ptrs.has(e.pointerId)) return;
    const p = this.local(e);
    this.ptrs.delete(e.pointerId);
    if (this.mode === 'drag') {
      const d = this.drag;
      this.mode = null;
      if (!d.moved && !cancelled) this.o.onTapPoint?.(d.id);
      else this.o.onDragEnd?.(d.id, !cancelled);
    } else if (this.mode === 'tap') {
      this.mode = null;
      if (!cancelled) {
        const c = this.toContent(p);
        const img = this.image;
        if (c.x >= 0 && c.y >= 0 && c.x <= img.width && c.y <= img.height) this.o.onTapEmpty?.(c.x, c.y);
      }
    } else if (this.mode === 'pinch') {
      this.mode = this.ptrs.size ? 'pan' : null;
    } else if (!this.ptrs.size) {
      this.mode = null;
    }
    this.draw();
  }

  draw() {
    if (!this.W) return;
    const { ctx, dpr } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.paint(this.s, this.tx, this.ty);
    if (this.mode === 'drag' && this.drag.moved && this.o.loupe) this.paintLoupe();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  paint(s, tx, ty) {
    const { ctx, dpr } = this;
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * tx, dpr * ty);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.image, 0, 0);
    this.o.drawOverlay?.(ctx, s);
  }

  paintLoupe() {
    const { ctx, dpr } = this;
    const pts = this.o.points ? this.o.points() : [];
    const q = pts.find((p) => p.id === this.drag.id);
    if (!q) return;
    const R = 62;
    const sc = this.toScreen(q);
    let cx = sc.x, cy = sc.y - 120;
    if (cy < R + 8) cy = sc.y + 120;
    cx = clamp(cx, R + 8, this.W - R - 8);
    const sL = Math.max(this.s * 2.5, this.fitS * 5);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = '#111';
    ctx.fill();
    ctx.clip();
    this.paint(sL, cx - q.x * sL, cy - q.y * sL);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy); ctx.lineTo(cx - 4, cy);
    ctx.moveTo(cx + 4, cy); ctx.lineTo(cx + 14, cy);
    ctx.moveTo(cx, cy - 14); ctx.lineTo(cx, cy - 4);
    ctx.moveTo(cx, cy + 4); ctx.lineTo(cx, cy + 14);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#c9a24a';
    ctx.stroke();
    ctx.restore();
  }
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
