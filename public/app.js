(() => {
  const $ = (id) => document.getElementById(id);
  const form = $('form');
  const startBtn = $('startBtn');
  const stopBtn = $('stopBtn');
  const exportBtn = $('exportBtn');
  const formError = $('formError');
  const inputs = Array.from(form.querySelectorAll('input'));

  let currentState = null;
  let logRunId;
  let lastLogN = 0;

  const STATUS_LABEL = { idle: 'Siaga', running: 'Berjalan', selesai: 'Selesai', dihentikan: 'Dihentikan' };
  const TAB_LABEL = { menyiapkan: 'menyiapkan', berjalan: 'berjalan', peringatan: 'peringatan', galat: 'galat', selesai: 'selesai', dihentikan: 'dihentikan' };

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const fmtDuration = (ms) => {
    const total = Math.max(0, Math.round(ms / 1000));
    return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
  };
  const fmtClock = (iso) => {
    const d = new Date(iso);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };

  function showError(message) {
    formError.textContent = message;
    formError.hidden = !message;
  }

  function renderTabs(state) {
    const grid = $('tabGrid');
    if (!state.tabs.length) {
      grid.innerHTML = '<p class="empty">Belum ada pengujian. Isi formulir lalu tekan “Mulai uji”.</p>';
      return;
    }
    grid.innerHTML = state.tabs.map((tab) => {
      const p = tab.profile;
      const target = tab.targetSeconds || 0;
      const watched = target > 0 ? Math.min(tab.watchedSeconds || 0, target) : (tab.watchedSeconds || 0);
      const pct = target > 0 ? Math.min(100, Math.round((watched / target) * 100)) : 0;
      const status = tab.status || 'menyiapkan';
      return `
        <article class="tab-card">
          <header class="tab-head">
            <strong>Tab ${esc(tab.id)}</strong>
            <span class="badge badge-${esc(status)}">${esc(TAB_LABEL[status] || status)}</span>
          </header>
          ${p ? `
            <p class="ua" title="${esc(p.userAgent)}">${esc(p.userAgent)}</p>
            <p class="meta">${esc(p.timezoneId)} · ${esc(p.locale)} · ${esc(p.viewport.width)}×${esc(p.viewport.height)}</p>
          ` : '<p class="meta">Profil belum dipilih.</p>'}
          <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
            <div class="progress-bar" style="width:${pct}%"></div>
          </div>
          <p class="meta small">${target > 0 ? `${watched} / ${target} detik` : 'Menunggu target…'} · ${tab.cycles || 0} siklus</p>
          <p class="message">${esc(tab.message || '')}</p>
        </article>`;
    }).join('');
  }

  function renderLogs(state) {
    const box = $('log');
    if (state.runId !== logRunId) {
      logRunId = state.runId;
      lastLogN = 0;
      box.innerHTML = '<p class="empty">Log akan muncul di sini.</p>';
    }
    const fresh = state.logs.filter((entry) => entry.n > lastLogN);
    if (!fresh.length) return;

    const placeholder = box.querySelector('.empty');
    if (placeholder) placeholder.remove();

    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    for (const entry of fresh) {
      const line = document.createElement('div');
      line.className = `log-line level-${entry.level}`;
      const time = document.createElement('span');
      time.className = 'log-time';
      time.textContent = fmtClock(entry.time);
      const msg = document.createElement('span');
      msg.className = 'log-msg';
      msg.textContent = entry.message;
      line.append(time, msg);
      box.appendChild(line);
      lastLogN = entry.n;
    }
    while (box.children.length > 400) box.removeChild(box.firstChild);
    if (atBottom) box.scrollTop = box.scrollHeight;
  }

  function render(state) {
    const statusChip = $('statusChip');
    const stopping = state.status === 'running' && state.stopping;
    statusChip.textContent = stopping ? 'Menghentikan…' : (STATUS_LABEL[state.status] || state.status);
    statusChip.className = `chip chip-${state.status}`;

    const start = state.startedAt ? new Date(state.startedAt).getTime() : null;
    const end = state.finishedAt ? new Date(state.finishedAt).getTime() : Date.now();
    $('elapsedChip').textContent = start ? fmtDuration(end - start) : '00:00';
    $('cycleChip').textContent = `${state.totals.cycles} siklus`;
    $('watchChip').textContent = `${state.totals.watchedSeconds} detik ditonton`;

    renderTabs(state);
    renderLogs(state);

    const running = state.status === 'running';
    startBtn.disabled = running;
    stopBtn.disabled = !running || state.stopping;
    exportBtn.disabled = !state.runId;
    for (const input of inputs) input.disabled = running;
  }

  async function refresh() {
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) return;
      currentState = await res.json();
      render(currentState);
    } catch {
      // Server mungkin sedang dimulai ulang.
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError('');
    startBtn.disabled = true;

    const payload = {
      url: $('url').value.trim(),
      tabs: Number($('tabs').value),
      cycles: Number($('cycles').value),
      minSeconds: Number($('minSeconds').value),
      maxSeconds: Number($('maxSeconds').value),
      extensionPath: $('extensionPath').value.trim()
    };

    try {
      const res = await fetch('/api/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal memulai pengujian.');
      currentState = data;
      logRunId = undefined;
      render(currentState);
    } catch (err) {
      showError(err.message);
      startBtn.disabled = false;
    }
  });

  stopBtn.addEventListener('click', async () => {
    stopBtn.disabled = true;
    try {
      const res = await fetch('/api/stop', { method: 'POST' });
      if (res.ok) {
        currentState = await res.json();
        render(currentState);
      }
    } catch {
      // Abaikan; polling berikutnya akan memperbarui status.
    }
  });

  exportBtn.addEventListener('click', () => {
    if (!currentState || !currentState.runId) return;
    const blob = new Blob([JSON.stringify(currentState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `testlab-laporan-${currentState.runId}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  render({
    status: 'idle', stopping: false, runId: null, startedAt: null, finishedAt: null,
    tabs: [], logs: [], totals: { cycles: 0, watchedSeconds: 0 }
  });
  refresh();
  setInterval(refresh, 800);
})();
