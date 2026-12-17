(function initSnowfall() {
  const canvas = document.getElementById('snow-canvas');
  if (!canvas) return;

  const prefersReduced =
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) {
    return;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let width = 0;
  let height = 0;
  let flakes = [];
  let rafId = null;

  function createFlake(startTop = false) {
    const isGold = Math.random() < 0.18;
    return {
      x: Math.random() * width,
      y: startTop ? -10 : Math.random() * height,
      radius: 1.2 + Math.random() * 2.6,
      speedY: 0.45 + Math.random() * 1.15,
      drift: (Math.random() - 0.5) * 0.45,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.35 + Math.random() * 0.45,
      color: isGold ? '255, 215, 0' : '255, 253, 247',
    };
  }

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const targetCount = Math.min(68, Math.max(24, Math.floor((width * height) / 22000)));
    if (flakes.length === 0) {
      flakes = Array.from({ length: targetCount }, () => createFlake(false));
    } else if (flakes.length < targetCount) {
      while (flakes.length < targetCount) {
        flakes.push(createFlake(false));
      }
    } else if (flakes.length > targetCount) {
      flakes.length = targetCount;
    }
  }

  function render() {
    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < flakes.length; i += 1) {
      const f = flakes[i];
      f.y += f.speedY;
      f.phase += 0.015;
      f.x += f.drift + Math.sin(f.phase) * 0.25;

      if (f.y > height + 8) {
        flakes[i] = createFlake(true);
        continue;
      }
      if (f.x < -8) f.x = width + 8;
      if (f.x > width + 8) f.x = -8;

      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${f.color}, ${f.alpha})`;
      ctx.fill();
    }

    rafId = window.requestAnimationFrame(render);
  }

  resize();
  window.addEventListener('resize', resize, { passive: true });
  rafId = window.requestAnimationFrame(render);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    } else if (!document.hidden && !rafId) {
      rafId = window.requestAnimationFrame(render);
    }
  });
})();
