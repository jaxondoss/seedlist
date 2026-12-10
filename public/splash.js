// Welcome screen: four glass shards (one per emotion) that melt into droplets
// where the mouse moves, then pull back into shape. Drawn at exactly 1890 x 1076.

const W = 1890, H = 1076;
const CX = 945, CY = 655;          // centre of the shape
const SPACING = 8;                  // distance between liquid particles
const MOUSE_R = 110;                // how far the mouse reaches
// The liquid effect is costly per pixel, so its canvas only covers the shape plus room to splash.
const LX = 395, LY = 150, LW = 1100, LH = 926;

// Same corners as the mood map: up = intense, right = happy
const SHARDS = [
  { emotion: 'HAPPY', color: [255, 200, 61], angle: -45, len: 360, wid: 170,
    words: [['HAPPY', 'box'], ['DISCO', ''], ['FUNK', 'box'], ['SUMMER', ''], ['PARTY', 'faint'], ['GROOVY', '']] },
  { emotion: 'ANGRY', color: [255, 59, 92], angle: -135, len: 320, wid: 150,
    words: [['ANGRY', 'box'], ['GRUNGE', ''], ['TRAP', 'faint'], ['PUNK', 'box'], ['HYPE', '']] },
  { emotion: 'SAD', color: [61, 123, 255], angle: 135, len: 340, wid: 160,
    words: [['SAD', 'box'], ['BALLAD', ''], ['RAINY DAY', 'box'], ['INDIE FOLK', 'faint'], ['BLUE', '']] },
  { emotion: 'RELAXED', color: [47, 214, 160], angle: 45, len: 300, wid: 150,
    words: [['RELAXED', 'box'], ['LO-FI', ''], ['ACOUSTIC', 'faint'], ['SOUL', 'box'], ['SUNDAY', '']] },
];

/** A rounded, slanted glass shard pointing out from the centre. */
function shardPath(s) {
  const a = (s.angle * Math.PI) / 180;
  const ux = Math.cos(a), uy = Math.sin(a);      // along the shard
  const vx = -uy, vy = ux;                       // across the shard
  const start = 70, slant = 0.35 * s.wid;
  const pt = (along, across) => [CX + ux * along + vx * across, CY + uy * along + vy * across];
  const corners = [
    pt(start + slant, -s.wid / 2), pt(start + s.len, -s.wid / 2),
    pt(start + s.len - slant, s.wid / 2), pt(start, s.wid / 2),
  ];
  const p = new Path2D();
  const r = 26;
  for (let i = 0; i < 4; i++) {
    const [x0, y0] = corners[(i + 3) % 4], [x1, y1] = corners[i], [x2, y2] = corners[(i + 1) % 4];
    const d0 = Math.hypot(x1 - x0, y1 - y0), d2 = Math.hypot(x2 - x1, y2 - y1);
    const ax = x1 + ((x0 - x1) / d0) * r, ay = y1 + ((y0 - y1) / d0) * r;
    const bx = x1 + ((x2 - x1) / d2) * r, by = y1 + ((y2 - y1) / d2) * r;
    i ? p.lineTo(ax, ay) : p.moveTo(ax, ay);
    p.quadraticCurveTo(x1, y1, bx, by);
  }
  p.closePath();
  return { path: p, ux, uy, vx, vy, start };
}

const FONT = '600 24px system-ui, -apple-system, "Segoe UI", sans-serif';
const mix = (c, t, k) => c.map((v, i) => Math.round(v + (t[i] - v) * k));
const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

export function startSplash(root, onClose) {
  root.innerHTML = `
    <svg width="0" height="0" style="position:absolute"><filter id="goo">
      <feGaussianBlur stdDeviation="7"/>
      <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10"/>
    </filter></svg>
    <div class="stage">
      <canvas class="liquid" width="${LW}" height="${LH}" style="left:${(LX / W) * 100}%;top:${(LY / H) * 100}%;width:${(LW / W) * 100}%;height:${(LH / H) * 100}%"></canvas>
      <canvas class="top" width="${W}" height="${H}"></canvas>
      <button class="close" aria-label="Close and open Seedlist">✕</button>
      <p class="hint">SEEDLIST · move your mouse through the shapes</p>
    </div>`;
  const [liquid, top] = root.querySelectorAll('canvas');
  const lc = liquid.getContext('2d'), tc = top.getContext('2d');

  // Build particles that fill each shard, shaded like glass (bright rim, deeper middle)
  const probe = document.createElement('canvas').getContext('2d');
  const LEVELS = 6;
  for (const s of SHARDS) {
    Object.assign(s, shardPath(s));
    s.shades = Array.from({ length: LEVELS }, (_, i) => rgb(mix(mix(s.color, [0, 0, 0], 0.25), [255, 255, 255], (i / (LEVELS - 1)) * 0.55)));
    s.parts = [];
    for (let y = 0; y < H; y += SPACING) for (let x = 0; x < W; x += SPACING) {
      if (!probe.isPointInPath(s.path, x, y)) continue;
      const across = Math.abs((x - CX) * s.vx + (y - CY) * s.vy) / (s.wid / 2); // 0 middle .. 1 edge
      const along = ((x - CX) * s.ux + (y - CY) * s.uy - s.start) / s.len;     // 0 inner .. 1 tip
      const shade = Math.min(LEVELS - 1, Math.round((across ** 3 * 0.75 + along * 0.35) * (LEVELS - 1)));
      s.parts.push({ hx: x, hy: y, x, y, vx: 0, vy: 0, shade });
    }
    // Labels: staggered horizontal rows over the shard's middle, like the reference
    tc.font = FONT;
    const midAlong = s.start + s.len / 2;
    const mx = CX + s.ux * midAlong, my = CY + s.uy * midAlong;
    const rows = [];
    for (let i = 0; i < s.words.length; i += 2) rows.push(s.words.slice(i, i + 2));
    s.labels = [];
    rows.forEach((row, r) => {
      const dy = (r - (rows.length - 1) / 2) * 50;
      const rowX = mx + dy * (s.ux / s.uy);
      const widths = row.map(([text, style]) => tc.measureText(text).width + (style === 'box' ? 32 : 8));
      let x = rowX - (widths.reduce((a, b) => a + b, 0) + 12 * (row.length - 1)) / 2;
      row.forEach(([text, style], k) => {
        const hx = x + widths[k] / 2;
        s.labels.push({ text, style, w: tc.measureText(text).width, hx, hy: my + dy, x: hx, y: my + dy, vx: 0, vy: 0 });
        x += widths[k] + 12;
      });
    });
  }

  const mouse = { x: -1e4, y: -1e4, vx: 0, vy: 0 };
  top.addEventListener('pointermove', (e) => {
    const r = top.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H;
    mouse.vx = x - mouse.x; mouse.vy = y - mouse.y;
    if (Math.abs(mouse.vx) > 200) mouse.vx = mouse.vy = 0; // first move: no jump
    mouse.x = x; mouse.y = y;
  });
  top.addEventListener('pointerleave', () => { mouse.x = mouse.y = -1e4; });

  function push(p, weight) {
    const dx = p.x - mouse.x, dy = p.y - mouse.y, d = Math.hypot(dx, dy);
    if (d < MOUSE_R && d > 0.01) {
      const f = (1 - d / MOUSE_R) ** 2 * 9 / weight, splash = 1.6 * f;
      p.vx += (dx / d) * f + mouse.vx * 0.05 / weight + (Math.random() - 0.5) * splash;
      p.vy += (dy / d) * f + mouse.vy * 0.05 / weight + (Math.random() - 0.5) * splash;
    }
    p.vx += (p.hx - p.x) * 0.03; p.vy += (p.hy - p.y) * 0.03; // pull home
    p.vx *= 0.88; p.vy *= 0.88;                                 // liquid drag
    if (Math.abs(p.vx) + Math.abs(p.vy) < 0.02 && Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy) < 0.3) { p.x = p.hx; p.y = p.hy; p.vx = p.vy = 0; } else active = true;
    p.x += p.vx; p.y += p.vy;
  }

  let running = true, t = 0, active = true, drawnStill = false;
  function frame() {
    if (!running) return;
    t++;
    const mouseIn = mouse.x > 0;
    if (!active && drawnStill && !mouseIn) { requestAnimationFrame(frame); return; }
    drawnStill = !active;
    active = false;
    lc.clearRect(0, 0, LW, LH);
    tc.clearRect(0, 0, W, H);
    for (const s of SHARDS) {
      // Liquid: one batched path per shade (fast), merged into droplets by the goo filter
      const paths = s.shades.map(() => new Path2D());
      let moved = 0;
      for (const p of s.parts) {
        push(p, 1);
        moved += Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy);
        paths[p.shade].rect(p.x - LX - 6, p.y - LY - 6, 12, 12);
        // Rainbow streaks behind fast droplets
        const sp = Math.hypot(p.vx, p.vy);
        if (sp > 2.5 && (p.hx + p.hy) % 16 === 0) {
          tc.strokeStyle = `hsla(${(Math.atan2(p.vy, p.vx) * 57 + t * 3) % 360},100%,65%,${Math.min(0.9, sp / 14)})`;
          tc.lineWidth = 2;
          tc.beginPath(); tc.moveTo(p.x, p.y); tc.lineTo(p.x - p.vx * 4, p.y - p.vy * 4); tc.stroke();
        }
      }
      s.shades.forEach((c, i) => { lc.fillStyle = c; lc.fill(paths[i]); });
      // Glass rim + glint, fading out while the shard is melted
      const calm = Math.max(0, 1 - moved / s.parts.length / 5);
      if (calm > 0.02) {
        tc.save();
        tc.globalAlpha = calm;
        tc.lineWidth = 2;
        tc.strokeStyle = 'rgba(255,255,255,0.55)';
        tc.stroke(s.path);
        tc.restore();
      }
    }
    // Labels drift with the liquid and spring back
    tc.font = FONT;
    tc.textBaseline = 'middle';
    for (const s of SHARDS) for (const l of s.labels) {
      push(l, 2.5);
      const w = l.w;
      if (l.style === 'box') {
        tc.fillStyle = 'rgba(255,255,255,0.92)';
        tc.fillRect(l.x - w / 2 - 16, l.y - 20, w + 32, 40);
        tc.fillStyle = '#111';
      } else {
        tc.fillStyle = l.style === 'faint' ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.85)';
      }
      tc.fillText(l.text, l.x - w / 2, l.y + 1);
    }
    mouse.vx *= 0.5; mouse.vy *= 0.5;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  const close = () => { running = false; onClose?.(); };
  root.querySelector('.close').addEventListener('click', close);
  addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { removeEventListener('keydown', esc); close(); } });
}
