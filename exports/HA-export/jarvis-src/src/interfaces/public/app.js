// Jarvis v3 — Frontend
let TOKEN = localStorage.getItem('jarvis_token') || '';
let activeTab = 'status';
let liveActive = false, liveSource = null;
let currentSkill = null;
let allLogLines = [];
let logFilter = 'all';
let currentTheme = localStorage.getItem('jarvis_theme') || 'dark';

// ── Init ──
window.addEventListener('DOMContentLoaded', () => {
  applyTheme(currentTheme);
  if (TOKEN) showApp();
  else { document.getElementById('login-page').style.display = 'flex'; document.getElementById('token-input').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); }); }
});

document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (activeTab === 'skills' && currentSkill) saveSkill(); }
});

function doLogin() {
  const val = document.getElementById('token-input').value.trim();
  if (!val) return;
  TOKEN = val;
  apiFetch('/api/status').then(d => {
    if (d.error) { showLoginErr('Ungueltiger Token'); TOKEN = ''; }
    else { localStorage.setItem('jarvis_token', TOKEN); showApp(); }
  }).catch(() => showLoginErr('Verbindungsfehler'));
}
function showLoginErr(msg) { const e = document.getElementById('login-error'); e.textContent = msg; e.style.display = 'block'; }

function showApp() {
  document.getElementById('login-page').style.display = 'none';
  document.getElementById('app').style.display = 'flex';
  loadStatus();
  setInterval(loadStatus, 15000);
}

// ── Theme ──
function applyTheme(t) { document.documentElement.setAttribute('data-theme', t); }
function toggleTheme() { currentTheme = currentTheme === 'dark' ? 'light' : 'dark'; localStorage.setItem('jarvis_theme', currentTheme); applyTheme(currentTheme); }

// ── Modal ──
function showConfirm(msg) {
  return new Promise(r => {
    document.getElementById('modal-msg').textContent = msg;
    document.getElementById('modal-overlay').classList.add('active');
    document.getElementById('modal-confirm').onclick = () => { document.getElementById('modal-overlay').classList.remove('active'); r(true); };
    document.getElementById('modal-cancel').onclick = () => { document.getElementById('modal-overlay').classList.remove('active'); r(false); };
  });
}

// ── API ──
const BASE = (location.port === '8099' || location.port === '8098') ? '' : '/admin';
async function apiFetch(path, opts = {}) {
  const res = await fetch(BASE + path, {
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${TOKEN}`, ...(opts.headers || {}) },
    ...opts,
  });
  if (res.status === 401) { TOKEN = ''; localStorage.removeItem('jarvis_token'); location.reload(); throw new Error('Unauthorized'); }
  return res.json();
}

// ── Tabs ──
function showTab(tab, btn) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('nav button').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-' + tab).classList.add('active');
  if (btn) btn.classList.add('active');
  activeTab = tab;
  if (tab === 'status') loadStatus();
  if (tab === 'skills') loadSkills();
  if (tab === 'crons') loadCrons();
  if (tab === 'memory') loadMemory();
  if (tab === 'tokens') loadTokens();
  if (tab === 'security') loadSecurity();
  if (tab === 'logs') loadLogs();
}

// ── STATUS ──
async function loadStatus() {
  try {
    const d = await apiFetch('/api/status');
    document.getElementById('status-dot').className = 'status-dot';
    const h = Math.floor(d.uptime / 3600), m = Math.floor((d.uptime % 3600) / 60);
    document.getElementById('header-subtitle').textContent = `${d.name} • ${h}h ${m}m Uptime`;
    document.getElementById('status-cards').innerHTML = `
      <div class="status-card"><div class="val">${h}h ${m}m</div><div class="lbl">Uptime</div></div>
      <div class="status-card"><div class="val">${d.skills}</div><div class="lbl">Skills</div></div>
      <div class="status-card"><div class="val">${d.today.calls}</div><div class="lbl">Calls heute</div></div>
      <div class="status-card"><div class="val">${(d.budget.ratio * 100).toFixed(0)}%</div><div class="lbl">Budget</div></div>
      <div class="status-card"><div class="val">${d.activeCrons || 0}</div><div class="lbl">Aktive Crons</div></div>`;

    // Recent skills
    const actions = await apiFetch('/api/actions?limit=50');
    const recentSkills = [];
    const seen = new Set();
    for (const a of actions) {
      if (a.decision === 'check' && a.skill && !seen.has(a.skill)) {
        seen.add(a.skill);
        recentSkills.push(a);
        if (recentSkills.length >= 6) break;
      }
    }
    document.getElementById('status-recent-skills').innerHTML = recentSkills.map(r => `
      <tr>
        <td class="mono muted">${timeAgo(r.timestamp)}</td>
        <td><strong>${esc(r.skill)}</strong></td>
        <td>${tierBadge(r.tier)}</td>
        <td>${decisionBadge(r.decision)}</td>
      </tr>`).join('') || '<tr><td colspan="4" class="muted">Keine Daten</td></tr>';

    // Cron log
    const crons = await apiFetch('/api/crons/log?limit=5');
    document.getElementById('status-crons').innerHTML = crons.length === 0
      ? '<span class="muted">Keine Laeufe</span>'
      : crons.map(c => `<div class="flex mb1"><span class="badge ${c.status === 'success' ? 'badge-green' : 'badge-red'}">${esc(c.status)}</span> <span style="margin-left:.4rem">${esc(c.job_name)}</span> <span class="muted" style="margin-left:auto;font-size:.8rem">${timeAgo(c.timestamp)}</span></div>`).join('');
  } catch(e) { console.error('loadStatus error:', e); document.getElementById('status-dot').className = 'status-dot offline'; }
}

// ── CHAT ──
function sendChat() {
  const input = document.getElementById('chat-input');
  const msg = input.value.trim();
  if (!msg) return;
  input.value = '';
  const wrap = document.getElementById('chat-messages');

  // Clear placeholder
  const ph = wrap.querySelector('.muted');
  if (ph) ph.remove();

  // Add user bubble
  wrap.innerHTML += `<div class="bubble-row user"><div class="bubble user"><div>${esc(msg)}</div><div class="meta">Du</div></div></div>`;
  wrap.innerHTML += '<div class="typing-indicator" id="typing">Jarvis denkt nach...</div>';
  wrap.scrollTop = wrap.scrollHeight;

  document.getElementById('chat-send-btn').disabled = true;

  apiFetch('/api/chat', { method: 'POST', body: JSON.stringify({ message: msg }) })
    .then(d => {
      const t = document.getElementById('typing'); if (t) t.remove();
      const skillBadge = d.skill ? `<span class="badge badge-blue" style="font-size:.6rem">${esc(d.skill)}</span>` : '';
      const modelBadge = d.model ? `<span class="badge badge-green" style="font-size:.6rem">${esc(d.model)}</span>` : '';
      wrap.innerHTML += `<div class="bubble-row assistant"><div class="bubble assistant"><div>${esc(d.text)}</div><div class="meta">Jarvis ${skillBadge} ${modelBadge}</div></div></div>`;
      wrap.scrollTop = wrap.scrollHeight;
    })
    .catch(e => {
      const t = document.getElementById('typing'); if (t) t.remove();
      wrap.innerHTML += `<div class="bubble-row assistant"><div class="bubble assistant" style="border-color:var(--error)"><div style="color:var(--error)">Fehler: ${esc(e.message)}</div></div></div>`;
    })
    .finally(() => { document.getElementById('chat-send-btn').disabled = false; input.focus(); });
}
document.addEventListener('DOMContentLoaded', () => {
  const ci = document.getElementById('chat-input');
  if (ci) ci.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); } });
});

// ── SKILLS ──
async function loadSkills() {
  const data = await apiFetch('/api/skills');
  document.getElementById('skill-list').innerHTML = data.map(s => {
    const mb = s.model === 'haiku' ? 'badge-green' : s.model === 'opus' ? 'badge-red' : 'badge-blue';
    const tb = tierBadge(s.maxTier);
    const sb = s.selfbuilt ? '<span class="badge badge-warn" style="font-size:.55rem">self</span>' : '';
    return `<li onclick="selectSkill('${escA(s.name)}')" id="skill-li-${escA(s.name)}"><span>${esc(s.name)} ${sb}</span><span style="display:flex;gap:.3rem;align-items:center">${tb}<span class="badge ${mb}" style="font-size:.6rem">${esc(s.model)}</span></span></li>`;
  }).join('');
  if (currentSkill) { const li = document.getElementById(`skill-li-${currentSkill}`); if (li) li.classList.add('active'); }
}

function tierBadge(tier) {
  const colors = { 0: 'badge-green', 1: 'badge-blue', 2: 'badge-warn', 3: 'badge-red', 4: 'badge-red' };
  const labels = { 0: 'T0 safe', 1: 'T1 low', 2: 'T2 mid', 3: 'T3 high', 4: 'T4 block' };
  return `<span class="badge ${colors[tier] || 'badge-blue'}" style="font-size:.6rem">${labels[tier] || 'T?'}</span>`;
}

async function selectSkill(name) {
  currentSkill = name;
  document.querySelectorAll('.skill-list li').forEach(l => l.classList.remove('active'));
  const li = document.getElementById(`skill-li-${name}`);
  if (li) li.classList.add('active');
  document.getElementById('skill-title').textContent = name;
  document.getElementById('save-skill-btn').disabled = false;
  document.getElementById('delete-skill-btn').disabled = false;
  document.getElementById('skill-model-row').style.display = 'flex';
  const d = await apiFetch(`/api/skills/${encodeURIComponent(name)}`);
  document.getElementById('skill-content').value = d.content || '';
  document.getElementById('skill-model-select').value = d.model || 'sonnet';

  // Detect selfbuilt from content
  const isSelfBuilt = (d.content || '').includes('selfbuilt: true');

  // Show tier info (read-only for self-built)
  const tierEl = document.getElementById('skill-tier-info');
  if (tierEl) {
    const tierMatch = (d.content || '').match(/^tier:\s*(\d+)/m);
    const tier = tierMatch ? parseInt(tierMatch[1]) : 0;
    if (isSelfBuilt) {
      tierEl.innerHTML = `<div style="margin-top:.5rem"><strong style="font-size:.8rem">Tier:</strong> ${tierBadge(tier)} <span style="font-size:.7rem;color:var(--muted)">(auto-berechnet, nicht editierbar)</span></div>`;
      tierEl.style.display = 'block';
    } else {
      tierEl.innerHTML = `<div style="margin-top:.5rem"><strong style="font-size:.8rem">Tier:</strong> ${tierBadge(tier)}</div>`;
      tierEl.style.display = 'block';
    }
  }

  // Show tool masking info
  const tools = d.tools || [];
  const hasMask = d.hasToolMask;
  const toolsEl = document.getElementById('skill-tools-info');
  if (toolsEl) {
    const toolBadges = tools.map(t => `<span class="badge badge-blue" style="font-size:.65rem;margin:.1rem">${esc(t)}</span>`).join('');
    const maskStatus = hasMask
      ? '<span class="badge badge-green" style="font-size:.65rem">maskiert</span>'
      : '<span class="badge badge-red" style="font-size:.65rem">UNMASKIERT — _default</span>';
    toolsEl.innerHTML = `<div style="margin-top:.5rem"><strong style="font-size:.8rem">Tools:</strong> ${maskStatus}<div style="margin-top:.3rem;display:flex;flex-wrap:wrap;gap:.2rem">${toolBadges}</div></div>`;
    toolsEl.style.display = 'block';
  }
}

async function saveSkill() {
  if (!currentSkill) return;
  const content = document.getElementById('skill-content').value;
  const model = document.getElementById('skill-model-select').value;
  // Update model in frontmatter
  let updated = content;
  if (content.match(/^model:\s*.+$/m)) {
    updated = content.replace(/^model:\s*.+$/m, `model: ${model}`);
  }
  await apiFetch(`/api/skills/${encodeURIComponent(currentSkill)}`, { method: 'PUT', body: JSON.stringify({ content: updated }) });
  showToast('Skill gespeichert');
  loadSkills();
}

async function deleteSkill() {
  if (!currentSkill) return;
  const ok = await showConfirm(`Skill "${currentSkill}" wirklich loeschen?`);
  if (!ok) return;
  await apiFetch(`/api/skills/${encodeURIComponent(currentSkill)}`, { method: 'DELETE' });
  currentSkill = null;
  document.getElementById('skill-title').textContent = 'Skill waehlen';
  document.getElementById('skill-content').value = '';
  document.getElementById('save-skill-btn').disabled = true;
  document.getElementById('delete-skill-btn').disabled = true;
  document.getElementById('skill-model-row').style.display = 'none';
  loadSkills();
  showToast('Skill geloescht');
}

function openNewSkill() {
  const name = prompt('Skill-Name (ohne .md):');
  if (!name) return;
  const template = `---\nname: ${name}\ndescription: \nkeywords: []\nmodel: sonnet\nmaxTurns: 10\ntier: 0\n---\n\nSkill-Prompt hier eingeben...\n`;
  apiFetch(`/api/skills/${encodeURIComponent(name + '.md')}`, { method: 'PUT', body: JSON.stringify({ content: template }) })
    .then(() => { loadSkills(); selectSkill(name + '.md'); showToast('Skill erstellt'); });
}

// ── CRONS ──
let editingCron = null;

async function loadCrons() {
  const jobs = await apiFetch('/api/crons');
  document.getElementById('cron-tbody').innerHTML = jobs.map(j => {
    const enabledBadge = j.enabled ? '<span class="badge badge-green" style="font-size:.6rem">aktiv</span>' : '<span class="badge badge-red" style="font-size:.6rem">aus</span>';
    const typeBadge = j.system ? '<span class="badge badge-warn" style="font-size:.6rem">system</span>' : '';
    const skillOrHandler = j.skill ? esc(j.skill) : (j.handler ? `<span class="muted">${esc(j.handler)}</span>` : '—');
    const tgIcon = j.telegram ? 'ja' : '—';
    return `<tr style="opacity:${j.enabled ? 1 : 0.5}">
      <td>${esc(j.name)} ${typeBadge}</td>
      <td class="mono">${esc(j.schedule)}</td>
      <td>${skillOrHandler}</td>
      <td>${tgIcon}</td>
      <td>${enabledBadge} ${j.lastStatus ? `<span class="badge ${j.lastStatus === 'success' ? 'badge-green' : 'badge-red'}" style="font-size:.6rem">${j.lastStatus}</span>` : ''}</td>
      <td class="muted">${j.lastRun ? timeAgo(j.lastRun) : '—'}</td>
      <td style="white-space:nowrap">
        <button class="btn btn-ghost btn-sm" onclick="editCron('${escA(j.name)}')" title="Bearbeiten">Bearbeiten</button>
        <button class="btn btn-success btn-sm" onclick="runCron('${escA(j.name)}')" title="Jetzt ausfuehren">Starten</button>
      </td>
    </tr>`;
  }).join('');

  const logs = await apiFetch('/api/crons/log?limit=20');
  document.getElementById('cron-log-tbody').innerHTML = logs.map(l => `
    <tr>
      <td>${esc(l.job_name)}</td>
      <td><span class="badge ${l.status === 'success' ? 'badge-green' : l.status === 'error' ? 'badge-red' : 'badge-warn'}">${esc(l.status)}</span></td>
      <td class="mono">${l.duration_ms ? (l.duration_ms / 1000).toFixed(1) + 's' : '—'}</td>
      <td class="muted">${timeAgo(l.created)}</td>
      <td class="muted" style="max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc((l.output || '').slice(0, 100))}</td>
    </tr>`).join('');
}

async function editCron(name) {
  const job = await apiFetch(`/api/crons/${encodeURIComponent(name)}`);
  editingCron = name;
  document.getElementById('cron-edit-card').style.display = 'block';
  document.getElementById('cron-edit-title').textContent = `Job bearbeiten: ${name}`;
  document.getElementById('cron-name').value = name;
  document.getElementById('cron-name').disabled = true;
  document.getElementById('cron-schedule').value = job.schedule || '';
  document.getElementById('cron-prompt').value = job.prompt || '';
  document.getElementById('cron-telegram').checked = job.telegram || false;
  document.getElementById('cron-enabled').checked = job.enabled !== false;
  document.getElementById('cron-delete-btn').style.display = job.system ? 'none' : 'inline-flex';

  // Populate skill dropdown
  const skills = await apiFetch('/api/skills');
  const sel = document.getElementById('cron-skill');
  sel.innerHTML = '<option value="">— Kein Skill —</option>' + skills.map(s => `<option value="${escA(s.name)}">${esc(s.name)}</option>`).join('');
  sel.value = job.skill || '';
  sel.disabled = !!job.handler; // system handler jobs can't change skill
}

function openNewCron() {
  editingCron = null;
  document.getElementById('cron-edit-card').style.display = 'block';
  document.getElementById('cron-edit-title').textContent = 'Neuer Cron-Job';
  document.getElementById('cron-name').value = '';
  document.getElementById('cron-name').disabled = false;
  document.getElementById('cron-schedule').value = '';
  document.getElementById('cron-prompt').value = '';
  document.getElementById('cron-telegram').checked = false;
  document.getElementById('cron-enabled').checked = true;
  document.getElementById('cron-delete-btn').style.display = 'none';
  document.getElementById('cron-skill').disabled = false;

  apiFetch('/api/skills').then(skills => {
    const sel = document.getElementById('cron-skill');
    sel.innerHTML = '<option value="">— Kein Skill —</option>' + skills.map(s => `<option value="${escA(s.name)}">${esc(s.name)}</option>`).join('');
    sel.value = '';
  });
}

function closeCronEdit() {
  document.getElementById('cron-edit-card').style.display = 'none';
  editingCron = null;
}

async function saveCron() {
  const name = editingCron || document.getElementById('cron-name').value.trim();
  if (!name) return showToast('Name erforderlich');
  const schedule = document.getElementById('cron-schedule').value.trim();
  if (!schedule) return showToast('Schedule erforderlich');

  const data = {
    schedule,
    skill: document.getElementById('cron-skill').value || null,
    prompt: document.getElementById('cron-prompt').value.trim() || null,
    telegram: document.getElementById('cron-telegram').checked,
    enabled: document.getElementById('cron-enabled').checked,
  };

  const res = await apiFetch(`/api/crons/${encodeURIComponent(name)}`, { method: 'PUT', body: JSON.stringify(data) });
  if (res.error) return showToast(`Fehler: ${res.error}`);
  showToast('Cron gespeichert');
  closeCronEdit();
  loadCrons();
}

async function deleteCron() {
  if (!editingCron) return;
  const ok = await showConfirm(`Cron-Job "${editingCron}" wirklich loeschen?`);
  if (!ok) return;
  const res = await apiFetch(`/api/crons/${encodeURIComponent(editingCron)}`, { method: 'DELETE' });
  if (res.error) return showToast(`Fehler: ${res.error}`);
  showToast('Cron geloescht');
  closeCronEdit();
  loadCrons();
}

async function runCron(name) {
  showToast(`${name} wird ausgefuehrt...`);
  const d = await apiFetch(`/api/crons/${encodeURIComponent(name)}/run`, { method: 'POST' });
  if (d.error) return showToast(`Fehler: ${d.error}`);
  showToast(d.message || 'Gestartet');
  setTimeout(loadCrons, 3000);
}

// ── MEMORY ──
function showMemSub(sub, btn) {
  document.querySelectorAll('.sub-tab').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.sub-content').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('mem-' + sub).classList.add('active');
  if (sub === 'core') loadCoreMemory();
  if (sub === 'facts') loadFacts();
  if (sub === 'media') loadMedia();
}

async function loadMemory() { loadCoreMemory(); }

async function loadCoreMemory() {
  const blocks = await apiFetch('/api/memory/core');
  document.getElementById('core-blocks').innerHTML = blocks.map(b => `
    <div class="card">
      <div class="flex-between mb1">
        <div class="card-title" style="margin:0">${esc(b.block)}</div>
        <button class="btn btn-primary btn-sm" onclick="saveCoreBlock('${escA(b.block)}')">Speichern</button>
      </div>
      <textarea id="core-${escA(b.block)}" rows="4">${esc(b.content)}</textarea>
      <div class="muted" style="font-size:.7rem;margin-top:.3rem">Aktualisiert: ${b.updated || '—'}</div>
    </div>`).join('');
}

async function saveCoreBlock(block) {
  const content = document.getElementById('core-' + block).value;
  await apiFetch(`/api/memory/core/${encodeURIComponent(block)}`, { method: 'PUT', body: JSON.stringify({ content }) });
  showToast(`${block} gespeichert`);
}

async function searchRecall() {
  const q = document.getElementById('recall-query').value.trim();
  const data = await apiFetch(`/api/memory/recall?q=${encodeURIComponent(q)}&limit=30`);
  document.getElementById('recall-results').innerHTML = data.length === 0
    ? '<span class="muted">Keine Ergebnisse</span>'
    : data.map(r => `
      <div class="card" style="padding:.8rem">
        <div class="flex-between">
          <span class="badge ${r.role === 'user' ? 'badge-blue' : 'badge-green'}">${r.role}</span>
          <span class="muted" style="font-size:.75rem">${r.skill || ''} • ${timeAgo(r.timestamp)}</span>
        </div>
        <div style="margin-top:.4rem;font-size:.875rem">${esc(r.message)}</div>
      </div>`).join('');
}

async function loadFacts() {
  const data = await apiFetch('/api/memory/facts?limit=50');
  document.getElementById('facts-list').innerHTML = data.length === 0
    ? '<span class="muted">Keine Facts</span>'
    : `<table><thead><tr><th>Fakt</th><th>Kategorie</th><th>Salience</th><th>Quelle</th><th></th></tr></thead><tbody>` +
      data.map(f => `
        <tr>
          <td>${esc(f.value)}</td>
          <td><span class="badge badge-blue">${esc(f.category || '—')}</span></td>
          <td><div class="salience-bar"><div class="salience-fill" style="width:${(f.salience * 100).toFixed(0)}%"></div></div> <span class="muted" style="font-size:.7rem">${(f.salience || 0).toFixed(2)}</span></td>
          <td class="muted">${esc(f.source || '—')}</td>
          <td><button class="btn btn-danger btn-sm" onclick="deleteFact(${f.id})">x</button></td>
        </tr>`).join('') + '</tbody></table>';
}

async function deleteFact(id) {
  await apiFetch(`/api/memory/facts/${id}`, { method: 'DELETE' });
  loadFacts();
}

async function loadMedia() {
  const data = await apiFetch('/api/media?limit=20');
  document.getElementById('media-list').innerHTML = data.length === 0
    ? '<span class="muted">Keine Medien</span>'
    : `<table><thead><tr><th>ID</th><th>Typ</th><th>Datei</th><th>Beschreibung</th><th>Groesse</th><th>Erstellt</th></tr></thead><tbody>` +
      data.map(m => `
        <tr>
          <td>${m.id}</td>
          <td><span class="badge ${m.type === 'photo' ? 'badge-green' : 'badge-blue'}">${esc(m.type)}</span></td>
          <td class="muted" style="font-size:.8rem">${esc(m.filename || '—')}</td>
          <td>${esc(m.description ? m.description.slice(0, 100) : '—')}</td>
          <td class="muted">${m.size_bytes ? (m.size_bytes / 1024).toFixed(0) + ' KB' : '—'}</td>
          <td class="muted" style="font-size:.8rem">${m.created || '—'}</td>
        </tr>`).join('') + '</tbody></table>';
}

// ── TOKENS ──
async function loadTokens() {
  const today = await apiFetch('/api/tokens');
  document.getElementById('token-today').innerHTML = `
    <div class="status-card"><div class="val">${today.calls || 0}</div><div class="lbl">Calls</div></div>
    <div class="status-card"><div class="val">${((today.input_tokens || 0) / 1000).toFixed(1)}k</div><div class="lbl">Input</div></div>
    <div class="status-card"><div class="val">${((today.output_tokens || 0) / 1000).toFixed(1)}k</div><div class="lbl">Output</div></div>`;

  const hist = await apiFetch('/api/tokens/history?days=7');
  const max = Math.max(...hist.map(h => (h.input_tokens || 0) + (h.output_tokens || 0)), 1);
  document.getElementById('token-chart').innerHTML = hist.map(h => {
    const total = (h.input_tokens || 0) + (h.output_tokens || 0);
    const pct = (total / max * 100).toFixed(0);
    const day = h.day ? h.day.slice(5) : '?';
    return `<div class="bar-col"><div class="bar" style="height:${pct}%" title="${total.toLocaleString()} Tokens"></div><div class="bar-label" style="margin-top:4px">${day}</div></div>`;
  }).join('');
}

// ── LOGS ──
async function loadLogs() {
  const d = await apiFetch('/api/logs?limit=200');
  allLogLines = d.lines || [];
  filterLogs();
}

function setLogFilter(f, btn) {
  logFilter = f;
  document.querySelectorAll('.log-filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  filterLogs();
}

function filterLogs() {
  const search = (document.getElementById('log-search')?.value || '').toLowerCase();
  let lines = allLogLines;
  if (logFilter === 'warn') lines = lines.filter(l => l.level === 'warn');
  if (logFilter === 'error') lines = lines.filter(l => l.level === 'error');
  if (search) lines = lines.filter(l => JSON.stringify(l).toLowerCase().includes(search));
  renderLogs(lines);
  document.getElementById('log-count').textContent = `${lines.length} / ${allLogLines.length}`;
}

function renderLogs(lines) {
  document.getElementById('log-container').innerHTML = [...lines].reverse().map(l => {
    const cls = l.level === 'error' ? 'error' : l.level === 'warn' ? 'warn' : 'info';
    const time = l.t ? l.t.slice(11, 19) : '';
    const data = l.data ? ' ' + JSON.stringify(l.data).slice(0, 120) : '';
    return `<div class="log-line ${cls}">${time} [${l.component || '?'}] ${esc(l.msg || '')}${data}</div>`;
  }).join('');
}

function toggleLive() { liveActive ? stopLive() : startLive(); }
function startLive() {
  liveActive = true;
  document.getElementById('live-badge').style.display = 'inline-flex';
  document.getElementById('live-btn').textContent = 'Stop';
  // Polling statt SSE: nutzt Bearer-Header-Auth, kein Token in der URL.
  loadLogs().catch(() => {});
  liveSource = setInterval(() => loadLogs().catch(() => {}), 3000);
}
function stopLive() {
  liveActive = false;
  if (liveSource) { clearInterval(liveSource); liveSource = null; }
  document.getElementById('live-badge').style.display = 'none';
  document.getElementById('live-btn').textContent = 'Live';
}

// ── Helpers ──
function timeAgo(ts) {
  // DB stores UTC without Z suffix — append Z so browser converts to local time
  const date = new Date(ts.endsWith('Z') ? ts : ts + 'Z');
  if (isNaN(date.getTime())) return '—';
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  return `${dd}.${mm}. ${hh}:${mi}`;
}
function esc(s) { return s == null ? '' : String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function escA(s) { return String(s).replace(/'/g,"\\'").replace(/"/g,'&quot;'); }
// ── SECURITY ──
let allActions = [];

async function loadSecurity() {
  const [tools, skills, actions, incidents] = await Promise.all([
    apiFetch('/api/tools'),
    apiFetch('/api/skills'),
    apiFetch('/api/actions?limit=100'),
    apiFetch('/api/incidents?limit=20'),
  ]);

  // Tier overview
  const tierMap = tools.tierMap || {};
  const tiers = { 0: [], 1: [], 2: [], 3: [], 4: [] };
  for (const [tool, tier] of Object.entries(tierMap)) {
    if (tiers[tier]) tiers[tier].push(tool);
  }
  const tierLabels = { 0: 'Read-Only', 1: 'Low Risk', 2: 'Medium (Nachtsperre)', 3: 'Approval noetig', 4: 'Gesperrt' };
  const tierColors = { 0: 'badge-green', 1: 'badge-blue', 2: 'badge-warn', 3: 'badge-red', 4: 'badge-red' };
  document.getElementById('sec-tier-overview').innerHTML = Object.entries(tiers).map(([t, list]) => `
    <div style="margin-bottom:1rem;padding-bottom:.75rem;border-bottom:1px solid var(--border)">
      <div style="display:flex;align-items:center;gap:.5rem;margin-bottom:.5rem">
        <span class="badge ${tierColors[t]}">T${t}</span>
        <span style="font-size:.85rem;font-weight:600">${tierLabels[t]}</span>
      </div>
      <div style="font-size:.72rem;color:var(--text-muted);margin-bottom:.4rem">${list.length} Tools:</div>
      <div style="display:flex;flex-wrap:wrap;gap:.3rem">${list.map(t => `<code style="background:var(--bg);padding:.15rem .45rem;border-radius:3px;font-size:.68rem;color:var(--text-muted);white-space:nowrap">${shortToolName(t)}</code>`).join('') || '<span class="muted">—</span>'}</div>
    </div>`).join('');

  // Tool masking per skill
  const toolMap = tools.toolMap || {};
  document.getElementById('sec-tool-masking').innerHTML = Object.entries(toolMap).map(([skill, tls]) => {
    const sk = skills.find(s => s.name === skill);
    const maxT = sk?.maxTier ?? '?';
    return `
      <div style="margin-bottom:.75rem;padding-bottom:.75rem;border-bottom:1px solid var(--border)">
        <div class="flex" style="align-items:center;gap:.5rem;margin-bottom:.3rem">
          <strong>${esc(skill)}</strong>
          ${tierBadge(maxT)}
        </div>
        <div class="muted" style="font-size:.75rem;line-height:1.6">${tls.map(t => `<code style="background:var(--bg);padding:.1rem .3rem;border-radius:3px;font-size:.7rem">${esc(t)}</code>`).join(' ')}</div>
      </div>`;
  }).join('') || '<span class="muted">Keine Tool-Masking Daten</span>';

  // Action log
  allActions = actions;
  renderActions(actions);

  // Incidents
  document.getElementById('sec-incidents-tbody').innerHTML = incidents.map(i => `
    <tr>
      <td class="mono muted">${timeAgo(i.timestamp || i.created)}</td>
      <td><span class="badge badge-red">${esc(i.type)}</span></td>
      <td class="muted" style="max-width:400px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc((i.detail || '').slice(0, 150))}</td>
    </tr>`).join('') || '<tr><td colspan="3" class="muted">Keine Incidents</td></tr>';
}

function renderActions(actions) {
  document.getElementById('sec-actions-tbody').innerHTML = actions.slice(0, 50).map(a => `
    <tr>
      <td class="mono muted">${timeAgo(a.created || a.timestamp)}</td>
      <td style="font-size:.8rem">${shortToolName(a.tool)}</td>
      <td>${tierBadge(a.tier)}</td>
      <td>${decisionBadge(a.decision)}</td>
      <td class="muted">${esc(a.skill || '')}</td>
    </tr>`).join('') || '<tr><td colspan="5" class="muted">Keine Aktionen</td></tr>';
}

function filterActions(filter, btn) {
  if (btn) {
    btn.parentElement.querySelectorAll('.btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  }
  const filtered = filter === 'all' ? allActions : allActions.filter(a => a.decision && a.decision.includes(filter));
  renderActions(filtered);
}

function decisionBadge(d) {
  if (!d) return '';
  if (d === 'allowed' || d === 'check') return `<span class="badge badge-green">${d}</span>`;
  if (d.includes('approved')) return `<span class="badge badge-blue">${d}</span>`;
  if (d.includes('denied')) return `<span class="badge badge-red">${d}</span>`;
  if (d === 'pending') return `<span class="badge badge-warn">${d}</span>`;
  return `<span class="badge">${d}</span>`;
}

function shortToolName(name) {
  if (!name) return '—';
  return name.replace(/mcp__homeassistant__/g, 'ha:').replace(/mcp__spotify__/g, 'sp:').replace(/mcp__jarvis-memory__/g, 'mem:');
}

async function restartBot() {
  if (!confirm('Jarvis wirklich neu starten?')) return;
  await apiFetch('/api/restart', { method: 'POST' });
  showToast('Jarvis wird neu gestartet...');
  setTimeout(() => location.reload(), 5000);
}

function showToast(msg) {
  const t = document.createElement('div');
  t.style.cssText = 'position:fixed;bottom:1.5rem;right:1.5rem;background:var(--success);color:#fff;padding:.7rem 1.2rem;border-radius:8px;font-size:.9rem;font-weight:500;z-index:9999;box-shadow:0 4px 12px rgba(0,0,0,.3);animation:fadeIn .2s ease';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3000);
}
