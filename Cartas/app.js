/* ── Usuarios ── */
const USERS = {
  cristhian: {
    name: 'Cristhian', pass: 'cristhian123',
    initial: 'C', other: 'karol',
    avBg: '#1e1040', avColor: '#ce93d8', avBorder: 'rgba(156,39,176,.35)'
  },
  karol: {
    name: 'Karol', pass: 'karol123',
    initial: 'K', other: 'cristhian',
    avBg: '#1e0a22', avColor: '#f48fb1', avBorder: 'rgba(194,24,91,.35)'
  }
};

/* ── Estado ── */
let currentUser  = null;
let selectedUser = null;
let currentTab   = 'in';
let pendingFiles = [];
let replyToUser  = null;

/* ── SQL para copiar ── */
const SQL = `-- Pega esto en Supabase > SQL Editor y presiona RUN
create table if not exists letters (
  id           uuid        default gen_random_uuid() primary key,
  from_user    text        not null,
  to_user      text        not null,
  subject      text        not null,
  body         text        not null,
  attachments  jsonb       default '[]'::jsonb,
  is_read      boolean     default false,
  created_at   timestamptz default now()
);

-- Habilitar RLS
alter table letters enable row level security;

-- Política permisiva (ambos usuarios pueden leer/escribir)
create policy "allow_all" on letters
  for all using (true) with check (true);
`;

/* ────────────────────────────────────────────
   SUPABASE HELPERS
──────────────────────────────────────────── */
function getSB() {
  return {
    url: localStorage.getItem('sb_url') || 'https://fkkyfpqvhasaomxbmhhv.supabase.co',
    key: localStorage.getItem('sb_key') || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZra3lmcHF2aGFzYW9teGJtaGh2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE0NzQ3MTEsImV4cCI6MjA5NzA1MDcxMX0.Vsq4ZALidZ2RGZJfMYifZ3VprcKDtN7BWbwfHifxKt8'
  };
}
function sbHeaders(extra = {}) {
  const { key } = getSB();
  return {
    'Content-Type': 'application/json',
    'apikey': key,
    'Authorization': 'Bearer ' + key,
    ...extra
  };
}
async function sbFetch(path, opts = {}) {
  const { url } = getSB();
  if (!url) throw new Error('Supabase no configurado');
  const r = await fetch(url + path, { headers: sbHeaders(), ...opts });
  if (!r.ok) {
    const msg = await r.text().catch(() => r.statusText);
    throw new Error(msg);
  }
  if (r.status === 204) return null;
  const ct = r.headers.get('content-type') || '';
  return ct.includes('json') ? r.json() : null;
}
async function uploadFile(file) {
  const { url, key } = getSB();
  const ext  = file.name.split('.').pop();
  const path = `${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
  const r = await fetch(`${url}/storage/v1/object/attachments/${path}`, {
    method: 'POST',
    headers: {
      'apikey': key,
      'Authorization': 'Bearer ' + key,
      'Content-Type': file.type
    },
    body: file
  });
  if (!r.ok) throw new Error('Error al subir archivo: ' + file.name);
  return {
    name: file.name,
    type: file.type,
    url:  `${url}/storage/v1/object/public/attachments/${path}`
  };
}

/* ────────────────────────────────────────────
   MODAL CONFIG
──────────────────────────────────────────── */
function openModal() {
  const { url, key } = getSB();
  document.getElementById('cfg-url').value = url;
  document.getElementById('cfg-key').value = key;
  document.getElementById('modal-overlay').classList.add('open');
}
function closeModal() {
  document.getElementById('modal-overlay').classList.remove('open');
}
function saveConfig() {
  const url = document.getElementById('cfg-url').value.trim();
  const key = document.getElementById('cfg-key').value.trim();
  if (!url || !key) { toast('Ingresa la URL y la clave ⚠️', 'err'); return; }
  localStorage.setItem('sb_url', url);
  localStorage.setItem('sb_key', key);
  closeModal();
  toast('✓ Supabase configurado correctamente', 'ok');
}
function copySQL() {
  navigator.clipboard.writeText(SQL)
    .then(() => toast('SQL copiado — pégalo en Supabase SQL Editor 📋', 'ok'))
    .catch(() => {
      const ta = document.createElement('textarea');
      ta.value = SQL;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      toast('SQL copiado 📋', 'ok');
    });
}

/* ────────────────────────────────────────────
   LOGIN
──────────────────────────────────────────── */
function selectUser(u) {
  selectedUser = u;
  document.getElementById('card-c').classList.toggle('sel', u === 'cristhian');
  document.getElementById('card-k').classList.toggle('sel', u === 'karol');
}
function doLogin() {
  if (!selectedUser) { toast('Primero selecciona quién eres 💁', 'err'); return; }
  const pass = document.getElementById('inp-pass').value;
  if (pass !== USERS[selectedUser].pass) { toast('Contraseña incorrecta 🔒', 'err'); return; }
  const { url } = getSB();
  if (!url) { toast('Configura Supabase primero ⚙', 'err'); openModal(); return; }
  currentUser = selectedUser;
  initApp();
}
function doLogout() {
  currentUser = selectedUser = null;
  document.getElementById('inp-pass').value = '';
  document.getElementById('card-c').classList.remove('sel');
  document.getElementById('card-k').classList.remove('sel');
  showScreen('screen-login');
}

/* ────────────────────────────────────────────
   NAVEGACIÓN
──────────────────────────────────────────── */
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  window.scrollTo(0, 0);
}
function goInbox()   { showScreen('screen-inbox'); loadLetters(); }
function goCompose() { initCompose(); showScreen('screen-compose'); }

function initApp() {
  const u = USERS[currentUser];
  setAvatar('hdr-av', u);
  document.getElementById('hdr-name').textContent = u.name;
  showScreen('screen-inbox');
  loadLetters();
}

/* ────────────────────────────────────────────
   AVATAR HELPER
──────────────────────────────────────────── */
function setAvatar(id, u) {
  const el = document.getElementById(id);
  el.textContent = u.initial;
  el.style.background  = u.avBg;
  el.style.color       = u.avColor;
  el.style.border      = `1px solid ${u.avBorder}`;
}

/* ────────────────────────────────────────────
   TABS
──────────────────────────────────────────── */
function setTab(tab) {
  currentTab = tab;
  document.getElementById('tab-in').classList.toggle('active',  tab === 'in');
  document.getElementById('tab-out').classList.toggle('active', tab === 'out');
  document.getElementById('inbox-title').textContent =
    tab === 'in' ? 'Cartas recibidas' : 'Cartas enviadas';
  loadLetters();
}

/* ────────────────────────────────────────────
   CARGAR CARTAS
──────────────────────────────────────────── */
async function loadLetters() {
  const list = document.getElementById('letters-list');
  list.innerHTML = '<div class="loading-msg">Cargando cartas... 💌</div>';

  try {
    const me    = currentUser;
    const other = USERS[me].other;
    const q = currentTab === 'in'
      ? `from_user=eq.${other}&to_user=eq.${me}`
      : `from_user=eq.${me}&to_user=eq.${other}`;

    const data = await sbFetch(`/rest/v1/letters?${q}&order=created_at.desc&select=*`);

    if (!data || data.length === 0) {
      list.innerHTML = `<div class="empty-state">
        <div class="empty-icon">💌</div>
        <div class="empty-text">${currentTab === 'in' ? 'Todavía no has recibido cartas...' : 'Todavía no has enviado cartas...'}</div>
      </div>`;
      updateBadge(0);
      return;
    }

    const unread = currentTab === 'in' ? data.filter(l => !l.is_read).length : 0;
    updateBadge(unread);

    list.innerHTML = data.map(l => {
      const atts    = l.attachments || [];
      const imgs    = atts.filter(a => a.type && a.type.startsWith('image/')).length;
      const vids    = atts.filter(a => a.type && a.type.startsWith('video/')).length;
      const isUnread= !l.is_read && currentTab === 'in';
      const quien   = currentTab === 'in' ? USERS[l.from_user].name : `Para: ${USERS[l.to_user].name}`;
      const ds      = fmtDateShort(l.created_at);
      const preview = (l.body || '').slice(0, 130);

      return `<div class="letter-item${isUnread ? ' unread' : ''}" onclick="openLetter('${l.id}')">
        ${isUnread ? '<div class="unread-badge"></div>' : ''}
        <div class="li-meta">
          <span class="li-from">${quien}</span>
          <span class="li-date">${ds}</span>
        </div>
        <div class="li-subject">${esc(l.subject)}</div>
        <div class="li-preview">${esc(preview)}${l.body.length > 130 ? '…' : ''}</div>
        ${atts.length ? `<div class="li-tags">
          ${imgs ? `<span class="tag img-tag">📷 ${imgs} foto${imgs > 1 ? 's' : ''}</span>` : ''}
          ${vids ? `<span class="tag vid-tag">🎬 ${vids} video${vids > 1 ? 's' : ''}</span>` : ''}
        </div>` : ''}
      </div>`;
    }).join('');

  } catch (e) {
    list.innerHTML = `<div class="empty-state">
      <div class="empty-icon">⚠️</div>
      <div class="empty-text">Error: ${esc(e.message)}</div>
    </div>`;
  }
}

function updateBadge(n) {
  const b = document.getElementById('badge-unread');
  b.textContent = n;
  b.style.display = n > 0 ? 'inline-block' : 'none';
}

/* ────────────────────────────────────────────
   VER CARTA
──────────────────────────────────────────── */
async function openLetter(id) {
  try {
    const data = await sbFetch(`/rest/v1/letters?id=eq.${id}&select=*`);
    if (!data || !data[0]) { toast('No se encontró la carta', 'err'); return; }
    const l = data[0];
    const fromU = USERS[l.from_user];

    setAvatar('lp-av', fromU);
    document.getElementById('lp-name').textContent    = fromU.name;
    document.getElementById('lp-date').textContent    = fmtDateLong(l.created_at);
    document.getElementById('lp-subject').textContent = l.subject;
    document.getElementById('lp-body').textContent    = l.body;

    replyToUser = l.from_user;

    const atts = l.attachments || [];
    const attDiv  = document.getElementById('lp-attachments');
    const attGrid = document.getElementById('lp-attach-grid');
    if (atts.length) {
      attDiv.style.display = 'block';
      attGrid.innerHTML = atts.map(a => {
        if (a.type && a.type.startsWith('image/')) {
          return `<div class="attach-card" onclick="window.open('${a.url}','_blank')">
            <img src="${a.url}" alt="${esc(a.name)}" loading="lazy">
            <div class="attach-name">${esc(a.name)}</div>
          </div>`;
        } else if (a.type && a.type.startsWith('video/')) {
          return `<div class="attach-card">
            <video src="${a.url}" controls></video>
            <div class="attach-name">${esc(a.name)}</div>
          </div>`;
        }
        return `<div class="attach-card" onclick="window.open('${a.url}','_blank')" style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100px;">
          <div style="font-size:2rem;">📎</div>
          <div class="attach-name">${esc(a.name)}</div>
        </div>`;
      }).join('');
    } else {
      attDiv.style.display = 'none';
    }

    showScreen('screen-letter');

    if (!l.is_read && l.to_user === currentUser) {
      sbFetch(`/rest/v1/letters?id=eq.${id}`, {
        method: 'PATCH',
        headers: sbHeaders({ 'Prefer': 'return=minimal' }),
        body: JSON.stringify({ is_read: true })
      }).catch(() => {});
    }
  } catch (e) {
    toast('Error al abrir carta: ' + e.message, 'err');
  }
}

function doReply() {
  initCompose(replyToUser);
  showScreen('screen-compose');
}

/* ────────────────────────────────────────────
   COMPOSE
──────────────────────────────────────────── */
function initCompose(toUser = null) {
  const to = toUser || USERS[currentUser].other;
  document.getElementById('cmp-to').value      = USERS[to].name;
  document.getElementById('cmp-subject').value = '';
  document.getElementById('cmp-body').value    = '';
  document.getElementById('thumbs-row').innerHTML = '';
  document.getElementById('file-input').value  = '';
  pendingFiles = [];
}

function handleFiles(files) {
  Array.from(files).forEach(f => {
    if (f.size > 52428800) { toast(`Archivo demasiado grande (máx 50 MB): ${f.name}`, 'err'); return; }
    if (pendingFiles.find(p => p.name === f.name && p.size === f.size)) return;
    pendingFiles.push(f);
    const reader = new FileReader();
    reader.onload = e => addThumb(f, e.target.result);
    reader.readAsDataURL(f);
  });
}

function addThumb(file, src) {
  const row = document.getElementById('thumbs-row');
  const div = document.createElement('div');
  div.className = 'thumb';
  div.dataset.fname = file.name;
  if (file.type.startsWith('image/')) {
    div.innerHTML = `<img src="${src}" alt="${esc(file.name)}">`;
  } else {
    div.innerHTML = `<video src="${src}"></video>`;
  }
  const rm = document.createElement('button');
  rm.className = 'thumb-rm';
  rm.textContent = '×';
  rm.title = 'Quitar';
  rm.onclick = () => {
    pendingFiles = pendingFiles.filter(p => !(p.name === file.name && p.size === file.size));
    div.remove();
  };
  div.appendChild(rm);
  row.appendChild(div);
}

// Drag & drop
document.addEventListener('DOMContentLoaded', () => {
  const dz = document.getElementById('drop-zone');
  dz.addEventListener('dragover',  e => { e.preventDefault(); dz.classList.add('drag-over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('drag-over'));
  dz.addEventListener('drop', e => {
    e.preventDefault();
    dz.classList.remove('drag-over');
    handleFiles(e.dataTransfer.files);
  });

  // Pre-cargar config si existe
  const { url, key } = getSB();
  if (url) document.getElementById('cfg-url').value = url;
  if (key) document.getElementById('cfg-key').value = key;
});

async function sendLetter() {
  const subject = document.getElementById('cmp-subject').value.trim();
  const body    = document.getElementById('cmp-body').value.trim();
  if (!subject) { toast('Escribe el asunto de la carta ✏️', 'err'); return; }
  if (!body)    { toast('La carta no puede ir vacía 💌', 'err');    return; }

  const btn = document.getElementById('btn-send');
  btn.disabled = true;
  btn.textContent = 'Enviando... ⏳';

  try {
    const attachments = [];
    for (const f of pendingFiles) {
      toast(`Subiendo ${f.name}...`, 'ok');
      const att = await uploadFile(f);
      attachments.push(att);
    }

    const payload = {
      from_user: currentUser,
      to_user:   USERS[currentUser].other,
      subject, body, attachments,
      is_read: false
    };
    await sbFetch('/rest/v1/letters', {
      method: 'POST',
      headers: sbHeaders({ 'Prefer': 'return=minimal' }),
      body: JSON.stringify(payload)
    });

    toast('💌 ¡Carta enviada con amor!', 'ok');
    setTimeout(() => {
      btn.disabled = false;
      btn.textContent = 'Enviar carta 💌';
      currentTab = 'out';
      goInbox();
      setTab('out');
    }, 1400);
  } catch (e) {
    toast('Error al enviar: ' + e.message, 'err');
    btn.disabled = false;
    btn.textContent = 'Enviar carta 💌';
  }
}

/* ────────────────────────────────────────────
   UTILIDADES
──────────────────────────────────────────── */
function toast(msg, type = 'ok') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast ${type} show`;
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3600);
}

function esc(s) {
  return String(s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function fmtDateShort(iso) {
  return new Date(iso).toLocaleDateString('es-PE', {
    day: 'numeric', month: 'short', year: 'numeric'
  });
}
function fmtDateLong(iso) {
  return new Date(iso).toLocaleDateString('es-PE', {
    weekday: 'long', day: 'numeric', month: 'long',
    year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

/* ────────────────────────────────────────────
   PÉTALOS
──────────────────────────────────────────── */
(function createPetals() {
  const c = document.getElementById('petals');
  const colors = ['#c2185b','#e91e63','#f06292','#ad1457','#880e4f'];
  for (let i = 0; i < 22; i++) {
    const p = document.createElement('div');
    p.className = 'petal';
    const size = 6 + Math.random() * 9;
    p.style.cssText = `
      left:${Math.random()*100}%;
      width:${size}px;
      height:${size * 1.4}px;
      background:${colors[Math.floor(Math.random()*colors.length)]}55;
      animation-duration:${9 + Math.random()*13}s;
      animation-delay:${Math.random()*12}s;
    `;
    c.appendChild(p);
  }
})();
