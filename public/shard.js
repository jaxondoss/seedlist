// The Seedlist object: four glass emotion shards that hold the app.
// - The X is the mood map (up = intense, right = happy). A seed orb sits at the song's mood.
// - Labels on each shard are songs (or words). Hover for details, click to toggle.
// - Quick cursor swipes melt the glass into droplets; it pulls back into shape.
// - The whole object tilts toward the cursor.
// Drawn at exactly 1890 x 1076.

export const W = 1890, H = 1076;
const CX = 945, CY = 585;
const REACH = 330;                      // mood 0..1 maps to ±REACH px around the centre
const SPACING = 8;
const MOUSE_R = 110;
const LX = 395, LY = 120, LW = 1100, LH = 930; // liquid canvas area (1:1 pixels)

export const EMOTIONS = ['angry', 'happy', 'sad', 'relaxed'];
export const CENTER = { x: 945, y: 585 };
const SHARDS = {
  happy: { color: [255, 200, 61], angle: -45, len: 360, wid: 170 },
  angry: { color: [255, 59, 92], angle: -135, len: 330, wid: 155 },
  sad: { color: [61, 123, 255], angle: 135, len: 340, wid: 160 },
  relaxed: { color: [47, 214, 160], angle: 45, len: 320, wid: 155 },
};

export const emotionOf = ({ energy, valence }) =>
  energy >= 0.5 ? (valence >= 0.5 ? 'happy' : 'angry') : valence >= 0.5 ? 'relaxed' : 'sad';
export const moodToXY = ({ energy, valence }) => ({ x: CX + (valence - 0.5) * 2 * REACH, y: CY - (energy - 0.5) * 2 * REACH });
const xyToMood = (x, y) => ({
  valence: Math.min(1, Math.max(0, (x - CX) / (2 * REACH) + 0.5)),
  energy: Math.min(1, Math.max(0, (CY - y) / (2 * REACH) + 0.5)),
});

/** Each emotion's glass colour, as [r, g, b]. */
export const COLORS = Object.fromEntries(Object.entries(SHARDS).map(([k, s]) => [k, s.color]));

const mix = (c, t, k) => c.map((v, i) => Math.round(v + (t[i] - v) * k));
const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
const LEVELS = 6;

function shardGeometry(s) {
  const a = (s.angle * Math.PI) / 180;
  const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
  const start = 60, slant = 0.35 * s.wid;
  const pt = (al, ac) => [CX + ux * al + vx * ac, CY + uy * al + vy * ac];
  const corners = [pt(start + slant, -s.wid / 2), pt(start + s.len, -s.wid / 2), pt(start + s.len - slant, s.wid / 2), pt(start, s.wid / 2)];
  const path = new Path2D(), r = 26;
  for (let i = 0; i < 4; i++) {
    const [x0, y0] = corners[(i + 3) % 4], [x1, y1] = corners[i], [x2, y2] = corners[(i + 1) % 4];
    const d0 = Math.hypot(x1 - x0, y1 - y0), d2 = Math.hypot(x2 - x1, y2 - y1);
    const ax = x1 + ((x0 - x1) / d0) * r, ay = y1 + ((y0 - y1) / d0) * r;
    i ? path.lineTo(ax, ay) : path.moveTo(ax, ay);
    path.quadraticCurveTo(x1, y1, x1 + ((x2 - x1) / d2) * r, y1 + ((y2 - y1) / d2) * r);
  }
  path.closePath();
  return { path, ux, uy, vx, vy, start };
}

/**
 * @param {HTMLElement} stage  element sized 1890x1076 (scaled with CSS)
 * @param {object} on  { seedMove(mood), seedDrop(mood), labelClick(label), hover(item|null, x, y) }
 */
export function createShard(stage, on = {}) {
  const object = document.createElement('div');
  object.className = 'object';
  object.innerHTML = `
    <svg width="0" height="0" style="position:absolute"><filter id="goo">
      <feGaussianBlur stdDeviation="7"/><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10"/>
    </filter></svg>
    <canvas class="liquid" width="${LW}" height="${LH}" style="left:${LX}px;top:${LY}px"></canvas>
    <canvas class="top" width="${W}" height="${H}"></canvas>`;
  stage.prepend(object);
  const [liquid, top] = object.querySelectorAll('canvas');
  const lc = liquid.getContext('2d'), tc = top.getContext('2d');
  const probe = document.createElement('canvas').getContext('2d');

  // ---- build the liquid particles ----
  for (const [key, s] of Object.entries(SHARDS)) {
    Object.assign(s, shardGeometry(s), { key, dim: 0, dimTarget: 0, labels: [] });
    s.parts = [];
    for (let y = LY; y < LY + LH; y += SPACING) for (let x = LX; x < LX + LW; x += SPACING) {
      if (!probe.isPointInPath(s.path, x, y)) continue;
      const across = Math.abs((x - CX) * s.vx + (y - CY) * s.vy) / (s.wid / 2);
      const along = ((x - CX) * s.ux + (y - CY) * s.uy - s.start) / s.len;
      const shade = Math.min(LEVELS - 1, Math.round((across ** 3 * 0.75 + along * 0.35) * (LEVELS - 1)));
      s.parts.push({ hx: x, hy: y, x, y, vx: 0, vy: 0, shade });
    }
  }
  const shadesOf = (s) => {
    const base = mix(s.color, [8, 8, 12], s.dim * 0.72);
    return Array.from({ length: LEVELS }, (_, i) => rgb(mix(mix(base, [0, 0, 0], 0.25), [255, 255, 255], (i / (LEVELS - 1)) * (0.55 - s.dim * 0.35))));
  };

  // ---- state ----
  const mouse = { x: -1e4, y: -1e4, vx: 0, vy: 0, inside: false };
  const seed = { show: false, x: CX, y: CY, tx: CX, ty: CY, dragging: false, info: null };
  let hovered = null, busy = false, active = true, liquidDrawn = false, dirty = true, t = 0, lastTransform = '';
  let reduced = false, beat = null; // reduced-motion mode; { bpm, t0 } while a song plays
  const ripples = [];               // liquid rings spreading out from a planted seed
  const tilt = { x: 0, y: 0 };

  const toStage = (e) => {
    const r = stage.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const overSeed = (p) => seed.show && Math.hypot(p.x - seed.x, p.y - seed.y) < 30;

  stage.addEventListener('pointermove', (e) => {
    const p = toStage(e);
    if (mouse.inside) { mouse.vx = p.x - mouse.x; mouse.vy = p.y - mouse.y; }
    Object.assign(mouse, p, { inside: true });
    if (seed.dragging) {
      seed.x = seed.tx = Math.min(CX + REACH, Math.max(CX - REACH, p.x));
      seed.y = seed.ty = Math.min(CY + REACH, Math.max(CY - REACH, p.y));
      const mood = xyToMood(seed.x, seed.y);
      highlight(emotionOf(mood));
      on.seedMove?.(mood);
    }
  });
  stage.addEventListener('pointerleave', () => { mouse.inside = false; mouse.x = mouse.y = -1e4; setHover(null); });
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.hud')) return;
    const p = toStage(e);
    if (overSeed(p)) { seed.dragging = true; stage.setPointerCapture(e.pointerId); e.preventDefault(); return; }
    if (hovered?.label) on.labelClick?.(hovered.label);
  });
  stage.addEventListener('pointerup', () => {
    if (!seed.dragging) return;
    seed.dragging = false;
    on.seedDrop?.(xyToMood(seed.x, seed.y));
  });

  function setHover(item) {
    if (item?.label === hovered?.label && item?.seed === hovered?.seed) return;
    hovered = item;
    dirty = true;
    stage.style.cursor = item?.seed ? 'grab' : item?.label?.data ? 'pointer' : '';
    on.hover?.(item, mouse.x, mouse.y);
  }

  function push(p, weight, speedK) {
    const dx = p.x - mouse.x, dy = p.y - mouse.y, d = Math.hypot(dx, dy);
    if (!seed.dragging && d < MOUSE_R && d > 0.01 && speedK > 0) {
      const f = ((1 - d / MOUSE_R) ** 2 * 9 * speedK) / weight;
      p.vx += (dx / d) * f + (mouse.vx * 0.05) / weight + (Math.random() - 0.5) * 1.6 * f;
      p.vy += (dy / d) * f + (mouse.vy * 0.05) / weight + (Math.random() - 0.5) * 1.6 * f;
    }
    p.vx += (p.hx - p.x) * 0.03; p.vy += (p.hy - p.y) * 0.03;
    p.vx *= 0.88; p.vy *= 0.88;
    if (Math.abs(p.vx) + Math.abs(p.vy) < 0.02 && Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy) < 0.3) {
      p.x = p.hx; p.y = p.hy; p.vx = p.vy = 0;
    } else active = true;
    p.x += p.vx; p.y += p.vy;
  }

  function frame() {
    t++;
    // Quick swipes melt the glass; slow movement doesn't, so labels can be hovered and clicked.
    const speedK = reduced ? 0 : Math.min(1.5, Math.max(0, Math.hypot(mouse.vx, mouse.vy) - 6) / 10);

    // Tilt toward the cursor
    const tx = mouse.inside && !reduced ? ((mouse.x - CX) / W) * 12 : 0, ty = mouse.inside && !reduced ? -((mouse.y - CY) / H) * 10 : 0;
    tilt.x += (tx - tilt.x) * 0.08; tilt.y += (ty - tilt.y) * 0.08;
    // Beat pulse: a quick swell on every beat that fades before the next one.
    let scale = 1;
    if (beat && !reduced) scale = 1 + 0.018 * Math.exp(-(((performance.now() - beat.t0) / (60000 / beat.bpm)) % 1) * 6);
    const tf = `perspective(1600px) rotateY(${tilt.x.toFixed(2)}deg) rotateX(${tilt.y.toFixed(2)}deg)${scale !== 1 ? ` scale(${scale.toFixed(4)})` : ''}`;
    if (tf !== lastTransform) { object.style.transform = tf; lastTransform = tf; }

    // While AI is working, the glass shimmers
    if (busy && !reduced) for (const s of Object.values(SHARDS)) for (let i = 0; i < 6; i++) {
      const p = s.parts[(Math.random() * s.parts.length) | 0];
      p.vx += (Math.random() - 0.5) * 6; p.vy += (Math.random() - 0.5) * 6;
    }

    // Liquid ripple: each ring travels outward and pushes the glass it passes through.
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.r += 15;
      if (rp.r > 0) {
        for (const s of Object.values(SHARDS)) for (const p of [...s.parts, ...s.labels]) {
          const dx = p.hx - rp.x, dy = p.hy - rp.y, d = Math.hypot(dx, dy) || 1, gap = Math.abs(d - rp.r);
          if (gap < 34) { const f = rp.strength * (1 - gap / 34) * Math.max(0, 1 - rp.r / 760); p.vx += (dx / d) * f; p.vy += (dy / d) * f; }
        }
        active = true;
      }
      if (rp.r > 760) ripples.splice(i, 1);
    }

    let dimChanging = false;
    for (const s of Object.values(SHARDS)) {
      if (Math.abs(s.dim - s.dimTarget) > 0.01) { s.dim += (s.dimTarget - s.dim) * 0.12; s.shades = shadesOf(s); dimChanging = true; }
      s.shades ??= shadesOf(s);
    }

    // ---- liquid (only redrawn while something moves) ----
    const wasActive = active;
    active = false;
    const drawLiquid = wasActive || dimChanging || !liquidDrawn || (mouse.inside && speedK > 0);
    // The top layer (labels, orb, streaks) is also only redrawn when something changes.
    const seedMoving = seed.show && Math.abs(seed.tx - seed.x) + Math.abs(seed.ty - seed.y) > 0.3;
    const drawTop = drawLiquid || dirty || busy || seed.dragging || seedMoving;
    dirty = false;
    if (drawTop) tc.clearRect(0, 0, W, H);
    if (drawLiquid) lc.clearRect(0, 0, LW, LH);
    for (const s of Object.values(SHARDS)) {
      const paths = drawLiquid ? s.shades.map(() => new Path2D()) : null;
      let moved = 0;
      for (const p of s.parts) {
        if (drawLiquid) push(p, 1, speedK);
        moved += Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy);
        if (drawLiquid) paths[p.shade].rect(p.x - LX - 6, p.y - LY - 6, 12, 12);
        const sp = Math.abs(p.vx) + Math.abs(p.vy);
        if (sp > 3 && (p.hx + p.hy) % 16 === 0) {
          tc.strokeStyle = `hsla(${(Math.atan2(p.vy, p.vx) * 57 + t * 3) % 360},100%,65%,${Math.min(0.9, sp / 16)})`;
          tc.lineWidth = 2;
          tc.beginPath(); tc.moveTo(p.x, p.y); tc.lineTo(p.x - p.vx * 4, p.y - p.vy * 4); tc.stroke();
        }
      }
      if (drawLiquid) s.shades.forEach((c, i) => { lc.fillStyle = c; lc.fill(paths[i]); });
      const calm = Math.max(0, 1 - moved / s.parts.length / 5);
      if (drawTop && calm > 0.02) {
        tc.save();
        tc.globalAlpha = calm * (1 - s.dim * 0.7);
        tc.lineWidth = 2; tc.strokeStyle = 'rgba(255,255,255,0.55)'; tc.stroke(s.path);
        tc.restore();
      }
    }
    liquidDrawn = true;

    // ---- labels ----
    let hit = null;
    tc.textBaseline = 'middle';
    for (const s of Object.values(SHARDS)) for (const l of s.labels) {
      if (hovered?.label !== l) push(l, 3, speedK);
      const bw = l.w + (l.style === 'box' ? 28 : 6), bh = l.size + 16;
      if (Math.abs(mouse.x - l.x) < bw / 2 && Math.abs(mouse.y - l.y) < bh / 2) hit = l;
      if (!drawTop) continue;
      tc.font = l.font;
      const hot = hovered?.label === l;
      tc.globalAlpha = hot || l.data ? 1 : 1 - s.dim * 0.45; // idle words on dimmed shards step back; real matches never do
      if (l.style === 'box' || hot) {
        tc.fillStyle = hot ? '#fff' : 'rgba(255,255,255,0.92)';
        tc.fillRect(l.x - bw / 2, l.y - bh / 2, bw, bh);
        tc.fillStyle = '#111';
      } else {
        tc.fillStyle = l.style === 'faint' ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.88)';
      }
      tc.fillText(l.text, l.x - l.w / 2, l.y + 1);
      if (l.style === 'faint' && l.data) { // removed song: strike through
        tc.fillRect(l.x - l.w / 2, l.y, l.w, 2);
      }
      tc.globalAlpha = 1;
    }

    // ---- seed orb ----
    if (seed.show) {
      if (!seed.dragging) { seed.x += (seed.tx - seed.x) * 0.1; seed.y += (seed.ty - seed.y) * 0.1; }
      if (drawTop) {
        const pulse = busy ? 1 + 0.25 * Math.sin(t / 5) : 1;
        const g = tc.createRadialGradient(seed.x, seed.y, 0, seed.x, seed.y, 60 * pulse);
        g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.25, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        tc.fillStyle = g; tc.beginPath(); tc.arc(seed.x, seed.y, 60 * pulse, 0, 7); tc.fill();
        tc.fillStyle = '#fff'; tc.beginPath(); tc.arc(seed.x, seed.y, 11, 0, 7); tc.fill();
        tc.strokeStyle = 'rgba(255,255,255,0.8)'; tc.lineWidth = 2; tc.beginPath(); tc.arc(seed.x, seed.y, 22 * pulse, 0, 7); tc.stroke();
      }
    }

    if (!seed.dragging) {
      if (overSeed(mouse)) setHover({ seed: true, info: seed.info });
      else setHover(hit ? { label: hit } : null);
    }
    mouse.vx *= 0.5; mouse.vy *= 0.5;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  function highlight(emotion) {
    for (const s of Object.values(SHARDS)) s.dimTarget = emotion && s.key !== emotion ? 1 : 0;
  }

  return {
    /** labelsByEmotion: { happy: [{ text, style: 'box'|''|'faint', data? }], ... } */
    setLabels(labelsByEmotion, size = 24) {
      for (const [key, s] of Object.entries(SHARDS)) {
        const items = labelsByEmotion[key] || [];
        const font = `600 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
        tc.font = font;
        const perRow = size < 24 ? 2 : 2, rowH = size + 26;
        const midAlong = s.start + s.len / 2, mx = CX + s.ux * midAlong, my = CY + s.uy * midAlong;
        const rows = [];
        for (let i = 0; i < items.length; i += perRow) rows.push(items.slice(i, i + perRow));
        const old = s.labels;
        s.labels = [];
        rows.forEach((row, r) => {
          const dy = (r - (rows.length - 1) / 2) * rowH;
          const widths = row.map((it) => tc.measureText(it.text).width + (it.style === 'box' ? 28 : 6));
          let x = mx + dy * (s.ux / s.uy) - (widths.reduce((a, b) => a + b, 0) + 12 * (row.length - 1)) / 2;
          row.forEach((it, k) => {
            const hx = x + widths[k] / 2, hy = my + dy;
            const prev = old.find((o) => o.data && it.data && o.data.id === it.data.id);
            // new labels fly in from the centre; existing ones glide to their new spot
            s.labels.push({ ...it, font, size, w: tc.measureText(it.text).width, hx, hy, x: prev?.x ?? CX, y: prev?.y ?? CY, vx: 0, vy: 0 });
            x += widths[k] + 12;
          });
        });
      }
      active = true;
    },
    restyle(fn) { for (const s of Object.values(SHARDS)) for (const l of s.labels) l.style = fn(l) ?? l.style; dirty = true; },
    setSeed(spec, info) {
      if (!spec) { seed.show = false; highlight(null); return; }
      const p = moodToXY(spec);
      Object.assign(seed, { show: true, tx: p.x, ty: p.y, info });
      if (!seed.shownBefore) { seed.x = CX; seed.y = CY; seed.shownBefore = true; }
      highlight(emotionOf(spec));
    },
    setSeedInfo(info) { seed.info = info; },
    setBusy(b) { busy = b; active = true; },
    /** Dim every shard except this emotion (null = back to the seed's emotion, or none). */
    focus(emotion) { highlight(emotion); },
    /** Liquid ripple: a few rings spreading out through the glass from (x, y). */
    ripple(x = CX, y = CY, strength = 2.2, rings = 3) {
      if (reduced) return;
      for (let i = 0; i < rings; i++) ripples.push({ x, y, r: -i * 70, strength: strength * (1 - i * 0.22) });
      active = true;
    },
    /** Pulse with the music: bpm number to start, null to stop. */
    pulse(bpm) { beat = bpm ? { bpm, t0: performance.now() } : null; },
    /** Reduced motion: no melting, tilting, rippling or pulsing. */
    setReducedMotion(on) { reduced = !!on; },
    /** Big splash at a point, e.g. where a file was dropped. */
    splash(x = CX, y = CY, strength = 14) {
      if (reduced) return;
      for (const s of Object.values(SHARDS)) for (const p of [...s.parts, ...s.labels]) {
        const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) || 1;
        const f = Math.max(0, 1 - d / 420) * strength;
        p.vx += (dx / d) * f + (Math.random() - 0.5) * f; p.vy += (dy / d) * f + (Math.random() - 0.5) * f;
      }
      active = true;
    },
    toStage,
    /** Where things are right now (used by tests). */
    snapshot: () => ({
      seed: seed.show ? { x: seed.x, y: seed.y } : null,
      labels: Object.values(SHARDS).flatMap((s) => s.labels.map((l) => ({ text: l.text, x: l.x, y: l.y, style: l.style, shard: s.key, id: l.data?.id }))),
    }),
  };
}
