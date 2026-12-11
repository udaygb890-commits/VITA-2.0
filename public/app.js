import { showFitbitChart, showWearableChart } from './chart-polish.js';
import { setupVoice, speakText } from './voice.js';

const get = id => document.getElementById(id);
const labels = { meal: 'Meal', activity: 'Activity', symptom: 'Symptom', medication: 'Medication', sleep: 'Sleep', wellbeing: 'Well-being' };
const groupLabels = {
  meal: 'Meals & Hydration',
  activity: 'Physical Activity',
  sleep: 'Sleep & Recovery',
  medication: 'Medications & Supplements',
  symptom: 'Symptoms & Vitals',
  wellbeing: 'Well-being & Notes'
};
const note = get('note');
const drafts = get('drafts');
const format = new Intl.NumberFormat();
let events = [];
let days = [];
let measurements = [];
let conversation = [];
let voiceActive = false;
let selectedEntry = null;
let resumedContext = [];
let correctionSuggestion = null;
let correction = null;
let timelineRows = [];
let timelineLimit = 30;
let demoActive = false;
let pendingSample = false;
let instantSaveOnSubmit = false;
let lastExtractionSource = 'offline';
let liveChartFilter = 'all';
let insightRequest = 0;
let historyRequest = 0;
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const supportsSpeech = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
const measurementLabels = { steps: 'Steps', heart_rate: 'Heart rate', sleep: 'Sleep', spo2: 'Blood oxygen' };
const measurementUnits = { steps: 'steps', heart_rate: 'bpm', sleep: 'min', spo2: '%' };
const sourceLabels = { confirmed: 'User Logged', imported: 'Imported Wearable', fictional: 'Fictional Demo' };
const typeIcons = { meal: '🍽️', activity: '🏃', symptom: '🩺', medication: '💊', sleep: '🌙', wellbeing: '✨', measurement: '⌚' };
const voiceStateText = {
  ready: 'Ready to listen',
  starting: 'Waiting for microphone',
  listening: 'Listening…',
  finishing: 'Finishing transcript',
  processing: 'Processing…',
  clarification: 'Follow-up available',
  review: 'Ready for review',
  saved: 'Entries saved',
  fallback: 'Offline fallback',
  error: 'Voice / request error'
};

function setVoiceState(state, label) {
  const capture = get('capture');
  const pill = get('voice-state-pill');
  if (capture) capture.dataset.voiceState = state;
  get('review')?.setAttribute('aria-busy', String(state === 'processing'));
  if (pill) {
    pill.textContent = label || voiceStateText[state] || state;
    pill.className = 'voice-state-pill ' + state;
  }
}

(() => {
  const greeting = get('hero-greeting');
  if (!greeting) return;
  const hour = new Date().getHours();
  const salutation = hour < 12 ? 'Good morning.' : hour < 17 ? 'Good afternoon.' : 'Good evening.';
  greeting.replaceChildren(document.createTextNode(salutation), document.createElement('br'), document.createTextNode('How was your day?'));
})();

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function localDate(value) {
  const date = new Date(value);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(part => String(part).padStart(2, '0')).join('-');
}

async function api(path, data, method = data === undefined ? 'GET' : 'POST') {
  const response = await fetch('/api/' + path, {
    method,
    ...(data === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function addDraft(entry = { kind: 'meal', text: '' }) {
  const row = element('div', null, 'draft');
  const category = element('select');
  for (const [key, label] of Object.entries(labels)) category.add(new Option(label, key));
  category.value = entry.kind;
  const text = element('textarea');
  text.value = entry.text;
  text.required = true;
  text.maxLength = 4000;
  text.rows = 2;
  const date = element('input');
  date.type = 'date';
  date.value = entry.occurredOn || '';
  const heading = element('div', null, 'voice-draft-head');
  const type = element('strong', labels[entry.kind], 'voice-draft-type');
  category.onchange = () => { type.textContent = labels[category.value]; };
  const remove = element('button', 'Remove', 'secondary');
  remove.type = 'button';
  remove.onclick = () => row.remove();
  heading.append(type, remove);
  row.append(heading);
  const fields = element('div', null, 'voice-draft-fields');
  for (const [label, input] of [['Category', category], ['Event date (optional)', date], ['Details', text]]) {
    const field = element('label', label);
    field.append(input);
    fields.append(field);
  }
  row.append(fields);
  drafts.append(row);
}

const sampleJournalText = 'Today morning I had two idlis with sambar. I walked for 20 minutes before going to work. I slept for seven hours last night. Yesterday evening, I experienced chest tightness while climbing stairs. For dinner, I had rice, vegetables and chicken.';

get('add').onclick = () => addDraft();
get('type-manually').onclick = () => {
  pendingSample = false;
  note.focus();
};
get('example').onclick = () => {
  pendingSample = false;
  note.value = 'I had two idlis this morning. I walked home after work. During my workout I felt chest tightness. I slept for seven hours.';
};
note.addEventListener('input', () => {
  if (note.value.trim() !== sampleJournalText) pendingSample = false;
});
note.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (!note.value.trim() || voiceActive || get('extract').disabled || get('save').disabled) return;
    instantSaveOnSubmit = true;
    get('note-form').requestSubmit();
  }
});
if (supportsSpeech) get('sample-read-option').hidden = false;
get('run-sample').onclick = async () => {
  if (voiceActive || get('extract').disabled || get('save').disabled) return;
  if (selectedEntry || resumedContext.length) get('clear-anchor').click();
  get('run-sample').disabled = true;
  try {
    if (!demoActive) {
      get('sample-status').textContent = 'Loading 7-day fictional baseline…';
      const demo = await api('demo', { action: 'load', zone });
      displayDemoState(demo);
      get('timeline-type').value = 'all';
      get('timeline-source').value = 'fictional';
      get('insight-scope').value = 'fictional';
      get('wearable-source').value = 'fictional';
      const visitScope = get('visit-report-scope');
      if (visitScope) visitScope.value = 'fictional';
      await Promise.all([loadEvents(), loadMeasurements()]);
    }
    note.value = sampleJournalText;
    get('gemini-consent').checked = true;
    pendingSample = true;
    get('sample-status').textContent = 'Running sample note through extraction…';
    if (get('sample-read').checked) speakText(sampleJournalText);
    get('note-form').requestSubmit();
  } catch (error) {
    get('sample-status').textContent = error.message;
  } finally {
    get('run-sample').disabled = false;
  }
};
get('reset-sample').onclick = async () => {
  const button = get('reset-sample');
  button.disabled = true;
  get('sample-status').textContent = 'Removing sample and demo records…';
  try {
    const { removed } = await api('sample/reset', { confirmed: true });
    let removedDemo = false;
    if (demoActive) {
      const demo = await api('demo', { action: 'remove' });
      displayDemoState(demo);
      removedDemo = true;
    }
    pendingSample = false;
    get('timeline-source').value = 'all';
    get('insight-scope').value = 'personal';
    get('wearable-source').value = 'imported';
    const visitScope = get('visit-report-scope');
    if (visitScope) visitScope.value = 'personal';
    get('sample-status').textContent = removed || removedDemo
      ? `Reset complete (${removed} sample record(s) removed${removedDemo ? ', 7-day demo cleared' : ''}).`
      : 'No sample or demo records to remove.';
    window.dispatchEvent(new Event('vita:records-changed'));
    await Promise.all([loadEvents(), loadMeasurements()]);
    await renderLiveResultsStack({ entries, source: lastExtractionSource });
  } catch (error) {
    get('sample-status').textContent = error.message;
    button.disabled = false;
  }
};

function showCandidates(result, fallbackText) {
  drafts.replaceChildren();
  result.entries.forEach(addDraft);
  const discussionOnly = !result.entries.length && (result.confirmedEntry || result.correction);
  if (!result.entries.length && !discussionOnly) addDraft({ kind: 'wellbeing', text: fallbackText });
  get('review-form').hidden = Boolean(discussionOnly);
  get('review').hidden = false;
  get('sample-review-label').hidden = !pendingSample;
  get('save').textContent = pendingSample ? 'Confirm & Update All Graphs' : 'Confirm and save';
  const summaryNode = get('extraction-summary');
  if (summaryNode) {
    if (result.entries.length) {
      const counts = Object.entries(labels).map(([kind, label]) => {
        const count = result.entries.filter(item => item.kind === kind).length;
        return count ? `${label} (${count})` : '';
      }).filter(Boolean);
      summaryNode.textContent = `Extracted ${result.entries.length} record(s): ${counts.join(', ')}`;
      summaryNode.hidden = false;
    } else {
      summaryNode.hidden = true;
    }
  }
  renderLiveAnalysisStrip(result.entries);
  if (result.entries?.length) renderLiveResultsStack(result, { saved: false, scroll: false });
  get('review-status').textContent = result.entries.length || discussionOnly ? '' : 'Choose a category for this note.';
  const messages = get('conversation-messages');
  if (messages) {
    messages.replaceChildren(...conversation.map(turn => {
      const bubble = element('article', null, 'voice-bubble user');
      bubble.append(element('strong', 'You'), element('p', turn));
      return bubble;
    }));
  }
  const sourceNode = get('extraction-source');
  if (result.source === 'gemini') {
    sourceNode.textContent = 'Live Gemini AI · Review and confirm before saving';
    sourceNode.className = 'small extraction-badge live';
  } else {
    const reason = result.fallback === 'unconfigured'
      ? 'Gemini API key not configured'
      : result.fallback === 'service-unavailable'
        ? 'Gemini service unavailable'
        : 'Local privacy mode';
    sourceNode.textContent = `Offline Fallback (${reason}) · Review and confirm before saving`;
    sourceNode.className = 'small extraction-badge offline';
  }
  window.dispatchEvent(new CustomEvent('vita:ai-source', { detail: result.source }));
  lastExtractionSource = result.source;
  setVoiceState(result.followUp ? 'clarification' : result.source !== 'gemini' && result.fallback ? 'fallback' : 'review');
  get('conversation-reply').hidden = !result.reply;
  get('conversation-reply-text').textContent = result.reply || '';
  correctionSuggestion = result.correction || null;
  get('correction-suggestion').hidden = !correctionSuggestion;
  get('correction-comparison').textContent = correctionSuggestion
    ? 'Suggested update: ' + correctionSuggestion.entry.text : '';
  get('follow-up-form').hidden = !result.followUp;
  get('follow-up-question').textContent = result.followUp || '';
}

function renderLiveAnalysisStrip(entries) {
  const strip = get('live-analysis-strip');
  if (!strip) return;
  if (!entries?.length) {
    strip.hidden = true;
    strip.replaceChildren();
    return;
  }
  const byKind = Object.entries(labels).map(([kind, label]) => {
    const items = entries.filter(item => item.kind === kind);
    return items.length ? `${label}: ${items.length}` : '';
  }).filter(Boolean);
  const latestSteps = measurements.find(item => item.type === 'steps');
  const latestHr = measurements.find(item => item.type === 'heart_rate');
  const latestSleep = measurements.find(item => item.type === 'sleep');
  const hasChest = entries.some(item => item.kind === 'symptom' && /\bchest\b/i.test(item.text));
  const historySymptoms = events.filter(item => item.kind === 'symptom').length;
  const awarenessText = hasChest
    ? 'Chest symptom detected — review conservative NHS/AHA escalation guidance below after saving.'
    : historySymptoms
      ? `Correlating with ${historySymptoms} prior symptom record(s) in your tracker history.`
      : 'No concerning symptom flags detected in this note.';
  const weekEvents = events.length + entries.length;
  const cards = [
    ['Extracted Live Input Breakdown', `${entries.length} items`, byKind.join(' · ') || 'Ready to confirm'],
    ['Live Tracker & Wearable Trends', latestSteps ? `${format.format(latestSteps.value)} steps` : `${measurements.length} readings`,
      [latestHr ? `${format.format(latestHr.value)} bpm` : '', latestSleep ? `${format.format(latestSleep.value)} min sleep` : ''].filter(Boolean).join(' · ') || 'Baseline wearable data'],
    ["Today's Contextual Suggestions", hasChest ? 'Priority check' : 'Synced', awarenessText],
    ['Updated Weekly Report Snapshot', `${weekEvents} total events`, `${entries.length} new + ${events.length} in 7-day history`]
  ];
  strip.replaceChildren(...cards.map(([label, headline, sub]) => {
    const card = element('article', null, 'glance-card');
    card.append(element('span', label, 'glance-label'), element('strong', headline), element('span', sub, 'glance-sub'));
    return card;
  }));
  strip.hidden = false;
}

function setConversationAnchor(entry, historyNote) {
  selectedEntry = entry || null;
  get('conversation-anchor').hidden = !entry && !historyNote;
  get('conversation-anchor-text').textContent = entry
    ? 'Discussing a confirmed ' + labels[entry.kind].toLowerCase() + ' entry: ' + entry.text
    : historyNote ? 'Continuing from: ' + historyNote : '';
  const gemini = get('gemini-consent');
  gemini.disabled = Boolean(entry || historyNote);
  if (gemini.disabled) gemini.checked = false;
}

get('clear-anchor').onclick = () => {
  resumedContext = [];
  conversation = [];
  setConversationAnchor(null);
};

function beginDiscussion(entry) {
  if (voiceActive || get('extract').disabled || get('save').disabled) return;
  resumedContext = [];
  conversation = [];
  get('review').hidden = true;
  setConversationAnchor(entry);
  get('capture').scrollIntoView({ block: 'center' });
  note.focus({ preventScroll: true });
}

function conversationPayload(message, context = [], useSavedContext = false) {
  const remember = get('remember-conversation').checked;
  return {
    note: message,
    context,
    demoConsent: get('gemini-consent').checked,
    remember,
    useSavedContext: remember && useSavedContext && !selectedEntry && !context.length,
    ...(selectedEntry ? { entryId: selectedEntry.id } : {})
  };
}

function compactConversation(messages) {
  return messages.length <= 3 ? messages : [messages[0], ...messages.slice(-2)];
}

get('note-form').onsubmit = async event => {
  event.preventDefault();
  if (voiceActive || get('extract').disabled || get('save').disabled) {
    instantSaveOnSubmit = false;
    return;
  }
  const shouldInstantSave = instantSaveOnSubmit;
  instantSaveOnSubmit = false;
  get('extract').disabled = true;
  get('mic').disabled = true;
  setVoiceState('processing');
  get('status').textContent = shouldInstantSave ? 'Extracting and saving to live dashboard…' : 'Preparing suggestions…';
  const submitted = note.value.trim();
  const context = resumedContext.slice();
  try {
    const result = await api('conversation', conversationPayload(submitted, context, true));
    conversation = compactConversation(context.concat(submitted));
    if (result.confirmedEntry) setConversationAnchor(result.confirmedEntry);
    get('follow-up-reply').value = '';
    if (shouldInstantSave && result.entries?.length && !result.confirmedEntry && !result.correction) {
      const wasSample = pendingSample;
      const { saved } = await api('events', { entries: result.entries, confirmed: true, ...(wasSample ? { source: 'sample' } : {}) });
      pendingSample = false;
      get('review').hidden = true;
      drafts.replaceChildren();
      conversation = [];
      resumedContext = [];
      setConversationAnchor(null);
      note.value = '';
      setVoiceState('saved');
      get('status').textContent = `Saved ${saved} ${wasSample ? 'fictional sample ' : ''}entries and updated dashboard.`;
      window.dispatchEvent(new Event('vita:records-changed'));
      await Promise.all([loadEvents(), loadMeasurements()]);
      await renderLiveResultsStack(result);
    } else {
      showCandidates(result, submitted);
      get('status').textContent = '';
      get('review').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (get('remember-conversation').checked) refreshHistory();
  } catch (error) {
    setVoiceState('error');
    get('status').textContent = error.message;
  } finally {
    get('extract').disabled = false;
    get('mic').disabled = !voiceSupported;
  }
};

async function renderLiveResultsStack(result, { saved = true, scroll = true } = {}) {
  const stack = get('live-results-stack');
  if (!stack) return;
  const badge = get('live-results-badge');
  const isGemini = result.source === 'gemini';
  badge.textContent = (isGemini ? 'Gemini AI Extracted' : 'Local Structured Parser') + (saved ? ' · Saved to SQLite' : ' · Ready to Confirm');
  badge.className = 'small extraction-badge ' + (isGemini ? 'live' : 'offline');

  const extractedBox = get('live-extracted-events');
  const detailPattern = /\b(?:\d+(?:\.\d+)?\s*(?:min(?:utes?)?|hours?|hrs?|mg|ml|kg|g|steps?|bpm)|(?:one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:hours?|minutes?|idlis?|rotis?|dosas?|tablets?)|mild|moderate|severe|brief)\b/gi;
  const orderedKinds = ['meal', 'activity', 'sleep', 'medication', 'symptom', 'wellbeing'];
  const groupedCards = orderedKinds.flatMap(kind => {
    const items = (result.entries || []).filter(item => item.kind === kind);
    if (!items.length) return [];
    const card = element('article', null, 'insight-card');
    const head = element('div', null, 'timeline-row-heading');
    head.append(
      element('h3', `${typeIcons[kind] || '•'} ${groupLabels[kind] || labels[kind] || kind}`),
      element('span', isGemini ? 'Gemini AI Extracted' : 'Local Structured Parser', 'record-source ' + (isGemini ? 'confirmed' : 'imported'))
    );
    const list = element('ul');
    for (const entry of items) {
      const li = element('li');
      const details = [...new Set(entry.text.match(detailPattern) || [])];
      const textNode = element('span', entry.text);
      li.append(textNode);
      if (details.length) li.append(' ', element('span', details.join(' · '), 'record-source'));
      if (saved) {
        const edit = element('button', 'Edit', 'secondary');
        edit.type = 'button';
        edit.style.marginLeft = '8px';
        edit.onclick = () => {
          const savedMatch = events.find(item => item.text === entry.text && item.kind === entry.kind && item.source !== 'fictional');
          if (savedMatch) openCorrection({ id: savedMatch.id, entry: entryFields(savedMatch), expected: entryFields(savedMatch) });
        };
        li.append(edit);
      }
      list.append(li);
    }
    card.append(head, list);
    return [card];
  });
  extractedBox.replaceChildren(...groupedCards);

  const graphBox = get('live-wearable-graphs');
  graphBox.className = 'live-chart-wrap';
  const today = localDate(new Date());
  const daysWindow = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return localDate(d);
  });
  const dayData = daysWindow.map(day => {
    const dayMeasurements = measurements.filter(m => localDate(m.measuredAt) === day);
    const hrValues = dayMeasurements.filter(m => m.type === 'heart_rate').map(m => Number(m.value));
    const stepValues = dayMeasurements.filter(m => m.type === 'steps').map(m => Number(m.value));
    const sleepValues = dayMeasurements.filter(m => m.type === 'sleep').map(m => Number(m.value));
    const dayEvents = [
      ...events.filter(e => (e.occurredOn || localDate(e.loggedAt)) === day),
      ...(day === today ? result.entries : [])
    ];
    const activeMinutes = dayEvents
      .filter(e => e.kind === 'activity')
      .reduce((sum, e) => {
        const m = /(\d+)\s*(?:min|minute)/i.exec(e.text);
        return sum + (m ? Number(m[1]) : 0);
      }, 0);
    let sleepHours = sleepValues.length ? sleepValues.at(-1) / 60 : null;
    if (sleepHours === null) {
      const sleepNote = dayEvents.find(e => e.kind === 'sleep');
      const h = sleepNote && /(\d+(?:\.\d+)?)\s*hours?/i.exec(sleepNote.text);
      if (h) sleepHours = Number(h[1]);
    }
    const hasExertionOrChest = dayEvents.some(e =>
      (e.kind === 'symptom' && /\b(?:chest|tightness|breathless|dizzy)\b/i.test(e.text)) ||
      (e.kind === 'activity' && /\b(?:stairs|run|workout|gym|exertion)\b/i.test(e.text))
    );
    const hasLowSleep = sleepHours !== null && sleepHours < 6;
    const hasAlert = hasExertionOrChest || hasLowSleep;
    const restingHr = hrValues.length ? Math.min(...hrValues) : null;
    const peakHr = hrValues.length ? Math.max(...hrValues) : null;
    const steps = stepValues.length ? stepValues.reduce((a, b) => a + b, 0) : 0;
    return { day, label: day.slice(5), restingHr, peakHr, steps, activeMinutes, sleepHours, hasExertionOrChest, hasLowSleep, hasAlert };
  });

  const maxSteps = Math.max(8000, ...dayData.map(d => d.steps));
  const hrList = dayData.flatMap(d => [d.restingHr, d.peakHr].filter(v => v !== null));
  const minHr = Math.min(55, ...(hrList.length ? hrList : [60])) - 5;
  const maxHr = Math.max(115, ...(hrList.length ? hrList : [100])) + 10;
  const W = 880, H = 300;
  const pad = { left: 58, right: 58, top: 28, bottom: 40 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const xAt = i => pad.left + (i + 0.5) * (plotW / 7);
  const ySteps = v => pad.top + plotH * (1 - v / maxSteps);
  const yHr = v => pad.top + plotH * (1 - (v - minHr) / (maxHr - minHr));
  const ySleep = h => pad.top + plotH * (1 - Math.min(10, Math.max(0, h)) / 10);
  const svgNS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs = {}, text) => {
    const node = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    if (text != null) node.textContent = text;
    return node;
  };
  const smoothPath = pts => {
    if (pts.length < 2) return '';
    let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const mx = (x0 + x1) / 2;
      d += ` C ${mx.toFixed(1)} ${y0.toFixed(1)}, ${mx.toFixed(1)} ${y1.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    }
    return d;
  };

  function drawFilteredChart() {
    const showSteps = liveChartFilter === 'all' || liveChartFilter === 'steps';
    const showHr = liveChartFilter === 'all' || liveChartFilter === 'hr';
    const showSleep = liveChartFilter === 'all' || liveChartFilter === 'sleep';

    const pills = element('div', null, 'chart-filter-pills');
    for (const [key, label] of [
      ['all', 'All Metrics'],
      ['hr', 'Heart Rate (bpm)'],
      ['steps', 'Daily Steps'],
      ['sleep', 'Sleep Duration (hrs)']
    ]) {
      const btn = element('button', label, 'chart-pill' + (liveChartFilter === key ? ' active' : ''));
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(liveChartFilter === key));
      btn.onclick = () => {
        liveChartFilter = key;
        drawFilteredChart();
      };
      pills.append(btn);
    }

    const legend = element('div', null, 'live-chart-legend');
    const legendItems = [
      showSteps && ['steps', 'Daily Steps (bars)'],
      showHr && ['hr', 'Heart Rate (bpm)'],
      showHr && ['spike', 'Symptom / Exertion Alert'],
      showSleep && ['sleep', 'Sleep Duration (hrs)'],
      showSleep && ['target', '7.5h Sleep Target']
    ].filter(Boolean);
    for (const [cls, text] of legendItems) legend.append(element('span', text, 'legend-item ' + cls));

    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'live-multi-svg', role: 'img', 'aria-label': '7-day heart rate, steps, and sleep trend chart' });
    // Highlight Today column
    const todayIdx = dayData.findIndex(d => d.day === today);
    if (todayIdx >= 0) {
      const colW = plotW / 7;
      svg.append(svgEl('rect', {
        x: xAt(todayIdx) - colW / 2 + 2, y: pad.top, width: colW - 4, height: plotH,
        rx: 8, fill: '#2dd4bf', opacity: 0.08
      }));
    }

    for (let i = 0; i <= 4; i++) {
      const ratio = i / 4;
      const y = pad.top + plotH * (1 - ratio);
      svg.append(svgEl('line', { x1: pad.left, y1: y, x2: W - pad.right, y2: y, stroke: '#1d3a49', 'stroke-width': 1 }));
      const leftLabel = liveChartFilter === 'hr'
        ? `${Math.round(minHr + (maxHr - minHr) * ratio)} bpm`
        : liveChartFilter === 'sleep'
          ? `${(10 * ratio).toFixed(1)}h`
          : format.format(Math.round(maxSteps * ratio));
      svg.append(svgEl('text', { x: pad.left - 8, y: y + 4, 'text-anchor': 'end', fill: '#8cb0bc', 'font-size': 11 }, leftLabel));
      if (liveChartFilter === 'all') {
        const hrTick = Math.round(minHr + (maxHr - minHr) * ratio);
        svg.append(svgEl('text', { x: W - pad.right + 8, y: y + 4, 'text-anchor': 'start', fill: '#f5b851', 'font-size': 11 }, `${hrTick} bpm`));
      }
    }

    if (showSleep) {
      const yTarget = ySleep(7.5);
      svg.append(svgEl('line', { x1: pad.left, y1: yTarget, x2: W - pad.right, y2: yTarget, stroke: '#38bdf8', 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }));
      svg.append(svgEl('text', { x: pad.left + 6, y: yTarget - 5, fill: '#7dd3fc', 'font-size': 10.5, 'font-weight': 600 }, '7.5h sleep target'));
    }

    const tooltip = element('p', 'Hover or focus any day point to inspect heart rate, steps, active minutes, and sleep.', 'live-chart-tooltip');
    tooltip.id = 'live-chart-tooltip';
    const showTip = d => {
      const hrTxt = d.restingHr !== null ? `${d.restingHr}${d.peakHr !== d.restingHr ? '–' + d.peakHr : ''} bpm` : 'No HR';
      const sleepTxt = d.sleepHours !== null ? `${d.sleepHours.toFixed(1)}h sleep (vs 7.5h)` : 'No sleep reading';
      const actTxt = d.activeMinutes ? ` · ${d.activeMinutes} active min` : '';
      const flagTxt = d.hasExertionOrChest ? ' · Alert: Symptom/Exertion logged' : d.hasLowSleep ? ' · Alert: Low sleep (<6h)' : '';
      tooltip.textContent = `${d.day === today ? 'Today (' + d.day + ')' : d.day}: ${hrTxt} · ${format.format(d.steps)} steps${actTxt} · ${sleepTxt}${flagTxt}`;
    };

    const barW = Math.min(36, plotW / 7 * 0.48);
    dayData.forEach((d, i) => {
      const cx = xAt(i);
      if (showSteps && d.steps > 0) {
        const yTop = ySteps(d.steps);
        const bar = svgEl('rect', {
          x: cx - barW / 2, y: yTop, width: barW, height: Math.max(2, pad.top + plotH - yTop),
          rx: 4, fill: d.day === today ? '#2dd4bf' : '#147a6c', opacity: d.day === today ? 0.94 : 0.72,
          class: 'live-bar', tabindex: 0
        });
        bar.addEventListener('pointerenter', () => showTip(d));
        bar.addEventListener('focus', () => showTip(d));
        svg.append(bar);
      }
      svg.append(svgEl('text', { x: cx, y: H - 12, 'text-anchor': 'middle', fill: d.day === today ? '#5eead4' : '#9bb8c2', 'font-size': 11.5, 'font-weight': d.day === today ? 700 : 500 }, d.day === today ? 'Today' : d.label));
    });

    if (showSleep) {
      const sleepPts = dayData.map((d, i) => d.sleepHours !== null ? [xAt(i), ySleep(d.sleepHours)] : null).filter(Boolean);
      if (sleepPts.length > 1) svg.append(svgEl('path', { fill: 'none', stroke: '#7dd3fc', 'stroke-width': 2.3, class: 'live-line', d: smoothPath(sleepPts) }));
    }
    if (showHr) {
      const hrPts = dayData.map((d, i) => d.peakHr !== null ? [xAt(i), yHr(d.peakHr)] : null).filter(Boolean);
      if (hrPts.length > 1) svg.append(svgEl('path', { fill: 'none', stroke: '#f5b851', 'stroke-width': 2.6, class: 'live-line', d: smoothPath(hrPts) }));
    }

    dayData.forEach((d, i) => {
      const cx = xAt(i);
      if (showSleep && d.sleepHours !== null) {
        const isTodayLow = d.day === today && d.hasLowSleep;
        if (d.day === today) svg.append(svgEl('circle', { cx, cy: ySleep(d.sleepHours), r: 8, fill: 'none', stroke: isTodayLow ? '#fb7185' : '#38bdf8', 'stroke-width': 1.8 }));
        const dot = svgEl('circle', { cx, cy: ySleep(d.sleepHours), r: 4.5, fill: isTodayLow ? '#fb7185' : '#38bdf8', stroke: '#0c1d2a', 'stroke-width': 1.5, tabindex: 0 });
        dot.addEventListener('pointerenter', () => showTip(d));
        dot.addEventListener('focus', () => showTip(d));
        svg.append(dot);
      }
      if (showHr && d.peakHr !== null) {
        if (d.hasExertionOrChest || d.day === today) {
          svg.append(svgEl('circle', { cx, cy: yHr(d.peakHr), r: 9.5, fill: 'none', stroke: d.hasExertionOrChest ? '#fb7185' : '#2dd4bf', 'stroke-width': 2 }));
        }
        const dot = svgEl('circle', {
          cx, cy: yHr(d.peakHr), r: d.hasExertionOrChest ? 5.5 : 4.5,
          fill: d.hasExertionOrChest ? '#fb7185' : '#f5b851', stroke: '#0c1d2a', 'stroke-width': 1.5, tabindex: 0
        });
        dot.addEventListener('pointerenter', () => showTip(d));
        dot.addEventListener('focus', () => showTip(d));
        svg.append(dot);
      }
      if (d.day === today && d.hasAlert) {
        const alertY = pad.top + 10;
        svg.append(svgEl('circle', { cx, cy: alertY, r: 9, fill: '#fb7185' }));
        svg.append(svgEl('text', { x: cx, y: alertY + 4, 'text-anchor': 'middle', fill: '#0c1d2a', 'font-size': 12, 'font-weight': 800 }, '!'));
      }
    });

    graphBox.replaceChildren(pills, legend, svg, tooltip);
  }

  drawFilteredChart();

  const scope = get('insight-scope').value;
  try {
    const insightsData = await api('insights?' + new URLSearchParams({ zone, scope }));
    const awarenessBox = get('live-awareness-cards');
    awarenessBox.replaceChildren(...(insightsData.insights.length
      ? insightsData.insights.slice(0, 4).map(renderInsight)
      : [element('p', 'No longitudinal patterns detected yet for this scope.')]));
  } catch {
    get('live-awareness-cards').replaceChildren(element('p', 'Unable to load preventive insights right now.'));
  }

  stack.hidden = false;
  if (scroll) stack.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

get('follow-up-form').onsubmit = async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type=submit]');
  if (voiceActive || get('extract').disabled || get('save').disabled || button.disabled) return;
  const reply = get('follow-up-reply').value.trim();
  if (!reply) return;
  button.disabled = get('extract').disabled = get('save').disabled = get('mic').disabled = true;
  setVoiceState('processing');
  try {
    const result = await api('conversation', conversationPayload(reply, conversation));
    conversation = compactConversation(conversation.concat(reply));
    if (result.confirmedEntry) setConversationAnchor(result.confirmedEntry);
    showCandidates(result, reply);
    get('follow-up-reply').value = '';
    if (get('remember-conversation').checked) refreshHistory();
  } catch (error) {
    setVoiceState('error');
    get('review-status').textContent = error.message;
  } finally {
    button.disabled = get('extract').disabled = get('save').disabled = false;
    get('mic').disabled = !voiceSupported;
  }
};

const speakQuestion = get('read-question');
speakQuestion.hidden = !supportsSpeech;
speakQuestion.onclick = () => speakText(get('follow-up-question').textContent);
const speakReply = get('read-reply');
speakReply.hidden = !supportsSpeech;
speakReply.onclick = () => speakText(get('conversation-reply-text').textContent);

async function refreshHistory() {
  const history = get('conversation-history');
  if (!history.open) return;
  const request = ++historyRequest;
  const box = get('conversation-turns');
  box.textContent = 'Loading saved notes…';
  try {
    const { turns } = await api('conversation/thread');
    if (request !== historyRequest) return;
    const list = element('ol', null, 'thread-list');
    turns.forEach((turn, index) => {
      const item = element('li');
      const continueButton = element('button', 'Continue', 'secondary');
      continueButton.type = 'button';
      continueButton.onclick = () => {
        if (voiceActive || get('extract').disabled || get('save').disabled) return;
        resumedContext = turns.slice(Math.max(index - 2, 0), index + 1).map(message => message.note);
        get('remember-conversation').checked = true;
        setConversationAnchor(events.find(entry => entry.id === turn.entryId), turn.note);
        note.focus();
      };
      item.append(element('p', turn.note), element('small', new Date(turn.createdAt).toLocaleString()), continueButton);
      list.append(item);
    });
    box.replaceChildren(turns.length ? list : element('p', 'No saved conversation.'));
    get('clear-conversation').hidden = !turns.length;
  } catch (error) {
    if (request === historyRequest) box.textContent = error.message;
  }
}

get('conversation-history').ontoggle = refreshHistory;
get('clear-conversation').onclick = async () => {
  const button = get('clear-conversation');
  button.disabled = true;
  try {
    await api('conversation/thread', undefined, 'DELETE');
    get('clear-anchor').click();
    await refreshHistory();
  } catch (error) {
    get('conversation-turns').textContent = error.message;
  } finally {
    button.disabled = false;
  }
};

get('review-form').onsubmit = async event => {
  event.preventDefault();
  if (voiceActive || get('save').disabled || get('extract').disabled) return;
  get('save').disabled = true;
  get('mic').disabled = true;
  try {
    const entries = Array.from(drafts.children, row => ({
      kind: row.querySelector('select').value,
      text: row.querySelector('textarea').value,
      occurredOn: row.querySelector('input').value || null
    }));
    const wasSample = pendingSample;
    const { saved } = await api('events', { entries, confirmed: true, ...(wasSample ? { source: 'sample' } : {}) });
    pendingSample = false;
    get('review').hidden = true;
    drafts.replaceChildren();
    conversation = [];
    resumedContext = [];
    setConversationAnchor(null);
    note.value = '';
    setVoiceState('saved');
    get('status').textContent = 'Saved ' + saved + (wasSample ? ' fictional sample entries.' : ' entries.');
    if (wasSample) {
      get('sample-status').textContent = `Saved ${saved} fictional sample record(s). All graphs and insights updated.`;
      get('timeline-source').value = 'fictional';
      get('insight-scope').value = 'fictional';
      get('wearable-source').value = 'fictional';
      const visitScope = get('visit-report-scope');
      if (visitScope) visitScope.value = 'fictional';
    }
    window.dispatchEvent(new Event('vita:records-changed'));
    await Promise.all([loadEvents(), loadMeasurements()]);
    await renderLiveResultsStack({ entries, source: lastExtractionSource });
  } catch (error) {
    setVoiceState('error');
    get(get('review').hidden ? 'status' : 'review-status').textContent = error.message;
  } finally {
    get('save').disabled = false;
    get('mic').disabled = !voiceSupported;
  }
};

const voiceSupported = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
if (!voiceSupported) {
  setVoiceState('fallback', 'Text entry available');
  get('status').textContent = 'Voice dictation unavailable in this browser session — type or paste your note below.';
}
const capture = get('capture');
const waveform = capture.querySelector('.wave');
const bars = Array.from({ length: 19 }, (_, index) => {
  const bar = element('i');
  bar.style.setProperty('--wave-index', index);
  bar.style.setProperty('--wave-weight', 0.22 + Math.sin(index / 18 * Math.PI) * 0.78);
  return bar;
});
waveform?.replaceChildren(...bars);
const voice = setupVoice({
  note, mic: get('mic'), state: get('mic-state'), status: get('status'),
  onActiveChange(active) {
    voiceActive = active;
    get('example').disabled = get('extract').disabled = active;
  },
  onPhaseChange(phase, failed) {
    if (phase === 'idle' && failed) {
      setVoiceState('fallback', 'Text entry available');
      get('status').textContent = 'Voice dictation unavailable in this browser session — type or paste your note below.';
      note.focus();
      return;
    }
    const display = { starting: 'starting', listening: 'listening', stopping: 'finishing', idle: 'ready' };
    setVoiceState(display[phase]);
  },
  onTranscript({ text, active, final }) {
    capture.classList.toggle('listening', active);
    const panel = get('live-transcript');
    panel.hidden = !active;
    panel.dataset.transcriptState = final ? 'stable' : 'interim';
    get('live-transcript-text').textContent = text || 'Start speaking.';
  },
  onAmplitude(sample) {
    capture.toggleAttribute('data-audio-reactive', Boolean(sample));
    capture.style.setProperty('--audio-level', sample?.level || 0);
    bars.forEach((bar, index) => bar.style.setProperty('--wave-level', sample?.bars[index] || 0));
  }
});
window.addEventListener('vita:view-changed', event => {
  if (event.detail !== 'journal') voice?.stop();
});

async function loadEvents() {
  events = await api('events');
  get('reset-sample').disabled = !events.some(entry => entry.sample) && !demoActive;
  renderTimeline();
}

function entryFields(entry) {
  return { kind: entry.kind, text: entry.text, occurredOn: entry.occurredOn || null };
}

function openCorrection(candidate) {
  const entry = events.find(item => item.id === candidate.id);
  if (!entry || entry.source === 'fictional') {
    get('review-status').textContent = 'This confirmed entry is no longer available for editing.';
    return;
  }
  correction = candidate;
  get('correction-original').textContent = 'Saved entry: ' + candidate.expected.text;
  get('correction-kind').value = candidate.entry.kind;
  get('correction-text').value = candidate.entry.text;
  get('correction-date').value = candidate.entry.occurredOn || '';
  get('correction-status').textContent = '';
  get('correction-dialog').showModal();
}

for (const [value, label] of Object.entries(labels)) get('correction-kind').add(new Option(label, value));
get('review-correction').onclick = () => { if (correctionSuggestion) openCorrection(correctionSuggestion); };
get('cancel-correction').onclick = () => get('correction-dialog').close();
get('correction-form').onsubmit = async event => {
  event.preventDefault();
  if (!correction) return;
  const button = get('save-correction');
  button.disabled = true;
  try {
    await api('events/correct', {
      id: correction.id,
      confirmed: true,
      expected: correction.expected,
      entry: {
        kind: get('correction-kind').value,
        text: get('correction-text').value,
        occurredOn: get('correction-date').value || null
      }
    });
    get('correction-dialog').close();
    correctionSuggestion = null;
    get('correction-suggestion').hidden = true;
    window.dispatchEvent(new Event('vita:records-changed'));
    await loadEvents();
    if (selectedEntry?.id === correction.id) setConversationAnchor(events.find(entry => entry.id === correction.id));
    revealTimelineRecord('journal-' + correction.id);
    get('timeline-count').textContent += ' · Correction saved';
  } catch (error) {
    const status = get('correction-dialog').open ? 'correction-status' : 'timeline-count';
    get(status).textContent = error.message;
  } finally {
    button.disabled = false;
  }
};

function renderTimeline() {
  const journalRows = events.map(entry => {
    const logged = new Date(entry.loggedAt).toLocaleDateString();
    const localLogged = localDate(entry.loggedAt);
    return {
      id: 'journal-' + entry.id,
      type: entry.kind,
      source: entry.source === 'fictional' ? 'fictional' : 'confirmed',
      order: entry.occurredOn || entry.loggedAt,
      day: entry.occurredOn || localLogged,
      title: labels[entry.kind],
      text: entry.text,
      date: entry.occurredOn || 'Event date unknown · Logged ' + logged,
      journal: entry
    };
  });
  const wearableRows = measurements.map(entry => ({
    id: 'measurement-' + entry.id,
    type: 'measurement',
    source: entry.source === 'fictional' ? 'fictional' : 'imported',
    order: entry.measuredAt,
    day: localDate(entry.measuredAt),
    title: measurementLabels[entry.type],
    text: format.format(entry.value) + ' ' + measurementUnits[entry.type],
    date: new Date(entry.measuredAt).toLocaleString()
  }));
  timelineRows = [...journalRows, ...wearableRows].sort((a, b) => b.order.localeCompare(a.order));
  drawTimeline();
  report();
  updateGlance();
}

function updateGlance(insightCount) {
  const today = localDate(new Date());
  const scope = get('insight-scope').value;
  const fictional = scope === 'fictional';
  const inScope = entry => (entry.source === 'fictional') === fictional;
  const todayEvents = events.filter(entry => inScope(entry) && (entry.occurredOn || localDate(entry.loggedAt)) === today);
  get('glance-entries').textContent = format.format(todayEvents.length);
  get('glance-entries-sub').textContent = fictional ? 'Fictional demo' : 'Confirmed journal';
  for (const [label, type] of [['hr', 'heart_rate'], ['steps', 'steps']]) {
    const latest = measurements.find(item => inScope(item) && item.type === type);
    get('glance-' + label).textContent = latest
      ? format.format(latest.value) + (type === 'heart_rate' ? ' bpm' : '') : '—';
    const origin = fictional ? 'Fictional demo' : 'Imported wearable';
    const date = latest ? new Date(latest.measuredAt).toLocaleDateString() : 'No readings yet';
    get('glance-' + label + '-sub').textContent = origin + ' · ' + date;
  }
  if (typeof insightCount === 'number') {
    get('glance-alerts').textContent = format.format(insightCount);
    get('glance-alerts-sub').textContent = fictional ? 'Fictional demo' : 'Confirmed journal and imports';
  }
}

function drawTimeline() {
  const type = get('timeline-type').value;
  const source = get('timeline-source').value;
  const dateFilter = get('timeline-date').value;
  const matching = timelineRows.filter(entry =>
    (type === 'all' || entry.type === type) &&
    (source === 'all' || entry.source === source) &&
    (!dateFilter || entry.day === dateFilter));
  const page = matching.slice(0, timelineLimit);
  get('events').replaceChildren(...page.map(entry => {
    const row = element('article', null, 'item ' + entry.source);
    row.id = entry.id;
    row.dataset.day = entry.day;
    row.dataset.kind = entry.type;
    row.tabIndex = -1;
    const heading = element('div', null, 'timeline-row-heading');
    const icon = element('span', typeIcons[entry.type] || '•', 'timeline-icon');
    icon.setAttribute('aria-hidden', 'true');
    heading.append(icon, element('strong', entry.title), element('span', sourceLabels[entry.source], 'record-source ' + entry.source));
    row.append(heading, element('p', entry.text), element('div', entry.date, 'small'));
    if (entry.journal && entry.source === 'confirmed') {
      const actions = element('div', null, 'timeline-actions');
      const discuss = element('button', 'Discuss', 'secondary');
      const edit = element('button', 'Edit', 'secondary');
      discuss.type = edit.type = 'button';
      discuss.onclick = () => beginDiscussion(entry.journal);
      edit.onclick = () => openCorrection({ id: entry.journal.id, entry: entryFields(entry.journal), expected: entryFields(entry.journal) });
      actions.append(discuss, edit);
      row.append(actions);
    }
    return row;
  }));
  if (!page.length) get('events').textContent = timelineRows.length
    ? 'No records match the selected filters.' : 'Confirmed entries and imported measurements will appear here.';
  get('timeline-count').textContent = matching.length ? 'Showing ' + page.length + ' of ' + matching.length + ' records' : '';
  get('timeline-more').hidden = matching.length <= timelineLimit;
}

function revealTimelineRecord(id) {
  const index = timelineRows.findIndex(row => row.id === id);
  if (index < 0) return false;
  if (!get(id)) {
    get('timeline-type').value = get('timeline-source').value = 'all';
    get('timeline-date').value = '';
    timelineLimit = Math.max(30, index + 1);
    drawTimeline();
  }
  const row = get(id);
  row.scrollIntoView({ block: 'center' });
  row.focus({ preventScroll: true });
  return true;
}

for (const id of ['timeline-type', 'timeline-source', 'timeline-date']) get(id).onchange = () => {
  timelineLimit = 30;
  drawTimeline();
};
get('timeline-more').onclick = () => {
  const previous = get('events').lastElementChild;
  timelineLimit += 30;
  drawTimeline();
  if (previous) get(previous.id)?.nextElementSibling?.focus();
};

function renderInsight(insight) {
  const article = element('article', null, 'insight-card ' + insight.severity);
  const label = element('p', insight.severity === 'urgent' ? 'Time-sensitive guidance' : '', 'insight-label');
  if (label.textContent) article.append(label);
  article.append(element('h3', insight.title), element('p', insight.observation));
  const details = element('dl');
  details.append(element('dt', 'Limitations'), element('dd', insight.limitations),
    element('dt', 'Next step'), element('dd', insight.nextStep));
  article.append(details);
  if (insight.evidence.length) {
    const evidence = element('details', null, 'insight-evidence');
    const list = element('ul');
    const total = insight.evidenceCount || insight.evidence.length;
    evidence.append(element('summary', 'Supporting records (' + insight.evidence.length +
      (total > insight.evidence.length ? ' of ' + total : '') + ')'), list);
    for (const record of insight.evidence) {
      const item = element('li');
      const id = record.kind + '-' + record.id;
      const names = { journal: 'Journal entry', measurement: 'Wearable reading', instruction: 'Clinician instruction' };
      const link = element('a', names[record.kind] || 'Record');
      link.href = '#' + (record.kind === 'instruction' ? 'clinician-reports' : 'timeline');
      link.onclick = event => {
        if (record.kind === 'instruction') {
          event.preventDefault();
          window.dispatchEvent(new CustomEvent('vita:show-instruction', { detail: { id, source: record.source } }));
        } else if (revealTimelineRecord(id)) event.preventDefault();
      };
      item.append(link, element('small', [sourceLabels[record.source] || record.source, record.date].filter(Boolean).join(' · ')),
        element('p', record.text));
      list.append(item);
    }
    article.append(evidence);
  }
  if (insight.sources?.length) {
    const sources = element('ul', null, 'insight-sources');
    for (const source of insight.sources) {
      const item = element('li');
      const link = element('a', source.label);
      link.href = source.url;
      link.rel = 'noopener noreferrer';
      link.target = '_blank';
      item.append(link);
      sources.append(item);
    }
    article.append(sources);
  }
  return article;
}

async function refreshInsights() {
  const request = ++insightRequest;
  const status = get('insight-status');
  const cards = get('insight-cards');
  const scope = get('insight-scope').value;
  const parameters = new URLSearchParams({ zone, scope });
  status.textContent = 'Reviewing records…';
  get('glance-alerts').textContent = '—';
  get('glance-alerts-sub').textContent = 'Reviewing records…';
  updateGlance();
  cards.setAttribute('aria-busy', 'true');
  cards.replaceChildren();
  try {
    const result = await api('insights?' + parameters);
    if (request !== insightRequest) return;
    status.textContent = result.insights.length ? (scope === 'fictional' ? 'Based on the fictional profile' : 'Based on confirmed journal entries and imports')
      : 'There is not enough evidence for insights in this view yet.';
    updateGlance(result.insights.length);
    cards.replaceChildren(...result.insights.map(renderInsight));
  } catch (error) {
    if (request !== insightRequest) return;
    status.textContent = error.message;
    get('glance-alerts-sub').textContent = 'Insights unavailable';
    const retry = element('button', 'Retry insights', 'secondary');
    retry.type = 'button';
    retry.onclick = refreshInsights;
    cards.replaceChildren(retry);
  } finally {
    if (request === insightRequest) cards.removeAttribute('aria-busy');
  }
}

get('insight-scope').onchange = refreshInsights;
window.addEventListener('vita:records-changed', refreshInsights);
refreshInsights();

function displayDemoState(result) {
  demoActive = result.active;
  get('reset-sample').disabled = !events.some(entry => entry.sample) && !demoActive;
  get('demo-toggle').textContent = result.active ? 'Remove 7-Day Fictional Demo Profile' : 'Load 7-Day Fictional Demo Profile';
  get('demo-toggle').classList.toggle('secondary', result.active);
  get('demo-status').textContent = result.active
    ? 'Fictional records are active. Removing the profile clears only its example records.'
    : 'Fictional demo profile is off.';
}

async function loadDemoState() {
  try {
    let result = await api('demo');
    if (!result.active && !navigator.webdriver && !sessionStorage.getItem('vita_demo_dismissed')) {
      result = await api('demo', { action: 'load', zone });
      await Promise.all([loadEvents(), loadMeasurements()]);
    }
    displayDemoState(result);
    if (result.active) {
      get('timeline-source').value = 'fictional';
      get('insight-scope').value = 'fictional';
      get('wearable-source').value = 'fictional';
      const visitScope = get('visit-report-scope');
      if (visitScope) visitScope.value = 'fictional';
      window.dispatchEvent(new Event('vita:records-changed'));
    }
    get('demo-toggle').disabled = false;
  } catch (error) {
    get('demo-status').textContent = error.message;
  }
}

get('demo-toggle').onclick = async () => {
  const button = get('demo-toggle');
  const action = demoActive ? 'remove' : 'load';
  button.disabled = true;
  get('demo-status').textContent = demoActive ? 'Removing the fictional profile…' : 'Loading the fictional profile…';
  try {
    const result = await api('demo', { action, zone });
    displayDemoState(result);
    get('timeline-type').value = 'all';
    get('timeline-date').value = '';
    get('timeline-source').value = result.active ? 'fictional' : 'all';
    get('insight-scope').value = result.active ? 'fictional' : 'personal';
    get('wearable-source').value = result.active ? 'fictional' : 'imported';
    const visitScope = get('visit-report-scope');
    if (visitScope) visitScope.value = result.active ? 'fictional' : 'personal';
    timelineLimit = 30;
    window.dispatchEvent(new Event('vita:records-changed'));
    await Promise.all([loadEvents(), loadMeasurements()]);
    await renderLiveResultsStack({ entries, source: lastExtractionSource });
  } catch (error) {
    get('demo-status').textContent = error.message;
  } finally {
    button.disabled = false;
  }
};
loadDemoState();

function report() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - Number(get('period').value) + 1);
  const recent = events.filter(entry => entry.source !== 'fictional' && new Date(entry.loggedAt) >= start);
  get('report').replaceChildren(element('p', recent.length + ' confirmed entries'));
  for (const [kind, label] of Object.entries(labels)) {
    const count = recent.filter(entry => entry.kind === kind).length;
    if (count) get('report').append(element('div', label + ' · ' + count, 'item'));
  }
  const withActivity = recent.filter(entry => entry.kind === 'symptom'
    && /\b(?:during|while)\b/i.test(entry.text)
    && /\b(?:workout|gym|bench press|exercise|walk(?:ing)?|running|cycling)\b/i.test(entry.text));
  get('awareness').textContent = withActivity.length
    ? 'Your journal has ' + withActivity.length + (withActivity.length === 1 ? ' symptom entry' : ' symptom entries')
      + ' mentioning a symptom during activity.'
    : '';
  const inPeriod = measurements.filter(entry => entry.source !== 'fictional' && new Date(entry.measuredAt) >= start && new Date(entry.measuredAt) <= new Date());
  const summary = Object.keys(measurementLabels).flatMap(type => {
    const count = inPeriod.filter(entry => entry.type === type).length;
    return count ? [measurementLabels[type] + ' (' + count + ')'] : [];
  });
  get('wearable-report').textContent = summary.length
    ? 'Measured in this period · ' + summary.join(', ')
    : 'No imported measurements recorded in this period.';
}
get('period').onchange = report;
loadEvents().catch(error => { get('events').textContent = error.message; });

function summaryText() {
  const period = get('period').selectedOptions[0].textContent;
  const counts = Array.from(get('report').children, node => node.textContent);
  return ['VITA journal summary', period, new Date().toLocaleDateString(), '', 'Journal entries by logged date',
    ...counts, get('awareness').textContent, '', 'Wearable measurements by recorded date',
    get('wearable-report').textContent].join('\n');
}

get('download-report').onclick = () => {
  const url = URL.createObjectURL(new Blob([summaryText()], { type: 'text/plain;charset=utf-8' }));
  const link = element('a');
  link.href = url;
  link.download = 'vita-summary.txt';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

if ('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window) {
  const button = get('read-report');
  button.hidden = false;
  let current = null;
  button.onclick = () => {
    if (current) {
      current = null;
      speechSynthesis.cancel();
      button.textContent = 'Read summary aloud';
      return;
    }
    const speech = new SpeechSynthesisUtterance(summaryText());
    speech.lang = 'en';
    speech.onend = speech.onerror = () => {
      if (current !== speech) return;
      current = null;
      button.textContent = 'Read summary aloud';
    };
    current = speech;
    button.textContent = 'Stop reading';
    speechSynthesis.speak(speech);
  };
}

async function loadMeasurements() {
  measurements = await api('measurements');
  get('measurements').textContent = format.format(measurements.length) + ' imported measurements';
  const fictional = measurements.filter(entry => entry.source === 'fictional').length;
  if (fictional) {
    get('measurements').textContent = format.format(measurements.length - fictional) + ' imported · ' +
      format.format(fictional) + ' fictional readings';
  }
  const type = get('wearable-type');
  const previousType = type.value;
  type.replaceChildren(...Object.entries(measurementLabels)
    .filter(([key]) => measurements.some(entry => entry.type === key))
    .map(([key, label]) => new Option(label, key)));
  if ([...type.options].some(option => option.value === previousType)) type.value = previousType;
  get('wearable-trend').hidden = !measurements.length;
  updateWearableTrend();
  renderTimeline();
}
loadMeasurements().catch(error => { get('measurements').textContent = error.message; });

let trendPoints = [];

function updateWearableTrend() {
  const minimum = new Date();
  const range = get('wearable-range').value;
  minimum.setHours(0, 0, 0, 0);
  if (range !== 'all') minimum.setDate(minimum.getDate() - Number(range) + 1);
  const selectedType = get('wearable-type').value;
  const selectedSource = get('wearable-source').value;
  trendPoints = measurements.filter(entry => entry.type === selectedType &&
    (entry.source === 'fictional' ? 'fictional' : 'imported') === selectedSource &&
    (range === 'all' || (new Date(entry.measuredAt) >= minimum && new Date(entry.measuredAt) <= new Date())))
    .slice(0, 300).reverse();
  const options = get('wearable-point');
  options.replaceChildren(...trendPoints.map((entry, index) => new Option(new Date(entry.measuredAt).toLocaleString(), index)));
  options.disabled = !trendPoints.length;
  if (trendPoints.length) options.value = trendPoints.length - 1;
  drawWearableTrend();
}

function drawWearableTrend() {
  const selectedIndex = Number(get('wearable-point').value);
  const detail = get('wearable-detail');
  get('wearable-chart').hidden = !trendPoints.length;
  showWearableChart(trendPoints, selectedIndex);
  if (!trendPoints.length) {
    detail.textContent = 'No measurements match these filters.';
    return;
  }
  const selected = trendPoints[selectedIndex];
  const unit = measurementUnits[selected.type];
  detail.textContent = new Date(selected.measuredAt).toLocaleString() + ' · ' + format.format(selected.value) + ' ' + unit +
    ' · ' + sourceLabels[selected.source === 'fictional' ? 'fictional' : 'imported'];
}

get('wearable-type').onchange = get('wearable-range').onchange = get('wearable-source').onchange = updateWearableTrend;
get('wearable-point').onchange = drawWearableTrend;

get('wearable-form').onsubmit = async event => {
  event.preventDefault();
  const file = get('wearable-file').files[0];
  const status = get('wearable-status');
  if (!file || file.size > 96_000) {
    status.textContent = 'Choose a CSV smaller than 96 KB.';
    return;
  }
  const button = get('wearable-import');
  button.disabled = true;
  status.textContent = 'Importing…';
  try {
    const result = await api('measurements/import', { csv: await file.text() });
    status.textContent = 'Imported ' + result.saved + ' · Skipped ' + result.duplicates + ' duplicates';
    event.target.reset();
    get('wearable-source').value = 'imported';
    window.dispatchEvent(new Event('vita:records-changed'));
    await loadMeasurements();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
};

api('evaluation').then(result => {
  const region = get('evaluation');
  const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 2 });
  const table = element('table');
  const header = table.createTHead().insertRow();
  for (const label of ['Model', 'Accuracy', 'Precision', 'Recall', 'F1', 'True negative', 'False positive', 'False negative', 'True positive']) {
    const cell = element('th', label);
    cell.scope = 'col';
    header.append(cell);
  }
  const body = table.createTBody();
  for (const [name, scores] of [['Naïve Bayes', result.model], ['Majority baseline', result.majorityBaseline]]) {
    const row = body.insertRow();
    const label = element('th', name);
    label.scope = 'row';
    row.append(label);
    const values = ['accuracy', 'precision', 'recall', 'f1'].map(key => percent.format(scores[key]));
    values.push(...['tn', 'fp', 'fn', 'tp'].map(key => format.format(scores.confusionMatrix[key])));
    for (const value of values) row.insertCell().textContent = value;
  }
  const wrapper = element('div', null, 'table-wrap');
  wrapper.tabIndex = 0;
  wrapper.setAttribute('role', 'region');
  wrapper.setAttribute('aria-label', 'Stroke dataset baseline metrics and confusion matrix');
  wrapper.append(table);
  region.replaceChildren(element('p', format.format(result.holdout[0] + result.holdout[1]) +
    ' held-out records · ' + format.format(result.holdout[1]) + ' stroke-positive'), wrapper);
}).catch(error => { get('evaluation').textContent = error.message; });

function drawChart() {
  if (!days.length) return;
  const selected = Number(get('day').value);
  showFitbitChart(days);
  const record = days[selected];
  get('day-detail').textContent = record.date + ' · ' + format.format(record.averageSteps) +
    ' mean steps from ' + record.count + ' records.';
}

get('day').onchange = drawChart;
api('analytics').then(data => {
  days = data.days;
  for (const [value, label] of [[data.participants, 'Participants'], [data.activityRows, 'Daily records'], [data.averageSteps, 'Mean daily steps']]) {
    const card = element('span');
    card.append(element('strong', value == null ? '—' : format.format(value)), document.createTextNode(label));
    get('metrics').append(card);
  }
  days.forEach((entry, index) => get('day').add(new Option(entry.date, index)));
  get('day').disabled = !days.length;
  drawChart();
}).catch(error => { get('metrics').textContent = error.message; });

get('food-form').onsubmit = async event => {
  event.preventDefault();
  try {
    const foods = await api('foods?q=' + encodeURIComponent(get('food').value));
    get('foods').replaceChildren(...(foods.length ? foods : ['No matching dishes.']).map(food => element('li', food)));
  } catch (error) {
    get('foods').textContent = error.message;
  }
};

get('inventory').onclick = async () => {
  get('inventory').disabled = true;
  get('sources').textContent = 'Scanning CSVs…';
  try {
    const sources = await api('datasets');
    get('sources').replaceChildren(...sources.map(source => {
      const item = element('details');
      item.append(element('summary', source.name + ' · ' + format.format(source.rows) + ' records'));
      item.append(element('p', 'Records with unexpected field counts: ' + format.format(source.malformed)));
      const fields = element('ul');
      source.columns.forEach((column, index) => fields.append(element('li',
        (column || 'Unnamed column ' + (index + 1)) + ' · ' + format.format(source.missing[index]) + ' missing')));
      item.append(fields);
      return item;
    }));
  } catch (error) {
    get('sources').textContent = error.message;
  } finally {
    get('inventory').disabled = false;
  }
};
