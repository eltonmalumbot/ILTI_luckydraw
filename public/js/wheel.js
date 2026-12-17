const TWO_PI = Math.PI * 2;
const POINTER_ANGLE = -Math.PI / 2;

export function normalizeAngle(angle) {
  return ((angle % TWO_PI) + TWO_PI) % TWO_PI;
}

export function buildWheelSlices(prizes) {
  const clean = Array.isArray(prizes)
    ? prizes
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean)
    : [];

  const source = clean.length > 0 ? clean : ['Hadiah Spesial'];

  if (source.length >= 5) {
    return [...source];
  }

  const targetMin = 6;
  const repeats = Math.ceil(targetMin / source.length);
  const slices = [];
  for (let i = 0; i < repeats; i += 1) {
    slices.push(...source);
  }
  return slices;
}

export function getSliceIndexAtPointer(rotation, sliceCount) {
  if (!Number.isFinite(sliceCount) || sliceCount <= 0) {
    return 0;
  }
  const sliceAngle = TWO_PI / sliceCount;
  const localAngle = normalizeAngle(POINTER_ANGLE - rotation);
  return Math.floor(localAngle / sliceAngle) % sliceCount;
}

export function computeTargetRotation(
  currentRotation,
  slices,
  winningPrizeName,
  fullTurns = 7,
  randomFactor = 0.5
) {
  const sliceList = Array.isArray(slices) && slices.length > 0 ? slices : ['Hadiah Spesial'];
  const sliceCount = sliceList.length;
  const sliceAngle = TWO_PI / sliceCount;

  const clampedFactor = Math.min(1, Math.max(0, Number.isFinite(randomFactor) ? randomFactor : 0.5));

  const matchingIndices = [];
  for (let i = 0; i < sliceCount; i += 1) {
    if (sliceList[i] === winningPrizeName) {
      matchingIndices.push(i);
    }
  }

  let targetIndex = 0;
  if (matchingIndices.length > 0) {
    const pick = Math.min(
      matchingIndices.length - 1,
      Math.floor(clampedFactor * matchingIndices.length)
    );
    targetIndex = matchingIndices[pick];
  }

  // Jaga agar berhenti di tengah juring (±20% dari lebar juring)
  const jitter = (clampedFactor - 0.5) * 0.4;
  const desiredMod = normalizeAngle(
    POINTER_ANGLE - (targetIndex + 0.5 + jitter) * sliceAngle
  );
  const currentMod = normalizeAngle(currentRotation);
  const delta = normalizeAngle(desiredMod - currentMod);

  return currentRotation + fullTurns * TWO_PI + delta;
}

const SLICE_THEMES = [
  { fill: '#B71C1C', text: '#FFFDF7' },
  { fill: '#FFFDF7', text: '#7B0F0F' },
  { fill: '#D32F2F', text: '#FFD700' },
];

function wrapSliceText(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (words.length <= 1) {
    return [text];
  }

  const lines = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);

  if (lines.length > 2) {
    const merged = [lines[0], lines.slice(1).join(' ')];
    return merged;
  }
  return lines;
}

export class ChristmasWheel {
  constructor(canvas, pointerEl = null) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.pointerEl = pointerEl;
    this.rotation = 0;
    this.slices = [];
    this.rafId = null;
    this.lastTickSlice = -1;
    this.preliminarySpeed = 0.09;
    this.isSpinning = false;

    this.resize();
  }

  resize() {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const size = Math.max(240, Math.round(rect.width || 320));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.size = size;
    this.canvas.width = Math.floor(size * dpr);
    this.canvas.height = Math.floor(size * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  setSlices(prizes) {
    this.slices = buildWheelSlices(prizes);
    this.draw();
  }

  stopAnimation() {
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.isSpinning = false;
    if (this.pointerEl) {
      this.pointerEl.classList.remove('is-ticking');
    }
  }

  triggerPointerTick(sliceCount) {
    if (!this.pointerEl || sliceCount <= 0) return;
    const idx = getSliceIndexAtPointer(this.rotation, sliceCount);
    if (idx !== this.lastTickSlice) {
      this.lastTickSlice = idx;
      this.pointerEl.classList.add('is-ticking');
      window.clearTimeout(this.tickTimeout);
      this.tickTimeout = window.setTimeout(() => {
        this.pointerEl?.classList.remove('is-ticking');
      }, 65);
    }
  }

  startPreliminarySpin() {
    this.stopAnimation();
    this.isSpinning = true;
    const step = () => {
      if (!this.isSpinning) return;
      this.rotation += this.preliminarySpeed;
      this.draw();
      this.rafId = window.requestAnimationFrame(step);
    };
    this.rafId = window.requestAnimationFrame(step);
  }

  spinToPrize(prizes, winningPrizeName, onComplete) {
    this.stopAnimation();
    this.slices = buildWheelSlices(prizes);

    const prefersReduced =
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const targetRotation = computeTargetRotation(
      this.rotation,
      this.slices,
      winningPrizeName,
      7,
      0.35 + Math.random() * 0.3
    );

    if (prefersReduced) {
      this.rotation = targetRotation;
      this.draw();
      if (typeof onComplete === 'function') {
        window.setTimeout(onComplete, 250);
      }
      return;
    }

    const startRotation = this.rotation;
    const totalDelta = targetRotation - startRotation;
    const duration = 5200;
    const startTime = performance.now();
    this.isSpinning = true;
    this.lastTickSlice = getSliceIndexAtPointer(this.rotation, this.slices.length);

    const animate = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Ease out quartic untuk perlambatan dramatis yang halus
      const eased = 1 - Math.pow(1 - progress, 4);

      this.rotation = startRotation + totalDelta * eased;
      this.triggerPointerTick(this.slices.length);
      this.draw();

      if (progress < 1) {
        this.rafId = window.requestAnimationFrame(animate);
      } else {
        this.rotation = targetRotation;
        this.isSpinning = false;
        this.rafId = null;
        this.draw();
        if (typeof onComplete === 'function') {
          window.setTimeout(onComplete, 380);
        }
      }
    };

    this.rafId = window.requestAnimationFrame(animate);
  }

  draw() {
    const ctx = this.ctx;
    if (!ctx || !this.size) return;

    const size = this.size;
    const cx = size / 2;
    const cy = size / 2;
    const outerRadius = size / 2 - 4;
    const rimRadius = outerRadius - 14;

    ctx.clearRect(0, 0, size, size);

    // Bingkai luar emas dan merah tua
    const rimGrad = ctx.createRadialGradient(cx, cy, rimRadius * 0.7, cx, cy, outerRadius);
    rimGrad.addColorStop(0, '#7B0F0F');
    rimGrad.addColorStop(0.86, '#5C0909');
    rimGrad.addColorStop(1, '#FFD700');

    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius, 0, TWO_PI);
    ctx.fillStyle = rimGrad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FFD700';
    ctx.stroke();

    // Lampu natal berkelip di pinggir roda
    const bulbCount = 24;
    const bulbRingRadius = outerRadius - 7;
    for (let i = 0; i < bulbCount; i += 1) {
      const angle = (i / bulbCount) * TWO_PI + this.rotation * 0.2;
      const bx = cx + Math.cos(angle) * bulbRingRadius;
      const by = cy + Math.sin(angle) * bulbRingRadius;
      ctx.beginPath();
      ctx.arc(bx, by, 3, 0, TWO_PI);
      ctx.fillStyle = i % 2 === 0 ? '#FFD700' : '#FFFDF7';
      ctx.fill();
    }

    const slices = this.slices.length > 0 ? this.slices : Array(6).fill('');
    const sliceCount = slices.length;
    const sliceAngle = TWO_PI / sliceCount;

    for (let i = 0; i < sliceCount; i += 1) {
      const startAngle = this.rotation + i * sliceAngle;
      const endAngle = startAngle + sliceAngle;
      const theme = SLICE_THEMES[i % SLICE_THEMES.length];

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, rimRadius, startAngle, endAngle);
      ctx.closePath();
      ctx.fillStyle = theme.fill;
      ctx.fill();

      ctx.lineWidth = 2;
      ctx.strokeStyle = '#F5C242';
      ctx.stroke();

      const label = slices[i];
      if (label) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(startAngle + sliceAngle / 2);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = theme.text;

        const maxTextWidth = rimRadius * 0.6;
        let fontSize = sliceCount <= 6 ? 13.5 : 11.5;
        ctx.font = `700 ${fontSize}px 'Plus Jakarta Sans', system-ui, sans-serif`;

        let lines = wrapSliceText(ctx, label, maxTextWidth);
        while (
          fontSize > 9.5 &&
          lines.some((line) => ctx.measureText(line).width > maxTextWidth)
        ) {
          fontSize -= 0.8;
          ctx.font = `700 ${fontSize}px 'Plus Jakarta Sans', system-ui, sans-serif`;
          lines = wrapSliceText(ctx, label, maxTextWidth);
        }

        const textRadius = rimRadius - 14;
        if (lines.length === 1) {
          ctx.fillText(lines[0], textRadius, 0, maxTextWidth);
        } else {
          const lineOffset = fontSize * 0.58;
          ctx.fillText(lines[0], textRadius, -lineOffset, maxTextWidth);
          ctx.fillText(lines[1], textRadius, lineOffset, maxTextWidth);
        }
        ctx.restore();
      }
    }

    // Medali pusat bintang emas
    const hubRadius = Math.max(24, rimRadius * 0.19);
    ctx.beginPath();
    ctx.arc(cx, cy, hubRadius, 0, TWO_PI);
    const hubGrad = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, hubRadius);
    hubGrad.addColorStop(0, '#FFF6B3');
    hubGrad.addColorStop(0.5, '#FFD700');
    hubGrad.addColorStop(1, '#C99A2E');
    ctx.fillStyle = hubGrad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#7B0F0F';
    ctx.stroke();

    // Bintang 8 sudut di tengah roda
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    const points = 8;
    for (let i = 0; i < points * 2; i += 1) {
      const r = i % 2 === 0 ? hubRadius * 0.58 : hubRadius * 0.24;
      const a = (i * Math.PI) / points - Math.PI / 2;
      const sx = Math.cos(a) * r;
      const sy = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fillStyle = '#7B0F0F';
    ctx.fill();
    ctx.restore();
  }
}

export function launchFestiveConfetti(canvas) {
  if (!canvas) return;

  const prefersReduced =
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) {
    return;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const colors = ['#FFD700', '#F5C242', '#D32F2F', '#B71C1C', '#FFFDF7'];
  const pieces = Array.from({ length: 130 }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
    const speed = 5 + Math.random() * 11;
    return {
      x: width * (0.3 + Math.random() * 0.4),
      y: height * 0.45,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2,
      w: 6 + Math.random() * 6,
      h: 4 + Math.random() * 5,
      rot: Math.random() * TWO_PI,
      vRot: (Math.random() - 0.5) * 0.24,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
    };
  });

  const start = performance.now();
  const maxDuration = 4200;

  function tick(now) {
    const elapsed = now - start;
    ctx.clearRect(0, 0, width, height);

    let alive = false;
    for (let i = 0; i < pieces.length; i += 1) {
      const p = pieces[i];
      p.vy += 0.24;
      p.vx *= 0.992;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vRot;

      if (elapsed > maxDuration * 0.65) {
        p.alpha = Math.max(0, p.alpha - 0.025);
      }

      if (p.y < height + 30 && p.alpha > 0.02) {
        alive = true;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
    }

    if (alive && elapsed < maxDuration) {
      window.requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, width, height);
    }
  }

  window.requestAnimationFrame(tick);
}
