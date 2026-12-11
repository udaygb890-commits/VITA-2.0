const sidebar = document.getElementById('workspace-sidebar');
const topbar = document.getElementById('workspace-topbar');
const main = document.getElementById('workspace-main');
const overview = document.getElementById('overview');
const settings = document.getElementById('settings');

const icons = {
  mark: '<path d="M2 12h5l3-7 4 14 3-7h5"/>',
  overview: '<rect x="3" y="3" width="7" height="7" rx="1.3"/><rect x="14" y="3" width="7" height="7" rx="1.3"/><rect x="3" y="14" width="7" height="7" rx="1.3"/><rect x="14" y="14" width="7" height="7" rx="1.3"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8"/>',
  timeline: '<circle cx="5" cy="5" r="1.5"/><circle cx="5" cy="12" r="1.5"/><circle cx="5" cy="19" r="1.5"/><path d="M5 6.5v4m0 3v4M10 5h10m-10 7h7m-7 7h10"/>',
  wearable: '<rect x="6" y="6" width="12" height="12" rx="3"/><path d="m8 6 1-4h6l1 4m-8 12 1 4h6l1-4m-6-6h4"/>',
  shield: '<path d="M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10z"/><path d="M9 12h6m-3-3v6"/>',
  document: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8m-8 4h8"/>',
  research: '<path d="M3 3v18h18M8 16v-3m5 3V9m5 7V5"/>',
  report: '<rect x="5" y="4" width="14" height="18" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6m-6 4h6m-6 4h4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 1.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-2.6V20a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1-1.8-1.8.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1h-.2v-2.6h.2A1.7 1.7 0 0 0 8 10.4a1.7 1.7 0 0 0-.3-1.9l-.1-.1 1.8-1.8.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.6v-.2H15v.2A1.7 1.7 0 0 0 16 7a1.7 1.7 0 0 0 1.9-.3l.1-.1 1.8 1.8-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2V14H21a1.7 1.7 0 0 0-1.6 1z" transform="translate(-1.3 -0.8)"/>',
  rail: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  pulse: '<path d="M21 8c0 4-4 8-9 12C7 16 3 12 3 8a4 4 0 0 1 9-2 4 4 0 0 1 9 2Z"/><path d="M3 11h5l2-3 2 6 2-3h7"/>',
  steps: '<ellipse cx="8" cy="7" rx="2.6" ry="4" transform="rotate(-16 8 7)"/><ellipse cx="16" cy="15" rx="2.6" ry="4" transform="rotate(16 16 15)"/><path d="M9 13v3m6 4v2"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  user: '<circle cx="12" cy="8" r="3"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
  beaker: '<path d="M8 3h8m-6 0v7l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3m-6 12h8"/>',
  meal: '<path d="M5 3v7a3 3 0 0 0 6 0V3M8 3v18m10-18v18m0-18c-3 3-4 6-4 10h4"/>',
  activity: '<path d="M2 12h5l3-7 4 14 3-7h5"/>',
  symptom: '<path d="M8 3h8l5 9-5 9H8l-5-9 5-9zM12 8v5m0 3h.01"/>',
  medication: '<path d="M20.2 4.8a4.5 4.5 0 0 1 0 6.4l-9 9a4.5 4.5 0 0 1-6.4-6.4l9-9a4.5 4.5 0 0 1 6.4 0Z"/><path d="m9 10 5 5"/>',
  wellbeing: '<circle cx="12" cy="12" r="9"/><path d="M8 14a4 4 0 0 0 8 0M9 9h.01M15 9h.01"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
};

const pages = [
  { key: 'overview', label: 'Overview', icon: 'overview' },
  { key: 'journal', label: 'VITA AI', icon: 'mic' },
  { key: 'timeline', label: 'Health Timeline', icon: 'timeline' },
  { key: 'wearables', label: 'Wearable Intelligence', icon: 'wearable' },
  { key: 'preventive-insights', label: 'Preventive Insights', icon: 'shield' },
  { key: 'medical-documents', label: 'Medical Documents', icon: 'document' },
  { key: 'intelligence', label: 'Research & Analytics', icon: 'research' },
  { key: 'reports', label: 'Reports', icon: 'report', hash: 'clinician-reports' },
  { key: 'settings', label: 'Settings', icon: 'settings' },
];
const aliases = { 'vita-ai': 'journal', 'health-intelligence': 'intelligence', 'weekly-overview': 'overview', 'demo-profile': 'settings' };
const glyphs = { meal: 'meal', activity: 'activity', sleep: 'moon', symptom: 'symptom', medication: 'medication', wellbeing: 'wellbeing' };
const labels = { meal: 'Meal', activity: 'Activity', sleep: 'Sleep', symptom: 'Symptom', medication: 'Medication', wellbeing: 'Well-being' };
const svgNamespace = 'http://www.w3.org/2000/svg';
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const localDay = new Intl.DateTimeFormat('en-CA', { calendar: 'gregory', year: 'numeric', month: '2-digit', day: '2-digit' });
const dayLabel = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const responsive = window.matchMedia('(max-width: 920px)');

let page = 'overview';
let demo = null;
let profileName = loadPreference('vita:display-name') || '';
let collapsed = loadPreference('vita:sidebar-collapsed') === 'true';
let mobileOpen = false;
let overviewData = { events: undefined, measurements: undefined, insights: undefined };
let refreshSequence = 0;
let sourceChoice = null;
let aiMode = 'checking';
let parts;

function loadPreference(name) {
  try { return localStorage.getItem(name); } catch { return null; }
}

function setPreference(name, value) {
  try { localStorage.setItem(name, value); } catch {}
}

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text != null) element.textContent = text;
  return element;
}

function graphic(tag, attributes = {}) {
  const element = document.createElementNS(svgNamespace, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function icon(name) {
  const svg = graphic('svg', {
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.65',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
  });
  svg.innerHTML = icons[name];
  return svg;
}

function button(label, iconName, className) {
  const control = node('button', className);
  control.type = 'button';
  if (iconName) control.append(icon(iconName));
  if (label) control.append(node('span', null, label));
  return control;
}

function viewLink(text, route, iconName, className) {
  const link = node('a', className);
  link.href = '#' + route;
  if (iconName) link.append(icon(iconName));
  link.append(node('span', null, text));
  return link;
}

function navigate(next, { updateHistory = true } = {}) {
  const view = pages.find(item => item.key === next);
  if (!view) return;
  const switched = page !== view.key;
  const drawerWasOpen = mobileOpen;
  page = view.key;
  const hash = '#' + (view.hash || view.key);
  if (updateHistory && window.location.hash !== hash) history.pushState(null, '', hash);
  document.body.dataset.vitaPage = view.key;
  document.body.dataset.view = view.key;
  for (const element of main.querySelectorAll('[data-view]'))
    element.classList.toggle('workspace-route-hidden', !element.dataset.view.split(/\s+/).includes(view.key));
  for (const link of sidebar.querySelectorAll('[data-route]')) {
    if (link.dataset.route === view.key) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  parts.title.textContent = view.label;
  parts.profile.open = false;
  toggleMobile(false);
  if (switched) {
    document.title = view.label + ' | VITA';
    window.scrollTo({ top: 0, behavior: 'instant' });
    window.dispatchEvent(new CustomEvent('vita:view-changed', { detail: view.key }));
  }
  if (drawerWasOpen) parts.title.focus({ preventScroll: true });
}

function syncHash() {
  const hash = window.location.hash.slice(1);
  const matched = pages.find(item => item.key === hash || item.hash === hash);
  navigate(matched?.key || aliases[hash] || 'overview', { updateHistory: false });
}

function syncSidebar() {
  document.body.classList.toggle('workspace-collapsed', collapsed && !responsive.matches);
  document.body.classList.toggle('workspace-mobile-open', mobileOpen && responsive.matches);
  const expanded = responsive.matches ? mobileOpen : !collapsed;
  parts.sidebarToggle.setAttribute('aria-expanded', String(expanded));
  const label = expanded ? 'Collapse navigation' : 'Expand navigation';
  parts.sidebarToggle.title = label;
  parts.sidebarToggle.setAttribute('aria-label', label);
}

function toggleMobile(open) {
  mobileOpen = open;
  syncSidebar();
}

function buildShell() {
  const sidebarBrand = viewLink('VITA', 'overview', 'mark', 'workspace-brand');
  sidebarBrand.title = 'VITA overview';
  sidebarBrand.setAttribute('aria-label', 'VITA overview');
  const close = button('', 'x', 'workspace-icon-button workspace-sidebar-close');
  close.setAttribute('aria-label', 'Close navigation');
  const brandRow = node('div', 'workspace-brand-row');
  brandRow.append(sidebarBrand, close);
  const navigation = node('nav', 'workspace-navigation');
  navigation.setAttribute('aria-label', 'Workspace navigation');
  for (const item of pages) {
    const link = viewLink(item.label, item.hash || item.key, item.icon, 'workspace-nav-link');
    link.title = item.label;
    link.setAttribute('aria-label', item.label);
    link.dataset.route = item.key;
    navigation.append(link);
  }
  const privacy = node('div', 'workspace-local');
  privacy.append(icon('shield'), node('span', null, 'Local workspace'));
  sidebar.append(brandRow, navigation, privacy);

  const sidebarToggle = button('', 'rail', 'workspace-icon-button');
  sidebarToggle.setAttribute('aria-controls', sidebar.id);
  const title = node('strong', 'workspace-title', 'Overview');
  title.tabIndex = -1;
  const left = node('div', 'workspace-topbar-left');
  left.append(sidebarToggle, title);

  const aiBadge = node('span', 'workspace-status workspace-ai-status');
  const demoBadge = node('span', 'workspace-status workspace-demo-status');
  const profile = node('details', 'workspace-profile');
  const profileSummary = node('summary', 'workspace-profile-button');
  profileSummary.setAttribute('aria-label', 'Profile controls');
  const avatar = node('span', 'workspace-avatar');
  const profileDisplay = node('span', 'workspace-display-name');
  profileSummary.append(avatar, profileDisplay, icon('chevron'));
  const profileMenu = node('div', 'workspace-profile-menu');
  const demoControl = button('Load fictional demo', 'beaker', 'workspace-menu-action');
  demoControl.onclick = () => {
    profile.open = false;
    if (demo?.active) navigate('settings');
    else loadDemo(demoControl);
  };
  profileMenu.append(viewLink('Workspace settings', 'settings', 'settings', 'workspace-menu-action'), demoControl);
  profile.append(profileSummary, profileMenu);
  const controls = node('div', 'workspace-topbar-controls');
  controls.append(aiBadge, demoBadge, profile);
  topbar.append(left, controls);

  const overlay = button('', null, 'workspace-sidebar-overlay');
  overlay.setAttribute('aria-label', 'Close navigation');
  overlay.onclick = () => {
    toggleMobile(false);
    sidebarToggle.focus();
  };
  document.body.append(overlay);
  close.onclick = overlay.onclick;
  sidebarToggle.onclick = () => {
    if (responsive.matches) {
      toggleMobile(!mobileOpen);
      if (mobileOpen) (navigation.querySelector('[aria-current="page"]') || navigation.firstElementChild).focus();
    } else {
      collapsed = !collapsed;
      setPreference('vita:sidebar-collapsed', String(collapsed));
      syncSidebar();
    }
  };
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const hash = link.getAttribute('href').slice(1);
    const view = pages.find(item => item.key === hash || item.hash === hash)?.key || aliases[hash];
    if (!view) return;
    event.preventDefault();
    navigate(view);
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (profile.open) {
      profile.open = false;
      profileSummary.focus();
    } else if (mobileOpen) {
      toggleMobile(false);
      sidebarToggle.focus();
    }
  });
  responsive.addEventListener('change', () => toggleMobile(false));
  return { sidebarToggle, title, aiBadge, demoBadge, profile, avatar, profileDisplay, demoControl };
}

function refreshProfile() {
  parts.profileDisplay.textContent = profileName || 'Local profile';
  parts.avatar.replaceChildren(profileName ? document.createTextNode(Array.from(profileName.trim())[0].toUpperCase()) : icon('user'));
}

function refreshBadges() {
  const aiLabels = {
    checking: 'Checking AI',
    configured: 'Gemini configured',
    live: 'Gemini connected',
    offline: 'Local extraction',
    unavailable: 'AI status unavailable',
  };
  parts.aiBadge.dataset.state = aiMode;
  parts.aiBadge.textContent = aiLabels[aiMode];
  parts.demoBadge.dataset.state = demo?.active ? 'demo' : 'inactive';
  parts.demoBadge.textContent = demo?.active ? 'Fictional demo' : 'Personal workspace';
  parts.demoControl.querySelector('span').textContent = demo?.active ? 'Manage fictional demo' : 'Load fictional demo';
}

function buildSettings() {
  settings.classList.add('workspace-settings');
  const panel = node('section', 'workspace-card workspace-settings-card');
  panel.append(node('h1', null, 'Workspace settings'), node('p', 'workspace-muted', 'Personalise VITA on this device.'));
  const form = node('form', 'workspace-profile-form');
  const nameLabel = node('label', null, 'Display name');
  const nameInput = node('input');
  nameInput.type = 'text';
  nameInput.autocomplete = 'nickname';
  nameInput.maxLength = 40;
  nameInput.value = profileName;
  nameInput.placeholder = 'Name used in your greeting';
  nameInput.id = 'workspace-display-name';
  nameLabel.htmlFor = nameInput.id;
  const save = node('button', 'workspace-primary', 'Save profile');
  save.type = 'submit';
  const status = node('p', 'workspace-muted');
  status.setAttribute('role', 'status');
  form.append(nameLabel, nameInput, save);
  form.onsubmit = event => {
    event.preventDefault();
    profileName = nameInput.value.trim();
    setPreference('vita:display-name', profileName);
    refreshProfile();
    renderOverview();
    status.textContent = 'Profile saved on this device.';
  };
  panel.append(form, status);
  settings.append(panel);
}

async function request(path) {
  const response = await fetch('/api/' + path);
  if (!response.ok) throw new Error('Workspace data is unavailable.');
  return response.json();
}

function loadDemo(trigger) {
  const original = document.getElementById('demo-toggle');
  if (original && !original.disabled) {
    trigger.disabled = true;
    const changed = new MutationObserver(() => {
      if (original.disabled) return;
      trigger.disabled = false;
      changed.disconnect();
    });
    changed.observe(original, { attributes: true, attributeFilter: ['disabled'] });
    original.click();
    if (!original.disabled) {
      trigger.disabled = false;
      changed.disconnect();
    }
  } else navigate('settings');
}

function dayKey(input) {
  const parts = Object.fromEntries(localDay.formatToParts(new Date(input)).map(({ type, value }) => [type, value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}

function dateText(day) {
  return dayLabel.format(new Date(day + 'T12:00:00'));
}

function scopeIsFictional() {
  return sourceChoice === 'fictional' || (sourceChoice === null && demo?.active === true);
}

function periodRows(records, days, dateOf) {
  if (!records) return [];
  const now = new Date();
  const beginning = new Date();
  beginning.setDate(now.getDate() - days + 1);
  const from = dayKey(beginning);
  const through = dayKey(now);
  return records.filter(item => {
    const date = dateOf(item);
    return date >= from && date <= through;
  });
}

function journalDay(entry) {
  return entry.occurredOn || dayKey(entry.loggedAt);
}

function dataSource(entry) {
  return entry.source === 'fictional' ? 'Fictional demo' : (entry.measuredAt ? 'Imported wearable' : 'User logged');
}

function overviewCard(title, iconName, className = '') {
  const card = node('article', 'workspace-card ' + className);
  const heading = node('div', 'workspace-card-heading');
  const badge = node('span', 'workspace-card-icon');
  badge.append(icon(iconName));
  heading.append(badge, node('h2', null, title));
  card.append(heading);
  return card;
}

function readingValue(value, type) {
  if (type !== 'sleep') return number.format(value);
  const minutes = Math.round(value);
  const hours = Math.floor(minutes / 60);
  return hours ? hours + 'h ' + minutes % 60 + 'm' : minutes + 'm';
}

function latestPerDay(readings) {
  const byDay = new Map();
  for (const reading of readings) {
    const day = dayKey(reading.measuredAt);
    const previous = byDay.get(day);
    if (!previous || reading.measuredAt > previous.measuredAt) byDay.set(day, reading);
  }
  return Array.from(byDay.entries()).sort(([first], [second]) => first.localeCompare(second));
}

function sparkChart(points, metricName, type, detail) {
  const padding = { top: 12, right: 13, bottom: 23, left: 33 };
  const width = 292;
  const height = 102;
  const bottom = height - padding.bottom;
  const values = points.map(([, item]) => item.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const buffer = high === low ? Math.max(high * 0.05, 1) : (high - low) * 0.15;
  const min = Math.max(0, low - buffer);
  const max = high + buffer;
  const toHeight = value => bottom - (value - min) / (max - min) * (bottom - padding.top);
  const coordinates = points.map(([, item], index) => ({
    x: points.length === 1 ? (padding.left + width - padding.right) / 2 :
      padding.left + index * (width - padding.left - padding.right) / (points.length - 1),
    y: toHeight(item.value),
  }));
  const chart = graphic('svg', { viewBox: '0 0 ' + width + ' ' + height, role: 'group',
    'aria-label': metricName + ' by recorded date', class: 'workspace-spark' });
  const gradientId = 'workspace-spark-fill-' + type;
  const gradient = graphic('linearGradient', { id: gradientId, x1: 0, x2: 0, y1: 0, y2: 1 });
  gradient.append(graphic('stop', { offset: '0%', class: 'workspace-spark-stop' }), graphic('stop', { offset: '100%', 'stop-opacity': 0 }));
  const definitions = graphic('defs');
  definitions.append(gradient);
  chart.append(definitions);
  for (const labelValue of new Set([high, low])) {
    const y = toHeight(labelValue);
    chart.append(graphic('line', { x1: padding.left, x2: width - padding.right, y1: y, y2: y, class: 'workspace-spark-grid' }));
    const label = graphic('text', { x: padding.left - 5, y: y + 4, 'text-anchor': 'end', class: 'workspace-spark-label' });
    label.textContent = type === 'sleep' ? Math.round(labelValue / 60 * 10) / 10 + 'h'
      : Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(labelValue);
    chart.append(label);
  }
  let path = 'M ' + coordinates[0].x + ' ' + coordinates[0].y;
  for (let index = 1; index < coordinates.length; index++) {
    const previous = coordinates[index - 1];
    const current = coordinates[index];
    const midpoint = (previous.x + current.x) / 2;
    path += ' C ' + midpoint + ' ' + previous.y + ' ' + midpoint + ' ' + current.y + ' ' + current.x + ' ' + current.y;
  }
  if (coordinates.length > 1) {
    const area = path + ' L ' + coordinates.at(-1).x + ' ' + bottom + ' L ' + coordinates[0].x + ' ' + bottom + ' Z';
    chart.append(graphic('path', { d: area, fill: 'url(#' + gradientId + ')' }),
      graphic('path', { d: path, class: 'workspace-spark-line' }));
  }
  coordinates.forEach(({ x, y }, index) => {
    const [date, item] = points[index];
    const marker = graphic('circle', { cx: x, cy: y, r: 4, class: 'workspace-spark-point', tabindex: 0, role: 'button' });
    const value = dateText(date) + ' · ' + readingValue(item.value, type) + (type === 'heart_rate' ? ' bpm' : '') + ' · ' + dataSource(item);
    marker.setAttribute('aria-label', value);
    marker.addEventListener('pointerenter', () => { detail.textContent = value; });
    marker.addEventListener('focus', () => { detail.textContent = value; });
    marker.addEventListener('click', () => { detail.textContent = value; });
    marker.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        detail.textContent = value;
      }
    });
    const hit = graphic('title');
    hit.textContent = value;
    marker.append(hit);
    chart.append(marker);
  });
  const axisPoints = points.length === 1 ? [[points[0][0], coordinates[0].x, 'middle']]
    : [[points[0][0], padding.left, 'start'], [points.at(-1)[0], width - padding.right, 'end']];
  for (const [date, x, align] of axisPoints) {
    const label = graphic('text', { x, y: height - 3, 'text-anchor': align, class: 'workspace-spark-label' });
    label.textContent = dateText(date);
    chart.append(label);
  }
  return chart;
}

function measurementCard(name, type, badge, recordings, available) {
  const card = overviewCard(name, badge, 'workspace-measurement workspace-measurement-' + type);
  const points = latestPerDay(recordings.filter(reading => reading.type === type));
  if (!points.length) {
    card.append(node('p', 'workspace-empty', available ? 'No readings recorded in the last seven days.' : 'Readings are unavailable.'),
      viewLink('Open wearables', 'wearables', null, 'workspace-text-link'));
    return card;
  }
  const [latestDate, latest] = points.at(-1);
  const value = node('p', 'workspace-measurement-value', readingValue(latest.value, type));
  const unit = type === 'heart_rate' ? 'bpm' : type === 'steps' ? 'steps' : '';
  if (unit) value.append(node('span', null, unit));
  const detail = node('p', 'workspace-measurement-detail', dateText(latestDate) + ' · ' + dataSource(latest));
  card.append(value, sparkChart(points, name, type, detail), detail);
  return card;
}

function renderOverview() {
  const { events, measurements, insights } = overviewData;
  const fictional = scopeIsFictional();
  const filterScope = entry => (entry.source === 'fictional') === fictional;
  const inScope = events?.filter(filterScope);
  const records = measurements?.filter(filterScope);
  const pastWeek = periodRows(inScope, 7, journalDay);
  const readings = periodRows(records, 7, reading => dayKey(reading.measuredAt));
  const today = periodRows(inScope, 1, journalDay);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const date = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
  const heading = node('header', 'workspace-overview-heading');
  const greetingBlock = node('div', 'workspace-greeting');
  greetingBlock.append(node('p', 'workspace-date', date),
    node('h1', null, greeting + (profileName ? ', ' + profileName + '.' : '.')),
    node('p', 'workspace-muted', 'Your journal, wearable trends, and preventive insights in one place.'));
  heading.append(greetingBlock);
  if (demo?.active) {
    const label = node('label', 'workspace-source-control', 'Overview source');
    const select = node('select');
    select.add(new Option('Fictional demo', 'fictional'));
    select.add(new Option('Personal records', 'personal'));
    select.value = fictional ? 'fictional' : 'personal';
    select.onchange = () => {
      sourceChoice = select.value;
      refreshOverview();
    };
    label.append(select);
    heading.append(label);
  }
  const grid = node('div', 'workspace-bento');
  const quick = overviewCard('Log with your voice', 'mic', 'workspace-quick');
  quick.append(node('p', 'workspace-quick-description', 'Speak naturally. Review the details VITA extracts before saving them.'));
  const quickActions = node('div', 'workspace-card-actions');
  quickActions.append(viewLink('Open VITA AI', 'journal', 'mic', 'workspace-primary'));
  if (demo?.active === false) {
    const load = button('Load 7-day demo', 'beaker', 'workspace-secondary');
    load.onclick = () => loadDemo(load);
    quickActions.append(load);
  }
  const decorative = node('div', 'workspace-quick-art');
  decorative.setAttribute('aria-hidden', 'true');
  decorative.append(icon('mark'));
  quick.append(quickActions, decorative);
  const todayCard = overviewCard("Today's activity", 'activity', 'workspace-today');
  todayCard.append(node('p', 'workspace-stat', events ? number.format(today.length) : '—'),
    node('p', 'workspace-muted', events ? (today.length === 1 ? 'Journal entry' : 'Journal entries') : 'Journal unavailable'));
  if (today.length) {
    const breakdown = node('div', 'workspace-mini-tags');
    for (const kind of new Set(today.map(entry => entry.kind))) {
      const count = today.filter(entry => entry.kind === kind).length;
      breakdown.append(node('span', null, (labels[kind] || kind) + ' · ' + count));
    }
    todayCard.append(breakdown);
  }
  const week = overviewCard('Weekly overview', 'research', 'workspace-week');
  const totals = node('div', 'workspace-week-metrics');
  for (const [value, label] of [[events && pastWeek.length, 'Journal entries'], [measurements && readings.length, 'Wearable readings']]) {
    const metric = node('div');
    metric.append(node('strong', null, value == null ? '—' : number.format(value)), node('span', null, label));
    totals.append(metric);
  }
  week.append(totals, viewLink('Open reports', 'clinician-reports', null, 'workspace-text-link'));
  const heart = measurementCard('Heart rate trend', 'heart_rate', 'pulse', readings, Boolean(measurements));
  const steps = measurementCard('Steps and activity', 'steps', 'steps', readings, Boolean(measurements));
  const sleep = measurementCard('Sleep summary', 'sleep', 'moon', readings, Boolean(measurements));
  const journal = overviewCard('Recent journal entries', 'timeline', 'workspace-recent');
  const recent = inScope?.slice(0, 4) || [];
  if (recent.length) {
    const list = node('ul', 'workspace-recent-list');
    for (const entry of recent) {
      const item = node('li');
      const badge = node('span', 'workspace-entry-icon workspace-entry-' + entry.kind);
      badge.append(icon(glyphs[entry.kind] || 'document'));
      const copy = node('div');
      copy.append(node('strong', null, labels[entry.kind] || 'Journal entry'), node('p', null, entry.text));
      item.append(badge, copy, node('span', 'workspace-entry-source', dateText(journalDay(entry)) + ' · ' + dataSource(entry)));
      list.append(item);
    }
    journal.append(list);
  } else journal.append(node('p', 'workspace-empty', events ? 'Confirmed journal entries will appear here.' : 'Journal entries are unavailable.'));
  journal.append(viewLink('Open timeline', 'timeline', null, 'workspace-text-link'));
  const awareness = overviewCard('Preventive awareness', 'shield', 'workspace-awareness');
  const items = (fictional === (overviewData.scope === 'fictional') ? insights : undefined)?.slice(0, 2);
  if (items?.length) {
    const list = node('ul', 'workspace-awareness-list');
    for (const insight of items) {
      const item = node('li', insight.severity === 'urgent' ? 'workspace-awareness-urgent' : '');
      item.append(node('strong', null, insight.title), node('p', null, insight.observation));
      list.append(item);
    }
    awareness.append(list);
  } else {
    awareness.append(node('p', 'workspace-empty', items ? 'No multi-day insights for this source yet.' : 'Awareness data is unavailable for this source.'));
  }
  const explore = viewLink('Explore supporting records', 'preventive-insights', null, 'workspace-text-link');
  explore.addEventListener('click', () => {
    const scope = document.getElementById('insight-scope');
    const selected = fictional ? 'fictional' : 'personal';
    if (scope && scope.value !== selected) {
      scope.value = selected;
      scope.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  awareness.append(explore);
  grid.append(quick, todayCard, week, heart, steps, sleep, journal, awareness);
  overview.replaceChildren(heading, grid);
}

function showSkeleton() {
  const title = node('div', 'workspace-skeleton workspace-skeleton-title');
  const grid = node('div', 'workspace-bento');
  for (let index = 0; index < 6; index++) grid.append(node('div', 'workspace-card workspace-skeleton workspace-skeleton-card'));
  overview.setAttribute('aria-busy', 'true');
  overview.replaceChildren(title, grid);
}

async function refreshOverview() {
  const sequence = ++refreshSequence;
  const state = await request('demo').catch(() => null);
  if (sequence !== refreshSequence) return;
  demo = state;
  if (!demo?.active) sourceChoice = null;
  refreshBadges();
  const scope = scopeIsFictional() ? 'fictional' : 'personal';
  const results = await Promise.allSettled([
    request('events'), request('measurements'),
    request('insights?scope=' + scope + '&zone=' + encodeURIComponent(browserZone)),
  ]);
  if (sequence !== refreshSequence) return;
  overviewData = {
    events: results[0].value,
    measurements: results[1].value,
    insights: results[2].value?.insights,
    scope,
  };
  overview.setAttribute('aria-busy', 'false');
  renderOverview();
}

if (sidebar && topbar && main && overview && settings) {
  parts = buildShell();
  buildSettings();
  refreshProfile();
  refreshBadges();
  syncHash();
  showSkeleton();
  refreshOverview();
  request('status').then(result => {
    if (aiMode !== 'checking') return;
    aiMode = result.geminiConfigured ? 'configured' : 'offline';
    refreshBadges();
  }).catch(() => {
    if (aiMode !== 'checking') return;
    aiMode = 'unavailable';
    refreshBadges();
  });
  window.addEventListener('vita:ai-source', event => {
    aiMode = event.detail === 'gemini' ? 'live' : 'offline';
    refreshBadges();
  });
  window.addEventListener('vita:navigate', event => navigate(event.detail));
  window.addEventListener('popstate', syncHash);
  window.addEventListener('hashchange', syncHash);
  window.addEventListener('vita:records-changed', refreshOverview);
}
