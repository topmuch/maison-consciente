/* ═══════════════════════════════════════════════════════
   Confettis animés — Smart Shop Maellis
   Canvas léger généré à la volée (aucune dépendance),
   respecte prefers-reduced-motion.
   ═══════════════════════════════════════════════════════ */

const COLORS = ['#22e3c0', '#ff7a59', '#fbbf24', '#a78bfa', '#ffffff', '#34d399'];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vr: number;
  shape: 'rect' | 'circle';
  life: number;
}

/** Tire une gerbe de confettis depuis le haut de l'écran (2 gerbes latérales). */
export function fireConfetti(durationMs = 2000): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.style.cssText =
    'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9999;';
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }
  ctx.scale(dpr, dpr);

  const W = window.innerWidth;
  const H = window.innerHeight;
  const particles: Particle[] = [];
  const spawn = (originX: number, angleBase: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const angle = angleBase + (Math.random() - 0.5) * (Math.PI / 3);
      const speed = 7 + Math.random() * 7;
      particles.push({
        x: originX,
        y: H + 10,
        vx: Math.sin(angle) * speed,
        vy: -Math.abs(Math.cos(angle) * speed) - 4,
        size: 6 + Math.random() * 6,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        rotation: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
        shape: Math.random() > 0.5 ? 'rect' : 'circle',
        life: 1,
      });
    }
  };
  spawn(W * 0.2, -Math.PI / 4, 70);
  spawn(W * 0.8, Math.PI / 4 + Math.PI, 70);
  spawn(W * 0.5, 0, 50);

  const start = performance.now();
  const tick = () => {
    const elapsed = performance.now() - start;
    ctx.clearRect(0, 0, W, H);
    for (const p of particles) {
      p.vy += 0.25; // gravité
      p.vx *= 0.992;
      p.x += p.vx;
      p.y += p.vy;
      p.rotation += p.vr;
      if (elapsed > durationMs * 0.6) p.life -= 0.02;
      if (p.life <= 0) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      if (p.shape === 'rect') {
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    if (elapsed < durationMs) {
      requestAnimationFrame(tick);
    } else {
      canvas.remove();
    }
  };
  requestAnimationFrame(tick);
}
