(function initAdminApp() {
  const SESSION_KEY = 'ilti_luckydraw_admin_token';

  const loginView = document.getElementById('login-view');
  const dashboardView = document.getElementById('dashboard-view');

  const loginForm = document.getElementById('login-form');
  const passwordInput = document.getElementById('admin-password');
  const togglePasswordBtn = document.getElementById('toggle-password');
  const loginError = document.getElementById('login-error');
  const loginSubmit = document.getElementById('login-submit');

  const statParticipants = document.getElementById('stat-participants');
  const statSpun = document.getElementById('stat-spun');
  const btnRefresh = document.getElementById('btn-refresh');
  const btnResetSpins = document.getElementById('btn-reset-spins');
  const btnLogout = document.getElementById('btn-logout');

  const addParticipantForm = document.getElementById('add-participant-form');
  const participantNameInput = document.getElementById('participant-name');
  const participantPrizeSelect = document.getElementById('participant-prize');
  const btnAddParticipant = document.getElementById('btn-add-participant');
  const participantLimitNote = document.getElementById('participant-limit-note');
  const participantsList = document.getElementById('participants-list');

  const addPrizeForm = document.getElementById('add-prize-form');
  const prizeNameInput = document.getElementById('prize-name');
  const btnAddPrize = document.getElementById('btn-add-prize');
  const prizesList = document.getElementById('prizes-list');

  const confirmModal = document.getElementById('confirm-modal');
  const modalTitle = document.getElementById('modal-title');
  const modalMessage = document.getElementById('modal-message');
  const modalCancel = document.getElementById('modal-cancel');
  const modalConfirm = document.getElementById('modal-confirm');
  const toastStack = document.getElementById('toast-stack');

  let authToken = sessionStorage.getItem(SESSION_KEY) || '';
  let state = { maxParticipants: 3, prizes: [], participants: [] };
  let editingPrizeId = null;
  let pendingModalAction = null;
  let lastFocusedElement = null;

  function showToast(message, isError = false) {
    const toast = document.createElement('div');
    toast.className = isError ? 'toast toast--error' : 'toast';
    toast.textContent = message;
    toastStack.appendChild(toast);

    window.setTimeout(() => {
      toast.remove();
    }, 3600);
  }

  function showLogin(errorMessage = '') {
    loginView.hidden = false;
    dashboardView.hidden = true;
    if (errorMessage) {
      loginError.textContent = errorMessage;
      loginError.hidden = false;
    } else {
      loginError.hidden = true;
      loginError.textContent = '';
    }
  }

  function showDashboard() {
    loginView.hidden = true;
    dashboardView.hidden = false;
  }

  function openConfirmModal({ title, message, confirmLabel = 'Ya, Lanjutkan', onConfirm }) {
    lastFocusedElement = document.activeElement;
    modalTitle.textContent = title;
    modalMessage.textContent = message;
    modalConfirm.textContent = confirmLabel;
    pendingModalAction = onConfirm;
    confirmModal.hidden = false;
    modalCancel.focus();
  }

  function closeConfirmModal() {
    confirmModal.hidden = true;
    pendingModalAction = null;
    if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
      lastFocusedElement.focus();
    }
  }

  async function apiRequest(path, options = {}) {
    const headers = {
      ...(options.headers || {}),
    };
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const response = await fetch(path, {
      ...options,
      headers,
      cache: 'no-store',
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 401 && path !== '/api/admin/login') {
      authToken = '';
      sessionStorage.removeItem(SESSION_KEY);
      showLogin(data.error || 'Sesi berakhir. Silakan login kembali.');
      throw new Error(data.error || 'Sesi berakhir.');
    }

    if (!response.ok) {
      throw new Error(data.error || 'Permintaan gagal diproses.');
    }

    return data;
  }

  function formatDate(isoString) {
    if (!isoString) return '';
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // lanjut ke fallback textarea
      }
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    textarea.remove();
    return copied;
  }

  function renderAddParticipantControls() {
    const usedByMap = new Map();
    for (const p of state.participants) {
      usedByMap.set(p.prizeId, p.name);
    }

    participantPrizeSelect.innerHTML = '';

    const availablePrizes = state.prizes.filter((pr) => !usedByMap.has(pr.id));
    if (state.prizes.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Belum ada hadiah tersedia';
      participantPrizeSelect.appendChild(opt);
    } else {
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent =
        availablePrizes.length > 0 ? '— Pilih hadiah —' : 'Semua hadiah sudah dipakai';
      participantPrizeSelect.appendChild(placeholder);

      for (const prize of state.prizes) {
        const opt = document.createElement('option');
        opt.value = prize.id;
        const owner = usedByMap.get(prize.id);
        if (owner) {
          opt.disabled = true;
          opt.textContent = `${prize.name} (Dipakai ${owner})`;
        } else {
          opt.textContent = prize.name;
        }
        participantPrizeSelect.appendChild(opt);
      }
    }

    const limitReached = state.participants.length >= state.maxParticipants;
    participantNameInput.disabled = limitReached;
    participantPrizeSelect.disabled = limitReached || availablePrizes.length === 0;
    btnAddParticipant.disabled = limitReached || availablePrizes.length === 0;
    participantLimitNote.hidden = !limitReached;
  }

  function renderParticipantsList() {
    participantsList.innerHTML = '';

    if (state.participants.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'Belum ada peserta. Tambahkan hingga 3 peserta di atas.';
      participantsList.appendChild(empty);
      return;
    }

    const usedByOther = new Map();
    for (const p of state.participants) {
      usedByOther.set(p.prizeId, p);
    }

    for (const participant of state.participants) {
      const card = document.createElement('article');
      card.className = 'participant-card';

      // Top row: Name + Status badge
      const topRow = document.createElement('div');
      topRow.className = 'participant-card__top';

      const nameEl = document.createElement('h3');
      nameEl.className = 'participant-card__name';
      nameEl.textContent = participant.name;

      const badge = document.createElement('span');
      badge.className = participant.hasSpun
        ? 'status-badge status-badge--done'
        : 'status-badge status-badge--pending';
      badge.textContent = participant.hasSpun ? 'Sudah memutar' : 'Belum memutar';

      topRow.appendChild(nameEl);
      topRow.appendChild(badge);
      card.appendChild(topRow);

      // Prize selector row
      const prizeRow = document.createElement('div');
      prizeRow.className = 'participant-card__prize-row';

      const selectId = `prize-select-${participant.id}`;
      const label = document.createElement('label');
      label.setAttribute('for', selectId);
      label.textContent = 'Hadiah diatur:';

      const select = document.createElement('select');
      select.id = selectId;
      select.className = 'select';
      select.disabled = participant.hasSpun;

      for (const prize of state.prizes) {
        const opt = document.createElement('option');
        opt.value = prize.id;
        const holder = usedByOther.get(prize.id);
        const takenByOther = holder && holder.id !== participant.id;
        if (takenByOther) {
          opt.disabled = true;
          opt.textContent = `${prize.name} (Dipakai ${holder.name})`;
        } else {
          opt.textContent = prize.name;
        }
        if (prize.id === participant.prizeId) {
          opt.selected = true;
        }
        select.appendChild(opt);
      }

      select.addEventListener('change', async () => {
        const newPrizeId = select.value;
        select.disabled = true;
        try {
          await apiRequest(`/api/admin/participants/${encodeURIComponent(participant.id)}`, {
            method: 'PUT',
            body: JSON.stringify({ prizeId: newPrizeId }),
          });
          showToast(`Hadiah untuk ${participant.name} berhasil diperbarui.`);
          await loadState();
        } catch (err) {
          showToast(err.message, true);
          await loadState();
        }
      });

      prizeRow.appendChild(label);
      prizeRow.appendChild(select);
      card.appendChild(prizeRow);

      // Personal link box
      const fullUrl = `${window.location.origin}${participant.linkPath}`;
      const linkBox = document.createElement('div');
      linkBox.className = 'link-box';

      const linkUrl = document.createElement('span');
      linkUrl.className = 'link-box__url';
      linkUrl.textContent = fullUrl;

      const linkActions = document.createElement('div');
      linkActions.className = 'link-box__actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn--gold btn--sm';
      copyBtn.textContent = 'Salin Link';
      copyBtn.addEventListener('click', async () => {
        const ok = await copyText(fullUrl);
        if (ok) {
          copyBtn.textContent = 'Tersalin!';
          showToast(`Link untuk ${participant.name} berhasil disalin.`);
          window.setTimeout(() => {
            copyBtn.textContent = 'Salin Link';
          }, 1800);
        } else {
          showToast('Gagal menyalin link otomatis. Salin link secara manual.', true);
        }
      });

      const openLink = document.createElement('a');
      openLink.href = participant.linkPath;
      openLink.target = '_blank';
      openLink.rel = 'noopener noreferrer';
      openLink.className = 'btn btn--outline btn--sm';
      openLink.textContent = 'Buka';

      linkActions.appendChild(copyBtn);
      linkActions.appendChild(openLink);
      linkBox.appendChild(linkUrl);
      linkBox.appendChild(linkActions);
      card.appendChild(linkBox);

      // Footer row: won info + delete
      const footer = document.createElement('div');
      footer.className = 'participant-card__footer';

      const infoSpan = document.createElement('span');
      if (participant.hasSpun) {
        const when = formatDate(participant.spunAt);
        infoSpan.textContent = `Hadiah didapat: ${participant.wonPrizeName || participant.prizeName}${when ? ` • ${when}` : ''}`;
      } else {
        infoSpan.textContent = 'Belum memutar roda undian.';
      }

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn--danger btn--sm';
      deleteBtn.textContent = 'Hapus';
      deleteBtn.addEventListener('click', () => {
        openConfirmModal({
          title: 'Hapus Peserta?',
          message: `Peserta "${participant.name}" dan link pribadinya akan dihapus permanen.`,
          confirmLabel: 'Hapus Peserta',
          onConfirm: async () => {
            await apiRequest(`/api/admin/participants/${encodeURIComponent(participant.id)}`, {
              method: 'DELETE',
            });
            showToast(`Peserta ${participant.name} berhasil dihapus.`);
            await loadState();
          },
        });
      });

      footer.appendChild(infoSpan);
      footer.appendChild(deleteBtn);
      card.appendChild(footer);

      participantsList.appendChild(card);
    }
  }

  function renderPrizesList() {
    prizesList.innerHTML = '';

    if (state.prizes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'Daftar hadiah masih kosong. Tambahkan hadiah di atas.';
      prizesList.appendChild(empty);
      return;
    }

    const holderByPrizeId = new Map();
    for (const p of state.participants) {
      holderByPrizeId.set(p.prizeId, p.name);
    }

    for (const prize of state.prizes) {
      const card = document.createElement('div');
      card.className = 'prize-card';

      if (editingPrizeId === prize.id) {
        const editForm = document.createElement('form');
        editForm.className = 'prize-card__edit';

        const editInput = document.createElement('input');
        editInput.type = 'text';
        editInput.className = 'input';
        editInput.value = prize.name;
        editInput.maxLength = 80;
        editInput.required = true;
        editInput.setAttribute('aria-label', 'Edit nama hadiah');

        const saveBtn = document.createElement('button');
        saveBtn.type = 'submit';
        saveBtn.className = 'btn btn--gold btn--sm';
        saveBtn.textContent = 'Simpan';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn btn--outline btn--sm';
        cancelBtn.textContent = 'Batal';
        cancelBtn.addEventListener('click', () => {
          editingPrizeId = null;
          renderPrizesList();
        });

        editForm.addEventListener('submit', async (event) => {
          event.preventDefault();
          const nextName = editInput.value.trim();
          if (!nextName) return;
          saveBtn.disabled = true;
          try {
            await apiRequest(`/api/admin/prizes/${encodeURIComponent(prize.id)}`, {
              method: 'PUT',
              body: JSON.stringify({ name: nextName }),
            });
            editingPrizeId = null;
            showToast('Nama hadiah berhasil diperbarui.');
            await loadState();
          } catch (err) {
            saveBtn.disabled = false;
            showToast(err.message, true);
          }
        });

        editForm.appendChild(editInput);
        editForm.appendChild(saveBtn);
        editForm.appendChild(cancelBtn);
        card.appendChild(editForm);
      } else {
        const row = document.createElement('div');
        row.className = 'prize-card__row';

        const info = document.createElement('div');
        info.className = 'prize-card__info';

        const title = document.createElement('span');
        title.className = 'prize-card__name';
        title.textContent = prize.name;

        const tag = document.createElement('span');
        tag.className = 'prize-card__tag';
        const holder = holderByPrizeId.get(prize.id);
        tag.textContent = holder ? `Dipakai: ${holder}` : 'Belum dipakai peserta';

        info.appendChild(title);
        info.appendChild(tag);

        const actions = document.createElement('div');
        actions.className = 'prize-card__actions';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn--outline btn--sm';
        editBtn.textContent = 'Edit';
        editBtn.addEventListener('click', () => {
          editingPrizeId = prize.id;
          renderPrizesList();
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn--danger btn--sm';
        delBtn.textContent = 'Hapus';
        delBtn.addEventListener('click', () => {
          openConfirmModal({
            title: 'Hapus Hadiah?',
            message: `Yakin ingin menghapus hadiah "${prize.name}" dari daftar?`,
            confirmLabel: 'Hapus Hadiah',
            onConfirm: async () => {
              await apiRequest(`/api/admin/prizes/${encodeURIComponent(prize.id)}`, {
                method: 'DELETE',
              });
              showToast(`Hadiah "${prize.name}" berhasil dihapus.`);
              await loadState();
            },
          });
        });

        actions.appendChild(editBtn);
        actions.appendChild(delBtn);

        row.appendChild(info);
        row.appendChild(actions);
        card.appendChild(row);
      }

      prizesList.appendChild(card);
    }
  }

  function renderDashboard() {
    const totalParticipants = state.participants.length;
    const spunCount = state.participants.filter((p) => p.hasSpun).length;
    statParticipants.textContent = `Peserta: ${totalParticipants} / ${state.maxParticipants}`;
    statSpun.textContent = `Sudah memutar: ${spunCount} / ${totalParticipants}`;

    btnResetSpins.disabled = spunCount === 0;

    renderAddParticipantControls();
    renderParticipantsList();
    renderPrizesList();
  }

  async function loadState() {
    const data = await apiRequest('/api/admin/state', { method: 'GET' });
    state = data;
    showDashboard();
    renderDashboard();
  }

  togglePasswordBtn.addEventListener('click', () => {
    const showing = passwordInput.type === 'text';
    passwordInput.type = showing ? 'password' : 'text';
    togglePasswordBtn.textContent = showing ? 'Tampilkan' : 'Sembunyikan';
  });

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    loginError.hidden = true;
    loginSubmit.disabled = true;

    try {
      const data = await apiRequest('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ password: passwordInput.value }),
      });

      authToken = data.token;
      sessionStorage.setItem(SESSION_KEY, authToken);
      passwordInput.value = '';
      await loadState();
      showToast('Berhasil masuk sebagai admin.');
    } catch (err) {
      showLogin(err.message || 'Kata sandi admin salah.');
    } finally {
      loginSubmit.disabled = false;
    }
  });

  addParticipantForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = participantNameInput.value.trim();
    const prizeId = participantPrizeSelect.value;
    if (!name || !prizeId) {
      showToast('Isi nama peserta dan pilih hadiah terlebih dahulu.', true);
      return;
    }

    btnAddParticipant.disabled = true;
    try {
      await apiRequest('/api/admin/participants', {
        method: 'POST',
        body: JSON.stringify({ name, prizeId }),
      });
      participantNameInput.value = '';
      showToast(`Peserta ${name} berhasil ditambahkan.`);
      await loadState();
    } catch (err) {
      showToast(err.message, true);
      btnAddParticipant.disabled = false;
    }
  });

  addPrizeForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = prizeNameInput.value.trim();
    if (!name) return;

    btnAddPrize.disabled = true;
    try {
      await apiRequest('/api/admin/prizes', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      prizeNameInput.value = '';
      showToast(`Hadiah "${name}" berhasil ditambahkan.`);
      await loadState();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btnAddPrize.disabled = false;
    }
  });

  btnRefresh.addEventListener('click', async () => {
    btnRefresh.disabled = true;
    try {
      await loadState();
      showToast('Data berhasil dimuat ulang.');
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btnRefresh.disabled = false;
    }
  });

  btnResetSpins.addEventListener('click', () => {
    openConfirmModal({
      title: 'Reset Semua Status Spin?',
      message:
        'Semua peserta yang sudah memutar akan dikembalikan ke status "Belum memutar" dan dapat memutar undian lagi. Lanjutkan?',
      confirmLabel: 'Reset Status Spin',
      onConfirm: async () => {
        const result = await apiRequest('/api/admin/reset', { method: 'POST' });
        showToast(`Status spin berhasil direset (${result.resetCount} peserta).`);
        await loadState();
      },
    });
  });

  btnLogout.addEventListener('click', () => {
    authToken = '';
    sessionStorage.removeItem(SESSION_KEY);
    showLogin();
    showToast('Anda telah keluar.');
  });

  modalCancel.addEventListener('click', closeConfirmModal);
  confirmModal.addEventListener('click', (event) => {
    if (event.target === confirmModal) {
      closeConfirmModal();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !confirmModal.hidden) {
      closeConfirmModal();
    }
  });

  modalConfirm.addEventListener('click', async () => {
    if (!pendingModalAction) return;
    const action = pendingModalAction;
    modalConfirm.disabled = true;
    try {
      await action();
      closeConfirmModal();
    } catch (err) {
      showToast(err.message, true);
      closeConfirmModal();
    } finally {
      modalConfirm.disabled = false;
    }
  });

  async function init() {
    if (!authToken) {
      showLogin();
      return;
    }
    try {
      await loadState();
    } catch {
      showLogin();
    }
  }

  init();
})();
