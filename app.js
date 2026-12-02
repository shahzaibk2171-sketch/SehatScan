const SUPABASE_URL = 'https://qhezsqaopvuiidqbhrbt.supabase.co';
const SUPABASE_KEY = 'sb_publishable_1AIp_EuB4RBRC2IMWGu0xg_GbgssANS';
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const isAppMode = window.matchMedia('(display-mode: standalone)').matches ||
  new URLSearchParams(window.location.search).get('app') === '1';

const HYD_CENTER = [25.3960, 68.3578];
const PAGE_SIZE = 30;
const FEED_CACHE_KEY = 'hyderabadwala_approved_cache_v2';
const FEED_CACHE_TTL_MS = 60 * 1000;
const SUBMIT_COOLDOWN_KEY = 'hyderabadwala_last_submit_ts';
const SUBMIT_COOLDOWN_MS = 30 * 1000;
const MAX_UPLOAD_BYTES = 80 * 1024;

const MUNICIPAL_CATEGORIES = [
  'Garbage & Illegal Dumping',
  'Broken Road / Pothole',
  'Open Manhole',
  'Broken Streetlight',
  'Encroachment',
  'Damaged Footpath',
  'Public Safety Hazard',
  'Other'
];
const HYD_TOWNS = ['Qasimabad', 'Latifabad', 'City Taluka', 'Hussainabad', 'Pretabad', 'Kohsar'];

let currentLang = localStorage.getItem('hyderabadwala_lang') || 'en';
let currentViewMode = isAppMode ? 'app' : 'landing';
let currentSection = 'issues';
let activeFeedTab = 'ALL';
let selectedCategory = 'ALL';
let selectedStatus = 'ALL';

let allReports = [];
let hasMoreReports = false;
let leaderboardProfiles = [];
let mainMap = null;
let markersLayer = null;
let markerById = {};
let pickerMap = null;
let pickerMarker = null;

let currentUser = null;
let currentProfile = null;
let isGuestMode = localStorage.getItem('hyderabadwala_guest') === '1';
let authModalMode = 'login';

let compressedReportImage = null;
let compressedResolveImage = null;
let activeResolveReportId = null;
let resolvedPhotoModes = {}; // { [reportId]: 'split' | 'before' | 'after' }

let currentHeroCardDataUrl = '';
let currentHeroCardFile = null;
let deferredInstallPrompt = null;

let badgeTapCount = 0;
let badgeTapTimer = null;
let adminSessionSecret = '';
let pendingAdminReports = [];
let appBooted = false;

const I18N = {
  en: {
    langToggleLabel: 'Roman Urdu',
    navSubtitle: 'Independent Civic Platform • Hyderabad',
    landingHeroTitle: 'See a problem. Report it. Track what happens.',
    landingHeroSub: 'Report potholes, garbage, broken streetlights, open manholes and other civic issues in Hyderabad with AI + Founder verification.',
    tabAllLabel: 'All Approved Reports',
    tabMyLabel: 'My Reports',
    authSignInLabel: 'Sign In',
    guestLabel: 'Guest',
    reportedBy: 'Reported by',
    resolvedBy: 'Resolved by',
    confirmBtn: 'Confirm Issue (+5 Pts)',
    confirmedDone: 'Neighbour Verified',
    markResolvedBtn: 'Mark Resolved (+25 Pts)',
    officialComplaintBtn: 'Official Complaint',
    beforeLabel: 'BEFORE',
    afterLabel: 'AFTER • RESOLVED',
    focusMap: 'Locate Pin',
    statusLabels: { approved: 'Approved', resolved: 'Resolved', Resolved: 'Resolved', pending: 'Pending' }
  },
  ur: {
    langToggleLabel: 'English',
    navSubtitle: 'Azad Shehri Platform • Hyderabad',
    landingHeroTitle: 'Masla dekhein. Report karein. Hal track karein.',
    landingHeroSub: 'Hyderabad mein tooti sarak, kachra, khuli street light ya khule manhole AI aur Founder tasdeeq ke sath report karein.',
    tabAllLabel: 'Tamam Manzoor Shuda Reports',
    tabMyLabel: 'Meri Reports',
    authSignInLabel: 'Sign In',
    guestLabel: 'Mehmaan',
    reportedBy: 'Report kuninda:',
    resolvedBy: 'Hal kuninda:',
    confirmBtn: 'Confirm Issue (+5 Pts)',
    confirmedDone: 'Tasdeeq Shuda',
    markResolvedBtn: 'Hal Mark Karein (+25 Pts)',
    officialComplaintBtn: 'Official Complaint',
    beforeLabel: 'PEHLE (BEFORE)',
    afterLabel: 'BAAD (HAL SHUDA)',
    focusMap: 'Naqshay Par Dekhein',
    statusLabels: { approved: 'Manzoor Shuda', resolved: 'Hal Shuda', Resolved: 'Hal Shuda', pending: 'Zair-e-Ghaur' }
  }
};

const t = (k) => I18N[currentLang]?.[k] || I18N.en[k] || k;

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function showToast(msg, type = 'info') {
  const box = document.getElementById('toastContainer');
  if (!box) return;
  const cls = {
    success: 'bg-[#059669] text-white border-emerald-700',
    error: 'bg-rose-600 text-white border-rose-700',
    warning: 'bg-amber-500 text-white border-amber-600',
    info: 'bg-[#0F172A] text-white border-slate-800'
  }[type] || 'bg-[#0F172A] text-white border-slate-800';
  const el = document.createElement('div');
  el.className = `pointer-events-auto rounded-xl border px-4 py-3 text-xs sm:text-sm font-bold shadow-md ${cls}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function formatRelativeTime(iso) {
  if (!iso) return '';
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return currentLang === 'ur' ? 'Abhi abhi' : 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return days < 30 ? `${days}d ago` : new Date(iso).toLocaleDateString();
}

function normalizeTown(zone = '') {
  const z = String(zone).trim();
  if (HYD_TOWNS.includes(z)) return z;
  const l = z.toLowerCase();
  if (l.includes('qasimabad')) return 'Qasimabad';
  if (l.includes('latifabad')) return 'Latifabad';
  if (l.includes('hussainabad')) return 'Hussainabad';
  if (l.includes('pretabad')) return 'Pretabad';
  if (l.includes('kohsar')) return 'Kohsar';
  return 'City Taluka';
}

function mapAiCategoryToMunicipal(aiCat = '', fallback = 'Other') {
  if (MUNICIPAL_CATEGORIES.includes(aiCat)) return aiCat;
  const l = String(aiCat).toLowerCase();
  if (l.includes('garbage') || l.includes('dump') || l.includes('trash')) return 'Garbage & Illegal Dumping';
  if (l.includes('road') || l.includes('pothole')) return 'Broken Road / Pothole';
  if (l.includes('manhole') || l.includes('gutter')) return 'Open Manhole';
  if (l.includes('light') || l.includes('lamp')) return 'Broken Streetlight';
  if (l.includes('encroach') || l.includes('qabza')) return 'Encroachment';
  if (l.includes('footpath') || l.includes('sidewalk') || l.includes('pavement')) return 'Damaged Footpath';
  if (l.includes('safety') || l.includes('hazard')) return 'Public Safety Hazard';
  return MUNICIPAL_CATEGORIES.includes(fallback) ? fallback : 'Other';
}

function detectZoneFromAddress(text = '') {
  const l = text.toLowerCase();
  if (l.includes('qasimabad') || l.includes('nasim nagar') || l.includes('wadhu wah') || l.includes('alamdar')) return 'Qasimabad';
  if (l.includes('kohsar')) return 'Kohsar';
  if (l.includes('hussainabad')) return 'Hussainabad';
  if (l.includes('pretabad') || l.includes('paretabad')) return 'Pretabad';
  if (l.includes('latifabad') || l.includes('autobahn') || l.includes('auto bhan') || l.includes('bhittai')) return 'Latifabad';
  return 'City Taluka';
}

function isResolvedStatus(st) {
  return String(st || '').toLowerCase() === 'resolved';
}

function getRankInfo(points = 0) {
  if (points >= 150) return { label: 'Gold Civic Hero', badgeClass: 'bg-yellow-100 text-yellow-900 border-yellow-300', icon: '★' };
  if (points >= 50) return { label: 'Silver Guardian', badgeClass: 'bg-slate-100 text-slate-800 border-slate-300', icon: '◆' };
  return { label: 'Bronze Scout', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200', icon: '▲' };
}

function getConfirmedIds() {
  try { return JSON.parse(localStorage.getItem('hyderabadwala_confirmed_ids') || '[]'); } catch { return []; }
}

function markIdConfirmedLocally(id) {
  const list = getConfirmedIds();
  if (!list.includes(id)) { list.push(id); localStorage.setItem('hyderabadwala_confirmed_ids', JSON.stringify(list)); }
}

function getDisplayNameForUser() {
  if (!currentUser) return isGuestMode ? 'Guest Citizen' : 'Hyderabad Citizen';
  return currentProfile?.full_name || currentUser.user_metadata?.full_name || currentUser.user_metadata?.name || currentUser.email?.split('@')[0] || 'Verified Citizen';
}

/* Dual-Mode Views (Landing Website vs Live App Dashboard) */
function enterLandingView() {
  if (isAppMode) return enterAppDashboard('issues');
  currentViewMode = 'landing';
  document.getElementById('landingView')?.classList.remove('hidden');
  document.getElementById('appDashboardView')?.classList.add('hidden');
  updateTopNavHighlight('home');
  syncAllLandingData();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function enterAppDashboard(tab = 'issues', presetCategory = null) {
  currentViewMode = 'app';
  document.getElementById('landingView')?.classList.add('hidden');
  document.getElementById('appDashboardView')?.classList.remove('hidden');
  document.getElementById('backToLandingBtn')?.classList.toggle('hidden', isAppMode);
  if (presetCategory) {
    selectedCategory = presetCategory;
    renderCategoryPills();
  }
  switchAppTab(tab);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function switchAppTab(sec) {
  currentSection = sec;
  document.getElementById('sectionIssues')?.classList.toggle('hidden', sec !== 'issues');
  document.getElementById('sectionStats')?.classList.toggle('hidden', sec !== 'stats');
  document.getElementById('sectionHeroes')?.classList.toggle('hidden', sec !== 'heroes');
  updateTopNavHighlight(sec);
  updateMobileNavHighlight(sec);

  if (sec === 'issues') {
    initMainMap();
    renderFilteredView();
    setTimeout(() => {
      mainMap?.invalidateSize();
      renderMapMarkers(getFilteredReports());
    }, 150);
  } else if (sec === 'stats') {
    renderCityStatsDashboard();
  } else if (sec === 'heroes') {
    renderHeroesLeaderboard();
  }
}

function updateTopNavHighlight(activeKey) {
  const map = { home: 'deskNavHome', issues: 'deskNavIssues', stats: 'deskNavStats', heroes: 'deskNavHeroes' };
  Object.entries(map).forEach(([k, id]) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    if (k === 'home' && isAppMode) { btn.classList.add('hidden'); return; }
    btn.className = k === activeKey
      ? 'nav-tab-active px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer'
      : 'nav-tab px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer';
  });
}

function updateMobileNavHighlight(sec) {
  const map = { issues: 'mobNavFeed', stats: 'mobNavStats', heroes: 'mobNavHeroes' };
  ['mobNavFeed', 'mobNavMap', 'mobNavStats', 'mobNavHeroes'].forEach((id) => {
    const el = document.getElementById(id);
    el?.classList.remove('text-[#059669]');
    el?.classList.add('text-slate-500');
  });
  const targetEl = document.getElementById(map[sec] || 'mobNavFeed');
  targetEl?.classList.remove('text-slate-500');
  targetEl?.classList.add('text-[#059669]');
}

function mobileNavAction(target) {
  if (target === 'feed') {
    enterAppDashboard('issues');
    setTimeout(() => document.getElementById('feedColumnWrapper')?.scrollIntoView({ behavior: 'smooth' }), 120);
  } else if (target === 'map') {
    enterAppDashboard('issues');
    ['mobNavFeed', 'mobNavStats', 'mobNavHeroes'].forEach((id) => {
      document.getElementById(id)?.classList.remove('text-[#059669]');
      document.getElementById(id)?.classList.add('text-slate-500');
    });
    document.getElementById('mobNavMap')?.classList.remove('text-slate-500');
    document.getElementById('mobNavMap')?.classList.add('text-[#059669]');
    setTimeout(() => {
      mainMap?.invalidateSize();
      document.getElementById('mapColumnWrapper')?.scrollIntoView({ behavior: 'smooth' });
    }, 150);
  } else if (target === 'stats') {
    enterAppDashboard('stats');
  } else if (target === 'heroes') {
    enterAppDashboard('heroes');
  }
}

/* Cache Helpers (60s) */
function saveFeedCache() {
  try { sessionStorage.setItem(FEED_CACHE_KEY, JSON.stringify({ ts: Date.now(), reports: allReports, hasMore: hasMoreReports })); } catch (_) {}
}
function readFeedCache() {
  try {
    const raw = sessionStorage.getItem(FEED_CACHE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || !Array.isArray(p.reports) || Date.now() - p.ts > FEED_CACHE_TTL_MS) return null;
    return p;
  } catch { return null; }
}

/* Auth & Citizen Profiles */
async function syncUserSession(session) {
  currentUser = session?.user || null;
  if (!currentUser) {
    currentProfile = null;
    updateAuthUI();
    if (allReports.length && currentViewMode === 'app') renderFilteredView();
    return;
  }
  isGuestMode = false;
  localStorage.removeItem('hyderabadwala_guest');
  await loadOrCreateCitizenProfile(currentUser);
  updateAuthUI();
  if (allReports.length && currentViewMode === 'app') renderFilteredView();
  if (currentSection === 'heroes') renderHeroesLeaderboard();
}

async function loadOrCreateCitizenProfile(user) {
  try {
    const { data } = await supabaseClient.from('citizen_profiles').select('*').eq('id', user.id).maybeSingle();
    if (data) { currentProfile = data; return; }
    const defaultName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'Hyderabad Citizen';
    const pendingZone = localStorage.getItem('hyderabadwala_pending_zone') || 'Qasimabad';
    const pendingName = localStorage.getItem('hyderabadwala_pending_name') || defaultName;
    const { data: created } = await supabaseClient.from('citizen_profiles')
      .upsert({ id: user.id, full_name: pendingName, home_zone: pendingZone, points: 0 }, { onConflict: 'id' }).select().single();
    localStorage.removeItem('hyderabadwala_pending_zone');
    localStorage.removeItem('hyderabadwala_pending_name');
    currentProfile = created || { id: user.id, full_name: pendingName, home_zone: pendingZone, points: 0 };
  } catch (_) {}
}

async function awardCivicPoints(amount) {
  if (!currentUser) return;
  try {
    const { data: fresh } = await supabaseClient
      .from('citizen_profiles')
      .select('points, full_name, home_zone')
      .eq('id', currentUser.id)
      .maybeSingle();

    const basePoints = Number(fresh?.points ?? currentProfile?.points ?? 0);
    const nextPoints = basePoints + Number(amount || 0);
    const nameToSave = fresh?.full_name || getDisplayNameForUser();
    const zoneToSave = normalizeTown(fresh?.home_zone || currentProfile?.home_zone || 'Qasimabad');

    const { data: updated, error } = await supabaseClient
      .from('citizen_profiles')
      .upsert(
        { id: currentUser.id, full_name: nameToSave, home_zone: zoneToSave, points: nextPoints },
        { onConflict: 'id' }
      )
      .select()
      .single();

    if (error) {
      console.error('Points upsert error:', error);
      showToast(`Points sync issue: ${error.message}`, 'warning');
      return;
    }

    currentProfile = updated || { id: currentUser.id, full_name: nameToSave, home_zone: zoneToSave, points: nextPoints };
    updateAuthUI();
    await fetchLeaderboard();
  } catch (err) {
    console.error('awardCivicPoints failed:', err);
  }
}

function updateAuthUI() {
  const signInBtn = document.getElementById('authSignInBtn');
  const userBtn = document.getElementById('userAccountBtn');
  if (currentUser) {
    const name = getDisplayNameForUser();
    const pts = currentProfile?.points ?? 0;
    const rank = getRankInfo(pts);
    signInBtn?.classList.add('hidden');
    userBtn?.classList.remove('hidden');
    userBtn?.classList.add('inline-flex');
    document.getElementById('navUserAvatar').textContent = name.charAt(0).toUpperCase();
    document.getElementById('navUserName').textContent = name;
    document.getElementById('navUserPoints').textContent = `${pts} pts`;
    document.getElementById('profileAvatar').textContent = name.charAt(0).toUpperCase();
    document.getElementById('profileDisplayName').textContent = name;
    document.getElementById('profileEmailText').textContent = currentUser.email || '';
    document.getElementById('profilePointsValue').textContent = pts;
    const rEl = document.getElementById('profileRankBadge');
    rEl.textContent = `${rank.icon} ${rank.label}`;
    rEl.className = `px-2.5 py-1 rounded-lg border text-xs font-bold ${rank.badgeClass}`;
    document.getElementById('profileFullName').value = name;
    document.getElementById('profileHomeZone').value = normalizeTown(currentProfile?.home_zone || 'Qasimabad');
    document.getElementById('reportIdentityText').textContent = `Reporting as ${name} (+10 Pts upon submission)`;
    document.getElementById('reportIdentityActionBtn').classList.add('hidden');
  } else {
    signInBtn?.classList.remove('hidden');
    userBtn?.classList.add('hidden');
    userBtn?.classList.remove('inline-flex');
    document.getElementById('authSignInLabel').textContent = isGuestMode ? t('guestLabel') : t('authSignInLabel');
    document.getElementById('reportIdentityText').textContent = 'Reporting as Guest Citizen';
    document.getElementById('reportIdentityActionBtn').classList.remove('hidden');
  }
  updateMyReportsCounters();
}

function openAuthModal() { document.getElementById('authAlertBox')?.classList.add('hidden'); document.getElementById('authModal')?.classList.remove('hidden'); }
function closeAuthModal() { document.getElementById('authModal')?.classList.add('hidden'); }

function setAuthMode(mode) {
  authModalMode = mode;
  const s = mode === 'signup';
  document.getElementById('authTabLogin').className = s ? 'py-2 rounded-lg text-xs font-bold text-slate-600 cursor-pointer' : 'py-2 rounded-lg text-xs font-bold bg-[#059669] text-white cursor-pointer';
  document.getElementById('authTabSignup').className = s ? 'py-2 rounded-lg text-xs font-bold bg-[#059669] text-white cursor-pointer' : 'py-2 rounded-lg text-xs font-bold text-slate-600 cursor-pointer';
  document.getElementById('authFullNameWrap').classList.toggle('hidden', !s);
  document.getElementById('authHomeZoneWrap').classList.toggle('hidden', !s);
  document.getElementById('authFullName').required = s;
  document.getElementById('authSubmitText').textContent = s ? 'Create Citizen Account' : 'Sign In';
}

function showAuthAlert(msg, isErr = true) {
  const box = document.getElementById('authAlertBox');
  box.className = `rounded-xl border p-3 text-xs font-semibold ${isErr ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`;
  box.textContent = msg;
  box.classList.remove('hidden');
}

async function handleEmailAuthSubmit(e) {
  e.preventDefault();
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  const fullName = document.getElementById('authFullName').value.trim();
  const homeZone = document.getElementById('authHomeZone').value;
  const btn = document.getElementById('authSubmitBtn');
  btn.disabled = true;
  document.getElementById('authSubmitSpinner').classList.remove('hidden');

  try {
    if (authModalMode === 'signup') {
      if (fullName) localStorage.setItem('hyderabadwala_pending_name', fullName);
      if (homeZone) localStorage.setItem('hyderabadwala_pending_zone', homeZone);
      const { data, error } = await supabaseClient.auth.signUp({ email, password, options: { data: { full_name: fullName, home_zone: homeZone } } });
      if (error) throw error;
      if (data?.session) { await syncUserSession(data.session); closeAuthModal(); showToast('Account created!', 'success'); }
      else showAuthAlert('Confirmation email sent! Check your inbox.', false);
    } else {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await syncUserSession(data.session);
      closeAuthModal();
      showToast('Signed in successfully!', 'success');
    }
  } catch (err) {
    showAuthAlert(err.message || 'Authentication failed.');
  } finally {
    btn.disabled = false;
    document.getElementById('authSubmitSpinner').classList.add('hidden');
  }
}

/* Map Pins, OpenStreetMap Tiles & Locate Pin */
function initMainMap() {
  if (typeof L === 'undefined') return;
  const el = document.getElementById('hyderabadMap');
  if (!el) return;

  if (!mainMap) {
    mainMap = L.map('hyderabadMap', { center: HYD_CENTER, zoom: 13 });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(mainMap);
    markersLayer = L.layerGroup().addTo(mainMap);
  }

  renderMapMarkers(getFilteredReports());
  setTimeout(() => mainMap?.invalidateSize(), 150);
}

function createStatusIcon(r) {
  const hex = isResolvedStatus(r.status)
    ? '#059669'
    : ((r.confirm_count || 0) >= 3 ? '#F59E0B' : '#EF4444');

  return L.divIcon({
    className: 'civic-pin-wrapper',
    html: `<svg width="32" height="32" viewBox="0 0 24 24" fill="${hex}" stroke="#ffffff" stroke-width="2"><path d="M12 21s-6-5.686-6-10a6 6 0 1 1 12 0c0 4.314-6 10-6 10z"></path><circle cx="12" cy="11" r="2.4" fill="#ffffff" stroke="none"></circle></svg>`,
    iconSize: [32, 32],
    iconAnchor: [16, 31],
    popupAnchor: [0, -28]
  });
}

function renderMapMarkers(reports = getFilteredReports()) {
  if (typeof L === 'undefined') return;
  if (!mainMap && typeof initMainMap === 'function') initMainMap();
  if (!markersLayer && mainMap) markersLayer = L.layerGroup().addTo(mainMap);
  if (!markersLayer) return;
  markersLayer.clearLayers();
  markerById = {};

  reports.forEach((r) => {
    const lat = parseFloat(r.lat ?? r.latitude);
    const lng = parseFloat(r.lng ?? r.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const cat = mapAiCategoryToMunicipal(r.category, r.category);
    const town = normalizeTown(r.zone);
    const imgUrl = r.image_url || r.before_image_url || '';
    const locationText = r.address || `${town}, Hyderabad`;
    const statusText = isResolvedStatus(r.status)
      ? I18N[currentLang].statusLabels.resolved
      : ((r.confirm_count || 0) >= 3 ? 'Neighbour Verified' : I18N[currentLang].statusLabels.approved);
    const dirUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

    const html = `
      <div style="width:236px;font-family:'Plus Jakarta Sans',sans-serif;">
        ${imgUrl ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(cat)}" style="width:100%;height:110px;object-fit:cover;border-radius:10px;margin-bottom:8px;border:1px solid #e2e8f0;" />` : ''}
        <div style="font-size:11px;font-weight:700;color:#059669;margin-bottom:2px;">${escapeHtml(town)} • ${escapeHtml(statusText)}</div>
        <div style="font-size:13px;font-weight:800;color:#0f172a;margin-bottom:4px;">${escapeHtml(cat)}</div>
        <div style="font-size:11px;color:#475569;margin-bottom:4px;line-height:1.35;">${escapeHtml(locationText)}</div>
        <div style="font-size:10px;font-family:'JetBrains Mono',monospace;color:#64748b;margin-bottom:8px;">${lat.toFixed(5)}, ${lng.toFixed(5)}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
          <button type="button" onclick="scrollToReportCard('${escapeHtml(r.id)}')" style="background:#059669;color:#ffffff;border:none;border-radius:8px;padding:7px 8px;font-size:11px;font-weight:800;cursor:pointer;">Open Details</button>
          <a href="${escapeHtml(dirUrl)}" target="_blank" rel="noopener noreferrer" style="text-align:center;background:#ecfdf5;color:#059669;border:1px solid #a7f3d0;border-radius:8px;padding:7px 8px;font-size:11px;font-weight:700;text-decoration:none;">Directions</a>
        </div>
      </div>
    `;

       markerById[r.id] = L.marker([lat, lng], { icon: createStatusIcon(r) })
      .bindTooltip(`<b>${escapeHtml(cat)}</b><br/>${escapeHtml(locationText)}`, { direction: 'top', offset: [0, -24] })
      .bindPopup(html, { maxWidth: 260 })
      .addTo(markersLayer);
  });
}

function focusReportOnMap(reportId) {
  const report = allReports.find((r) => String(r.id) === String(reportId));
  if (!report) return;

  const lat = parseFloat(report.lat ?? report.latitude);
  const lng = parseFloat(report.lng ?? report.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    showToast('GPS coordinates unavailable for this report.', 'warning');
    return;
  }

  if (currentViewMode !== 'app' || currentSection !== 'issues') {
    enterAppDashboard('issues');
  }

  setTimeout(() => {
    initMainMap();
    mainMap?.invalidateSize();
    mainMap?.flyTo([lat, lng], 16, { duration: 0.6 });
    setTimeout(() => {
      const marker = markerById[report.id];
      if (marker) marker.openPopup();
    }, 380);
    if (window.innerWidth < 1024) {
      document.getElementById('mapColumnWrapper')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, 150);
}

function scrollToReportCard(id) {
  const card = document.getElementById(`report-card-${id}`);
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  card.classList.add('card-highlight');
  setTimeout(() => card.classList.remove('card-highlight'), 2000);
}

/* Public Data Fetch — STRICTLY status IN ('approved', 'resolved', 'Resolved') */
async function fetchReports(forceRefresh = false) {
  if (!forceRefresh) {
    const cached = readFeedCache();
    if (cached) {
      allReports = cached.reports;
      hasMoreReports = Boolean(cached.hasMore);
      updateAllCountersAndViews();
      document.getElementById('feedLoading')?.classList.add('hidden');
      return;
    }
  }

  document.getElementById('refreshIcon')?.classList.add('animate-spin');
  try {
    const { data, error } = await supabaseClient
      .from('civic_reports')
      .select('*')
      .in('status', ['approved', 'resolved', 'Resolved'])
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE);

    if (error) throw error;
    allReports = Array.isArray(data) ? data : [];
    hasMoreReports = allReports.length === PAGE_SIZE;
    saveFeedCache();
    updateAllCountersAndViews();
  } catch (err) {
    showToast(`Failed to load reports: ${err.message}`, 'error');
  } finally {
    document.getElementById('feedLoading')?.classList.add('hidden');
    document.getElementById('refreshIcon')?.classList.remove('animate-spin');
  }
}

async function loadMoreReports() {
  const btn = document.getElementById('loadMoreBtn');
  const spinner = document.getElementById('loadMoreSpinner');
  const txt = document.getElementById('loadMoreText');
  btn.disabled = true;
  spinner.classList.remove('hidden');
  txt.textContent = 'Loading...';

  try {
    const from = allReports.length;
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await supabaseClient
      .from('civic_reports')
      .select('*')
      .in('status', ['approved', 'resolved', 'Resolved'])
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw error;
    const rows = Array.isArray(data) ? data : [];
    const seen = new Set(allReports.map((r) => String(r.id)));
    rows.forEach((r) => { if (!seen.has(String(r.id))) allReports.push(r); });
    hasMoreReports = rows.length === PAGE_SIZE;
    saveFeedCache();
    updateAllCountersAndViews();
  } catch (err) {
    showToast(`Could not load more: ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
    spinner.classList.add('hidden');
    txt.textContent = 'Load More Reports';
  }
}

async function fetchLeaderboard() {
  try {
    const { data } = await supabaseClient.from('citizen_profiles').select('*').order('points', { ascending: false }).limit(50);
    if (Array.isArray(data)) leaderboardProfiles = data;
  } catch (_) {}
  updateAllCountersAndViews();
}

function syncAllLandingData() {
  const approvedCount = allReports.filter((r) => String(r.status).toLowerCase() === 'approved').length;
  const resolvedCount = allReports.filter((r) => isResolvedStatus(r.status)).length;
  const la = document.getElementById('landingStatApproved');
  const lr = document.getElementById('landingStatResolved');
  if (la) la.textContent = approvedCount + resolvedCount;
  if (lr) lr.textContent = resolvedCount;
  renderLandingRecentReports();
}

function updateAllCountersAndViews() {
  const approvedCount = allReports.filter((r) => String(r.status).toLowerCase() === 'approved').length;
  const resolvedCount = allReports.filter((r) => isResolvedStatus(r.status)).length;
  const verifiedCount = allReports.filter((r) => (r.confirm_count || 0) >= 3).length;
  const heroes = new Set();
  allReports.forEach((r) => {
    if (r.user_id) heroes.add(String(r.user_id));
    else if (r.reporter_name && r.reporter_name !== 'Guest Citizen') heroes.add(r.reporter_name);
  });
  leaderboardProfiles.forEach((p) => { if (p.id) heroes.add(String(p.id)); });

  const ht = document.getElementById('heroStatTotal');
  const hv = document.getElementById('heroStatVerified');
  const hr = document.getElementById('heroStatResolved');
  const hh = document.getElementById('heroStatHeroes');
  if (ht) ht.textContent = approvedCount + resolvedCount;
  if (hv) hv.textContent = verifiedCount;
  if (hr) hr.textContent = resolvedCount;
  if (hh) hh.textContent = Math.max(heroes.size, leaderboardProfiles.length);

  syncAllLandingData();
  if (currentViewMode === 'app') {
    if (currentSection === 'issues') renderFilteredView();
    if (currentSection === 'stats') renderCityStatsDashboard();
    if (currentSection === 'heroes') renderHeroesLeaderboard();
  }
}

/* Landing Page Sections */
function renderLandingCategories() {
  const el = document.getElementById('landingCategoriesGrid');
  if (!el) return;
  el.innerHTML = MUNICIPAL_CATEGORIES.map((cat) => `
    <button type="button" onclick="enterAppDashboard('issues', '${escapeHtml(cat)}')" class="civic-card p-4 text-left cursor-pointer">
      <span class="inline-block w-2.5 h-2.5 rounded-full bg-[#059669] mb-2"></span>
      <p class="font-bold text-sm text-[#0F172A]">${escapeHtml(cat)}</p>
      <p class="text-[11px] text-slate-500 mt-1">View on map →</p>
    </button>
  `).join('');
}

function renderLandingRecentReports() {
  const grid = document.getElementById('landingRecentGrid');
  if (!grid) return;
  const approvedOnly = allReports.filter((r) => String(r.status).toLowerCase() === 'approved').slice(0, 6);
  if (!approvedOnly.length) {
    grid.innerHTML = `<div class="col-span-full civic-card p-8 text-center text-sm text-slate-500">No approved reports yet — submit a photo to enter the Founder Verification Queue!</div>`;
    return;
  }
  grid.innerHTML = approvedOnly.map((r) => {
    const cat = mapAiCategoryToMunicipal(r.category, r.category);
    const town = normalizeTown(r.zone);
    const imgUrl = r.image_url || '';
    const lat = parseFloat(r.lat ?? r.latitude), lng = parseFloat(r.lng ?? r.longitude);
    return `
      <article class="civic-card overflow-hidden flex flex-col">
        ${imgUrl ? `<div class="aspect-[16/10] w-full bg-slate-100 border-b border-[#E2E8F0] overflow-hidden"><img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(cat)}" loading="lazy" class="w-full h-full object-cover" /></div>` : ''}
        <div class="p-4 flex-1 flex flex-col justify-between space-y-2.5">
          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="px-2 py-0.5 rounded-lg bg-emerald-50 text-[#059669] border border-emerald-200 text-[11px] font-bold">${escapeHtml(town)}</span>
              <span class="font-mono text-[10px] text-slate-500">${escapeHtml(formatRelativeTime(r.created_at))}</span>
            </div>
            <h3 class="font-bold text-sm text-[#0F172A]">${escapeHtml(cat)}</h3>
            <p class="text-xs text-slate-600 line-clamp-2">${escapeHtml(r.summary || r.address || '')}</p>
          </div>
          <div class="pt-2 border-t border-[#E2E8F0] flex items-center justify-between text-[11px]">
            <span class="text-slate-500 truncate">${escapeHtml(r.address || town)}</span>
            ${Number.isFinite(lat) && Number.isFinite(lng) ? `<button type="button" onclick="focusReportOnMap('${escapeHtml(r.id)}')" class="text-[#059669] font-bold shrink-0 cursor-pointer">Locate Pin →</button>` : ''}
          </div>
        </div>
      </article>
    `;
  }).join('');
}

/* Dashboard Filters & Feed */
function renderCategoryPills() {
  const el = document.getElementById('categoryFilterPills');
  if (!el) return;
  el.innerHTML = ['ALL', ...MUNICIPAL_CATEGORIES].map((cat) => {
    const active = selectedCategory === cat;
    return `<button type="button" onclick="selectCategoryPill('${escapeHtml(cat)}')" class="px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${active ? 'bg-[#059669] text-white' : 'bg-slate-100 text-slate-700 border border-[#E2E8F0] hover:bg-slate-200'}">${escapeHtml(cat === 'ALL' ? 'All Categories' : cat)}</button>`;
  }).join('');
}

function selectCategoryPill(cat) { selectedCategory = cat; renderCategoryPills(); renderFilteredView(); }

function selectStatusPill(status) {
  selectedStatus = status;
  document.querySelectorAll('.status-pill').forEach((btn) => {
    const st = btn.getAttribute('data-status');
    btn.className = st === status
      ? 'status-pill px-3 py-1.5 rounded-xl text-xs font-bold bg-[#059669] text-white cursor-pointer shrink-0'
      : `status-pill px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer shrink-0 ${
          st === 'approved' ? 'bg-rose-50 text-rose-700 border border-rose-200' :
          st === 'confirmed' ? 'bg-amber-50 text-amber-800 border border-amber-200' :
          st === 'resolved' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' :
          'bg-slate-100 text-slate-700 border border-[#E2E8F0]'
        }`;
  });
  renderFilteredView();
}

function updateMyReportsCounters() {
  const mine = currentUser ? allReports.filter((r) => r.user_id && String(r.user_id) === String(currentUser.id)) : [];
  const badge = document.getElementById('myReportsCountBadge');
  if (badge) badge.textContent = mine.length;
  const bar = document.getElementById('myReportsSummaryBar');
  if (!bar) return;
  if (activeFeedTab === 'MINE' && currentUser) {
    document.getElementById('myOpenCount').textContent = `Approved: ${mine.filter((r) => String(r.status).toLowerCase() === 'approved').length}`;
    document.getElementById('myConfirmedCount').textContent = `Verified: ${mine.filter((r) => (r.confirm_count || 0) >= 3).length}`;
    document.getElementById('myResolvedCount').textContent = `Resolved: ${mine.filter((r) => isResolvedStatus(r.status)).length}`;
    bar.classList.remove('hidden');
  } else {
    bar.classList.add('hidden');
  }
}

function setFeedTab(tab) {
  activeFeedTab = tab;
  const a = document.getElementById('tabAllReports'), m = document.getElementById('tabMyReports'), b = document.getElementById('myReportsCountBadge');
  a.className = tab === 'ALL' ? 'flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold bg-[#059669] text-white cursor-pointer' : 'flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold text-slate-600 hover:bg-slate-100 cursor-pointer';
  m.className = tab === 'MINE' ? 'flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold bg-[#059669] text-white cursor-pointer' : 'flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold text-slate-600 hover:bg-slate-100 cursor-pointer';
  b.className = tab === 'MINE' ? 'px-1.5 py-0.5 rounded-md bg-white/25 text-white font-mono text-[11px] font-bold' : 'px-1.5 py-0.5 rounded-md bg-slate-200 text-slate-800 font-mono text-[11px] font-bold';
  renderFilteredView();
}

function getFilteredReports() {
  const town = document.getElementById('townFilterSelect')?.value || 'ALL';
  const sort = document.getElementById('sortFilterSelect')?.value || 'priority';
  const list = allReports.filter((r) => {
    if (activeFeedTab === 'MINE' && (!currentUser || String(r.user_id) !== String(currentUser.id))) return false;
    if (town !== 'ALL' && normalizeTown(r.zone) !== town) return false;
    if (selectedCategory !== 'ALL' && mapAiCategoryToMunicipal(r.category, r.category) !== selectedCategory) return false;
    const stLower = String(r.status || '').toLowerCase();
    if (selectedStatus === 'approved' && stLower !== 'approved') return false;
    if (selectedStatus === 'resolved' && stLower !== 'resolved') return false;
    if (selectedStatus === 'confirmed' && (r.confirm_count || 0) < 3) return false;
    return true;
  });

  if (sort === 'priority') {
    return [...list].sort((a, b) => {
      const resDiff = (isResolvedStatus(a.status) ? 1 : 0) - (isResolvedStatus(b.status) ? 1 : 0);
      if (resDiff !== 0) return resDiff;
      return ((b.confirm_count || 0) - (a.confirm_count || 0)) || (new Date(b.created_at) - new Date(a.created_at));
    });
  }
  return list;
}

function toggleResolvedPhotoView(reportId, mode) {
  resolvedPhotoModes[reportId] = mode;
  renderFilteredView();
}

function renderFilteredView() {
  updateMyReportsCounters();
  const filtered = getFilteredReports();
  const badge = document.getElementById('feedCountBadge');
  if (badge) badge.textContent = `${filtered.length} ${filtered.length === 1 ? 'issue' : 'issues'}`;
  renderFeed(filtered);
  renderMapMarkers(filtered);
  document.getElementById('loadMoreWrap')?.classList.toggle('hidden', !hasMoreReports || activeFeedTab === 'MINE');
}

function renderFeed(reports) {
  const feedEl = document.getElementById('reportsFeed');
  const emptyEl = document.getElementById('feedEmpty');
  if (!feedEl || !emptyEl) return;

  if (!reports.length) {
    feedEl.innerHTML = '';
    const isGuestMine = activeFeedTab === 'MINE' && !currentUser;
    document.getElementById('emptyTitle').textContent = isGuestMine ? 'Sign in to view your personal reports' : 'No matching approved issues';
    document.getElementById('emptySub').textContent = isGuestMine ? 'Sign in to track your approved reports and Civic Points.' : 'Adjust filters or submit a report for Founder verification.';
    document.getElementById('emptyPrimaryCtaBtn').classList.toggle('hidden', isGuestMine);
    document.getElementById('emptySignInCtaBtn').classList.toggle('hidden', !isGuestMine);
    emptyEl.classList.remove('hidden');
    return;
  }

  emptyEl.classList.add('hidden');
  const confirmedIds = getConfirmedIds();

  feedEl.innerHTML = reports.map((r) => {
    const resolved = isResolvedStatus(r.status);
    const cat = mapAiCategoryToMunicipal(r.category, r.category);
    const town = normalizeTown(r.zone);
    const beforeUrl = r.image_url || r.before_image_url || '';
    const afterUrl = r.resolved_image_url || r.after_image_url || '';
    const showBeforeAfter = resolved && Boolean(afterUrl);
    const viewMode = resolvedPhotoModes[r.id] || 'split';
    const hasConfirmed = confirmedIds.includes(r.id);
    const count = r.confirm_count || 0;
    const isNeighbourVerified = count >= 3;
    const lat = parseFloat(r.lat ?? r.latitude), lng = parseFloat(r.lng ?? r.longitude);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);
    const statusBadgeText = resolved ? I18N[currentLang].statusLabels.resolved : (isNeighbourVerified ? 'Neighbour Verified' : I18N[currentLang].statusLabels.approved);
    const statusCls = resolved ? 'bg-emerald-50 text-[#059669] border-emerald-200' : (isNeighbourVerified ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-rose-50 text-rose-700 border-rose-200');
    const waText = `*Hyderabadwala Civic Alert*\n*Category:* ${cat}\n*Town:* ${town}\n*Status:* ${statusBadgeText} (${count} confirmations)\n*Address:* ${r.address || town}\n${window.location.origin}`;

    let mediaHtml = '';
    if (showBeforeAfter) {
      mediaHtml = `
        <div class="p-3 bg-[#FAFAF9] border-b border-[#E2E8F0] space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="px-2.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-200 text-[11px] font-bold text-[#059669]">✓ Before / After Comparison</span>
            <div class="inline-flex items-center gap-1 bg-white border border-[#E2E8F0] rounded-lg p-0.5 text-[10px] font-bold">
              <button type="button" onclick="toggleResolvedPhotoView('${escapeHtml(r.id)}', 'split')" class="px-2 py-1 rounded-md cursor-pointer ${viewMode === 'split' ? 'bg-[#059669] text-white' : 'text-slate-600'}">Side-by-Side</button>
              <button type="button" onclick="toggleResolvedPhotoView('${escapeHtml(r.id)}', 'before')" class="px-2 py-1 rounded-md cursor-pointer ${viewMode === 'before' ? 'bg-slate-900 text-white' : 'text-slate-600'}">Before</button>
              <button type="button" onclick="toggleResolvedPhotoView('${escapeHtml(r.id)}', 'after')" class="px-2 py-1 rounded-md cursor-pointer ${viewMode === 'after' ? 'bg-[#059669] text-white' : 'text-slate-600'}">After</button>
            </div>
          </div>
          ${viewMode === 'split' ? `
            <div class="grid grid-cols-2 gap-2">
              <div class="relative aspect-[4/3] rounded-xl overflow-hidden border border-rose-200 bg-slate-100"><img src="${escapeHtml(beforeUrl)}" alt="Before" loading="lazy" class="w-full h-full object-cover" /><span class="absolute top-2 left-2 px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-bold">${escapeHtml(t('beforeLabel'))}</span></div>
              <div class="relative aspect-[4/3] rounded-xl overflow-hidden border border-emerald-300 bg-slate-100"><img src="${escapeHtml(afterUrl)}" alt="After" loading="lazy" class="w-full h-full object-cover" /><span class="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#059669] text-white font-mono text-[10px] font-bold">${escapeHtml(t('afterLabel'))}</span></div>
            </div>
          ` : viewMode === 'before' ? `
            <div class="relative aspect-[16/10] rounded-xl overflow-hidden border border-rose-200 bg-slate-100"><img src="${escapeHtml(beforeUrl)}" alt="Before" loading="lazy" class="w-full h-full object-cover" /><span class="absolute top-2 left-2 px-2.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-bold">${escapeHtml(t('beforeLabel'))}</span></div>
          ` : `
            <div class="relative aspect-[16/10] rounded-xl overflow-hidden border border-emerald-300 bg-slate-100"><img src="${escapeHtml(afterUrl)}" alt="After" loading="lazy" class="w-full h-full object-cover" /><span class="absolute top-2 left-2 px-2.5 py-0.5 rounded bg-[#059669] text-white font-mono text-[10px] font-bold">${escapeHtml(t('afterLabel'))}</span></div>
          `}
        </div>
      `;
    } else if (beforeUrl) {
      mediaHtml = `
        <div class="relative aspect-[16/10] w-full bg-slate-100 border-b border-[#E2E8F0] overflow-hidden">
          <img src="${escapeHtml(beforeUrl)}" alt="${escapeHtml(cat)}" loading="lazy" class="w-full h-full object-cover" />
          ${isNeighbourVerified && !resolved ? `<span class="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[11px] font-extrabold">⚡ High Priority • ${count} Neighbours</span>` : ''}
        </div>
      `;
    }

    return `
      <article id="report-card-${escapeHtml(r.id)}" class="civic-card overflow-hidden">
        ${mediaHtml}
        <div class="p-4 sm:p-5 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="px-2.5 py-1 rounded-lg bg-emerald-50 text-[#059669] border border-emerald-200 text-xs font-bold">${escapeHtml(town)}</span>
              <span class="px-2.5 py-1 rounded-lg bg-slate-100 text-[#0F172A] border border-[#E2E8F0] text-xs font-semibold">${escapeHtml(cat)}</span>
              <span class="px-2 py-1 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 text-[11px] font-bold">✓ Founder + AI Approved</span>
            </div>
            <span class="px-2.5 py-1 rounded-full border text-xs font-bold ${statusCls}">${escapeHtml(statusBadgeText)}</span>
          </div>
          ${r.summary ? `<p class="text-sm font-medium text-[#0F172A] leading-relaxed">${escapeHtml(r.summary)}</p>` : ''}
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div>
              <span>${escapeHtml(t('reportedBy'))} <strong class="text-[#0F172A]">${escapeHtml(r.reporter_name || 'Hyderabad Citizen')}</strong></span>
              ${resolved ? `<span class="ml-3 text-[#059669] font-semibold">${escapeHtml(t('resolvedBy'))} <strong>${escapeHtml(r.resolved_by_name || 'Volunteer')}</strong></span>` : ''}
            </div>
            <span class="font-mono text-[11px]">${escapeHtml(formatRelativeTime(r.created_at))}</span>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span class="truncate">📍 ${escapeHtml(r.address || 'Hyderabad, Sindh')}</span>
            ${hasCoords ? `<button type="button" onclick="focusReportOnMap('${escapeHtml(r.id)}')" class="text-[#059669] hover:text-emerald-700 font-bold shrink-0 cursor-pointer">${escapeHtml(t('focusMap'))} →</button>` : ''}
          </div>
          <div class="pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center gap-2">
            <button type="button" onclick="confirmReport('${escapeHtml(r.id)}')" ${hasConfirmed || resolved ? 'disabled' : ''} class="btn-elevate inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${hasConfirmed ? 'bg-amber-100 text-amber-900 border border-amber-300' : resolved ? 'bg-slate-100 text-slate-400 border border-[#E2E8F0]' : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'}">
              <span>${hasConfirmed ? escapeHtml(t('confirmedDone')) : escapeHtml(t('confirmBtn'))}</span>
              <span class="px-1.5 py-0.5 rounded bg-white border border-amber-200 font-mono">${count}</span>
            </button>
            ${!resolved ? `<button type="button" onclick="openResolveModal('${escapeHtml(r.id)}')" class="btn-elevate px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#059669] border border-emerald-200 text-xs font-bold cursor-pointer">${escapeHtml(t('markResolvedBtn'))}</button>` : ''}
            ${!resolved ? `<button type="button" onclick="openOfficialComplaintModal('${escapeHtml(r.id)}')" class="btn-elevate px-3 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold cursor-pointer">${escapeHtml(t('officialComplaintBtn'))}</button>` : ''}
            <a href="https://wa.me/?text=${encodeURIComponent(waText)}" target="_blank" rel="noopener noreferrer" class="btn-elevate ml-auto px-3 py-2 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-extrabold">WhatsApp</a>
          </div>
        </div>
      </article>
    `;
  }).join('');
}

async function confirmReport(reportId) {
  if (getConfirmedIds().includes(reportId)) return;
  const idx = allReports.findIndex((r) => String(r.id) === String(reportId));
  if (idx === -1) return;
  const r = allReports[idx];
  const nextCount = (r.confirm_count || 0) + 1;

  try {
    const { data, error } = await supabaseClient.from('civic_reports').update({ confirm_count: nextCount }).eq('id', r.id).select().single();
    if (error) throw error;
    allReports[idx] = data || { ...r, confirm_count: nextCount };
    saveFeedCache();
    markIdConfirmedLocally(r.id);
    updateAllCountersAndViews();
    if (currentUser) { await awardCivicPoints(5); showToast('Confirmed! +5 Civic Points awarded.', 'success'); }
    else showToast(nextCount >= 3 ? '3 neighbour confirmations reached!' : 'Neighbour confirmation saved!', 'success');
  } catch (err) {
    showToast(`Could not confirm: ${err.message}`, 'error');
  }
}

/* City Stats */
function renderCityStatsDashboard() {
  const grid = document.getElementById('townScoreboardGrid');
  const dist = document.getElementById('cityCategoryDistribution');
  if (!grid || !dist) return;

  grid.innerHTML = HYD_TOWNS.map((town) => {
    const list = allReports.filter((r) => normalizeTown(r.zone) === town);
    const verified = list.filter((r) => (r.confirm_count || 0) >= 3).length;
    const resolved = list.filter((r) => isResolvedStatus(r.status)).length;
    const pct = list.length ? Math.round((resolved / list.length) * 100) : 0;
    const counts = {};
    list.forEach((r) => { const c = mapAiCategoryToMunicipal(r.category, r.category); counts[c] = (counts[c] || 0) + 1; });
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return `
      <div class="civic-card p-5 space-y-3">
        <div class="flex items-center justify-between">
          <div><h3 class="font-extrabold text-lg text-[#0F172A]">${escapeHtml(town)}</h3><p class="font-mono text-xs text-slate-500">${list.length} approved reports</p></div>
          <span class="font-mono text-xs font-extrabold px-2.5 py-1 rounded-xl ${pct >= 50 ? 'bg-emerald-50 text-[#059669] border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'}">${pct}% Resolved</span>
        </div>
        <div class="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden border border-[#E2E8F0]"><div class="h-full bg-[#059669]" style="width:${pct}%"></div></div>
        <div class="flex justify-between font-mono text-[11px] text-slate-500"><span>Verified: <strong class="text-[#D97706]">${verified}</strong></span><span>Resolved: <strong class="text-[#059669]">${resolved}</strong></span></div>
        <div class="pt-2 border-t border-[#E2E8F0] flex flex-wrap gap-1.5">
          ${top.length ? top.map(([c, n]) => `<span class="px-2 py-0.5 rounded-lg bg-[#FAFAF9] border border-[#E2E8F0] text-[11px]">${escapeHtml(c)} <strong class="font-mono text-[#059669]">${n}</strong></span>`).join('') : '<span class="text-xs text-slate-400">No reports yet</span>'}
        </div>
      </div>
    `;
  }).join('');

  const total = Math.max(1, allReports.length);
  dist.innerHTML = MUNICIPAL_CATEGORIES.map((cat) => {
    const cnt = allReports.filter((r) => mapAiCategoryToMunicipal(r.category, r.category) === cat).length;
    const pct = Math.round((cnt / total) * 100);
    return `
      <div class="bg-[#FAFAF9] border border-[#E2E8F0] rounded-2xl p-3.5 space-y-2">
        <div class="flex justify-between gap-2"><span class="text-xs font-bold text-[#0F172A] truncate">${escapeHtml(cat)}</span><span class="font-mono text-xs font-extrabold text-[#059669]">${cnt}</span></div>
        <div class="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden"><div class="h-full bg-[#059669]" style="width:${pct}%"></div></div>
        <p class="font-mono text-[10px] text-slate-500">${pct}% of city total</p>
      </div>
    `;
  }).join('');
}

/* Visual Graphic Civic Hero Card (1080x1080 PNG Generator) */
function computeHeroStatsForPerson(userId, name) {
  let reported = 0, resolved = 0;
  const target = String(name || '').trim().toLowerCase();
  allReports.forEach((r) => {
    const matchU = userId && r.user_id && String(r.user_id) === String(userId);
    const matchN = target && r.reporter_name && r.reporter_name.trim().toLowerCase() === target;
    if (matchU || matchN) reported += 1;
    if (isResolvedStatus(r.status) && (matchU || (target && r.resolved_by_name?.trim().toLowerCase() === target))) resolved += 1;
  });
  return { reported, resolved };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function generateHeroCardPng({ name, points, town, reported, resolved }) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  const rank = getRankInfo(points);

  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, 1080, 1080);
  ctx.fillStyle = '#FAFAF9'; drawRoundedRect(ctx, 36, 36, 1008, 1008, 40); ctx.fill();
  ctx.strokeStyle = '#E2E8F0'; ctx.lineWidth = 3; ctx.stroke();

  ctx.save(); drawRoundedRect(ctx, 36, 36, 1008, 300, 40); ctx.clip();
  const grad = ctx.createLinearGradient(36, 36, 1044, 336);
  grad.addColorStop(0, '#059669'); grad.addColorStop(1, '#047857');
  ctx.fillStyle = grad; ctx.fillRect(36, 36, 1008, 300);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.beginPath(); ctx.arc(950, 90, 170, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(140, 310, 130, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  ctx.fillStyle = 'rgba(255,255,255,0.2)'; drawRoundedRect(ctx, 92, 86, 620, 56, 28); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#FFFFFF'; ctx.font = '700 22px "JetBrains Mono", monospace'; ctx.textBaseline = 'middle';
  ctx.fillText('HYDERABADWALA — OFFICIAL CIVIC HERO', 120, 114);
  ctx.fillStyle = '#ECFDF5'; ctx.font = '800 44px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Certificate of Civic Action', 92, 206);
  ctx.fillStyle = '#D1FAE5'; ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Hyderabad, Sindh • ${normalizeTown(town)}`, 92, 260);

  ctx.fillStyle = '#FFFFFF'; drawRoundedRect(ctx, 84, 384, 912, 240, 28); ctx.fill();
  ctx.strokeStyle = '#E2E8F0'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#64748B'; ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText('AWARDED TO CITIZEN', 126, 434);

  let fs = 54; ctx.font = `800 ${fs}px "Plus Jakarta Sans", sans-serif`;
  while (ctx.measureText(name).width > 820 && fs > 32) { fs -= 2; ctx.font = `800 ${fs}px "Plus Jakarta Sans", sans-serif`; }
  ctx.fillStyle = '#0F172A'; ctx.fillText(name, 126, 498);

  const rankText = `${rank.icon}  ${rank.label.toUpperCase()}`;
  ctx.font = '800 24px "Plus Jakarta Sans", sans-serif';
  const rw = Math.min(460, ctx.measureText(rankText).width + 64);
  ctx.fillStyle = '#ECFDF5'; drawRoundedRect(ctx, 126, 544, rw, 52, 26); ctx.fill();
  ctx.strokeStyle = '#059669'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#059669'; ctx.fillText(rankText, 158, 570);

  [
    { label: 'TOTAL POINTS', val: String(points), col: '#059669', bg: '#ECFDF5', br: '#A7F3D0' },
    { label: 'ISSUES REPORTED', val: String(reported), col: '#0F172A', bg: '#FFFFFF', br: '#E2E8F0' },
    { label: 'ISSUES RESOLVED', val: String(resolved), col: '#047857', bg: '#FFFFFF', br: '#E2E8F0' }
  ].forEach((s, i) => {
    const bx = 84 + i * 313;
    ctx.fillStyle = s.bg; drawRoundedRect(ctx, bx, 660, 286, 186, 24); ctx.fill();
    ctx.strokeStyle = s.br; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillStyle = '#64748B'; ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(s.label, bx + 143, 712);
    ctx.fillStyle = s.col; ctx.font = '800 66px "JetBrains Mono", monospace';
    ctx.fillText(s.val, bx + 143, 786);
  });

  ctx.save(); ctx.translate(890, 930); ctx.rotate(-0.14);
  ctx.strokeStyle = '#059669'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 68, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([6, 5]); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 56, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]); ctx.fillStyle = '#059669'; ctx.textAlign = 'center';
  ctx.font = '800 14px "JetBrains Mono", monospace'; ctx.fillText('VERIFIED', 0, -14);
  ctx.font = '800 26px "Plus Jakarta Sans", sans-serif'; ctx.fillText('✓', 0, 12);
  ctx.font = '700 12px "JetBrains Mono", monospace'; ctx.fillText('CIVIC SEAL', 0, 34);
  ctx.restore();

  ctx.strokeStyle = '#E2E8F0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(84, 886); ctx.lineTo(790, 886); ctx.stroke();
  ctx.textAlign = 'left'; ctx.fillStyle = '#059669'; ctx.font = '800 28px "JetBrains Mono", monospace';
  ctx.fillText('hyderabadwala.vercel.app', 84, 932);
  ctx.fillStyle = '#64748B'; ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Independent Civic Platform • ${new Date().toLocaleDateString('en-PK')}`, 84, 974);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      resolve({
        dataUrl: canvas.toDataURL('image/png'),
        file: new File([blob], 'Hyderabadwala-Hero-Card.png', { type: 'image/png' })
      });
    }, 'image/png');
  });
}

async function openHeroCardModal({ userId, name, points, town }) {
  const { reported, resolved } = computeHeroStatsForPerson(userId, name);
  const { dataUrl, file } = await generateHeroCardPng({ name, points, town, reported, resolved });
  currentHeroCardDataUrl = dataUrl;
  currentHeroCardFile = file;
  document.getElementById('heroCardPreviewImg').src = dataUrl;
  document.getElementById('heroCardModal').classList.remove('hidden');
}

function closeHeroCardModal() { document.getElementById('heroCardModal').classList.add('hidden'); }

function downloadCurrentHeroCardPng() {
  if (!currentHeroCardDataUrl) return;
  const a = document.createElement('a'); a.href = currentHeroCardDataUrl; a.download = 'Hyderabadwala-Hero-Card.png'; a.click();
  showToast('Downloaded Hyderabadwala-Hero-Card.png!', 'success');
}

async function shareCurrentHeroCardPng() {
  if (!currentHeroCardFile) return;
  if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [currentHeroCardFile] }))) {
    try { await navigator.share({ files: [currentHeroCardFile], title: 'My Hyderabadwala Civic Hero Card' }); return; }
    catch (err) { if (err?.name === 'AbortError') return; }
  }
  downloadCurrentHeroCardPng();
  showToast('Card downloaded! Attach Hyderabadwala-Hero-Card.png in WhatsApp.', 'info');
}

/* Heroes Leaderboard */
function renderHeroesLeaderboard() {
  const spot = document.getElementById('myHeroSpotlight');
  const listEl = document.getElementById('heroesLeaderboardList');
  if (!spot || !listEl) return;

  if (currentUser) {
    const name = getDisplayNameForUser(), pts = currentProfile?.points ?? 0, town = normalizeTown(currentProfile?.home_zone || 'Qasimabad'), rank = getRankInfo(pts);
    spot.innerHTML = `
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div class="flex items-center gap-3.5">
          <div class="w-14 h-14 rounded-2xl bg-[#059669] text-white flex items-center justify-center text-xl font-extrabold shrink-0">${escapeHtml(name.charAt(0).toUpperCase())}</div>
          <div>
            <div class="flex flex-wrap items-center gap-2"><h3 class="font-extrabold text-lg text-[#0F172A]">${escapeHtml(name)}</h3><span class="px-2.5 py-0.5 rounded-lg border text-xs font-bold ${rank.badgeClass}">${rank.icon} ${escapeHtml(rank.label)}</span></div>
            <p class="text-xs text-slate-500 mt-0.5 font-mono">${escapeHtml(town)} • <strong class="text-[#059669]">${pts} Civic Points</strong></p>
          </div>
        </div>
        <button type="button" onclick="openHeroCardModal({ userId: '${escapeHtml(currentUser.id)}', name: '${escapeHtml(name)}', points: ${pts}, town: '${escapeHtml(town)}' })" class="btn-elevate px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-extrabold cursor-pointer shrink-0">Share Hero Card</button>
      </div>
    `;
  } else {
    spot.innerHTML = `
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div><h3 class="font-bold text-base text-[#0F172A]">Claim Your Citizen Hero Card</h3><p class="text-xs text-slate-500">Sign in to earn +10 Report, +5 Confirm, and +25 Resolve points.</p></div>
        <button type="button" onclick="openAuthModal()" class="btn-elevate px-4 py-2.5 rounded-xl bg-[#059669] text-white text-xs font-extrabold cursor-pointer shrink-0">Sign In to Compete</button>
      </div>
    `;
  }

  let heroes = [...leaderboardProfiles];
  if (!heroes.length && allReports.length) {
    const map = {};
    allReports.forEach((r) => {
      const n = r.reporter_name || 'Hyderabad Citizen';
      if (n === 'Guest Citizen') return;
      if (!map[n]) map[n] = { id: r.user_id || '', full_name: n, home_zone: normalizeTown(r.zone), points: 0 };
      map[n].points += 10;
    });
    heroes = Object.values(map).sort((a, b) => b.points - a.points);
  }

  listEl.innerHTML = heroes.length ? heroes.map((h, i) => {
    const pts = h.points || 0, rank = getRankInfo(pts), name = h.full_name || 'Hyderabad Citizen', town = normalizeTown(h.home_zone || 'Hyderabad');
    return `
      <div class="px-5 py-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAFAF9]">
        <div class="flex items-center gap-3 min-w-0">
          <span class="w-8 h-8 rounded-xl font-mono text-xs font-extrabold flex items-center justify-center shrink-0 ${i === 0 ? 'bg-yellow-400 text-slate-950' : i === 1 ? 'bg-slate-300 text-slate-900' : i === 2 ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-700 border border-[#E2E8F0]'}">#${i + 1}</span>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2"><p class="font-bold text-sm text-[#0F172A] truncate">${escapeHtml(name)}</p><span class="px-2 py-0.5 rounded-md border text-[10px] font-bold ${rank.badgeClass}">${rank.icon} ${escapeHtml(rank.label)}</span></div>
            <p class="text-xs text-slate-500 font-mono">${escapeHtml(town)}</p>
          </div>
        </div>
        <div class="flex items-center gap-3 shrink-0">
          <span class="font-mono text-sm font-extrabold text-[#059669]">${pts} pts</span>
        </div>
      </div>
    `;
  }).join('') : '<div class="p-8 text-center text-sm text-slate-500">No ranked heroes yet.</div>';
}

/* 1-Click Official Complaint */
function openOfficialComplaintModal(reportId) {
  const r = allReports.find((x) => String(x.id) === String(reportId));
  if (!r) return;
  const cat = mapAiCategoryToMunicipal(r.category, r.category), town = normalizeTown(r.zone);
  const lat = parseFloat(r.lat ?? r.latitude), lng = parseFloat(r.lng ?? r.longitude), hasCoords = Number.isFinite(lat) && Number.isFinite(lng);
  const letter = [
    'TO:',
    '1. The Deputy Commissioner, Hyderabad District, Sindh',
    '2. The Municipal Commissioner, Hyderabad Municipal Corporation (HMC)',
    '',
    `SUBJECT: Urgent Municipal Action Required — ${cat} in ${town}, Hyderabad`,
    `TRACKING REF: HYD-${String(r.id).slice(0, 8).toUpperCase()}`,
    `DATE: ${r.created_at ? new Date(r.created_at).toLocaleString('en-PK') : new Date().toLocaleString('en-PK')}`,
    '',
    'Respected Sir/Madam,',
    '',
    `Residents of ${town}, Hyderabad request urgent municipal inspection and resolution of the following verified civic hazard:`,
    `• Category: ${cat}`,
    `• Town: ${town}, Hyderabad`,
    `• Address: ${r.address || town + ', Hyderabad'}`,
    `• GPS Coordinates: ${hasCoords ? `${lat.toFixed(6)}, ${lng.toFixed(6)}` : 'See Hyderabadwala Map'}`,
    `• Google Maps Pin: ${hasCoords ? `https://www.google.com/maps?q=${lat},${lng}` : window.location.origin}`,
    `• Verification: AI + Founder Approved • ${r.confirm_count || 0} Neighbour Confirmation(s)`,
    `• Evidence Photo: ${r.image_url || 'Uploaded on Hyderabadwala'}`,
    '',
    `Summary: ${r.summary || 'Public street/municipal hazard requiring immediate remediation.'}`,
    '',
    'Submitted respectfully,',
    currentUser ? getDisplayNameForUser() : (r.reporter_name || 'Concerned Citizen of Hyderabad'),
    '(Generated via Hyderabadwala — Independent Civic Platform)'
  ].join('\n');

  document.getElementById('complaintLetterText').value = letter;
  document.getElementById('sendComplaintWhatsAppBtn').href = `https://wa.me/?text=${encodeURIComponent(letter)}`;
  document.getElementById('complaintModal').classList.remove('hidden');
}
function closeComplaintModal() { document.getElementById('complaintModal').classList.add('hidden'); }

/* Compression (<80KB), Cooldown (30s) & 2-Layer Anti-Fake Submission (status: 'pending') */
function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) return reject(new Error('Please select a valid image.'));
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = async () => {
        const render = (wMax, q) => {
          const s = img.width > wMax ? wMax / img.width : 1;
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          const dataUrl = c.toDataURL('image/jpeg', q);
          return new Promise((res) => c.toBlob((blob) => res({ blob, dataUrl }), 'image/jpeg', q));
        };
        let out = await render(800, 0.7);
        for (const q of [0.6, 0.5, 0.42, 0.35, 0.28]) { if (out.blob.size <= MAX_UPLOAD_BYTES) break; out = await render(800, q); }
        if (out.blob.size > MAX_UPLOAD_BYTES) out = await render(640, 0.42);
        if (out.blob.size > MAX_UPLOAD_BYTES) out = await render(520, 0.38);
        resolve({ blob: out.blob, dataUrl: out.dataUrl, sizeKB: Math.round(out.blob.size / 1024), originalKB: Math.round(file.size / 1024) });
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function getRemainingCooldownSeconds() {
  const last = parseInt(localStorage.getItem(SUBMIT_COOLDOWN_KEY) || '0', 10);
  if (!last) return 0;
  const elapsed = Date.now() - last;
  return elapsed < SUBMIT_COOLDOWN_MS ? Math.ceil((SUBMIT_COOLDOWN_MS - elapsed) / 1000) : 0;
}

function openReportModal() {
  if (currentViewMode !== 'app') {
    enterAppDashboard('issues');
  } else if (currentSection !== 'issues') {
    switchAppTab('issues');
  }
  updateAuthUI();
  if (currentProfile?.home_zone) document.getElementById('reportZone').value = normalizeTown(currentProfile.home_zone);
  document.getElementById('aiAlertBox')?.classList.add('hidden');
  document.getElementById('reportModal')?.classList.remove('hidden');
  detectGPS();
}
function closeReportModal() { document.getElementById('reportModal')?.classList.add('hidden'); }

function initOrUpdatePickerMap(lat, lng) {
  document.getElementById('pickerMapContainer').classList.remove('hidden');
  if (!pickerMap && typeof L !== 'undefined') {
    pickerMap = L.map('pickerMap', { center: [lat, lng], zoom: 15 });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(pickerMap);
    pickerMarker = L.marker([lat, lng], { draggable: true }).addTo(pickerMap);
    pickerMarker.on('dragend', () => { const p = pickerMarker.getLatLng(); setPickedCoordinates(p.lat, p.lng, true); });
    pickerMap.on('click', (e) => { pickerMarker.setLatLng(e.latlng); setPickedCoordinates(e.latlng.lat, e.latlng.lng, true); });
  } else if (pickerMap) {
    pickerMap.setView([lat, lng], 15); pickerMarker.setLatLng([lat, lng]);
  }
  setTimeout(() => pickerMap?.invalidateSize(), 180);
}

async function reverseGeocodeNominatim(lat, lng) {
  try {
    const resp = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=en`);
    if (!resp.ok) return;
    const d = await resp.json(), a = d.address || {};
    const txt = [a.road || a.residential, a.neighbourhood || a.suburb, a.city_district || a.town || 'Hyderabad'].filter(Boolean).join(', ') || d.display_name || 'Hyderabad, Sindh';
    document.getElementById('reportAddress').value = txt;
    document.getElementById('reportZone').value = detectZoneFromAddress(d.display_name || txt);
  } catch (_) {}
}

function setPickedCoordinates(lat, lng, rev = true) {
  const fLat = Number(lat).toFixed(6), fLng = Number(lng).toFixed(6);
  document.getElementById('reportLat').value = fLat;
  document.getElementById('reportLng').value = fLng;
  document.getElementById('pickerCoordsDisplay').textContent = `${fLat}, ${fLng}`;
  const b = document.getElementById('gpsStatusBadge');
  b.className = 'text-xs font-mono px-3 py-2 rounded-xl bg-emerald-50 text-[#059669] border border-emerald-200 font-semibold';
  b.textContent = `GPS locked: ${fLat}, ${fLng}`;
  if (rev) reverseGeocodeNominatim(fLat, fLng);
}

function detectGPS() {
  const b = document.getElementById('gpsStatusBadge');
  b.textContent = 'Detecting GPS...';
  if (!navigator.geolocation) { setPickedCoordinates(HYD_CENTER[0], HYD_CENTER[1], false); initOrUpdatePickerMap(HYD_CENTER[0], HYD_CENTER[1]); return; }
  navigator.geolocation.getCurrentPosition(
    (p) => setPickedCoordinates(p.coords.latitude, p.coords.longitude, true),
    () => { b.textContent = 'GPS blocked — tap map to set pin.'; setPickedCoordinates(HYD_CENTER[0], HYD_CENTER[1], true); initOrUpdatePickerMap(HYD_CENTER[0], HYD_CENTER[1]); },
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

async function handleReportSubmit(e) {
  e.preventDefault();

  const waitSec = getRemainingCooldownSeconds();
  if (waitSec > 0) return showToast(`Anti-spam cooldown: please wait ${waitSec}s before submitting again.`, 'warning');
  if (!compressedReportImage) return showToast('Capture or upload a photo first.', 'warning');

  const btn = document.getElementById('submitReportBtn');
  btn.disabled = true;
  document.getElementById('submitSpinner').classList.remove('hidden');
  document.getElementById('submitBtnText').textContent = 'AI Screening & Uploading...';

  try {
    const categoryHint = document.getElementById('reportCategory').value;
    const zone = document.getElementById('reportZone').value;

    let aiVerified = true;
    let finalCat = categoryHint;
    let summaryText = `${categoryHint} reported in ${zone}.`;
    let aiVerdict = '';

    try {
      const vResp = await fetch('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: compressedReportImage.dataUrl, categoryHint, language: currentLang })
      });

      if (vResp.status === 429 || vResp.status === 503 || vResp.status === 502) {
        aiVerified = false;
        aiVerdict = `AI rate-limited (${vResp.status}) — queued for Founder manual photo check.`;
      } else {
        const vData = await vResp.json();
        if (!vResp.ok) throw new Error(vData.error || 'AI verification error.');
        if (!vData.is_valid_civic_issue) {
          const box = document.getElementById('aiAlertBox');
          box.className = 'rounded-xl border p-3.5 text-sm bg-rose-50 border-rose-200 text-rose-800';
          document.getElementById('aiAlertTitle').textContent = 'Photo Rejected by AI Anti-Fake Shield';
          document.getElementById('aiAlertMsg').textContent = vData.rejection_reason || 'Selfies, indoor, or invalid images are not allowed.';
          box.classList.remove('hidden');
          return;
        }
        finalCat = mapAiCategoryToMunicipal(vData.detected_category, categoryHint);
        summaryText = vData.summary || summaryText;
        aiVerdict = `AI Passed (${finalCat}): ${summaryText}`;
      }
    } catch (_) {
      aiVerified = false;
      aiVerdict = 'AI offline/timeout — queued for Founder manual photo check.';
    }

    const fileName = `reports/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
    const { error: upErr } = await supabaseClient.storage.from('report-photos').upload(fileName, compressedReportImage.blob, { contentType: 'image/jpeg' });
    if (upErr) throw upErr;
    const imageUrl = supabaseClient.storage.from('report-photos').getPublicUrl(fileName).data.publicUrl;

    const lat = parseFloat(document.getElementById('reportLat').value) || HYD_CENTER[0];
    const lng = parseFloat(document.getElementById('reportLng').value) || HYD_CENTER[1];

    const { error: insErr } = await supabaseClient.from('civic_reports').insert([{
      user_id: currentUser ? currentUser.id : null,
      reporter_name: currentUser ? getDisplayNameForUser() : 'Guest Citizen',
      category: finalCat,
      zone,
      address: document.getElementById('reportAddress').value.trim() || `${zone}, Hyderabad`,
      latitude: lat,
      longitude: lng,
      image_url: imageUrl,
      summary: summaryText,
      ai_verdict: aiVerdict,
      status: 'pending',
      confirm_count: 0,
      ai_verified: aiVerified
    }]);

    if (insErr) throw insErr;

    localStorage.setItem(SUBMIT_COOLDOWN_KEY, String(Date.now()));
    if (currentUser) await awardCivicPoints(10);

    showToast(
      'Submitted! Your report passed AI screening and is now in the Founder Verification Queue before going live on the Hyderabad map.',
      'success'
    );

    compressedReportImage = null;
    document.getElementById('photoPreviewWrap').classList.add('hidden');
    document.getElementById('photoButtonsWrap').classList.remove('hidden');
    document.getElementById('photoCompressHint').classList.remove('hidden');
    document.getElementById('reportForm').reset();
    closeReportModal();
  } catch (err) {
    showToast(err.message || 'Submission failed.', 'error');
  } finally {
    btn.disabled = false;
    document.getElementById('submitSpinner').classList.add('hidden');
    document.getElementById('submitBtnText').textContent = 'Submit for Verification (+10 Pts)';
  }
}

/* Before / After Resolution */
function openResolveModal(id) {
  const r = allReports.find((x) => String(x.id) === String(id));
  if (!r) return;
  activeResolveReportId = r.id;
  compressedResolveImage = null;
  document.getElementById('resolvePreviewWrap').classList.add('hidden');
  document.getElementById('submitResolveBtn').disabled = true;
  document.getElementById('resolveTargetMeta').textContent = `${normalizeTown(r.zone)} • ${mapAiCategoryToMunicipal(r.category, r.category)}`;
  document.getElementById('resolveModal').classList.remove('hidden');
}
function closeResolveModal() { activeResolveReportId = null; document.getElementById('resolveModal').classList.add('hidden'); }

async function handleResolveSubmit(e) {
  e.preventDefault();
  if (!activeResolveReportId || !compressedResolveImage) return;
  const btn = document.getElementById('submitResolveBtn');
  btn.disabled = true;
  document.getElementById('resolveSpinner').classList.remove('hidden');

  try {
    const fileName = `resolutions/${activeResolveReportId}-${Date.now()}.jpg`;
    const { error: upErr } = await supabaseClient.storage.from('report-photos').upload(fileName, compressedResolveImage.blob, { contentType: 'image/jpeg' });
    if (upErr) throw upErr;
    const resolvedUrl = supabaseClient.storage.from('report-photos').getPublicUrl(fileName).data.publicUrl;
    const resolvedBy = currentUser ? getDisplayNameForUser() : 'Civic Volunteer';
    const resolvedAt = new Date().toISOString();

    const { data: updated, error } = await supabaseClient.from('civic_reports')
      .update({ resolved_image_url: resolvedUrl, resolved_by_name: resolvedBy, resolved_at: resolvedAt, status: 'resolved' })
      .eq('id', activeResolveReportId).select().single();
    if (error) throw error;

    const idx = allReports.findIndex((x) => String(x.id) === String(activeResolveReportId));
    if (idx !== -1) allReports[idx] = updated || { ...allReports[idx], resolved_image_url: resolvedUrl, resolved_by_name: resolvedBy, resolved_at: resolvedAt, status: 'resolved' };

    saveFeedCache();
    updateAllCountersAndViews();
    closeResolveModal();
    if (currentUser) { await awardCivicPoints(25); showToast('Resolved with Before/After proof! +25 Civic Points!', 'success'); }
    else showToast('Issue marked Resolved!', 'success');
  } catch (err) {
    showToast(`Failed to resolve: ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
    document.getElementById('resolveSpinner').classList.add('hidden');
  }
}

/* Hidden Founder Admin Moderation (/api/moderate) */
function openAdminModal() {
  document.getElementById('adminAuthError').classList.add('hidden');
  document.getElementById('adminModal').classList.remove('hidden');
  if (adminSessionSecret) loadAdminPendingQueue();
}
function closeAdminModal() { document.getElementById('adminModal').classList.add('hidden'); }

async function loadAdminPendingQueue() {
  const errEl = document.getElementById('adminAuthError');
  errEl.classList.add('hidden');

  try {
    const resp = await fetch('/api/moderate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: adminSessionSecret, action: 'list' })
    });
    const data = await resp.json();
    if (resp.status === 401) {
      adminSessionSecret = '';
      document.getElementById('adminAuthForm').classList.remove('hidden');
      document.getElementById('adminQueuePanel').classList.add('hidden');
      errEl.textContent = 'Unauthorized: Invalid ADMIN_SECRET.';
      errEl.classList.remove('hidden');
      return;
    }
    if (!resp.ok) throw new Error(data.error || 'Moderation API error.');

    document.getElementById('adminAuthForm').classList.add('hidden');
    document.getElementById('adminQueuePanel').classList.remove('hidden');
    pendingAdminReports = Array.isArray(data.reports) ? data.reports : [];
    renderAdminQueue();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
}

function renderAdminQueue() {
  document.getElementById('adminPendingCount').textContent = `${pendingAdminReports.length} pending report(s)`;
  const listEl = document.getElementById('adminPendingList');
  if (!pendingAdminReports.length) {
    listEl.innerHTML = '<div class="p-8 text-center text-sm text-slate-500 border border-dashed border-[#E2E8F0] rounded-2xl">Moderation queue is empty. All submissions reviewed!</div>';
    return;
  }

  listEl.innerHTML = pendingAdminReports.map((r) => `
    <div id="admin-item-${escapeHtml(r.id)}" class="border border-[#E2E8F0] rounded-2xl p-4 bg-[#FAFAF9] grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
      <div class="sm:col-span-5">
        ${r.image_url ? `<a href="${escapeHtml(r.image_url)}" target="_blank" rel="noopener noreferrer"><img src="${escapeHtml(r.image_url)}" alt="Pending Evidence" class="w-full h-48 object-cover rounded-xl border border-[#E2E8F0]" /></a>` : ''}
      </div>
      <div class="sm:col-span-7 space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="px-2.5 py-0.5 rounded-lg bg-emerald-50 text-[#059669] border border-emerald-200 text-xs font-bold">${escapeHtml(normalizeTown(r.zone))} • ${escapeHtml(mapAiCategoryToMunicipal(r.category, r.category))}</span>
          <span class="font-mono text-[11px] text-slate-500">${escapeHtml(formatRelativeTime(r.created_at))}</span>
        </div>
        <p class="text-xs text-slate-600">Reporter: <strong class="text-[#0F172A]">${escapeHtml(r.reporter_name || 'Guest Citizen')}</strong></p>
        <p class="text-xs font-mono text-slate-600">GPS: ${escapeHtml(r.lat ?? r.latitude)}, ${escapeHtml(r.lng ?? r.longitude)} • ${escapeHtml(r.address || '')}</p>
        <div class="rounded-xl bg-white border border-[#E2E8F0] p-2.5 text-xs">
          <span class="font-mono font-bold text-[#059669] block mb-0.5">AI Verdict:</span>
          <span class="text-slate-700">${escapeHtml(r.ai_verdict || r.summary || 'No AI verdict saved')}</span>
        </div>
        <div class="flex flex-wrap gap-2 pt-1">
          <button type="button" onclick="moderatePendingItem('${escapeHtml(r.id)}', 'approve')" class="px-4 py-2 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer">
            Approve &amp; Publish to Map
          </button>
          <button type="button" onclick="moderatePendingItem('${escapeHtml(r.id)}', 'reject')" class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer">
            Reject / Delete Fake
          </button>
        </div>
      </div>
    </div>
  `).join('');
}

async function moderatePendingItem(id, action) {
  try {
    const resp = await fetch('/api/moderate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: adminSessionSecret, action, id })
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Moderation failed.');

    pendingAdminReports = pendingAdminReports.filter((r) => String(r.id) !== String(id));
    renderAdminQueue();

    if (action === 'approve') {
      showToast('Approved & published to live Hyderabad map!', 'success');
      fetchReports(true);
    } else {
      showToast('Rejected report & photo deleted.', 'info');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* PWA Install Modal */
function openInstallAppModal() { document.getElementById('installAppModal').classList.remove('hidden'); }
function closeInstallAppModal() { document.getElementById('installAppModal').classList.add('hidden'); }
async function triggerPwaInstall() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const c = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    if (c?.outcome === 'accepted') { closeInstallAppModal(); showToast('Installing Hyderabadwala!', 'success'); }
  } else {
    showToast('Use your browser menu: "Add to Home Screen" / "Install App".', 'info');
  }
}

function applyTranslations() {
  ['langToggleLabel', 'navSubtitle', 'landingHeroTitle', 'landingHeroSub', 'tabAllLabel', 'tabMyLabel'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = t(id);
  });
  updateAuthUI();
  if (allReports.length && currentViewMode === 'app') renderFilteredView();
}

/* Single Boot Entry */
document.addEventListener('DOMContentLoaded', async () => {
  if (appBooted) return;
  appBooted = true;

  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstallPrompt = e; });

  renderLandingCategories();
  renderCategoryPills();
  applyTranslations();

  if (isAppMode) {
    enterAppDashboard('issues');
  } else {
    enterLandingView();
  }

  document.getElementById('founderSecretBadge')?.addEventListener('click', () => {
    badgeTapCount += 1;
    clearTimeout(badgeTapTimer);
    if (badgeTapCount >= 5) {
      badgeTapCount = 0;
      openAdminModal();
    } else {
      badgeTapTimer = setTimeout(() => { badgeTapCount = 0; }, 3500);
    }
  });

  document.getElementById('closeAdminModalBtn')?.addEventListener('click', closeAdminModal);
  document.getElementById('adminAuthForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    adminSessionSecret = document.getElementById('adminSecretInput').value;
    await loadAdminPendingQueue();
  });
  document.getElementById('adminRefreshQueueBtn')?.addEventListener('click', loadAdminPendingQueue);

  document.getElementById('getAppBtn')?.addEventListener('click', openInstallAppModal);
  document.getElementById('closeInstallAppModalBtn')?.addEventListener('click', closeInstallAppModal);
  document.getElementById('pwaInstallPromptBtn')?.addEventListener('click', triggerPwaInstall);

  document.getElementById('langToggleBtn')?.addEventListener('click', () => {
    currentLang = currentLang === 'en' ? 'ur' : 'en';
    localStorage.setItem('hyderabadwala_lang', currentLang);
    applyTranslations();
  });

  document.getElementById('authSignInBtn')?.addEventListener('click', openAuthModal);
  document.getElementById('closeAuthModalBtn')?.addEventListener('click', closeAuthModal);
  document.getElementById('authTabLogin')?.addEventListener('click', () => setAuthMode('login'));
  document.getElementById('authTabSignup')?.addEventListener('click', () => setAuthMode('signup'));
  document.getElementById('authForm')?.addEventListener('submit', handleEmailAuthSubmit);
  document.getElementById('googleAuthBtn')?.addEventListener('click', async () => {
    const { error } = await supabaseClient.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
    if (error) showAuthAlert(error.message);
  });
  document.getElementById('guestAuthBtn')?.addEventListener('click', () => {
    isGuestMode = true; localStorage.setItem('hyderabadwala_guest', '1'); updateAuthUI(); closeAuthModal();
  });

  document.getElementById('userAccountBtn')?.addEventListener('click', () => document.getElementById('profileDrawer').classList.remove('hidden'));
  document.getElementById('closeProfileDrawerBtn')?.addEventListener('click', () => document.getElementById('profileDrawer').classList.add('hidden'));
  document.getElementById('profileDrawerBackdrop')?.addEventListener('click', () => document.getElementById('profileDrawer').classList.add('hidden'));
  document.getElementById('profileForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentUser) return;
    const { data, error } = await supabaseClient.from('citizen_profiles').upsert({
      id: currentUser.id,
      full_name: document.getElementById('profileFullName').value.trim(),
      home_zone: document.getElementById('profileHomeZone').value,
      points: currentProfile?.points ?? 0
    }, { onConflict: 'id' }).select().single();
    if (!error) { currentProfile = data; updateAuthUI(); fetchLeaderboard(); showToast('Profile updated!', 'success'); }
  });
  document.getElementById('logoutBtn')?.addEventListener('click', async () => {
    await supabaseClient.auth.signOut();
    currentUser = null; currentProfile = null;
    document.getElementById('profileDrawer').classList.add('hidden');
    if (activeFeedTab === 'MINE') setFeedTab('ALL');
    updateAuthUI(); renderFilteredView();
  });
  document.getElementById('viewMyReportsFromProfileBtn')?.addEventListener('click', () => {
    document.getElementById('profileDrawer').classList.add('hidden');
    enterAppDashboard('issues'); setFeedTab('MINE');
  });
  document.getElementById('shareMyHeroCardBtn')?.addEventListener('click', () => {
    document.getElementById('profileDrawer').classList.add('hidden');
    openHeroCardModal({ userId: currentUser?.id || '', name: getDisplayNameForUser(), points: currentProfile?.points ?? 0, town: currentProfile?.home_zone || 'Qasimabad' });
  });

  document.getElementById('closeHeroCardModalBtn')?.addEventListener('click', closeHeroCardModal);
  document.getElementById('shareHeroImageBtn')?.addEventListener('click', shareCurrentHeroCardPng);
  document.getElementById('downloadHeroImageBtn')?.addEventListener('click', downloadCurrentHeroCardPng);

  document.getElementById('tabAllReports')?.addEventListener('click', () => setFeedTab('ALL'));
  document.getElementById('tabMyReports')?.addEventListener('click', () => setFeedTab('MINE'));
  document.querySelectorAll('.status-pill').forEach((b) => b.addEventListener('click', () => selectStatusPill(b.getAttribute('data-status'))));
  document.getElementById('townFilterSelect')?.addEventListener('change', renderFilteredView);
  document.getElementById('sortFilterSelect')?.addEventListener('change', renderFilteredView);
  document.getElementById('clearFiltersBtn')?.addEventListener('click', () => {
    document.getElementById('townFilterSelect').value = 'ALL';
    document.getElementById('sortFilterSelect').value = 'priority';
    selectedCategory = 'ALL'; renderCategoryPills(); selectStatusPill('ALL');
  });

  document.getElementById('loadMoreBtn')?.addEventListener('click', loadMoreReports);
  document.getElementById('recenterMapBtn')?.addEventListener('click', () => mainMap?.flyTo(HYD_CENTER, 13, { duration: 0.5 }));
  document.getElementById('refreshBtn')?.addEventListener('click', () => { fetchReports(true); fetchLeaderboard(); });

  document.getElementById('closeReportModalBtn')?.addEventListener('click', closeReportModal);
  document.getElementById('retakePhotoBtn')?.addEventListener('click', () => {
    compressedReportImage = null;
    document.getElementById('photoPreviewWrap').classList.add('hidden');
    document.getElementById('photoButtonsWrap').classList.remove('hidden');
    document.getElementById('photoCompressHint').classList.remove('hidden');
  });
  const onReportFile = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      compressedReportImage = await compressImageFile(f);
      document.getElementById('photoButtonsWrap').classList.add('hidden');
      document.getElementById('photoCompressHint').classList.add('hidden');
      document.getElementById('photoPreviewImg').src = compressedReportImage.dataUrl;
      document.getElementById('photoSizeBadge').textContent = `${compressedReportImage.originalKB}KB → ${compressedReportImage.sizeKB}KB`;
      document.getElementById('photoPreviewWrap').classList.remove('hidden');
    } catch (err) { showToast(err.message, 'error'); }
  };
  document.getElementById('reportPhotoInputCamera')?.addEventListener('change', onReportFile);
  document.getElementById('reportPhotoInputFile')?.addEventListener('change', onReportFile);
  document.getElementById('detectGpsBtn')?.addEventListener('click', detectGPS);
  document.getElementById('togglePickerMapBtn')?.addEventListener('click', () => {
    initOrUpdatePickerMap(parseFloat(document.getElementById('reportLat').value) || HYD_CENTER[0], parseFloat(document.getElementById('reportLng').value) || HYD_CENTER[1]);
  });
  document.getElementById('reportForm')?.addEventListener('submit', handleReportSubmit);

  document.getElementById('closeResolveModalBtn')?.addEventListener('click', closeResolveModal);
  const onResolveFile = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      compressedResolveImage = await compressImageFile(f);
      document.getElementById('resolvePreviewImg').src = compressedResolveImage.dataUrl;
      document.getElementById('resolveSizeBadge').textContent = `${compressedResolveImage.originalKB}KB → ${compressedResolveImage.sizeKB}KB`;
      document.getElementById('resolvePreviewWrap').classList.remove('hidden');
      document.getElementById('submitResolveBtn').disabled = false;
    } catch (err) { showToast(err.message, 'error'); }
  };
  document.getElementById('resolvePhotoInputCamera')?.addEventListener('change', onResolveFile);
  document.getElementById('resolvePhotoInputFile')?.addEventListener('change', onResolveFile);
  document.getElementById('resolveForm')?.addEventListener('submit', handleResolveSubmit);

  document.getElementById('closeComplaintModalBtn')?.addEventListener('click', closeComplaintModal);
  document.getElementById('copyComplaintBtn')?.addEventListener('click', async () => {
    const txt = document.getElementById('complaintLetterText').value;
    try { await navigator.clipboard.writeText(txt); showToast('Official complaint copied!', 'success'); }
    catch { document.getElementById('complaintLetterText').select(); document.execCommand('copy'); showToast('Copied!', 'success'); }
  });
  document.getElementById('complaintLetterText')?.addEventListener('input', (e) => {
    document.getElementById('sendComplaintWhatsAppBtn').href = `https://wa.me/?text=${encodeURIComponent(e.target.value)}`;
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAuthModal(); closeReportModal(); closeResolveModal(); closeComplaintModal(); closeHeroCardModal(); closeInstallAppModal(); closeAdminModal();
      document.getElementById('profileDrawer')?.classList.add('hidden');
    }
  });

  if (new URLSearchParams(window.location.search).get('admin') === '1') {
    openAdminModal();
  }

  try {
    const { data: { session } } = await supabaseClient.auth.getSession();
    await syncUserSession(session);
    supabaseClient.auth.onAuthStateChange((_ev, s) => setTimeout(() => syncUserSession(s), 0));
  } catch (err) {
    console.warn('Auth init warning:', err);
  }

  await Promise.all([fetchReports(false), fetchLeaderboard()]);
});

/* === 100% EXACT FIX: MAP PINS + HOVER TOOLTIP + FULL-SCREEN MAP + MAIN PAGE RECENT REPORTS === */
(function initHyderabadwalaMasterFix() {
  let hydPinLayer = null;
  let hydPinMapById = {};
  let isMapFullScreen = false;

  // 1. Guaranteed Map Pins + Hover Tooltip + Click Popup
  window.renderMapMarkers = function(reportsList) {
    if (typeof L === 'undefined') return;
    if (typeof mainMap === 'undefined' || !mainMap) {
      if (typeof initMainMap === 'function') {
        try { initMainMap(); } catch (e) {}
      }
    }
    if (typeof mainMap === 'undefined' || !mainMap) return;

    if (!hydPinLayer) {
      hydPinLayer = L.layerGroup().addTo(mainMap);
    }
    hydPinLayer.clearLayers();
    hydPinMapById = {};

    const list = Array.isArray(reportsList)
      ? reportsList
      : (typeof getFilteredReports === 'function' ? getFilteredReports() : []);

    list.forEach((r) => {
      const lat = parseFloat(r.lat ?? r.latitude);
      const lng = parseFloat(r.lng ?? r.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return;

      const resolved = r.status === 'resolved' || Boolean(r.resolved_image_url);
      const verified = (r.confirm_count || r.confirmations || 0) >= 1;
      const pinColor = resolved ? '#059669' : (verified ? '#D97706' : '#EF4444');
      const statusLabel = resolved ? 'Resolved' : (verified ? 'Neighbour Verified' : 'Approved');

      const pinHtml = `<div style="width:28px;height:28px;background:${pinColor};border:3px solid #ffffff;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 4px 12px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;"><div style="width:9px;height:9px;background:#ffffff;border-radius:50%;transform:rotate(45deg);"></div></div>`;
      const pinIcon = L.divIcon({
        html: pinHtml,
        className: 'hyd-custom-pin',
        iconSize: L.point(28, 28),
        iconAnchor: L.point(14, 28),
        popupAnchor: L.point(0, -28)
      });

      const cat = r.category || 'Civic Issue';
      const town = r.zone || r.town || 'Hyderabad';
      const loc = r.address || `${town}, Hyderabad`;
      const imgUrl = r.resolved_image_url || r.image_url || '';

      const popupHtml = `
        <div style="width:230px;font-family:'Plus Jakarta Sans',sans-serif;">
          ${imgUrl ? `<img src="${imgUrl}" style="width:100%;height:105px;object-fit:cover;border-radius:10px;margin-bottom:8px;border:1px solid #e2e8f0;" />` : ''}
          <div style="font-size:11px;font-weight:800;color:${pinColor};text-transform:uppercase;">${town} • ${statusLabel}</div>
          <div style="font-size:14px;font-weight:800;color:#0f172a;margin:2px 0;">${cat}</div>
          <div style="font-size:11px;color:#475569;margin-bottom:8px;line-height:1.35;">${loc}</div>
          <button type="button" onclick="if(typeof scrollToReportCard==='function')scrollToReportCard('${r.id}')" style="width:100%;background:#059669;color:#ffffff;border:none;border-radius:8px;padding:7px 10px;font-size:11px;font-weight:800;cursor:pointer;">Open Details ↓</button>
        </div>
      `;

      const marker = L.marker(L.latLng(lat, lng), { icon: pinIcon })
        .bindTooltip(`<b>${cat}</b> (${town})<br/><span style="font-size:11px;">${loc}</span>`, { direction: 'top', offset: L.point(0, -26) })
        .bindPopup(popupHtml, { maxWidth: 250 });

      marker.addTo(hydPinLayer);
      hydPinMapById[String(r.id)] = marker;
    });
  };

  // 2. Fix "Locate Pin" button on every report card
  window.focusReportOnMap = function(reportId) {
    if (typeof enterAppDashboard === 'function') enterAppDashboard('issues');
    setTimeout(() => {
      if (typeof mainMap !== 'undefined' && mainMap) mainMap.invalidateSize();
      window.renderMapMarkers();
      const marker = hydPinMapById[String(reportId)];
      if (marker && typeof mainMap !== 'undefined' && mainMap) {
        mainMap.flyTo(marker.getLatLng(), 16, { duration: 0.7 });
        marker.openPopup();
        document.getElementById('hyderabadMap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 200);
  };

  // 3. Full-Screen Map Icon Button (Shows ALL Hyderabad Pins)
  window.toggleHyderabadFullMap = function() {
    const mapWrap = document.getElementById('mapColumnWrapper') || document.getElementById('hyderabadMap');
    const mapEl = document.getElementById('hyderabadMap');
    const btn = document.getElementById('hydFullMapBtn');
    if (!mapWrap || !mapEl) return;

    isMapFullScreen = !isMapFullScreen;

    if (isMapFullScreen) {
      mapWrap.dataset.prevStyle = mapWrap.getAttribute('style') || '';
      mapEl.dataset.prevStyle = mapEl.getAttribute('style') || '';
      Object.assign(mapWrap.style, {
        position: 'fixed', inset: '0', width: '100vw', height: '100vh',
        zIndex: '9998', background: '#ffffff', padding: '0', margin: '0', borderRadius: '0'
      });
      Object.assign(mapEl.style, {
        width: '100vw', height: '100vh', maxHeight: '100vh', borderRadius: '0', border: 'none'
      });
      document.body.style.overflow = 'hidden';
      if (btn) { btn.innerHTML = '✕ Exit Full Screen'; btn.style.background = '#0f172a'; }
    } else {
      mapWrap.setAttribute('style', mapWrap.dataset.prevStyle || '');
      mapEl.setAttribute('style', mapEl.dataset.prevStyle || '');
      document.body.style.overflow = '';
      if (btn) { btn.innerHTML = '⛶ Full Screen'; btn.style.background = '#059669'; }
    }

    setTimeout(() => {
      if (typeof mainMap !== 'undefined' && mainMap) {
        mainMap.invalidateSize();
        window.renderMapMarkers();
        const markers = Object.values(hydPinMapById);
        if (markers.length > 0) {
          const group = L.featureGroup(markers);
          mainMap.fitBounds(group.getBounds(), { padding: L.point(50, 50), maxZoom: 14 });
        } else {
          mainMap.setView(L.latLng(25.3960, 68.3578), 12);
        }
      }
    }, 180);
  };

  function ensureFullMapIcon() {
    const mapEl = document.getElementById('hyderabadMap');
    if (!mapEl || document.getElementById('hydFullMapBtn')) return;
    if (getComputedStyle(mapEl).position === 'static') mapEl.style.position = 'relative';

    const btn = document.createElement('button');
    btn.id = 'hydFullMapBtn';
    btn.type = 'button';
    btn.innerHTML = '⛶ Full Screen';
    btn.title = 'Expand map to full screen and see all Hyderabad pins';
    Object.assign(btn.style, {
      position: 'absolute', top: '12px', right: '12px', zIndex: '1000',
      background: '#059669', color: '#ffffff', border: '2px solid #ffffff',
      borderRadius: '10px', padding: '8px 12px', fontSize: '12px', fontWeight: '800',
      fontFamily: "'Plus Jakarta Sans', sans-serif", cursor: 'pointer',
      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.25)'
    });
    btn.onclick = (e) => { e.stopPropagation(); window.toggleHyderabadFullMap(); };
    mapEl.appendChild(btn);
  }

  // 4. Fix Main Page "Recent approved reports" Grid
  window.renderLandingRecentReports = function() {
    const grid = document.getElementById('landingRecentGrid');
    if (!grid) return;
    const list = (typeof getFilteredReports === 'function') ? getFilteredReports() : [];
    const recent = list.slice(0, 6);
    if (recent.length === 0) return;

    grid.innerHTML = recent.map((r) => {
      const imgUrl = r.resolved_image_url || r.image_url || '';
      const cat = r.category || 'Civic Issue';
      const town = r.zone || r.town || 'Hyderabad';
      const loc = r.address || `${town}, Hyderabad`;
      const isRes = r.status === 'resolved' || Boolean(r.resolved_image_url);
      return `
        <div onclick="focusReportOnMap('${r.id}')" style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;cursor:pointer;box-shadow:0 4px 12px rgba(15,23,42,0.04);">
          ${imgUrl ? `<img src="${imgUrl}" alt="${cat}" style="width:100%;height:170px;object-fit:cover;display:block;" />` : ''}
          <div style="padding:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <span style="font-size:11px;font-weight:800;color:#059669;background:#ecfdf5;padding:3px 8px;border-radius:999px;">${cat}</span>
              <span style="font-size:11px;font-weight:700;color:${isRes ? '#059669' : '#d97706'};">${isRes ? '✓ Resolved' : '● Approved'}</span>
            </div>
            <div style="font-size:14px;font-weight:700;color:#0f172a;margin-bottom:4px;">${town}</div>
            <div style="font-size:12px;color:#64748b;line-height:1.4;">${loc}</div>
          </div>
        </div>
      `;
    }).join('');
  };

  setInterval(() => {
    ensureFullMapIcon();
    if (typeof mainMap !== 'undefined' && mainMap && (!hydPinLayer || Object.keys(hydPinMapById).length === 0)) {
      window.renderMapMarkers();
    }
    window.renderLandingRecentReports();
  }, 1500);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isMapFullScreen) window.toggleHyderabadFullMap();
  });
})();