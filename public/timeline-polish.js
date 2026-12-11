const host = document.getElementById('events');
const names = {
  Meal: 'meal', Activity: 'activity', Symptom: 'symptom', Medication: 'medication',
  Sleep: 'sleep', 'Well-being': 'wellbeing'
};
const strokes = {
  meal: 'M4 3v7a3 3 0 0 0 6 0V3M7 3v18M17 21V3c-3 1-4 4-4 8h4',
  activity: 'M3 12h4l3-7 4 14 3-7h4',
  symptom: 'M12 21s-8-4.5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6.5-8 11-8 11Z',
  medication: 'M9 20a5 5 0 0 1-7-7l10-10a5 5 0 0 1 7 7ZM8 7l7 7',
  sleep: 'M20.5 16.4A8.5 8.5 0 0 1 7.6 3.5a8.5 8.5 0 1 0 12.9 12.9Z',
  wellbeing: 'M12 3v4m0 10v4M3 12h4m10 0h4M5.6 5.6l2.8 2.8m7.2 7.2 2.8 2.8m0-12.8-2.8 2.8m-7.2 7.2-2.8 2.8',
  measurement: 'M6 3h12v18H6zM8 12h3l1-3 2 6 1-3h1'
};
const days = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

function icon(kind) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [key, value] of Object.entries({
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': '1.65', 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'aria-hidden': 'true'
  })) svg.setAttribute(key, value);
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', strokes[kind] || strokes.measurement);
  svg.append(path);
  return svg;
}

function decorate(row) {
  if (row.dataset.timelinePolished !== undefined) return;
  row.dataset.timelinePolished = '';
  const title = row.querySelector('.timeline-row-heading strong')?.textContent;
  const kind = row.dataset.kind || names[title] || 'measurement';
  row.querySelector('.timeline-icon')?.replaceChildren(icon(kind));
  const note = row.querySelector(':scope > p');
  if (!note) return;
  const detail = document.createElement('details');
  detail.className = 'timeline-detail';
  const summary = document.createElement('summary');
  const preview = document.createElement('span');
  preview.className = 'timeline-preview';
  const text = note.textContent.trim();
  preview.textContent = text.length > 135 ? text.slice(0, 132).trimEnd() + '…' : text;
  const expanded = document.createElement('span');
  expanded.className = 'timeline-detail-expanded';
  expanded.textContent = 'Record details';
  summary.append(preview, expanded);
  note.replaceWith(detail);
  detail.append(summary, note);
}

function arrange() {
  const rows = [...host.querySelectorAll(':scope > article.item')];
  if (!rows.some(row => row.dataset.timelinePolished === undefined)) return;
  const groups = new Map();
  for (const row of rows) {
    decorate(row);
    const day = row.dataset.day;
    const key = /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? day : '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  if (groups.size === 1 && groups.has('')) return;
  const active = host.contains(document.activeElement) ? document.activeElement : null;
  const content = document.createDocumentFragment();
  for (const day of [...groups.keys()].sort().reverse()) {
    if (day) {
      const date = new Date(day + 'T00:00:00');
      if (Number.isFinite(date.getTime())) {
        const heading = document.createElement('h3');
        heading.className = 'timeline-day';
        const display = document.createElement('time');
        display.dateTime = day;
        display.textContent = days.format(date);
        heading.append(display);
        content.append(heading);
      }
    }
    content.append(...groups.get(day));
  }
  host.replaceChildren(content);
  active?.focus({ preventScroll: true });
}

if (host) {
  new MutationObserver(arrange).observe(host, { childList: true });
  host.addEventListener('focusin', event => {
    if (!event.target.matches('article.item')) return;
    const details = event.target.querySelector('.timeline-detail');
    if (details) details.open = true;
  });
  arrange();
}
