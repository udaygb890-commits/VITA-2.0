const get = id => document.getElementById(id);
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const units = { steps: 'steps', heart_rate: 'bpm', sleep: 'min', spo2: '%' };

// Existing record links focus their target after its view is made visible.
document.addEventListener('click', event => {
  const target = event.target.closest('button, a');
  if (target?.matches('.insight-evidence a[href="#timeline"]')) navigate('timeline');
  if (target?.matches('.insight-evidence a[href="#clinician-reports"]')) navigate('medical-documents');
  if (target?.closest('.timeline-actions') && target.textContent === 'Discuss') navigate('journal');
}, true);

function navigate(page) {
  window.dispatchEvent(new CustomEvent('vita:navigate', { detail: page }));
}

function chart(canvas, tooltip, accent, selectPoint) {
  let points = [];
  let hitAreas = [];
  let selected = 0;
  let pending;
  function locate(event) {
    if (!hitAreas.length) return null;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    return hitAreas.reduce((nearest, current) => Math.abs(current.x - x) < Math.abs(nearest.x - x) ? current : nearest);
  }
  canvas.addEventListener('pointermove', event => {
    const hit = locate(event);
    if (!hit) return;
    const width = canvas.clientWidth;
    tooltip.textContent = hit.point.detail;
    tooltip.hidden = false;
    tooltip.style.left = Math.max(7, Math.min(hit.x + 9, width - tooltip.offsetWidth - 7)) + 'px';
    tooltip.style.top = Math.max(6, hit.y - tooltip.offsetHeight - 10) + 'px';
  });
  canvas.addEventListener('pointerleave', () => { tooltip.hidden = true; });
  canvas.addEventListener('click', event => {
    const hit = locate(event);
    if (!hit) return;
    event.stopImmediatePropagation();
    selectPoint(hit.point.index);
  }, true);

  function render() {
    const width = canvas.clientWidth;
    if (width < 80 || !points.length) {
      hitAreas = [];
      tooltip.hidden = true;
      return;
    }
    const height = width < 510 ? 242 : 275;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
    if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
    canvas.style.height = height + 'px';
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.font = '11px system-ui';
    ctx.fillStyle = '#a4b4c8';
    const values = points.map(point => point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const pad = (max - min || Math.max(1, max * .08)) * .18;
    const floor = Math.max(0, min - pad);
    const ceiling = max + pad;
    const xStart = 62, xEnd = width - 17, yStart = 25, yEnd = height - 30;
    const y = value => yEnd - (value - floor) / (ceiling - floor) * (yEnd - yStart);
    const first = points[0].time;
    const span = points.at(-1).time - first;
    const x = point => xStart + (span ? (point.time - first) / span : .5) * (xEnd - xStart);
    ctx.fillText(points[0].unit, xStart, 12);
    for (let tick = 0; tick <= 4; tick++) {
      const value = floor + (ceiling - floor) * tick / 4;
      ctx.beginPath();
      ctx.strokeStyle = '#263347';
      ctx.moveTo(xStart, y(value));
      ctx.lineTo(xEnd, y(value));
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(number.format(value), xStart - 8, y(value) + 4, xStart - 11);
    }
    ctx.textAlign = 'left';
    ctx.fillText(shortDate.format(first), xStart, height - 8);
    if (span) {
      ctx.textAlign = 'right';
      ctx.fillText(shortDate.format(points.at(-1).time), xEnd, height - 8);
    }
    hitAreas = points.map(point => ({ point, x: x(point), y: y(point.value) }));
    const [start] = hitAreas;
    const line = new Path2D();
    line.moveTo(start.x, start.y);
    for (let index = 1; index < hitAreas.length; index++) {
      const prev = hitAreas[index - 1], current = hitAreas[index];
      const middle = (prev.x + current.x) / 2;
      line.bezierCurveTo(middle, prev.y, middle, current.y, current.x, current.y);
    }
    const area = new Path2D(line);
    area.lineTo(hitAreas.at(-1).x, yEnd);
    area.lineTo(start.x, yEnd);
    area.closePath();
    const fill = ctx.createLinearGradient(0, yStart, 0, yEnd);
    fill.addColorStop(0, accent + '40');
    fill.addColorStop(1, accent + '05');
    ctx.fillStyle = fill;
    ctx.fill(area);
    ctx.lineWidth = 2.25;
    ctx.strokeStyle = accent;
    ctx.stroke(line);
    const active = hitAreas.find(hit => hit.point.index === selected) || start;
    ctx.beginPath();
    ctx.arc(active.x, active.y, 5, 0, 2 * Math.PI);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.strokeStyle = '#080c14';
    ctx.stroke();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  function schedule() {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(render);
  }
  new ResizeObserver(schedule).observe(canvas);
  return (next, index) => {
    points = next;
    selected = index;
    schedule();
  };
}

function setSelection(select, value) {
  select.value = String(value);
  select.dispatchEvent(new Event('change'));
}

const day = get('day');
const fitbitRange = get('fitbit-range');
const renderFitbit = chart(get('chart'), get('fitbit-tooltip'), '#60A5FA', value => setSelection(day, value));
let historical = [];
function fitbitPoints() {
  const start = fitbitRange.value === 'all' ? 0 : Math.max(0, historical.length - Number(fitbitRange.value));
  return historical.slice(start).map((record, offset) => ({
    index: offset + start, time: new Date(record.date + 'T12:00:00').getTime(),
    value: record.averageSteps, unit: 'Mean steps',
    detail: record.date + ' · ' + number.format(record.averageSteps) + ' mean steps · ' + record.count + ' records'
  }));
}
function refreshFitbit() {
  renderFitbit(fitbitPoints(), Number(day.value));
}
day.addEventListener('change', refreshFitbit);
fitbitRange.addEventListener('change', () => {
  const points = fitbitPoints();
  const previous = Number(day.value);
  day.replaceChildren(...points.map(point => new Option(historical[point.index].date, point.index)));
  if (points.length) setSelection(day, points.some(point => point.index === previous) ? previous : points.at(-1).index);
});
export function showFitbitChart(records) {
  historical = records;
  refreshFitbit();
}

const wearablePoint = get('wearable-point');
const renderWearable = chart(get('wearable-chart'), get('wearable-tooltip'), '#2DD4BF', value => setSelection(wearablePoint, value));
export function showWearableChart(records, selectedIndex) {
  const points = records.map((record, index) => ({
    index, time: +new Date(record.measuredAt), value: record.value, unit: units[record.type],
    detail: new Date(record.measuredAt).toLocaleString() + ' · ' + number.format(record.value) + ' ' + units[record.type]
  }));
  renderWearable(points, selectedIndex);
}
