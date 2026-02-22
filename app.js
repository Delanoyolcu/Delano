const STORAGE_KEY = 'turizm_yolcular';
const USERS_KEY = 'turizm_users';
const SESSION_KEY = 'turizm_session';
const LOG_KEY = 'turizm_log';
const IDLE_TIMEOUT_MS = 10 * 60 * 1000; // 10 dakika

// ─── SUNUCU SENKRON (canlıda tüm PC'ler aynı veriyi görür) ───
async function fetchFromServer() {
  try {
    const r = await fetch('/api/data');
    if (!r.ok) return null;
    return await r.json();
  } catch (_) { return null; }
}

function syncToServer() {
  const payload = {
    passengers,
    users: loadUsers(),
    log: JSON.parse(localStorage.getItem(LOG_KEY) || '[]'),
  };
  fetch('/api/data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    .then(r => { if (!r.ok) console.warn('Sunucu senkron hatası'); })
    .catch(() => {});
}

const IDLE_CHECK_INTERVAL_MS = 30 * 1000; // 30 saniyede bir kontrol
let passengers = [];
let editingId = null;
let currentDetailId = null;
let currentUser = null;
let sortCol = null;
let sortDir = 1;
let viewMode = 'table'; // 'table' | 'card'
let selectedIds = new Set();
let lastActivityAt = 0;
let idleCheckTimer = null;

// ─── AUTH ─────────────────────────────────────────────────────
function hashPass(s) {
  if (typeof s !== 'string') return '';
  return btoa(unescape(encodeURIComponent(s)));
}

function loadUsers() {
  let users = JSON.parse(localStorage.getItem(USERS_KEY) || 'null');
  const newHash = hashPass('Delano@2026!Dmc#');
  const oldHash = hashPass('Delano2024');
  if (!users) {
    users = [{ username: 'admin', password: newHash, role: 'admin', displayName: 'Admin' }];
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  } else {
    // migrate old default password
    let changed = false;
    users = users.map(u => {
      if (u.username === 'admin' && u.password === oldHash) { changed = true; return { ...u, password: newHash }; }
      return u;
    });
    if (changed) localStorage.setItem(USERS_KEY, JSON.stringify(users));
  }
  return users;
}

function saveUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
  syncToServer();
}

function doLogin() {
  const u = document.getElementById('loginUser').value.trim();
  const p = document.getElementById('loginPass').value.trim();
  const errEl = document.getElementById('loginError');
  if (!u || !p) { errEl.textContent = 'Kullanıcı adı ve şifre gerekli'; return; }
  const users = loadUsers();
  const uLower = u.toLowerCase();
  const hashedPass = hashPass(p);
  const found = users.find(x => {
    const matchUsername = x.username.toLowerCase() === uLower;
    const matchPassword = x.password === hashedPass;
    return matchUsername && matchPassword;
  });
  if (!found) { 
    // Debug: kullanıcıları kontrol et
    const userFound = users.find(x => x.username.toLowerCase() === uLower);
    if (userFound) {
      errEl.textContent = 'Şifre hatalı'; 
    } else {
      errEl.textContent = 'Kullanıcı adı bulunamadı'; 
    }
    return; 
  }
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ username: found.username, role: found.role, displayName: found.displayName }));
  currentUser = found;
  document.getElementById('loginOverlay').style.display = 'none';
  document.getElementById('loginPass').value = '';
  errEl.textContent = '';
  resetIdleTimer();
  applyRoleUI();
}

function logout() {
  sessionStorage.removeItem(SESSION_KEY);
  currentUser = null;
  stopIdleCheck();
  document.getElementById('loginOverlay').style.display = 'flex';
  document.getElementById('loginUser').value = '';
  document.getElementById('loginPass').value = '';
  document.getElementById('currentUserBadge').style.display = 'none';
  document.getElementById('logoutBtn').style.display = 'none';
  document.getElementById('usersBtn').style.display = 'none';
  document.getElementById('logBtn').style.display = 'none';
  const cb = document.getElementById('changePassBtn');
  if (cb) cb.style.display = 'none';
}

function checkSession() {
  const s = sessionStorage.getItem(SESSION_KEY);
  if (!s) return false;
  try {
    const sess = JSON.parse(s);
    const users = loadUsers();
    const found = users.find(x => x.username === sess.username);
    if (!found) return false;
    currentUser = found;
    resetIdleTimer();
    return true;
  } catch { return false; }
}

function applyRoleUI() {
  if (!currentUser) return;
  const isAdmin = currentUser.role === 'admin';
  const badge = document.getElementById('currentUserBadge');
  badge.style.display = 'flex';
  document.getElementById('currentUserName').textContent = currentUser.displayName || currentUser.username;
  document.getElementById('logoutBtn').style.display = 'inline-flex';
  document.getElementById('usersBtn').style.display = isAdmin ? 'inline-flex' : 'none';
  document.getElementById('logBtn').style.display = 'inline-flex';
  const changePassBtn = document.getElementById('changePassBtn');
  if (changePassBtn) changePassBtn.style.display = 'inline-flex';
  const importBtn = document.querySelector('button[onclick*="importFileInput"]');
  if (importBtn) importBtn.style.display = isAdmin ? 'inline-flex' : 'none';
  const exportBtn = document.getElementById('exportBtn');
  if (exportBtn) exportBtn.style.display = 'inline-flex';
  const addBtn = document.querySelector('button[onclick="openAddModal()"]');
  if (addBtn) addBtn.style.display = 'inline-flex';
  const detailEditBtn = document.getElementById('detailEditBtn');
  if (detailEditBtn) detailEditBtn.style.display = isAdmin ? 'inline-flex' : 'none';
  startIdleCheck();
}

// ─── 10 DK İŞLEM YAPILMAZSA OTOMATİK ÇIKIŞ ────────────────────
function resetIdleTimer() {
  lastActivityAt = Date.now();
}

function startIdleCheck() {
  stopIdleCheck();
  resetIdleTimer();
  idleCheckTimer = setInterval(() => {
    if (!currentUser) return;
    if (Date.now() - lastActivityAt >= IDLE_TIMEOUT_MS) {
      stopIdleCheck();
      logout();
      showToast('10 dakika işlem yapılmadığı için oturumunuz sonlandırıldı.', 'info', 5000);
    }
  }, IDLE_CHECK_INTERVAL_MS);
}

function stopIdleCheck() {
  if (idleCheckTimer) {
    clearInterval(idleCheckTimer);
    idleCheckTimer = null;
  }
}

function setupIdleListeners() {
  const events = ['mousedown', 'keydown', 'scroll', 'mousemove', 'touchstart'];
  let throttle = null;
  const onActivity = () => {
    if (!currentUser) return;
    if (throttle) return;
    throttle = setTimeout(() => { throttle = null; }, 1000);
    resetIdleTimer();
  };
  events.forEach(ev => window.addEventListener(ev, onActivity));
}

// ─── USER MANAGEMENT ─────────────────────────────────────────
function openUsersModal() {
  renderUsersList();
  document.getElementById('usersModal').classList.add('active');
}
function closeUsersModal() { document.getElementById('usersModal').classList.remove('active'); }

function renderUsersList() {
  const users = loadUsers();
  const el = document.getElementById('usersList');
  if (!users.length) { el.innerHTML = '<p style="color:var(--gray-400);font-size:13px;">Kullanıcı yok</p>'; return; }
  el.innerHTML = users.map(u => `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;background:var(--gray-50);border-radius:var(--radius);margin-bottom:8px;">
      <div>
        <span style="font-weight:600;font-size:14px;">${esc(u.displayName || u.username)}</span>
        <span style="font-size:12px;color:var(--gray-400);margin-left:6px;">@${esc(u.username)}</span>
        <span class="badge ${u.role==='admin'?'badge-valid':'badge-expiring'}" style="margin-left:8px;">${u.role==='admin'?'Admin':'Kullanıcı'}</span>
      </div>
      ${u.username !== 'admin' ? `<button class="btn-icon danger" onclick="deleteUser('${esc(u.username)}')" title="Sil">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
      </button>` : '<span style="font-size:11px;color:var(--gray-300);">sabit</span>'}
    </div>`).join('');
}

function addUser() {
  const username = document.getElementById('nu_username').value.trim();
  const password = document.getElementById('nu_password').value;
  const role = document.getElementById('nu_role').value;
  const displayName = document.getElementById('nu_displayname').value.trim();
  const errEl = document.getElementById('newUserError');
  if (!username) { errEl.textContent = 'Kullanıcı adı gerekli'; return; }
  if (!password) { errEl.textContent = 'Şifre gerekli'; return; }
  if (password.length < 4) { errEl.textContent = 'Şifre en az 4 karakter olmalıdır'; return; }
  const users = loadUsers();
  // Case-insensitive kontrol (login ile tutarlı olmalı)
  const usernameLower = username.toLowerCase();
  if (users.find(x => x.username.toLowerCase() === usernameLower)) { 
    errEl.textContent = 'Bu kullanıcı adı zaten mevcut'; 
    return; 
  }
  // Kullanıcı adını orijinal halinde sakla (görüntüleme için)
  users.push({ username, password: hashPass(password), role, displayName: displayName || username });
  saveUsers(users);
  errEl.textContent = '';
  ['nu_username','nu_password','nu_displayname'].forEach(id => document.getElementById(id).value = '');
  renderUsersList();
  showToast('Kullanıcı eklendi', 'success');
}

function deleteUser(username) {
  if (username === currentUser.username) { showToast('Kendi hesabınızı silemezsiniz', 'error'); return; }
  let users = loadUsers().filter(u => u.username !== username);
  saveUsers(users);
  renderUsersList();
  showToast('Kullanıcı silindi');
}

['usersModal'].forEach(id => {
  document.getElementById(id)?.addEventListener('click', function(e) {
    if (e.target === this) closeUsersModal();
  });
});


function loadPassengers() {
  try {
    passengers = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    passengers = [];
  }
}

function saveToStorage() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(passengers));
  syncToServer();
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function formatDate(dateStr) {
  if (!dateStr) return '-';
  const [y, m, d] = dateStr.split('-');
  return `${d}.${m}.${y}`;
}

function getPassportStatus(dateStr) {
  if (!dateStr) return null;
  const today = new Date();
  const exp = new Date(dateStr);
  const diffDays = Math.ceil((exp - today) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'expired';
  if (diffDays <= 90) return 'expiring';
  return 'valid';
}

function getStatusBadge(dateStr) {
  if (!dateStr) return '-';
  const status = getPassportStatus(dateStr);
  const labels = { valid: 'Geçerli', expiring: 'Yakında Doluyor', expired: 'Süresi Doldu' };
  return `${formatDate(dateStr)} <span class="badge badge-${status}">${labels[status]}</span>`;
}

function updateFirmaDatalist() {
  const dl = document.getElementById('firma-list');
  if (!dl) return;
  const firms = [...new Set(passengers.map(p => p.firma).filter(Boolean))].sort();
  dl.innerHTML = firms.map(f => `<option value="${esc(f)}">`).join('');
}

function updateFirmaFilter() {
  const sel = document.getElementById('firmaFilter');
  const current = sel.value;
  const firms = [...new Set(passengers.map(p => p.firma).filter(Boolean))].sort();
  sel.innerHTML = '<option value="">Tüm Firmalar</option>' +
    firms.map(f => `<option value="${esc(f)}"${f===current?' selected':''}>${esc(f)}</option>`).join('');
}

function renderTable(list) {
  const tbody = document.getElementById('passengerTable');
  const thead = document.getElementById('passengerThead');
  const isAdmin = currentUser && currentUser.role === 'admin';

  if (thead) thead.innerHTML = `<tr>
    <th style="width:32px;"><input type="checkbox" onchange="toggleSelectAll(this)" /></th>
    <th style="cursor:pointer;" onclick="setSortCol('ad')">Ad ${sortArrow('ad')}</th>
    <th style="cursor:pointer;" onclick="setSortCol('soyad')">Soyad ${sortArrow('soyad')}</th>
    <th>Cinsiyet</th>
    <th style="cursor:pointer;" onclick="setSortCol('firma')">Firma ${sortArrow('firma')}</th>
    <th>TC Kimlik No</th>
    <th>Pasaport No</th>
    <th style="cursor:pointer;" onclick="setSortCol('pasaportGecerlilik')">Pasaport Geçerlilik ${sortArrow('pasaportGecerlilik')}</th>
    <th style="cursor:pointer;" onclick="setSortCol('vizeBitis')">Vize Bitiş ${sortArrow('vizeBitis')}</th>
    <th>Telefon</th>
    <th>Mil Kartı</th>
    <th></th>
  </tr>`;

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="12"><div class="empty-state">
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
      <p>Henüz yolcu kaydı yok</p>
      <span>Yolcu eklemek için "Yolcu Ekle" butonunu kullanın</span>
    </div></td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(p => {
    const kartlar = p.milKartlar || (p.milHavayolu || p.milKartNo ? [{ havayolu: p.milHavayolu || '', kartNo: p.milKartNo || '' }] : []);
    const milInfo = kartlar.length
      ? kartlar.map(k => `${k.havayolu ? `<span style="font-size:11px;color:var(--gray-500)">${esc(k.havayolu)}</span> ` : ''}${k.kartNo ? `<span class="td-mono">${esc(k.kartNo)}</span>` : ''}`).join('<br>')
      : '-';
    const vizeler = p.vizeDetaylar && p.vizeDetaylar.length ? p.vizeDetaylar : (p.vizeBitis ? [{ ulke: p.vizeBilgisi || '', numara: '', bitisTarihi: p.vizeBitis, not: '' }] : []);
    const visaCell = vizeler.length
      ? vizeler.map(v => {
          const vst = getVisaStatus(v.bitisTarihi);
          const label = (v.ulke || 'Vize').slice(0, 12);
          return v.bitisTarihi ? `<span title="${esc(v.ulke || '')} ${v.numara || ''}">${esc(label)} ${getStatusBadgeFor(v.bitisTarihi, vst)}</span>` : `<span>${esc(label)}</span>`;
        }).join('<br>')
      : '-';
    const checked = selectedIds.has(p.id);
    const cinsiyetLabel = { '': '—', 'erkek': 'Erkek', 'kadin': 'Kadın' };
    return `<tr>
      <td><input type="checkbox" class="bulk-check" ${checked?'checked':''} onchange="toggleSelect('${p.id}',this)" /></td>
      <td class="td-name">${esc(p.ad)}</td>
      <td class="td-name">${esc(p.soyad)}</td>
      <td>${cinsiyetLabel[p.cinsiyet] || '—'}</td>
      <td>${p.firma ? `<span style="font-size:12px;background:var(--primary-light);color:var(--primary);padding:2px 8px;border-radius:20px;font-weight:600;">${esc(p.firma)}</span>` : '-'}</td>
      <td class="td-mono">${p.tcKimlik ? esc(p.tcKimlik) : '-'}</td>
      <td class="td-mono">${p.pasaportNo ? esc(p.pasaportNo) : '-'}</td>
      <td>${getStatusBadge(p.pasaportGecerlilik)}</td>
      <td>${visaCell}</td>
      <td>${p.telefon ? esc(p.telefon) : '-'}</td>
      <td>${milInfo}</td>
      <td><div class="actions-cell">
        <button class="btn-icon" title="Detay" onclick="openDetail('${p.id}')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
        </button>
        ${isAdmin ? `
        <button class="btn-icon" title="Düzenle" onclick="openEditModal('${p.id}')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        </button>
        <button class="btn-icon danger" title="Sil" onclick="confirmDelete('${p.id}')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
        </button>` : ''}
      </div></td>
    </tr>`;
  }).join('');
}

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function updateHeaderCount() {
  document.getElementById('headerCount').textContent = `${passengers.length} yolcu`;
}

function refresh(query = '') {
  const q = query.trim().toLowerCase();
  const firma = document.getElementById('firmaFilter').value;
  const passFilter = document.getElementById('passFilter')?.value || '';
  let list = passengers;
  if (firma) list = list.filter(p => p.firma === firma);
  if (q) list = list.filter(p =>
    `${p.ad} ${p.soyad}`.toLowerCase().includes(q) ||
    (p.tcKimlik || '').includes(q) ||
    (p.pasaportNo || '').toLowerCase().includes(q) ||
    (p.eposta || '').toLowerCase().includes(q) ||
    (p.telefon || '').includes(q)
  );
  if (passFilter) list = list.filter(p => getPassportStatus(p.pasaportGecerlilik) === passFilter);
  list = sortList(list);

  if (viewMode === 'card') {
    document.getElementById('tableCard').style.display = 'none';
    document.getElementById('cardContainer').style.display = 'block';
    renderCards(list);
  } else {
    document.getElementById('tableCard').style.display = 'block';
    document.getElementById('cardContainer').style.display = 'none';
    renderTable(list);
  }

  document.getElementById('tableTitle').textContent = `Tüm Yolcular (${list.length})`;
  updateHeaderCount();
  updateFirmaFilter();
  renderDashboard();
  selectedIds.clear();
  updateBulkBar();
}

// SEARCH
document.getElementById('searchInput').addEventListener('input', e => {
  refresh(e.target.value);
});

document.getElementById('firmaFilter').addEventListener('change', () => {
  refresh(document.getElementById('searchInput').value);
});

// FORM MODAL
function openAddModal() {
  editingId = null;
  document.getElementById('formModalTitle').textContent = 'Yeni Yolcu Ekle';
  clearForm();
  document.getElementById('formModal').classList.add('active');
}

function openEditModal(id) {
  const p = passengers.find(x => x.id === id);
  if (!p) return;
  editingId = id;
  document.getElementById('formModalTitle').textContent = 'Yolcu Düzenle';
  fillForm(p);
  document.getElementById('detailModal').classList.remove('active');
  document.getElementById('formModal').classList.add('active');
}

function closeFormModal() {
  document.getElementById('formModal').classList.remove('active');
  clearErrors();
}

function clearForm() {
  ['f_ad','f_soyad','f_cinsiyet','f_dogumTarihi','f_tcKimlik','f_firma','f_telefon','f_eposta']
    .forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  const pc = document.getElementById('pasaportlarContainer');
  if (pc) { pc.innerHTML = ''; addPasaportRow(); }
  const vc = document.getElementById('vizeDetaylarContainer');
  if (vc) { vc.innerHTML = ''; addVizeRow(); }
  const mc = document.getElementById('milKartlarContainer');
  if (mc) { mc.innerHTML = ''; addMilKartRow(); }
  currentPhotoData = null;
  removePhoto();
  clearErrors();
  updateFirmaDatalist();
}

function fillForm(p) {
  document.getElementById('f_ad').value = p.ad || '';
  document.getElementById('f_soyad').value = p.soyad || '';
  const fc = document.getElementById('f_cinsiyet');
  if (fc) fc.value = p.cinsiyet || '';
  document.getElementById('f_dogumTarihi').value = p.dogumTarihi || '';
  document.getElementById('f_tcKimlik').value = p.tcKimlik || '';
  document.getElementById('f_firma').value = p.firma || '';
  document.getElementById('f_telefon').value = p.telefon || '';
  document.getElementById('f_eposta').value = p.eposta || '';
  const pasaportlar = p.pasaportlar && p.pasaportlar.length ? p.pasaportlar : (p.pasaportNo || p.pasaportGecerlilik ? [{ no: p.pasaportNo || '', gecerlilikTarihi: p.pasaportGecerlilik || '' }] : []);
  const pc = document.getElementById('pasaportlarContainer');
  if (pc) {
    pc.innerHTML = '';
    if (pasaportlar.length) pasaportlar.forEach(pa => addPasaportRow(pa.no, pa.gecerlilikTarihi));
    else addPasaportRow();
  }
  const vizeDetaylar = p.vizeDetaylar && p.vizeDetaylar.length ? p.vizeDetaylar : (p.vizeBitis || p.vizeBilgisi ? [{ ulke: (p.vizeBilgisi || 'Vize').slice(0, 80), numara: '', bitisTarihi: p.vizeBitis || '', not: '' }] : []);
  const vc = document.getElementById('vizeDetaylarContainer');
  if (vc) {
    vc.innerHTML = '';
    if (vizeDetaylar.length) vizeDetaylar.forEach(v => addVizeRow(v.ulke, v.numara, v.bitisTarihi, v.not || ''));
    else addVizeRow();
  }
  const mc = document.getElementById('milKartlarContainer');
  if (mc) {
    mc.innerHTML = '';
    const kartlar = p.milKartlar || (p.milHavayolu || p.milKartNo ? [{ havayolu: p.milHavayolu || '', kartNo: p.milKartNo || '' }] : []);
    if (kartlar.length) kartlar.forEach(k => addMilKartRow(k.havayolu, k.kartNo));
    else addMilKartRow();
  }
  currentPhotoData = null;
  const prev = document.getElementById('f_photoPreview');
  if (p.photo && p.photo.startsWith('data:image')) {
    prev.src = p.photo; prev.style.display = 'block';
    document.getElementById('f_photoRemoveBtn').style.display = 'inline-flex';
  } else { prev.style.display = 'none'; document.getElementById('f_photoRemoveBtn').style.display = 'none'; }
  clearErrors();
  updateFirmaDatalist();
}

function clearErrors() {
  ['ad','soyad','dogumTarihi','tcKimlik','eposta'].forEach(f => {
    document.getElementById(`e_${f}`).textContent = '';
    const input = document.getElementById(`f_${f}`);
    if (input) input.classList.remove('error');
  });
}

function validateForm() {
  let valid = true;
  clearErrors();

  const ad = document.getElementById('f_ad').value.trim();
  if (!ad) { setError('ad', 'Ad zorunludur'); valid = false; }

  const soyad = document.getElementById('f_soyad').value.trim();
  if (!soyad) { setError('soyad', 'Soyad zorunludur'); valid = false; }

  const dogum = document.getElementById('f_dogumTarihi').value;
  if (!dogum) { setError('dogumTarihi', 'Doğum tarihi zorunludur'); valid = false; }

  const tc = document.getElementById('f_tcKimlik').value.trim();
  if (tc && !/^\d{11}$/.test(tc)) { setError('tcKimlik', 'TC kimlik no 11 haneli rakam olmalıdır'); valid = false; }

  const email = document.getElementById('f_eposta').value.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError('eposta', 'Geçerli bir e-posta adresi girin'); valid = false; }

  return valid;
}

function setError(field, msg) {
  document.getElementById(`e_${field}`).textContent = msg;
  const input = document.getElementById(`f_${field}`);
  if (input) input.classList.add('error');
}

function savePassenger() {
  if (!validateForm()) return;

  const pasaportlar = getPasaportlar();
  const vizeDetaylar = getVizeDetaylar();
  const firstPasaport = pasaportlar[0];
  const p = {
    id: editingId || generateId(),
    firma: document.getElementById('f_firma').value.trim(),
    ad: document.getElementById('f_ad').value.trim(),
    soyad: document.getElementById('f_soyad').value.trim(),
    cinsiyet: (document.getElementById('f_cinsiyet') || {}).value || '',
    dogumTarihi: document.getElementById('f_dogumTarihi').value,
    tcKimlik: document.getElementById('f_tcKimlik').value.trim(),
    telefon: document.getElementById('f_telefon').value.trim(),
    eposta: document.getElementById('f_eposta').value.trim(),
    pasaportlar,
    pasaportNo: firstPasaport?.no || '',
    pasaportGecerlilik: firstPasaport?.gecerlilikTarihi || '',
    vizeDetaylar,
    vizeBitis: vizeDetaylar[0]?.bitisTarihi || '',
    vizeBilgisi: vizeDetaylar.length ? vizeDetaylar.map(v => v.ulke || 'Vize').join(', ') : '',
    milKartlar: getMilKartlar(),
    photo: currentPhotoData !== null ? currentPhotoData : (editingId ? (passengers.find(x=>x.id===editingId)||{}).photo||null : null),
    guncellenmeTarihi: new Date().toISOString(),
  };

  if (editingId) {
    const idx = passengers.findIndex(x => x.id === editingId);
    passengers[idx] = p;
    addLog('Güncellendi', `${p.ad} ${p.soyad}`);
    showToast('Yolcu bilgileri güncellendi', 'success');
  } else {
    // duplicate check
    const dup = passengers.find(x =>
      (p.tcKimlik && x.tcKimlik === p.tcKimlik) ||
      (p.pasaportNo && x.pasaportNo === p.pasaportNo));
    if (dup) {
      if (!confirm(`"${dup.ad} ${dup.soyad}" adlı yolcuyla aynı TC/Pasaport No tespit edildi. Yine de eklensin mi?`)) return;
    }
    p.olusturmaTarihi = p.guncellenmeTarihi;
    passengers.unshift(p);
    addLog('Eklendi', `${p.ad} ${p.soyad}`);
    showToast('Yolcu başarıyla eklendi', 'success');
  }

  saveToStorage();
  closeFormModal();
  refresh(document.getElementById('searchInput').value);
}

// DETAIL MODAL
function copyText(text, label) {
  navigator.clipboard.writeText(text).then(() => showToast(`${label} kopyalandı`, 'success'));
}

function openDetail(id) {
  const p = passengers.find(x => x.id === id);
  if (!p) return;
  currentDetailId = id;
  document.getElementById('detailName').textContent = `${p.ad} ${p.soyad}`;
  document.getElementById('detailEditBtn').onclick = () => openEditModal(id);

  const status = getPassportStatus(p.pasaportGecerlilik);
  const statusBadge = p.pasaportGecerlilik
    ? `<span class="badge badge-${status}">${{ valid:'Geçerli', expiring:'Yakında Doluyor', expired:'Süresi Doldu' }[status]}</span>`
    : '';

  const copyBtn = (val, label) => val
    ? `<button onclick="copyText('${val.replace(/'/g,"\\'")}','${label}')" title="Kopyala" style="background:none;border:none;cursor:pointer;color:var(--gray-400);padding:2px 4px;border-radius:4px;" onmouseover="this.style.color='var(--primary)'" onmouseout="this.style.color='var(--gray-400)'">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
      </button>` : '';

  document.getElementById('detailBody').innerHTML = `
    ${p.photo && p.photo.startsWith('data:image') ? `<div style="text-align:center;margin-bottom:16px;"><img src="${p.photo}" style="width:100px;height:100px;object-fit:cover;border-radius:10px;border:1px solid var(--gray-200);"></div>` : ''}
    <div class="detail-section">
      <div class="detail-section-title">Kişisel Bilgiler</div>
      <div class="detail-grid">
        <div class="detail-item"><label>Ad</label><div class="value">${esc(p.ad)}</div></div>
        <div class="detail-item"><label>Soyad</label><div class="value">${esc(p.soyad)}</div></div>
        <div class="detail-item"><label>Cinsiyet</label><div class="value">${(p.cinsiyet === 'erkek' ? 'Erkek' : p.cinsiyet === 'kadin' ? 'Kadın' : '—')}</div></div>
        <div class="detail-item"><label>Doğum Tarihi</label><div class="value">${formatDate(p.dogumTarihi)}</div></div>
        <div class="detail-item"><label>TC Kimlik No</label><div class="value mono" style="display:flex;align-items:center;gap:4px;">${p.tcKimlik || '-'}${copyBtn(p.tcKimlik,'TC No')}</div></div>
        ${p.firma ? `<div class="detail-item"><label>Firma</label><div class="value">${esc(p.firma)}</div></div>` : ''}
      </div>
    </div>
    <div class="detail-section">
      <div class="detail-section-title">İletişim Bilgileri</div>
      <div class="detail-grid">
        <div class="detail-item"><label>Telefon</label><div class="value" style="display:flex;align-items:center;gap:4px;">${p.telefon || '-'}${copyBtn(p.telefon,'Telefon')}</div></div>
        <div class="detail-item"><label>E-posta</label><div class="value" style="display:flex;align-items:center;gap:4px;">${p.eposta || '-'}${copyBtn(p.eposta,'E-posta')}</div></div>
      </div>
    </div>
    <div class="detail-section">
      <div class="detail-section-title">Pasaportlar</div>
      <div class="detail-grid">
        ${(() => {
          const pasList = p.pasaportlar && p.pasaportlar.length ? p.pasaportlar : (p.pasaportNo || p.pasaportGecerlilik ? [{ no: p.pasaportNo || '', gecerlilikTarihi: p.pasaportGecerlilik || '' }] : []);
          if (!pasList.length) return '<div class="detail-item" style="grid-column:1/-1"><label>Pasaport</label><div class="value">-</div></div>';
          return pasList.map((pa, i) => {
            const st = getPassportStatus(pa.gecerlilikTarihi);
            const badge = pa.gecerlilikTarihi ? `<span class="badge badge-${st}">${st === 'valid' ? 'Geçerli' : st === 'expiring' ? 'Yakında Doluyor' : 'Süresi Doldu'}</span>` : '';
            return `<div class="detail-item"><label>Pasaport ${pasList.length > 1 ? i + 1 : ''} No</label><div class="value mono" style="display:flex;align-items:center;gap:4px;">${pa.no || '-'}${copyBtn(pa.no, 'Pasaport No')}</div></div>
              <div class="detail-item"><label>Geçerlilik ${pasList.length > 1 ? i + 1 : ''}</label><div class="value">${formatDate(pa.gecerlilikTarihi)} ${badge}</div></div>`;
          }).join('');
        })()}
      </div>
    </div>
    <div class="detail-section">
      <div class="detail-section-title">Vize Detayları</div>
      <div class="detail-grid">
        ${(() => {
          const vizeler = p.vizeDetaylar && p.vizeDetaylar.length ? p.vizeDetaylar : (p.vizeBitis || p.vizeBilgisi ? [{ ulke: p.vizeBilgisi || 'Vize', numara: '', bitisTarihi: p.vizeBitis || '', not: '' }] : []);
          if (!vizeler.length) return '<div class="detail-item" style="grid-column:1/-1"><label>Vize</label><div class="value">-</div></div>';
          return vizeler.map((v, i) => {
            const vst = getVisaStatus(v.bitisTarihi);
            const vBadge = v.bitisTarihi ? `<span class="badge badge-${vst || 'valid'}">${vst === 'expired' ? 'Süresi Doldu' : vst === 'expiring' ? 'Yakında Doluyor' : 'Geçerli'}</span>` : '';
            return `<div class="detail-item"><label>Ülke ${vizeler.length > 1 ? i + 1 : ''}</label><div class="value">${esc(v.ulke) || '-'}</div></div>
              <div class="detail-item"><label>Vize No ${vizeler.length > 1 ? i + 1 : ''}</label><div class="value mono" style="display:flex;align-items:center;gap:4px;">${v.numara ? esc(v.numara) : '-'}${v.numara ? copyBtn(v.numara, 'Vize No') : ''}</div></div>
              <div class="detail-item"><label>Bitiş ${vizeler.length > 1 ? i + 1 : ''}</label><div class="value">${formatDate(v.bitisTarihi)} ${vBadge}</div></div>
              ${v.not ? `<div class="detail-item"><label>Not</label><div class="value">${esc(v.not)}</div></div>` : ''}`;
          }).join('');
        })()}
      </div>
    </div>
    <div class="detail-section">
      <div class="detail-section-title">Havayolu Mil Kartları</div>
      <div class="detail-grid">
        ${(() => {
          const kartlar = p.milKartlar || (p.milHavayolu||p.milKartNo ? [{havayolu:p.milHavayolu||'',kartNo:p.milKartNo||''}] : []);
          if (!kartlar.length) return '<div class="detail-item" style="grid-column:1/-1"><label>Mil Kartı</label><div class="value">-</div></div>';
          return kartlar.map((k,i) => `
            <div class="detail-item"><label>${kartlar.length>1?`Havayolu ${i+1}`:'Havayolu'}</label><div class="value">${k.havayolu||'-'}</div></div>
            <div class="detail-item"><label>Kart / Üyelik No</label><div class="value mono" style="display:flex;align-items:center;gap:4px;">${k.kartNo||'-'}${copyBtn(k.kartNo,'Mil Kart No')}</div></div>
          `).join('');
        })()}
      </div>
    </div>
    ${p.olusturmaTarihi ? `<div style="font-size:12px;color:var(--gray-400);margin-top:8px">Kayıt tarihi: ${new Date(p.olusturmaTarihi).toLocaleDateString('tr-TR')}</div>` : ''}
  `;
  document.getElementById('detailModal').classList.add('active');
}

function closeDetailModal() {
  document.getElementById('detailModal').classList.remove('active');
}

// CONFIRM DELETE
let deleteTargetId = null;
function confirmDelete(id) {
  const p = passengers.find(x => x.id === id);
  if (!p) return;
  deleteTargetId = id;
  document.getElementById('confirmText').textContent = `"${p.ad} ${p.soyad}" adlı yolcuyu silmek istediğinizden emin misiniz?`;
  document.getElementById('confirmOkBtn').onclick = doDelete;
  document.getElementById('confirmModal').classList.add('active');
}

function doDelete() {
  const p = passengers.find(x => x.id === deleteTargetId);
  if (p) addLog('Silindi', `${p.ad} ${p.soyad}`);
  passengers = passengers.filter(x => x.id !== deleteTargetId);
  saveToStorage();
  closeConfirm();
  refresh(document.getElementById('searchInput').value);
  showToast('Yolcu silindi');
}

function closeConfirm() {
  document.getElementById('confirmModal').classList.remove('active');
  deleteTargetId = null;
}

// TOAST
function showToast(msg, type = '', duration = 3000) {
  const c = document.getElementById('toastContainer');
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = msg;
  c.appendChild(t);
  setTimeout(() => t.remove(), duration);
}

// CLOSE ON OVERLAY CLICK
['formModal','detailModal','confirmModal'].forEach(id => {
  document.getElementById(id).addEventListener('click', function(e) {
    if (e.target === this) {
      if (id === 'formModal') closeFormModal();
      else if (id === 'detailModal') closeDetailModal();
      else if (id === 'confirmModal') closeConfirm();
    }
  });
});

['changePassModal','logModal'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', function(e) {
    if (e.target === this) this.classList.remove('active');
  });
});

// IMPORT (xlsx + json)
function importFile(input) {
  const file = input.files[0];
  if (!file) return;
  const name = file.name.toLowerCase();
  if (name.endsWith('.json')) {
    const reader = new FileReader();
    reader.onload = e => { importPassengerArray(JSON.parse(e.target.result)); input.value = ''; };
    reader.readAsText(file);
  } else if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    const reader = new FileReader();
    reader.onload = e => {
      try {
        const wb = XLSX.read(e.target.result, { type: 'array', cellDates: true });
        const list = parseXlsxWorkbook(wb, file.name);
        importPassengerArray(list);
      } catch(err) { showToast('Excel okunamadı: ' + err.message, 'error'); }
      input.value = '';
    };
    reader.readAsArrayBuffer(file);
  }
}

function parseXlsxWorkbook(wb, filename) {
  const results = [];
  wb.SheetNames.forEach(sheetName => {
    const ws = wb.Sheets[sheetName];
    let rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
    if (!rows.length) {
      rows = XLSX.utils.sheet_to_json(ws, { defval: '', range: 3 });
    }
    if (rows.length > 0) {
      console.log(`[${sheetName}] kolonlar:`, Object.keys(rows[0]));
      console.log(`[${sheetName}] ilk satır:`, rows[0]);
      showToast(`"${sheetName}" sayfası: ${rows.length} satır okundu. Kolonlar: ${Object.keys(rows[0]).slice(0,5).join(' | ')}`, '');
    } else {
      showToast(`"${sheetName}" sayfası boş geldi`, 'error');
    }
    rows.forEach(r => {
      const p = mapRowToPassenger(r);
      if (p) results.push(p);
    });
  });
  console.log('Toplam ayrıştırılan:', results.length);
  return results;
}

function cellDate(v) {
  if (!v || v === '') return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  // DD.MM.YYYY
  const m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0,10);
  // Turkish month names
  const months = {OCAK:'01',ŞUBAT:'02',SUBAT:'02',MART:'03',NİSAN:'04',NISAN:'04',
    MAYIS:'05',HAZİRAN:'06',HAZIRAN:'06',TEMMUZ:'07',AĞUSTOS:'08',AGUSTOS:'08',
    EYLÜL:'09',EYLUL:'09',EKİM:'10',EKIM:'10',KASIM:'11',ARALIK:'12'};
  const tm = s.match(/(\d{1,2})\s+([A-ZÇĞİÖŞÜa-zçğışöüı]+)\s+(\d{4})/i);
  if (tm) { const mon = months[tm[2].toUpperCase()]; if (mon) return `${tm[3]}-${mon}-${tm[1].padStart(2,'0')}`; }
  try { const d = new Date(s); if (!isNaN(d)) return d.toISOString().slice(0,10); } catch(e) {}
  return '';
}

function cleanTC(v) {
  const s = String(v).replace(/\D/g,'');
  return s.length === 11 ? s : '';
}

function cleanPhone(v) {
  if (!v && v !== 0) return '';
  let s = String(v).trim().replace(/\s|-/g,'');
  if (/^\d+\.0$/.test(s)) s = s.slice(0,-2);
  return s;
}

function get(r, ...keys) {
  for (const k of keys) {
    for (const rk of Object.keys(r)) {
      if (rk.trim().toUpperCase() === k.toUpperCase() && r[rk] !== '' && r[rk] !== null && r[rk] !== undefined)
        return r[rk];
    }
  }
  return '';
}

function mapRowToPassenger(r) {
  // Clifford Chance format
  const adCol = get(r,'ADI','AD','FORENAME','YOLCUADİ','YOLCU ADI','Yolcu Adı','ADI');
  const soyadCol = get(r,'SOYADI','SOYAD','SURNAME','YOLCUSOYADI','YOLCU SOYADI','Yolcu Soyadı','SOYADI');
  // Flormar / Edding: single full name column
  const fullCol = get(r,'YOLCU','AD SOYAD');

  let ad = '', soyad = '';
  if (adCol || soyadCol) {
    ad = String(adCol).trim();
    soyad = String(soyadCol).trim();
  } else if (fullCol) {
    const parts = String(fullCol).trim().split(/\s+/);
    ad = parts[0] || '';
    soyad = parts.slice(1).join(' ');
  }
  if (!ad && !soyad) return null;

  const cinsiyetRaw = String(get(r,'Cinsiyet','CINSIYET','CİNSİYET','Gender','')).trim().toLowerCase();
  const cinsiyet = (cinsiyetRaw === 'e' || cinsiyetRaw === 'erkek' || cinsiyetRaw === 'm' || cinsiyetRaw === 'male') ? 'erkek'
    : (cinsiyetRaw === 'k' || cinsiyetRaw === 'kadin' || cinsiyetRaw === 'kadın' || cinsiyetRaw === 'f' || cinsiyetRaw === 'female') ? 'kadin' : '';

  return {
    id: generateId(),
    firma: String(get(r,'FİRMA','FIRMA','Firma','COMPANY','Company','')).trim(),
    ad, soyad,
    cinsiyet,
    dogumTarihi: cellDate(get(r,'DOGUM TARIHI','DOĞUM TARİHİ','Doğum Tarihi','DateOfBirth','GG/AY/YIL','DOGUMTARIHI')),
    tcKimlik: cleanTC(get(r,'TC KİMLİK NO','TC Kimlik No','TC KİMLİK NUMARASI','TC Kimlik Numarası','T.C.')),
    telefon: cleanPhone(get(r,'CEP TELEFONU','Cep Telefonu Numarası','Cep Telefonu','Gsm','ContactNumber')),
    eposta: String(get(r,'E-MAIL','E-Posta Adresi','E-Mail Adresleri','EmailAddress','')).trim(),
    ...(function() {
      const pasList = [];
      const p1No = String(get(r,'PASAPORT NO','Pasaport Numarası','Pasaport','PassportNo','PASAPORTNO','Pasaport 1 No')).trim().toUpperCase();
      const p1Gec = cellDate(get(r,'PASAPORT GECERLILIK','Pasaport Geçerlilik Tarihi','Geçerlilik','PassportExpiryDate','GECERLILIK','Pasaport 1 Geçerlilik'));
      if (p1No || p1Gec) pasList.push({ no: p1No || '', gecerlilikTarihi: p1Gec || '' });
      for (let i = 2; i <= 3; i++) {
        const no = String(get(r, `Pasaport ${i} No`, `PASAPORT ${i} NO`)).trim().toUpperCase();
        const gec = cellDate(get(r, `Pasaport ${i} Geçerlilik`, `PASAPORT ${i} GECERLILIK`));
        if (no || gec) pasList.push({ no: no || '', gecerlilikTarihi: gec || '' });
      }
      const first = pasList[0];
      return {
        pasaportlar: pasList,
        pasaportNo: first ? first.no : '',
        pasaportGecerlilik: first ? first.gecerlilikTarihi : '',
      };
    })(),
    vizeDetaylar: (() => {
      const vizList = [];
      for (let i = 1; i <= 5; i++) {
        const ulke = String(get(r, `Vize ${i} Ülke`, `VİZE ${i} ÜLKE`, i===1?'VİZE BİLGİSİ':'', i===1?'Vize Bilgisi':'')).trim();
        const numara = String(get(r, `Vize ${i} No`, `VİZE ${i} NO`)).trim();
        const bitis = cellDate(get(r, `Vize ${i} Bitiş`, `VİZE ${i} BİTİŞ`, i===1?'VİZE BİTİŞ':'', i===1?'Vize Bitiş Tarihi':''));
        const not = String(get(r, `Vize ${i} Not`)).trim();
        if (ulke || numara || bitis || not) vizList.push({ ulke, numara, bitisTarihi: bitis||'', not });
      }
      if (!vizList.length) {
        const legBitis = cellDate(get(r,'VİZE BİTİŞ','VIZE BITIS','Vize Bitiş Tarihi','VisaExpiry','VISA EXPIRY'));
        const legBilgi = String(get(r,'VİZE BİLGİSİ','Vize Bilgisi','VIZE BILGISI','')).trim();
        if (legBitis || legBilgi) vizList.push({ ulke: legBilgi || 'Vize', numara: '', bitisTarihi: legBitis || '', not: '' });
      }
      return vizList;
    })(),
    vizeBitis: cellDate(get(r,'VİZE BİTİŞ','VIZE BITIS','Vize Bitiş Tarihi','VisaExpiry','VIZE 1 BITIS','Vize 1 Bitiş')),
    vizeBilgisi: String(get(r,'VİZE BİLGİSİ','Vize Bilgisi','VIZE BILGISI','Vize 1 Ülke','')).trim(),
    milKartlar: (() => {
      const kartlar = [];
      for (let i = 1; i <= 5; i++) {
        const h = String(get(r,`MIL HAVAYOLU ${i}`,`Mil Havayolu ${i}`,i===1?'MIL HAVAYOLU':'',i===1?'Mil Havayolu':'')).trim();
        const k = String(get(r,`MIL KART NO ${i}`,`Mil Kart No ${i}`,i===1?'TK MIL KART':'',i===1?'MILES&SMILES':'',i===1?'MEMBERSHIPNO':'')).trim();
        if (h || k) kartlar.push({ havayolu: h, kartNo: k });
      }
      if (!kartlar.length) {
        const legH = String(get(r,'MIL HAVAYOLU','Mil Havayolu','')).trim();
        const legK = String(get(r,'TK MIL KART','MIL KART','MILES&SMILES','Miles&Smiles','MEMBERSHIPNO')).trim();
        if (legH || legK) kartlar.push({ havayolu: legH || (legK ? 'Turkish Airlines' : ''), kartNo: legK });
      }
      return kartlar;
    })(),
    olusturmaTarihi: new Date().toISOString(),
    guncellenmeTarihi: new Date().toISOString(),
  };
}

function importPassengerArray(data) {
  if (!Array.isArray(data)) { showToast('Geçersiz dosya formatı', 'error'); return; }
  let added = 0, skipped = 0;
  data.forEach(p => {
    if (!p.id) p.id = generateId();
    const exists = passengers.find(x => x.id === p.id ||
      (x.tcKimlik && x.tcKimlik === p.tcKimlik) ||
      (x.pasaportNo && p.pasaportNo && x.pasaportNo === p.pasaportNo && x.ad === p.ad));
    if (!exists) { passengers.push(p); added++; }
    else skipped++;
  });
  saveToStorage();
  refresh(document.getElementById('searchInput').value);
  addLog('İçe Aktarıldı', `${added} yolcu`);
  showToast(`${added} yolcu eklendi${skipped ? `, ${skipped} zaten mevcut` : ''}`, 'success');
}

// IMPORT JSON (kept for backward compat)
function importJSON(input) { importFile(input); }

// ─── DASHBOARD ────────────────────────────────────────────────
function renderDashboard() {
  if (!passengers.length) { document.getElementById('dashboard').style.display = 'none'; return; }
  document.getElementById('dashboard').style.display = 'block';
  const today = new Date();
  const total = passengers.length;
  const expired = passengers.filter(p => p.pasaportGecerlilik && getPassportStatus(p.pasaportGecerlilik) === 'expired').length;
  const expiring = passengers.filter(p => p.pasaportGecerlilik && getPassportStatus(p.pasaportGecerlilik) === 'expiring').length;
  const firms = new Set(passengers.map(p => p.firma).filter(Boolean)).size;

  document.getElementById('statsGrid').innerHTML = `
    ${statCard('Toplam Yolcu', total, '#1a56db', 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75')}
    ${statCard('Firma', firms, '#057a55', 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z')}
    ${statCard('Süresi Yakın Pasaport', expiring, '#c27803', 'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01', true)}
    ${statCard('Süresi Dolmuş Pasaport', expired, '#e02424', 'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01', true)}`;

  const alerts = passengers.filter(p => p.pasaportGecerlilik && getPassportStatus(p.pasaportGecerlilik) !== 'valid')
    .sort((a, b) => new Date(a.pasaportGecerlilik) - new Date(b.pasaportGecerlilik));

  if (alerts.length) {
    document.getElementById('alertPanel').innerHTML = `
      <div style="background:var(--warning-light);border:1px solid #fcd34d;border-radius:var(--radius);padding:14px 16px;">
        <div style="font-size:13px;font-weight:700;color:var(--warning);margin-bottom:10px;">
          ⚠️ Pasaport Uyarıları (${alerts.length} kişi)
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${alerts.slice(0,10).map(p => {
            const st = getPassportStatus(p.pasaportGecerlilik);
            return `<div style="display:flex;align-items:center;justify-content:space-between;font-size:13px;">
              <span><strong>${esc(p.ad)} ${esc(p.soyad)}</strong>${p.firma ? ` <span style="color:var(--gray-400);">(${esc(p.firma)})</span>` : ''}</span>
              <span>${getStatusBadge(p.pasaportGecerlilik)}</span>
            </div>`;
          }).join('')}
          ${alerts.length > 10 ? `<div style="font-size:12px;color:var(--warning);margin-top:4px;">+${alerts.length-10} kişi daha...</div>` : ''}
        </div>
      </div>`;
  } else {
    document.getElementById('alertPanel').innerHTML = '';
  }
}

function statCard(label, value, color, path, warn=false) {
  return `<div style="background:white;border-radius:var(--radius);box-shadow:var(--shadow);padding:16px 20px;display:flex;align-items:center;gap:14px;">
    <div style="width:44px;height:44px;border-radius:10px;background:${color}18;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>
    </div>
    <div>
      <div style="font-size:24px;font-weight:700;color:${warn&&value>0?color:'var(--gray-900)'};">${value}</div>
      <div style="font-size:12px;color:var(--gray-500);">${label}</div>
    </div>
  </div>`;
}

// ─── EXCEL EXPORT ────────────────────────────────────────────
function exportXlsx() {
  const firma = document.getElementById('firmaFilter').value;
  const q = document.getElementById('searchInput').value.trim().toLowerCase();
  let list = passengers;
  if (firma) list = list.filter(p => p.firma === firma);
  if (q) list = list.filter(p => `${p.ad} ${p.soyad}`.toLowerCase().includes(q) || (p.tcKimlik||'').includes(q) || (p.pasaportNo||'').toLowerCase().includes(q));

  const cinsiyetExport = v => (v === 'erkek' ? 'Erkek' : v === 'kadin' ? 'Kadın' : '');
  const rows = list.map(p => {
    const pasList = p.pasaportlar && p.pasaportlar.length ? p.pasaportlar : (p.pasaportNo || p.pasaportGecerlilik ? [{ no: p.pasaportNo||'', gecerlilikTarihi: p.pasaportGecerlilik||'' }] : []);
    const vizList = p.vizeDetaylar && p.vizeDetaylar.length ? p.vizeDetaylar : (p.vizeBitis || p.vizeBilgisi ? [{ ulke: p.vizeBilgisi||'', numara: '', bitisTarihi: p.vizeBitis||'', not: '' }] : []);
    const obj = {
      'Ad': p.ad, 'Soyad': p.soyad, 'Cinsiyet': cinsiyetExport(p.cinsiyet),
      'Firma': p.firma||'', 'Doğum Tarihi': p.dogumTarihi ? formatDate(p.dogumTarihi) : '',
      'TC Kimlik No': p.tcKimlik||'', 'Telefon': p.telefon||'', 'E-Posta': p.eposta||'',
    };
    pasList.forEach((pa, i) => {
      obj[`Pasaport ${i+1} No`] = pa.no||'';
      obj[`Pasaport ${i+1} Geçerlilik`] = pa.gecerlilikTarihi ? formatDate(pa.gecerlilikTarihi) : '';
    });
    vizList.forEach((v, i) => {
      obj[`Vize ${i+1} Ülke`] = v.ulke||'';
      obj[`Vize ${i+1} No`] = v.numara||'';
      obj[`Vize ${i+1} Bitiş`] = v.bitisTarihi ? formatDate(v.bitisTarihi) : '';
      obj[`Vize ${i+1} Not`] = v.not||'';
    });
    const kartlar = p.milKartlar || (p.milHavayolu||p.milKartNo ? [{havayolu:p.milHavayolu||'',kartNo:p.milKartNo||''}] : []);
    kartlar.slice(0,5).forEach((k,i) => {
      obj[`Mil Havayolu ${i+1}`] = k.havayolu||'';
      obj[`Mil Kart No ${i+1}`] = k.kartNo||'';
    });
    return obj;
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Yolcular');
  XLSX.writeFile(wb, `delano_yolcular_${new Date().toISOString().slice(0,10)}.xlsx`);
  showToast(`${list.length} yolcu dışa aktarıldı`, 'success');
}

// ─── MIL KART FORMU ──────────────────────────────────────────
function addMilKartRow(havayolu = '', kartNo = '') {
  const container = document.getElementById('milKartlarContainer');
  const row = document.createElement('div');
  row.style.cssText = 'display:grid;grid-template-columns:1fr 1fr auto;gap:8px;margin-bottom:8px;align-items:center;';
  row.innerHTML = `
    <input type="text" class="mil-havayolu-input" placeholder="THY, Pegasus, Lufthansa..." value="${esc(havayolu)}"
      list="havayoluList" style="padding:8px 10px;border:1px solid var(--gray-200);border-radius:var(--radius);font-size:14px;" />
    <input type="text" class="mil-kart-input" placeholder="Kart / Üyelik No" value="${esc(kartNo)}"
      style="padding:8px 10px;border:1px solid var(--gray-200);border-radius:var(--radius);font-size:14px;font-family:monospace;" />
    <button type="button" onclick="this.parentElement.remove()" title="Kaldır"
      style="background:none;border:none;cursor:pointer;color:var(--danger);padding:6px;border-radius:var(--radius);display:flex;align-items:center;">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>`;
  container.appendChild(row);
}

function getMilKartlar() {
  return Array.from(document.querySelectorAll('#milKartlarContainer > div')).map(row => ({
    havayolu: row.querySelector('.mil-havayolu-input')?.value.trim() || '',
    kartNo: row.querySelector('.mil-kart-input')?.value.trim() || '',
  })).filter(k => k.havayolu || k.kartNo);
}

// ─── PASAPORTLAR (çoklu) ─────────────────────────────────────
function addPasaportRow(no = '', gecerlilikTarihi = '') {
  const container = document.getElementById('pasaportlarContainer');
  const row = document.createElement('div');
  row.style.cssText = 'display:grid;grid-template-columns:1fr 1fr auto;gap:8px;margin-bottom:8px;align-items:center;';
  row.innerHTML = `
    <input type="text" class="pasaport-no-input" placeholder="Pasaport no" value="${esc(no)}" style="text-transform:uppercase;padding:8px 10px;border:1px solid var(--gray-200);border-radius:var(--radius);font-size:14px;" />
    <input type="date" class="pasaport-gecerlilik-input" value="${gecerlilikTarihi}" style="padding:8px 10px;border:1px solid var(--gray-200);border-radius:var(--radius);font-size:14px;" />
    <button type="button" onclick="this.parentElement.remove()" title="Kaldır" style="background:none;border:none;cursor:pointer;color:var(--danger);padding:6px;border-radius:var(--radius);display:flex;align-items:center;">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>`;
  container.appendChild(row);
}

function getPasaportlar() {
  return Array.from(document.querySelectorAll('#pasaportlarContainer > div')).map(row => ({
    no: (row.querySelector('.pasaport-no-input')?.value || '').trim().toUpperCase(),
    gecerlilikTarihi: row.querySelector('.pasaport-gecerlilik-input')?.value || '',
  })).filter(pa => pa.no || pa.gecerlilikTarihi);
}

// ─── VİZE DETAYLARI (çoklu: ülke, numara, bitiş) ──────────────
function addVizeRow(ulke = '', numara = '', bitisTarihi = '', not = '') {
  const container = document.getElementById('vizeDetaylarContainer');
  const row = document.createElement('div');
  row.style.cssText = 'display:grid;grid-template-columns:1.2fr 1fr 1fr 1fr auto;gap:8px;margin-bottom:8px;align-items:end;';
  row.innerHTML = `
    <div class="form-group" style="margin:0;"><label style="font-size:11px;color:var(--gray-500);">Ülke / Bölge</label>
      <input type="text" class="vize-ulke-input" placeholder="ABD, İngiltere, Schengen..." value="${esc(ulke)}" list="vizeUlkeList" style="padding:8px 10px;border:1px solid var(--gray-200);border-radius:var(--radius);font-size:14px;width:100%;" />
    </div>
    <div class="form-group" style="margin:0;"><label style="font-size:11px;color:var(--gray-500);">Vize No</label>
      <input type="text" class="vize-numara-input" placeholder="No" value="${esc(numara)}" style="padding:8px 10px;border:1px solid var(--gray-200);border-radius:var(--radius);font-size:14px;width:100%;" />
    </div>
    <div class="form-group" style="margin:0;"><label style="font-size:11px;color:var(--gray-500);">Bitiş Tarihi</label>
      <input type="date" class="vize-bitis-input" value="${bitisTarihi}" style="padding:8px 10px;border:1px solid var(--gray-200);border-radius:var(--radius);font-size:14px;width:100%;" />
    </div>
    <div class="form-group" style="margin:0;"><label style="font-size:11px;color:var(--gray-500);">Not</label>
      <input type="text" class="vize-not-input" placeholder="Tür, süre" value="${esc(not)}" style="padding:8px 10px;border:1px solid var(--gray-200);border-radius:var(--radius);font-size:14px;width:100%;" />
    </div>
    <button type="button" onclick="this.parentElement.remove()" title="Kaldır" style="background:none;border:none;cursor:pointer;color:var(--danger);padding:8px;border-radius:var(--radius);display:flex;align-items:center;margin-bottom:2px;">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>`;
  container.appendChild(row);
}

function getVizeDetaylar() {
  const rows = document.querySelectorAll('#vizeDetaylarContainer > div');
  return Array.from(rows).map(row => ({
    ulke: (row.querySelector('.vize-ulke-input')?.value || '').trim(),
    numara: (row.querySelector('.vize-numara-input')?.value || '').trim(),
    bitisTarihi: row.querySelector('.vize-bitis-input')?.value || '',
    not: (row.querySelector('.vize-not-input')?.value || '').trim(),
  })).filter(v => v.ulke || v.numara || v.bitisTarihi || v.not);
}

let currentPhotoData = null;

function handlePhotoSelect(input) {
  const file = input.files[0];
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) { showToast('Görsel 2MB\'dan küçük olmalı', 'error'); return; }
  const reader = new FileReader();
  reader.onload = e => {
    currentPhotoData = e.target.result;
    const prev = document.getElementById('f_photoPreview');
    if (file.type.startsWith('image/')) {
      prev.src = currentPhotoData;
      prev.style.display = 'block';
    } else {
      prev.style.display = 'none';
    }
    document.getElementById('f_photoRemoveBtn').style.display = 'inline-flex';
  };
  reader.readAsDataURL(file);
}

function removePhoto() {
  currentPhotoData = null;
  document.getElementById('f_photoPreview').style.display = 'none';
  document.getElementById('f_photoRemoveBtn').style.display = 'none';
  document.getElementById('f_photoInput').value = '';
}

// ─── LOG ─────────────────────────────────────────────────────
function addLog(action, passengerName) {
  const logs = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
  logs.unshift({ action, passengerName, user: currentUser?.displayName || currentUser?.username || '?', time: new Date().toISOString() });
  if (logs.length > 200) logs.splice(200);
  localStorage.setItem(LOG_KEY, JSON.stringify(logs));
  syncToServer();
}

function openLogModal() {
  const logs = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
  const el = document.getElementById('logBody');
  if (!logs.length) { el.innerHTML = '<p style="color:var(--gray-400);text-align:center;padding:20px;">Henüz kayıt yok</p>'; }
  else {
    const icons = { 'Eklendi': '🟢', 'Güncellendi': '🔵', 'Silindi': '🔴', 'İçe Aktarıldı': '🟡' };
    el.innerHTML = logs.map(l => `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;padding:9px 4px;border-bottom:1px solid var(--gray-100);font-size:13px;">
        <div>
          <span>${icons[l.action]||'⚪'}</span>
          <strong style="margin-left:6px;">${esc(l.passengerName)}</strong>
          <span style="color:var(--gray-500);margin-left:4px;">${l.action}</span>
          <span style="color:var(--gray-400);font-size:12px;margin-left:6px;">— ${esc(l.user)}</span>
        </div>
        <span style="color:var(--gray-400);font-size:11px;white-space:nowrap;margin-left:10px;">${new Date(l.time).toLocaleString('tr-TR')}</span>
      </div>`).join('');
  }
  document.getElementById('logModal').classList.add('active');
}

function clearLog() {
  localStorage.removeItem(LOG_KEY);
  syncToServer();
  document.getElementById('logBody').innerHTML = '<p style="color:var(--gray-400);text-align:center;padding:20px;">Henüz kayıt yok</p>';
}

// ─── PRINT ───────────────────────────────────────────────────
function printPassenger() {
  const p = passengers.find(x => x.id === currentDetailId);
  if (!p) return;
  const status = getPassportStatus(p.pasaportGecerlilik);
  const statusLabel = status ? {valid:'Geçerli',expiring:'Yakında Doluyor',expired:'Süresi Doldu'}[status] : '';
  const win = window.open('', '_blank');
  win.document.write(`<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><title>${p.ad} ${p.soyad}</title>
  <style>
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;margin:0;padding:32px;color:#111;}
    .header{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #1a56db;padding-bottom:16px;margin-bottom:24px;}
    .header img{height:40px;}
    .title{font-size:20px;font-weight:700;color:#1a56db;}
    .photo{width:90px;height:90px;object-fit:cover;border-radius:8px;border:1px solid #e5e7eb;float:right;margin-left:20px;}
    .section{margin-bottom:20px;}
    .section-title{font-size:11px;font-weight:700;color:#1a56db;text-transform:uppercase;letter-spacing:.06em;border-bottom:1px solid #e8f0fe;padding-bottom:4px;margin-bottom:10px;}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 20px;}
    .item label{font-size:10px;font-weight:600;color:#9ca3af;text-transform:uppercase;display:block;}
    .item .val{font-size:13px;font-weight:500;color:#111;}
    .badge{display:inline-block;padding:2px 8px;border-radius:20px;font-size:10px;font-weight:700;}
    .badge-valid{background:#def7ec;color:#057a55;} .badge-expiring{background:#fdf6b2;color:#c27803;} .badge-expired{background:#fde8e8;color:#e02424;}
    @media print{body{padding:16px;}}
  </style></head><body>
  <div class="header">
    <div><div class="title">Yolcu Profil Kartı</div><div style="font-size:12px;color:#6b7280;margin-top:4px;">Delano DMC & Travel Management</div></div>
    <div style="font-size:11px;color:#9ca3af;">Tarih: ${new Date().toLocaleDateString('tr-TR')}</div>
  </div>
  ${p.photo ? `<img class="photo" src="${p.photo}" alt="Fotoğraf">` : ''}
  <div class="section"><div class="section-title">Kişisel Bilgiler</div>
    <div class="grid">
      <div class="item"><label>Ad</label><div class="val">${p.ad}</div></div>
      <div class="item"><label>Soyad</label><div class="val">${p.soyad}</div></div>
      <div class="item"><label>Cinsiyet</label><div class="val">${p.cinsiyet === 'erkek' ? 'Erkek' : p.cinsiyet === 'kadin' ? 'Kadın' : '—'}</div></div>
      <div class="item"><label>Doğum Tarihi</label><div class="val">${formatDate(p.dogumTarihi)}</div></div>
      <div class="item"><label>TC Kimlik No</label><div class="val">${p.tcKimlik||'-'}</div></div>
      <div class="item"><label>Firma</label><div class="val">${p.firma||'-'}</div></div>
    </div></div>
  <div class="section"><div class="section-title">İletişim</div>
    <div class="grid">
      <div class="item"><label>Telefon</label><div class="val">${p.telefon||'-'}</div></div>
      <div class="item"><label>E-Posta</label><div class="val">${p.eposta||'-'}</div></div>
    </div></div>
  <div class="section"><div class="section-title">Pasaport & Vize</div>
    <div class="grid">
      <div class="item"><label>Pasaport No</label><div class="val">${p.pasaportNo||'-'}</div></div>
      <div class="item"><label>Geçerlilik</label><div class="val">${formatDate(p.pasaportGecerlilik)} ${status ? `<span class="badge badge-${status}">${statusLabel}</span>` : ''}</div></div>
      <div class="item" style="grid-column:1/-1"><label>Vize Bilgisi</label><div class="val">${p.vizeBilgisi||'-'}</div></div>
    </div></div>
  <div class="section"><div class="section-title">Mil Kartları</div>
    <div class="grid">
      ${(() => {
        const kartlar = p.milKartlar || (p.milHavayolu||p.milKartNo ? [{havayolu:p.milHavayolu||'',kartNo:p.milKartNo||''}] : []);
        if (!kartlar.length) return '<div class="item" style="grid-column:1/-1"><label>Mil Kartı</label><div class="val">-</div></div>';
        return kartlar.map((k,i) => `<div class="item"><label>${kartlar.length>1?`Havayolu ${i+1}`:'Havayolu'}</label><div class="val">${k.havayolu||'-'}</div></div><div class="item"><label>Kart No</label><div class="val">${k.kartNo||'-'}</div></div>`).join('');
      })()}
    </div></div>
  <script>window.onload=()=>{window.print();window.close();}<\/script>
  </body></html>`);
  win.document.close();
}

// ─── VİZE TAKİBİ ─────────────────────────────────────────────
function getStatusBadgeFor(dateStr, status) {
  if (!dateStr || !status) return '-';
  const labels = { valid: 'Geçerli', expiring: 'Yakında Doluyor', expired: 'Süresi Doldu' };
  return `${formatDate(dateStr)} <span class="badge badge-${status}">${labels[status]}</span>`;
}

function getVisaStatus(dateStr) {
  if (!dateStr) return null;
  const today = new Date();
  const exp = new Date(dateStr);
  const diffDays = Math.ceil((exp - today) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'expired';
  if (diffDays <= 90) return 'expiring';
  return 'valid';
}

// ─── SIRALAMA ────────────────────────────────────────────────
function sortList(list) {
  if (!sortCol) return list;
  return [...list].sort((a, b) => {
    let av = a[sortCol] || '', bv = b[sortCol] || '';
    if (sortCol === 'dogumTarihi' || sortCol === 'pasaportGecerlilik' || sortCol === 'vizeBitis') {
      av = av || '9999'; bv = bv || '9999';
    }
    return av < bv ? -sortDir : av > bv ? sortDir : 0;
  });
}

function setSortCol(col) {
  if (sortCol === col) sortDir = -sortDir;
  else { sortCol = col; sortDir = 1; }
  if (selectedIds.size > 0) {
    selectedIds.clear();
    showToast('Sıralama değişti, seçim temizlendi.', 'info');
  }
  refresh(document.getElementById('searchInput').value);
}

function sortArrow(col) {
  if (sortCol !== col) return '<span style="color:var(--gray-300);margin-left:3px;">⇅</span>';
  return sortDir === 1 ? '<span style="margin-left:3px;">↑</span>' : '<span style="margin-left:3px;">↓</span>';
}

// ─── KART GÖRÜNÜMÜ ───────────────────────────────────────────
function toggleView() {
  viewMode = viewMode === 'table' ? 'card' : 'table';
  refresh(document.getElementById('searchInput').value);
  document.getElementById('viewToggleBtn').innerHTML = viewMode === 'table'
    ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg> Kart`
    : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg> Liste`;
}

function renderCards(list) {
  const wrap = document.getElementById('cardGrid');
  if (!wrap) return;
  if (!list.length) {
    wrap.innerHTML = `<div class="empty-state" style="grid-column:1/-1;padding:60px 20px;text-align:center;color:var(--gray-400);">
      <p>Kayıt bulunamadı</p></div>`;
    return;
  }
  wrap.innerHTML = list.map(p => {
    const st = getPassportStatus(p.pasaportGecerlilik);
    const stColors = { valid:'var(--success)', expiring:'var(--warning)', expired:'var(--danger)' };
    const initials = `${p.ad?p.ad[0]:''}${p.soyad?p.soyad[0]:''}`.toUpperCase();
    const isAdmin = currentUser && currentUser.role === 'admin';
    const checked = selectedIds.has(p.id);
    return `<div class="passenger-card${checked?' selected':''}" onclick="openDetail('${p.id}')">
      <div style="display:flex;align-items:flex-start;gap:12px;margin-bottom:12px;">
        <input type="checkbox" class="bulk-check" onclick="event.stopPropagation();toggleSelect('${p.id}',this)" ${checked?'checked':''} style="margin-top:4px;cursor:pointer;" />
        <div style="flex-shrink:0;">
          ${p.photo && p.photo.startsWith('data:image')
            ? `<img src="${p.photo}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--gray-200);">`
            : `<div style="width:52px;height:52px;border-radius:50%;background:var(--primary-light);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:16px;color:var(--primary);">${initials}</div>`}
        </div>
        <div style="flex:1;min-width:0;">
          <div style="font-weight:700;font-size:14px;color:var(--gray-900);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.ad)} ${esc(p.soyad)}</div>
          ${p.firma ? `<div style="font-size:12px;color:var(--primary);font-weight:600;">${esc(p.firma)}</div>` : ''}
          <div style="font-size:12px;color:var(--gray-400);margin-top:2px;">${formatDate(p.dogumTarihi)}${(p.cinsiyet === 'erkek' || p.cinsiyet === 'kadin') ? ' · ' + (p.cinsiyet === 'erkek' ? 'Erkek' : 'Kadın') : ''}</div>
        </div>
      </div>
      <div style="border-top:1px solid var(--gray-100);padding-top:10px;display:flex;flex-direction:column;gap:5px;">
        ${p.pasaportNo ? `<div style="font-size:12px;display:flex;justify-content:space-between;"><span style="color:var(--gray-500);">Pasaport</span><span style="font-family:monospace;">${esc(p.pasaportNo)}</span></div>` : ''}
        ${p.pasaportGecerlilik ? `<div style="font-size:12px;display:flex;justify-content:space-between;align-items:center;"><span style="color:var(--gray-500);">Geçerlilik</span><span style="color:${stColors[st]||'var(--gray-600)'};font-weight:600;">${formatDate(p.pasaportGecerlilik)}</span></div>` : ''}
        ${p.telefon ? `<div style="font-size:12px;display:flex;justify-content:space-between;"><span style="color:var(--gray-500);">Tel</span><span>${esc(p.telefon)}</span></div>` : ''}
      </div>
      ${isAdmin ? `<div style="margin-top:10px;display:flex;justify-content:flex-end;gap:4px;" onclick="event.stopPropagation()">
        <button class="btn-icon" onclick="openEditModal('${p.id}')" title="Düzenle"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
        <button class="btn-icon danger" onclick="confirmDelete('${p.id}')" title="Sil"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg></button>
      </div>` : ''}
    </div>`;
  }).join('');
}

// ─── TOPLU İŞLEM ─────────────────────────────────────────────
function toggleSelect(id, cb) {
  if (cb.checked) selectedIds.add(id); else selectedIds.delete(id);
  updateBulkBar();
}

function toggleSelectAll(cb) {
  const checks = document.querySelectorAll('.bulk-check');
  checks.forEach(c => {
    c.checked = cb.checked;
    const idAttr = c.getAttribute('onclick')?.match(/'([^']+)'/)?.[1];
    if (idAttr) cb.checked ? selectedIds.add(idAttr) : selectedIds.delete(idAttr);
  });
  updateBulkBar();
}

function updateBulkBar() {
  const bar = document.getElementById('bulkBar');
  const count = selectedIds.size;
  if (count === 0) { bar.style.display = 'none'; return; }
  bar.style.display = 'flex';
  document.getElementById('bulkCount').textContent = `${count} yolcu seçildi`;
}

function bulkDelete() {
  if (!selectedIds.size) return;
  if (!confirm(`${selectedIds.size} yolcuyu silmek istediğinizden emin misiniz?`)) return;
  selectedIds.forEach(id => {
    const p = passengers.find(x => x.id === id);
    if (p) addLog('Silindi', `${p.ad} ${p.soyad}`);
  });
  passengers = passengers.filter(x => !selectedIds.has(x.id));
  selectedIds.clear();
  saveToStorage();
  refresh(document.getElementById('searchInput').value);
  showToast('Seçili yolcular silindi');
}

function bulkAssignFirma() {
  const f = document.getElementById('bulkFirmaInput').value.trim();
  if (!f) { showToast('Firma adı girin', 'error'); return; }
  passengers = passengers.map(p => selectedIds.has(p.id) ? { ...p, firma: f, guncellenmeTarihi: new Date().toISOString() } : p);
  addLog('Güncellendi', `${selectedIds.size} yolcu → ${f}`);
  selectedIds.clear();
  saveToStorage();
  refresh(document.getElementById('searchInput').value);
  showToast(`Firma "${f}" olarak güncellendi`, 'success');
}

// ─── ŞİFRE DEĞİŞTİRME ────────────────────────────────────────
function openChangePassModal() {
  document.getElementById('cp_current').value = '';
  document.getElementById('cp_new').value = '';
  document.getElementById('cp_confirm').value = '';
  document.getElementById('cp_error').textContent = '';
  document.getElementById('changePassModal').classList.add('active');
}

function doChangePass() {
  const cur = document.getElementById('cp_current').value;
  const nw = document.getElementById('cp_new').value;
  const conf = document.getElementById('cp_confirm').value;
  const errEl = document.getElementById('cp_error');
  const users = loadUsers();
  const me = users.find(u => u.username === currentUser.username);
  if (!me || me.password !== hashPass(cur)) { errEl.textContent = 'Mevcut şifre hatalı'; return; }
  if (nw.length < 8) { errEl.textContent = 'Yeni şifre en az 8 karakter olmalı'; return; }
  if (nw !== conf) { errEl.textContent = 'Şifreler eşleşmiyor'; return; }
  const updated = users.map(u => u.username === currentUser.username ? { ...u, password: hashPass(nw) } : u);
  saveUsers(updated);
  document.getElementById('changePassModal').classList.remove('active');
  showToast('Şifre başarıyla değiştirildi', 'success');
}

// ─── FİRMA RAPORU ─────────────────────────────────────────────
function printFirmaReport() {
  const firma = document.getElementById('firmaFilter').value;
  const list = firma ? passengers.filter(p => p.firma === firma) : passengers;
  const title = firma || 'Tüm Yolcular';
  const win = window.open('', '_blank');
  const rows = list.map(p => {
    const st = getPassportStatus(p.pasaportGecerlilik);
    const stLabel = st ? {valid:'✓',expiring:'⚠',expired:'✗'}[st] : '';
    const stColor = st ? {valid:'#057a55',expiring:'#c27803',expired:'#e02424'}[st] : '';
    const cinsiyetStr = p.cinsiyet === 'erkek' ? 'Erkek' : p.cinsiyet === 'kadin' ? 'Kadın' : '—';
    return `<tr>
      <td>${esc(p.ad)}</td>
      <td>${esc(p.soyad)}</td>
      <td>${cinsiyetStr}</td>
      <td>${formatDate(p.dogumTarihi)}</td>
      <td style="font-family:monospace;">${p.tcKimlik||'-'}</td>
      <td style="font-family:monospace;">${p.pasaportNo||'-'}</td>
      <td>${formatDate(p.pasaportGecerlilik)} <span style="color:${stColor};font-weight:700;">${stLabel}</span></td>
      <td>${p.telefon||'-'}</td>
      <td style="font-family:monospace;">${p.milKartNo||''}</td>
    </tr>`;
  }).join('');
  win.document.write(`<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><title>${title} Raporu</title>
  <style>
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;margin:0;padding:24px;font-size:12px;}
    .header{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #1a56db;padding-bottom:12px;margin-bottom:16px;}
    .title{font-size:16px;font-weight:700;color:#1a56db;}
    table{width:100%;border-collapse:collapse;}
    th{background:#f3f4f6;padding:8px 10px;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#6b7280;border-bottom:1px solid #e5e7eb;}
    td{padding:7px 10px;border-bottom:1px solid #f3f4f6;color:#1f2937;}
    tr:hover td{background:#f9fafb;}
    @media print{body{padding:12px;}}
  </style></head><body>
  <div class="header">
    <div><div class="title">${esc(title)} — Yolcu Listesi</div><div style="font-size:11px;color:#6b7280;margin-top:2px;">Delano DMC & Travel Management · ${new Date().toLocaleDateString('tr-TR')}</div></div>
    <div style="font-size:11px;color:#9ca3af;">Toplam: ${list.length} kişi</div>
  </div>
  <table><thead><tr><th>Ad</th><th>Soyad</th><th>Cinsiyet</th><th>Doğum Tarihi</th><th>TC Kimlik</th><th>Pasaport No</th><th>Pasaport Geçerlilik</th><th>Telefon</th><th>Mil Kart</th></tr></thead>
  <tbody>${rows}</tbody></table>
  <script>window.onload=()=>{window.print();window.close();}<\/script>
  </body></html>`);
  win.document.close();
}

// ─── OTOMATİK YEDEK ──────────────────────────────────────────
const BACKUP_KEY = 'turizm_last_backup';

function checkAutoBackup() {
  const last = localStorage.getItem(BACKUP_KEY);
  const today = new Date().toISOString().slice(0, 10);
  if (last === today) return;
  if (!passengers.length) return;
  localStorage.setItem(BACKUP_KEY, today);
  setTimeout(() => {
    showToast('Günlük otomatik yedek hazır. İndirmek için Yedek Al butonunu kullanın.', 'info', 6000);
  }, 2000);
}

function downloadBackup(auto = false) {
  const data = JSON.stringify(passengers, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `delano_yedek_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  if (!auto) showToast('Yedek indirildi', 'success');
}

// INIT (sunucu varsa veriyi oradan al; yoksa localStorage)
(async function init() {
  const data = await fetchFromServer();
  if (data && Array.isArray(data.passengers)) {
    passengers = data.passengers;
    if (data.users != null) localStorage.setItem(USERS_KEY, JSON.stringify(data.users));
    if (data.log != null) localStorage.setItem(LOG_KEY, JSON.stringify(data.log));
  } else {
    loadPassengers();
  }
  setupIdleListeners();
  if (checkSession()) {
    document.getElementById('loginOverlay').style.display = 'none';
    applyRoleUI();
  }
  refresh();
  checkAutoBackup();
})();
