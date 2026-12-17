import { ChristmasWheel, launchFestiveConfetti } from '/js/wheel.js';

const stateLoading = document.getElementById('state-loading');
const stateNotFound = document.getElementById('state-not-found');
const statePrespin = document.getElementById('state-prespin');
const stateWheel = document.getElementById('state-wheel');
const stateResult = document.getElementById('state-result');

const prespinGreeting = document.getElementById('prespin-greeting');
const prespinError = document.getElementById('prespin-error');
const btnSpin = document.getElementById('btn-spin');

const wheelGreeting = document.getElementById('wheel-greeting');
const wheelCanvas = document.getElementById('wheel-canvas');
const wheelPointer = document.getElementById('wheel-pointer');
const spinStatus = document.getElementById('spin-status');

const resultGreeting = document.getElementById('result-greeting');
const resultPrizeImage = document.getElementById('result-prize-image');
const resultPrize = document.getElementById('result-prize');
const resultNote = document.getElementById('result-note');
const resultMeta = document.getElementById('result-meta');
const confettiCanvas = document.getElementById('confetti-canvas');

let participantName = '';
let activeToken = '';
let isSpinning = false;
let wheel = null;

function showPanel(panel) {
  stateLoading.hidden = panel !== stateLoading;
  stateNotFound.hidden = panel !== stateNotFound;
  statePrespin.hidden = panel !== statePrespin;
  stateWheel.hidden = panel !== stateWheel;
  stateResult.hidden = panel !== stateResult;
}

function extractToken() {
  const pathMatch = window.location.pathname.match(/\/play\/([^/]+)\/?$/);
  if (pathMatch && pathMatch[1]) {
    try {
      return decodeURIComponent(pathMatch[1]);
    } catch {
      return '';
    }
  }
  const params = new URLSearchParams(window.location.search);
  return params.get('token') || '';
}

function formatIndonesianDate(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(date);
}

function showResult(prizeName, prizeImage, spunAt, { isRevisit }) {
  resultGreeting.textContent = `Selamat, ${participantName}!`;
  resultPrize.textContent = prizeName;

  if (prizeImage) {
    resultPrizeImage.src = prizeImage;
    resultPrizeImage.alt = `Foto hadiah ${prizeName}`;
    resultPrizeImage.hidden = false;
  } else {
    resultPrizeImage.removeAttribute('src');
    resultPrizeImage.hidden = true;
  }

  if (isRevisit) {
    resultNote.textContent =
      'Anda sudah memutar undian ini sebelumnya. Terima kasih telah berpartisipasi!';
  } else {
    resultNote.textContent =
      'Selamat menikmati hadiah spesial Anda. Semoga damai Natal dan kebahagiaan Tahun Baru menyertai Anda!';
  }

  const formattedDate = formatIndonesianDate(spunAt);
  resultMeta.textContent = formattedDate ? `Diputar pada ${formattedDate}` : '';

  showPanel(stateResult);

  if (!isRevisit) {
    launchFestiveConfetti(confettiCanvas);
  }
}

async function fetchSpinResult(token) {
  const response = await fetch(`/api/play/${encodeURIComponent(token)}/spin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || 'Gagal memutar undian.');
    err.status = response.status;
    throw err;
  }
  return data;
}

async function handleSpinClick() {
  if (isSpinning || !activeToken) return;

  isSpinning = true;
  btnSpin.disabled = true;
  prespinError.hidden = true;
  prespinError.textContent = '';

  wheelGreeting.textContent = `Selamat Natal, ${participantName}!`;
  spinStatus.textContent = 'Roda keberuntungan sedang berputar...';
  showPanel(stateWheel);

  if (!wheel) {
    wheel = new ChristmasWheel(wheelCanvas, wheelPointer);
    window.addEventListener('resize', () => wheel.resize(), { passive: true });
  } else {
    wheel.resize();
  }

  wheel.startPreliminarySpin();

  try {
    const data = await fetchSpinResult(activeToken);
    const prizeName = data?.prize?.name;
    const prizeImage = data?.prize?.imageData || null;
    const wheelPrizes = Array.isArray(data?.wheelPrizes) ? data.wheelPrizes : [prizeName];

    if (!prizeName) {
      throw new Error('Data hadiah dari server tidak lengkap.');
    }

    if (data.alreadySpun) {
      wheel.stopAnimation();
      showResult(prizeName, prizeImage, data.spunAt, { isRevisit: true });
      return;
    }

    spinStatus.textContent = 'Menentukan hadiah spesial untuk Anda...';
    wheel.spinToPrize(wheelPrizes, prizeName, () => {
      showResult(prizeName, prizeImage, data.spunAt, { isRevisit: false });
    });
  } catch (err) {
    if (wheel) {
      wheel.stopAnimation();
    }
    if (err.status === 404) {
      showPanel(stateNotFound);
      return;
    }
    isSpinning = false;
    btnSpin.disabled = false;
    prespinError.textContent = err.message || 'Terjadi kesalahan. Silakan coba lagi.';
    prespinError.hidden = false;
    showPanel(statePrespin);
  }
}

async function init() {
  activeToken = extractToken();
  if (!activeToken) {
    showPanel(stateNotFound);
    return;
  }

  try {
    const response = await fetch(`/api/play/${encodeURIComponent(activeToken)}`, {
      method: 'GET',
      cache: 'no-store',
    });

    if (response.status === 404) {
      showPanel(stateNotFound);
      return;
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.name) {
      showPanel(stateNotFound);
      return;
    }

    participantName = data.name;
    document.title = `ILTI Lucky Draw — ${participantName}`;

    if (data.hasSpun) {
      const spinData = await fetchSpinResult(activeToken);
      if (spinData?.prize?.name) {
        showResult(
          spinData.prize.name,
          spinData.prize.imageData || null,
          spinData.spunAt,
          { isRevisit: true }
        );
        return;
      }
    }

    prespinGreeting.textContent = `Selamat Natal, ${participantName}!`;
    showPanel(statePrespin);
  } catch {
    showPanel(stateNotFound);
  }
}

btnSpin.addEventListener('click', handleSpinClick);
init();
