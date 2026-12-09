const PROMPTS = [
  '“Momen kecil apa hari ini yang membuatmu tersenyum atau merasa sedikit lebih lega?”',
  '“Siapa yang hari ini membawa kehangatan atau kebaikan kecil untukmu?”',
  '“Kenyamanan sederhana apa—aroma, lagu, atau sudut tenang—yang terasa menyenangkan hari ini?”',
  '“Hal apa hari ini yang berjalan lancar tanpa perlu kamu paksakan?”',
  '“Detail kecil apa dari hari ini yang ingin tetap kamu ingat setahun lagi?”'
];

const NOTE_TONES = [
  'bg-dusty-rose',
  'bg-butter-cream',
  'bg-sage-green',
  'bg-soft-peach',
  'bg-lavender',
  'bg-powder-blue'
];

const CARD_TONES = [
  { bg: 'bg-butter-cream/45', tape: 'bg-dusty-rose/65' },
  { bg: 'bg-dusty-rose/35', tape: 'bg-sage-green/65' },
  { bg: 'bg-powder-blue/40', tape: 'bg-soft-peach/70' },
  { bg: 'bg-lavender/35', tape: 'bg-butter-cream/75' },
  { bg: 'bg-sage-green/35', tape: 'bg-dusty-rose/65' },
  { bg: 'bg-soft-peach/40', tape: 'bg-powder-blue/70' }
];

const BADGE_TONES = [
  'bg-dusty-rose/35',
  'bg-soft-peach/40',
  'bg-sage-green/45',
  'bg-lavender/45',
  'bg-powder-blue/45',
  'bg-butter-cream/55'
];

const STORAGE_KEY = 'savoria_memories_v1';

let promptIndex = 0;
let memories = []; // Matches database.json schema: [{ id, date, wishes: [...] }]
let storageMode = 'local'; // 'php' when local PHP server is active, 'local' on Vercel/static
let lastPickedUid = null;
let toastTimer = null;
let emptyConfirmTimer = null;
let isSaving = false;

// ==========================================================================
// DATE & HELPER UTILITIES
// ==========================================================================
function formatShortDate(isoOrDate) {
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const day = String(d.getDate()).padStart(2, '0');
  return `${day} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

function formatComposerDate(dateObj) {
  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  return `${days[dateObj.getDay()]} · ${dateObj.getDate()} ${months[dateObj.getMonth()]} ${dateObj.getFullYear()}`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function initDates() {
  const now = new Date();
  const headerEl = document.getElementById('headerDate');
  if (headerEl) {
    headerEl.textContent = formatShortDate(now).toUpperCase();
  }

  const composerEl = document.getElementById('composerDate');
  if (composerEl) {
    composerEl.textContent = formatComposerDate(now).toUpperCase();
  }
}

function showToast(msg, isError = false) {
  const toast = document.getElementById('toast');
  const msgEl = document.getElementById('toastMessage');
  const iconEl = document.getElementById('toastIcon');
  if (!toast || !msgEl) return;

  msgEl.textContent = msg;
  if (iconEl) {
    iconEl.textContent = isError ? 'error' : 'check_circle';
    iconEl.classList.toggle('text-light-error-container', isError);
    iconEl.classList.toggle('text-light-inverse-primary', !isError);
  }

  toast.classList.remove('opacity-0', 'translate-y-2');
  toast.classList.add('opacity-100', 'translate-y-0');

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('opacity-100', 'translate-y-0');
    toast.classList.add('opacity-0', 'translate-y-2');
  }, 2800);
}

// ==========================================================================
// DATA LAYER (Auto-detect: localStorage on Vercel/static, api.php on local PHP)
// ==========================================================================
function isLocalDevHost() {
  const { protocol, hostname } = window.location;
  if (protocol !== 'http:' && protocol !== 'https:') return false;
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname.endsWith('.test') ||
    hostname.endsWith('.local')
  );
}

function readFromLocalStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error('Gagal membaca localStorage:', error);
    return [];
  }
}

function writeToLocalStorage(nextMemories) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(nextMemories));
}

function updateStorageModeInfo() {
  const infoEl = document.getElementById('storageModeInfo');
  if (!infoEl) return;

  if (storageMode === 'php') {
    infoEl.innerHTML = 'Seluruh catatan syukurmu disimpan secara lokal ke file <code class="font-mono text-mono-sm bg-light-surface-container px-1.5 py-0.5 rounded-sm text-deep-warm-brown">database.json</code> melalui server PHP lokal.';
  } else {
    infoEl.innerHTML = 'Seluruh catatan syukurmu disimpan secara privat di browser perangkat ini (<code class="font-mono text-mono-sm bg-light-surface-container px-1.5 py-0.5 rounded-sm text-deep-warm-brown">localStorage</code>). Pengunjung lain tidak dapat melihat catatanmu.';
  }
}

async function loadMemories() {
  if (isLocalDevHost()) {
    try {
      const response = await fetch('api.php', { cache: 'no-store' });
      const contentType = response.headers.get('content-type') || '';
      if (response.ok && contentType.includes('application/json')) {
        const data = await response.json();
        if (Array.isArray(data)) {
          storageMode = 'php';
          memories = data;
          updateStorageModeInfo();
          renderAll();
          return;
        }
      }
    } catch (error) {
      // Fall back cleanly to localStorage when PHP server is not running
    }
  }

  storageMode = 'local';
  memories = readFromLocalStorage();
  updateStorageModeInfo();
  renderAll();
}

async function persistMemories(nextMemories) {
  if (storageMode === 'php') {
    const response = await fetch('api.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextMemories)
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const result = await response.json();
    if (result.status !== 'success') {
      throw new Error(result.message || 'Gagal menyimpan data');
    }
    return;
  }

  writeToLocalStorage(nextMemories);
}

/**
 * Flatten grouped daily entries ({ id, date, wishes: [...] }) into
 * individual memory items sorted newest first, preserving chronological numbering.
 */
function getFlattenedMemories() {
  const chronological = [...memories].sort(
    (a, b) => new Date(a.date) - new Date(b.date)
  );

  const flat = [];
  let runningNumber = 1;

  chronological.forEach((entry) => {
    const wishes = Array.isArray(entry.wishes) ? entry.wishes : [];
    const dateLabel = formatShortDate(entry.date);
    wishes.forEach((text, wishIndex) => {
      flat.push({
        uid: `${entry.id}::${wishIndex}`,
        entryId: entry.id,
        wishIndex,
        dateIso: entry.date,
        date: dateLabel,
        text,
        number: runningNumber++
      });
    });
  });

  return flat.reverse();
}

// ==========================================================================
// DAILY GRATITUDE COMPOSER
// ==========================================================================
function cyclePrompt() {
  promptIndex = (promptIndex + 1) % PROMPTS.length;
  const el = document.getElementById('dailyPromptText');
  if (el) el.textContent = PROMPTS[promptIndex];
}

function getComposerInputs() {
  return Array.from(document.querySelectorAll('#composerEntries .gratitude-input'));
}

function renumberComposerRows() {
  const rows = document.querySelectorAll('#composerEntries .composer-row');
  rows.forEach((row, idx) => {
    const badge = row.querySelector('span[data-row-badge], span:first-child');
    if (badge) {
      badge.textContent = String(idx + 1).padStart(2, '0');
    }
    const input = row.querySelector('.gratitude-input');
    if (input) {
      input.setAttribute('aria-label', `Catatan syukur ${idx + 1}`);
    }
  });
}

function addComposerLine() {
  const container = document.getElementById('composerEntries');
  const currentCount = container.querySelectorAll('.composer-row').length;
  if (currentCount >= 12) {
    showToast('Maksimal 12 baris dalam satu kali simpan.');
    return null;
  }

  const nextNum = currentCount + 1;
  const numLabel = String(nextNum).padStart(2, '0');
  const badgeTone = BADGE_TONES[(nextNum - 1) % BADGE_TONES.length];

  const row = document.createElement('div');
  row.className = 'composer-row flex items-center gap-3';

  const badge = document.createElement('span');
  badge.setAttribute('data-row-badge', 'true');
  badge.className = `font-mono text-mono-sm text-deep-warm-brown tabular-nums w-7 h-7 rounded-full ${badgeTone} flex items-center justify-center shrink-0`;
  badge.textContent = numLabel;

  const input = document.createElement('input');
  input.type = 'text';
  input.setAttribute('aria-label', `Catatan syukur ${nextNum}`);
  input.placeholder = 'Momen kecil lain yang layak disimpan...';
  input.className = 'gratitude-input w-full bg-transparent border-0 border-b border-light-outline-variant/70 px-0 py-2.5 font-body text-body-lg text-light-on-surface placeholder:text-light-on-surface-variant/55 focus:border-light-primary focus:ring-0 transition-colors duration-state-change';
  input.addEventListener('input', updateSaveButtonState);

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.setAttribute('aria-label', 'Hapus baris');
  removeBtn.className = 'inline-flex items-center justify-center w-7 h-7 rounded-full text-light-on-surface-variant/70 hover:bg-light-error-container/50 hover:text-light-error transition-colors shrink-0';
  removeBtn.innerHTML = '<span class="material-symbols-outlined text-body-lg" aria-hidden="true">close</span>';
  removeBtn.addEventListener('click', () => {
    row.remove();
    renumberComposerRows();
    updateSaveButtonState();
  });

  row.appendChild(badge);
  row.appendChild(input);
  row.appendChild(removeBtn);
  container.appendChild(row);
  input.focus();
  return input;
}

function resetComposerRows() {
  const container = document.getElementById('composerEntries');
  const rows = Array.from(container.querySelectorAll('.composer-row'));
  rows.forEach((row, idx) => {
    if (idx >= 3) {
      row.remove();
    } else {
      const input = row.querySelector('.gratitude-input');
      if (input) input.value = '';
    }
  });
  renumberComposerRows();
  updateSaveButtonState();
}

function updateSaveButtonState() {
  const hasValue = getComposerInputs().some(input => input.value.trim().length > 0);
  const btn = document.getElementById('saveToJarBtn');
  if (btn) btn.disabled = !hasValue || isSaving;
}

function setupComposerKeyboard() {
  const container = document.getElementById('composerEntries');
  if (!container) return;

  container.addEventListener('keydown', (e) => {
    if (!e.target.classList.contains('gratitude-input')) return;

    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const btn = document.getElementById('saveToJarBtn');
      if (btn && !btn.disabled) saveNotesToJar();
      return;
    }

    if (e.key !== 'Enter') return;
    e.preventDefault();

    const inputs = getComposerInputs();
    const idx = inputs.indexOf(e.target);
    if (idx < inputs.length - 1) {
      inputs[idx + 1].focus();
    } else if (e.target.value.trim().length > 0 && inputs.length < 12) {
      addComposerLine();
    } else {
      const btn = document.getElementById('saveToJarBtn');
      if (btn && !btn.disabled) saveNotesToJar();
    }
  });
}

function triggerFallingNoteAnimation(count = 1) {
  const layer = document.getElementById('fallingNoteLayer');
  const lid = document.getElementById('jarLidGroup');
  if (!layer) return;

  if (lid) lid.classList.add('jar-lid-open');

  const drops = Math.min(count, 4);
  for (let i = 0; i < drops; i++) {
    setTimeout(() => {
      const tone = NOTE_TONES[Math.floor(Math.random() * NOTE_TONES.length)];
      const note = document.createElement('div');
      note.className = `animate-note-drop w-10 h-6 rounded-sm ${tone} border border-light-on-surface/20 shadow-sm`;
      layer.appendChild(note);
      setTimeout(() => note.remove(), 700);
    }, i * 110);
  }

  setTimeout(() => {
    if (lid) lid.classList.remove('jar-lid-open');
  }, 560 + drops * 110);
}

async function saveNotesToJar() {
  if (isSaving) return;

  const entries = getComposerInputs()
    .map(i => i.value.trim())
    .filter(Boolean);

  if (entries.length === 0) return;

  const nextMemories = JSON.parse(JSON.stringify(memories));
  const todayStr = new Date().toDateString();
  const existingToday = nextMemories.find(
    m => new Date(m.date).toDateString() === todayStr
  );

  if (existingToday) {
    existingToday.wishes.push(...entries);
  } else {
    nextMemories.push({
      id: Date.now().toString(),
      date: new Date().toISOString(),
      wishes: entries
    });
  }

  const btn = document.getElementById('saveToJarBtn');
  const originalHtml = btn.innerHTML;
  isSaving = true;
  btn.disabled = true;
  btn.innerHTML = `<span class="material-symbols-outlined text-title-lg animate-spin" aria-hidden="true">progress_activity</span><span>Menyimpan...</span>`;

  try {
    await persistMemories(nextMemories);
    memories = nextMemories;

    resetComposerRows();
    triggerFallingNoteAnimation(entries.length);
    renderAll(entries.length);
    showToast(
      entries.length === 1
        ? 'Dilipat dan disimpan ke toplesmu'
        : `${entries.length} kenangan dilipat dan disimpan ke toples`
    );
  } catch (error) {
    console.error('Gagal menyimpan:', error);
    showToast('Gagal menyimpan catatan. Coba lagi.', true);
  } finally {
    isSaving = false;
    btn.innerHTML = originalHtml;
    updateSaveButtonState();
  }
}

// ==========================================================================
// RENDERING: COUNTERS, JAR SLIPS, RECENT CARDS & ARCHIVE DRAWER
// ==========================================================================
function renderAll(newlyAddedCount = 0) {
  const flat = getFlattenedMemories();
  const total = flat.length;

  document.getElementById('heroMemoryCount').textContent = String(total);
  document.getElementById('navMemoryBadge').textContent = String(total);
  document.getElementById('jarTagCount').textContent = `${total} catatan`;
  document.getElementById('footerCountText').textContent = `${total} KENANGAN TERSIMPAN`;
  document.getElementById('jarSubtleCount').textContent =
    total === 0
      ? 'Tulis catatan di sebelah kiri untuk mulai mengisi toples'
      : `${total} kenangan terlipat di dalam · Klik toples kapan saja`;

  renderJarSlips(flat, newlyAddedCount);
  renderRecentMemories(flat);
  renderArchiveList(flat);
}

function renderJarSlips(flatMemories, newlyAddedCount = 0) {
  const container = document.getElementById('jarNotesContainer');
  const emptyState = document.getElementById('jarEmptyState');
  if (!container || !emptyState) return;

  container.innerHTML = '';
  if (flatMemories.length === 0) {
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  const visibleCount = Math.min(flatMemories.length, 18);
  const rotations = ['-rotate-12', 'rotate-6', '-rotate-3', 'rotate-12', 'rotate-2', '-rotate-6', 'rotate-3', '-rotate-1'];

  for (let i = 0; i < visibleCount; i++) {
    const slip = document.createElement('div');
    const tone = NOTE_TONES[i % NOTE_TONES.length];
    const rot = rotations[i % rotations.length];
    const isFresh = newlyAddedCount > 0 && i >= visibleCount - newlyAddedCount;
    slip.className = `relative w-12 h-6 rounded-sm ${tone} border border-light-on-surface/20 shadow-sm ${rot} flex items-center justify-center ${isFresh ? 'slip-enter' : ''}`;
    slip.innerHTML = `<span class="w-7 h-px bg-light-on-surface/15 block"></span>`;
    container.appendChild(slip);
  }
}

function renderRecentMemories(flatMemories) {
  const grid = document.getElementById('recentMemoriesGrid');
  if (!grid) return;

  if (flatMemories.length === 0) {
    grid.innerHTML = `
      <div class="md:col-span-3 rounded-lg bg-light-surface-container-low border border-light-outline-variant p-8 text-center">
        <p class="font-headline italic text-headline-sm text-light-on-surface-variant">
          Kenangan terbarumu akan muncul di sini sebagai kartu catatan setelah kamu menyimpan tulisan pertama.
        </p>
      </div>
    `;
    return;
  }

  const recent = flatMemories.slice(0, 3);
  grid.innerHTML = '';

  recent.forEach((item, idx) => {
    const palette = CARD_TONES[idx % CARD_TONES.length];
    const card = document.createElement('div');
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.className = `relative h-full rounded-md ${palette.bg} border border-light-outline-variant p-6 flex flex-col justify-between gap-4 transition-transform duration-state-change ease-state-change hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary cursor-pointer`;

    card.innerHTML = `
      <div aria-hidden="true" class="absolute -top-2 right-6 w-12 h-3.5 rounded-sm ${palette.tape} border border-light-on-surface/10 rotate-2"></div>
      <header class="flex items-center justify-between gap-2">
        <span class="font-mono text-mono-sm text-light-on-surface-variant uppercase tabular-nums">${escapeHtml(item.date)}</span>
        <span class="material-symbols-outlined text-body-lg text-light-secondary" aria-hidden="true">bookmark_heart</span>
      </header>
      <p class="font-headline text-headline-sm text-light-on-surface text-pretty">“${escapeHtml(item.text)}”</p>
    `;

    card.addEventListener('click', () => showMemoryInModal(item));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        showMemoryInModal(item);
      }
    });

    grid.appendChild(card);
  });
}

function renderArchiveList(precomputedFlat = null) {
  const listEl = document.getElementById('archiveList');
  if (!listEl) return;

  const flat = precomputedFlat || getFlattenedMemories();
  const query = (document.getElementById('archiveSearchInput')?.value || '').trim().toLowerCase();

  const filtered = flat.filter(m =>
    m.text.toLowerCase().includes(query) || m.date.toLowerCase().includes(query)
  );

  listEl.innerHTML = '';

  if (filtered.length === 0) {
    const emptyWrap = document.createElement('div');
    emptyWrap.className = 'rounded-md bg-light-surface-container-low border border-light-outline-variant p-6 text-center';
    const emptyText = document.createElement('p');
    emptyText.className = 'font-headline italic text-body-lg text-light-on-surface-variant';
    emptyText.textContent = flat.length === 0
      ? 'Toplesmu sedang menunggu kenangan pertamanya.'
      : 'Tidak ada kenangan yang cocok dengan pencarianmu.';
    emptyWrap.appendChild(emptyText);
    listEl.appendChild(emptyWrap);
    return;
  }

  filtered.forEach((item, idx) => {
    const palette = CARD_TONES[idx % CARD_TONES.length];
    const card = document.createElement('article');
    card.className = `rounded-md ${palette.bg} border border-light-outline-variant p-4 flex flex-col gap-2.5`;

    const head = document.createElement('div');
    head.className = 'flex items-center justify-between gap-2';

    const dateSpan = document.createElement('span');
    dateSpan.className = 'font-mono text-mono-sm text-light-on-surface-variant uppercase tabular-nums';
    dateSpan.textContent = `#${String(item.number).padStart(2, '0')} · ${item.date}`;

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'font-label text-label-sm text-light-on-surface-variant/80 hover:text-light-error px-2 py-0.5 rounded-full hover:bg-light-error-container/40 transition-colors';
    delBtn.textContent = 'Hapus';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handleDeleteArchiveItem(delBtn, item.entryId, item.wishIndex);
    });

    head.appendChild(dateSpan);
    head.appendChild(delBtn);

    const textP = document.createElement('p');
    textP.className = 'font-headline text-body-lg text-light-on-surface text-pretty cursor-pointer';
    textP.textContent = `“${item.text}”`;
    textP.addEventListener('click', () => {
      closeArchiveDrawer();
      showMemoryInModal(item);
    });

    card.appendChild(head);
    card.appendChild(textP);
    listEl.appendChild(card);
  });
}

async function handleDeleteArchiveItem(btn, entryId, wishIndex) {
  if (!btn.dataset.confirming) {
    btn.dataset.confirming = '1';
    btn.textContent = 'Yakin?';
    btn.className = 'font-label text-label-sm bg-light-error text-light-on-error px-2.5 py-0.5 rounded-full transition-colors';
    setTimeout(() => {
      if (btn.isConnected && btn.dataset.confirming) {
        delete btn.dataset.confirming;
        btn.textContent = 'Hapus';
        btn.className = 'font-label text-label-sm text-light-on-surface-variant/80 hover:text-light-error px-2 py-0.5 rounded-full hover:bg-light-error-container/40 transition-colors';
      }
    }, 3000);
    return;
  }

  const nextMemories = JSON.parse(JSON.stringify(memories));
  const entryIdx = nextMemories.findIndex(m => m.id === entryId);
  if (entryIdx === -1) return;

  nextMemories[entryIdx].wishes.splice(wishIndex, 1);
  if (nextMemories[entryIdx].wishes.length === 0) {
    nextMemories.splice(entryIdx, 1);
  }

  try {
    await persistMemories(nextMemories);
    memories = nextMemories;
    renderAll();
    showToast('Catatan dihapus dari toples');
  } catch (error) {
    console.error('Gagal menghapus:', error);
    showToast('Gagal menghapus catatan.', true);
  }
}

// ==========================================================================
// RANDOM MEMORY MODAL, ARCHIVE DRAWER & SETTINGS
// ==========================================================================
function pickRandomMemory(fromModal = false) {
  const flat = getFlattenedMemories();
  if (flat.length === 0) {
    showToast('Tulis satu rasa syukur dulu untuk mengisi toplesmu');
    return;
  }

  let pool = flat;
  if (flat.length > 1 && lastPickedUid) {
    const withoutLast = flat.filter(item => item.uid !== lastPickedUid);
    if (withoutLast.length > 0) pool = withoutLast;
  }

  const chosen = pool[Math.floor(Math.random() * pool.length)];

  if (!fromModal) {
    const lid = document.getElementById('jarLidGroup');
    if (lid) {
      lid.classList.add('jar-lid-open');
      setTimeout(() => lid.classList.remove('jar-lid-open'), 520);
    }
  }

  showMemoryInModal(chosen);
}

function showMemoryInModal(item) {
  lastPickedUid = item.uid;
  const modal = document.getElementById('memoryModal');
  document.getElementById('memoryModalMeta').textContent = `MEMORI #${String(item.number).padStart(2, '0')} · ${item.date.toUpperCase()}`;
  document.getElementById('memoryModalQuote').textContent = `“${item.text}”`;
  if (modal && !modal.open) modal.showModal();
}

function closeMemoryModal() {
  const modal = document.getElementById('memoryModal');
  if (modal && modal.open) modal.close();
}

function openArchiveDrawer() {
  const searchEl = document.getElementById('archiveSearchInput');
  if (searchEl) searchEl.value = '';
  const drawer = document.getElementById('archiveDrawer');
  renderArchiveList();
  if (drawer && !drawer.open) drawer.showModal();
}

function closeArchiveDrawer() {
  const drawer = document.getElementById('archiveDrawer');
  if (drawer && drawer.open) drawer.close();
}

function resetEmptyJarButton() {
  const btn = document.getElementById('emptyJarBtn');
  if (!btn) return;
  clearTimeout(emptyConfirmTimer);
  delete btn.dataset.confirming;
  btn.className = 'inline-flex items-center gap-1.5 rounded-full border border-light-outline-variant px-4 py-2 font-label text-label-lg text-light-error hover:bg-light-error-container/40 transition-colors';
  btn.innerHTML = '<span class="material-symbols-outlined text-title-lg" aria-hidden="true">delete_outline</span><span>Kosongkan Toples</span>';
}

function openSettingsModal() {
  resetEmptyJarButton();
  const modal = document.getElementById('settingsModal');
  if (modal && !modal.open) modal.showModal();
}

function closeSettingsModal() {
  resetEmptyJarButton();
  const modal = document.getElementById('settingsModal');
  if (modal && modal.open) modal.close();
}

async function clearAllMemories() {
  const btn = document.getElementById('emptyJarBtn');
  if (memories.length === 0) {
    showToast('Toplesmu memang sudah kosong.');
    closeSettingsModal();
    return;
  }

  if (btn && !btn.dataset.confirming) {
    btn.dataset.confirming = '1';
    btn.className = 'inline-flex items-center gap-1.5 rounded-full bg-light-error text-light-on-error px-4 py-2 font-label text-label-lg transition-colors';
    btn.innerHTML = '<span class="material-symbols-outlined text-title-lg" aria-hidden="true">warning</span><span>Yakin kosongkan semua?</span>';
    emptyConfirmTimer = setTimeout(resetEmptyJarButton, 3500);
    return;
  }

  try {
    await persistMemories([]);
    memories = [];
    lastPickedUid = null;
    renderAll();
    closeSettingsModal();
    showToast('Toples dikosongkan — siap untuk kenangan baru');
  } catch (error) {
    console.error('Gagal mengosongkan:', error);
    showToast('Gagal mengosongkan catatan.', true);
  }
}

function exportMemoriesJson() {
  const blob = new Blob([JSON.stringify(memories, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `savoria-memories-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('Backup JSON berhasil diunduh');
}

function triggerImportJson() {
  const input = document.getElementById('importJsonInput');
  if (input) {
    input.value = '';
    input.click();
  }
}

function normalizeImportedMemories(raw) {
  if (!Array.isArray(raw)) return null;

  const normalized = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;

    const parsedDate = item.date ? new Date(item.date) : new Date();
    const validIso = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    if (Array.isArray(item.wishes)) {
      const cleanWishes = item.wishes
        .filter(w => typeof w === 'string' && w.trim().length > 0)
        .map(w => w.trim());
      if (cleanWishes.length > 0) {
        normalized.push({
          id: String(item.id || `${Date.now()}_${idx}`),
          date: validIso,
          wishes: cleanWishes
        });
      }
    } else if (typeof item.text === 'string' && item.text.trim().length > 0) {
      normalized.push({
        id: String(item.id || `${Date.now()}_${idx}`),
        date: validIso,
        wishes: [item.text.trim()]
      });
    }
  });

  return normalized;
}

async function handleImportFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const normalized = normalizeImportedMemories(parsed);

    if (!normalized) {
      throw new Error('Format JSON tidak dikenali');
    }

    await persistMemories(normalized);
    memories = normalized;
    lastPickedUid = null;
    renderAll();
    closeSettingsModal();

    const total = getFlattenedMemories().length;
    showToast(`Berhasil mengimpor ${total} kenangan ke toples`);
  } catch (error) {
    console.error('Gagal mengimpor backup:', error);
    showToast('File backup tidak valid. Pilih file JSON hasil ekspor Savoria.', true);
  } finally {
    event.target.value = '';
  }
}

function scrollToSection(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth' });
}

function setupDialogBackdropClose() {
  ['memoryModal', 'archiveDrawer', 'settingsModal'].forEach((id) => {
    const dialog = document.getElementById(id);
    if (!dialog) return;

    dialog.addEventListener('click', (e) => {
      const rect = dialog.getBoundingClientRect();
      const clickedOutside =
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom;
      if (clickedOutside) {
        if (id === 'settingsModal') resetEmptyJarButton();
        dialog.close();
      }
    });
  });
}

// Init
initDates();
setupComposerKeyboard();
setupDialogBackdropClose();
loadMemories();
