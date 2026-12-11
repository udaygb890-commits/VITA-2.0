const panel = document.querySelector('#clinician-reports');
const sample = `Fictional visit summary
Clinic: Example Health Studio
Instructions:
- Bring your symptom journal to the next appointment.
- Note when symptoms occur and what you were doing.

Follow-up: Arrange a fictional follow-up visit with the demo clinic.`;

async function api(path, payload) {
  const response = await fetch('/api/' + path, payload === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not complete this request.');
  return result;
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function label(control, text) {
  const field = el('label', text);
  field.htmlFor = control.id;
  return field;
}

function button(text, options = {}) {
  const node = el('button', text, options.secondary ? 'secondary' : '');
  node.type = options.submit ? 'submit' : 'button';
  return node;
}

function visitSections(report) {
  const categories = Object.fromEntries(report.journalCounts.map(entry => [entry.kind, entry.label]));
  const describeEntry = entry => entry.reportedOn + (entry.occurredOn ? '' : ' (logged date)') +
    ' · ' + categories[entry.kind] + ' · ' + entry.text;
  return [
    { heading: 'Recorded symptoms', items: report.events.filter(entry => entry.kind === 'symptom').map(describeEntry), empty: 'No symptom entries in this period.' },
    { heading: 'Other journal entries', items: report.events.filter(entry => entry.kind !== 'symptom').map(describeEntry), empty: 'No other journal entries in this period.' },
    { heading: report.scope === 'fictional' ? 'Fictional wearable measurements' : 'Imported wearable measurements',
      items: report.measurementCounts.map(item =>
        item.label + ' · ' + item.count + ' measurements · Latest ' + item.latest.value + ' ' + item.unit),
      empty: 'No measurements recorded in this period.' },
    ...(report.trends?.length ? [{ heading: 'Wearable trend observations', items: report.trends.map(item => item.title + '. ' + item.observation + ' ' + item.limitations) }] : []),
    { heading: 'Confirmed fictional clinician instructions', items: report.instructions.map(instruction =>
      instruction.title + ', line ' + instruction.line + ' · ' + instruction.text), empty: 'No confirmed instructions.' }
  ];
}

function reportHeader(report) {
  return [
    'VITA · Visit summary',
    report.from + ' to ' + report.through + ' (' + report.zone + ')',
    report.scope === 'fictional' ? 'Seven-day fictional demonstration profile' : 'Local journal and imported readings'
  ];
}

function summarize(report) {
  return [...reportHeader(report), ...visitSections(report).flatMap(section =>
    ['', section.heading, ...(section.items.length ? section.items : [section.empty])])].join('\n');
}

function printVisitSummary(report) {
  const [title, dates, provenance] = reportHeader(report);
  const article = el('article', '', 'visit-print');
  article.id = 'visit-print';
  article.append(el('h1', title), el('p', dates), el('p', provenance, 'print-provenance'));
  for (const section of visitSections(report)) {
    const group = el('section');
    group.append(el('h2', section.heading));
    if (section.items.length) {
      const list = el('ul');
      list.append(...section.items.map(item => el('li', item)));
      group.append(list);
    } else group.append(el('p', section.empty));
    article.append(group);
  }
  document.body.append(article);
  document.body.classList.add('printing-visit');
  try {
    window.print();
  } finally {
    document.body.classList.remove('printing-visit');
    article.remove();
  }
}

if (panel) {
  const awareness = el('div', '', 'awareness-cards');
  awareness.setAttribute('aria-live', 'polite');
  const columns = el('div', '', 'report-layout');
  const documentPanel = el('section', '', 'report-documents');
  documentPanel.id = 'medical-documents';
  documentPanel.dataset.reportView = 'documents';
  const reportPanel = el('section', '', 'report-visit');
  reportPanel.id = 'visit-report';
  reportPanel.dataset.reportView = 'reports';
  columns.append(documentPanel, reportPanel);
  panel.append(columns);

  const text = el('textarea');
  text.id = 'clinician-document';
  text.required = true;
  text.rows = 6;
  text.maxLength = 12000;
  const file = el('input');
  file.id = 'clinician-file';
  file.type = 'file';
  file.accept = '.txt,text/plain';
  const fictional = el('input');
  fictional.type = 'checkbox';
  fictional.required = true;
  const assertion = el('label');
  assertion.className = 'document-assertion';
  assertion.append(fictional, document.createTextNode(' This document is fictional.'));
  const previewButton = button('Preview instructions', { submit: true });
  const sampleButton = button('Use fictional example', { secondary: true });
  const form = el('form');
  form.className = 'document-editor';
  const actions = el('div', '', 'actions');
  actions.append(sampleButton, previewButton);
  form.append(label(file, 'Upload a plain-text document'), file, label(text, 'Document text'), text, assertion, actions);
  const documentStatus = el('p', '', 'small');
  documentStatus.setAttribute('role', 'status');
  const review = el('form', '', 'document-review');
  review.hidden = true;
  const confirmed = el('div', '', 'confirmed-instructions');
  const compose = el('div', '', 'visit-subpanel');
  const instructionList = el('div', '', 'visit-subpanel');
  const documentColumns = el('div', '', 'document-columns');
  compose.append(form, documentStatus, review);
  instructionList.append(el('h3', 'Confirmed instructions'), confirmed);
  documentColumns.append(compose, instructionList);
  documentPanel.append(el('h2', 'Fictional clinician documents'),
    el('p', 'Review excerpts before adding them to the demo record. The original document stays local.', 'visit-intro'), documentColumns);

  const period = el('select');
  period.id = 'visit-report-period';
  for (const [value, name] of [['daily', 'Today'], ['weekly', 'Last 7 days'], ['monthly', 'Last 30 days']]) {
    period.add(new Option(name, value));
  }
  period.value = 'weekly';
  const scope = el('select');
  scope.id = 'visit-report-scope';
  scope.add(new Option('Journal and imports', 'personal'));
  scope.add(new Option('Fictional profile', 'fictional'));
  const reportFilters = el('div', '', 'filter-row report-filters');
  for (const [control, title] of [[period, 'Report period'], [scope, 'Records to include']]) {
    const field = el('div');
    field.append(label(control, title), control);
    reportFilters.append(field);
  }
  const reportDate = el('p', '', 'small');
  reportDate.classList.add('report-date');
  reportDate.setAttribute('role', 'status');
  const reportBody = el('div', '', 'visit-body');
  reportBody.setAttribute('aria-live', 'polite');
  const download = button('Download visit summary', { secondary: true });
  const print = button('Print visit summary', { secondary: true });
  const reportActions = el('div', '', 'actions visit-actions');
  reportActions.append(download, print);
  download.disabled = print.disabled = true;
  const reportHeaderRow = el('div', '', 'visit-header');
  const reportTitle = el('div');
  reportTitle.append(el('h2', 'Visit report'), reportDate);
  reportHeaderRow.append(reportTitle, reportActions);
  reportPanel.append(reportHeaderRow, reportFilters, awareness, reportBody);

  let preview = null;
  let report = null;
  let reportVersion = 0;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  function clearPreview() {
    preview = null;
    review.hidden = true;
    review.replaceChildren();
  }

  function renderInstructions(instructions) {
    if (!instructions.length) {
      confirmed.textContent = 'No confirmed instructions.';
      return;
    }
    const list = el('ul', '', 'instruction-list');
    for (const instruction of instructions) {
      const item = el('li', instruction.text);
      item.id = 'instruction-' + instruction.id;
      item.tabIndex = -1;
      item.append(el('div', instruction.title + ' · line ' + instruction.line, 'small'));
      list.append(item);
    }
    confirmed.replaceChildren(list);
  }

  function renderAwareness(cards) {
    awareness.replaceChildren();
    for (const card of cards) {
      const article = el('article', '', 'draft awareness-card');
      const link = el('a', card.source.label);
      link.href = card.source.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      article.append(el('h3', card.title), el('p', card.message), link);
      awareness.append(article);
    }
  }

  async function refreshReport() {
    const version = ++reportVersion;
    download.disabled = print.disabled = true;
    reportBody.setAttribute('aria-busy', 'true');
    reportDate.textContent = 'Preparing the visit report…';
    try {
      const params = new URLSearchParams({ period: period.value, zone, scope: scope.value });
      const result = await api('reports?' + params);
      if (version !== reportVersion) return;
      report = { ...result, scope: result.scope || scope.value };
      reportDate.textContent = result.from + ' to ' + result.through +
        (report.scope === 'fictional' ? ' · Fictional profile' : ' · Journal and imports');
      const entries = el('ul', '', 'report-count-list');
      for (const group of result.journalCounts) entries.append(el('li', group.label + ' · ' + group.count));
      const measurements = el('ul', '', 'report-count-list');
      for (const group of result.measurementCounts) {
        measurements.append(el('li', group.label + ' · ' + group.count + ' measurements · Latest ' + group.latest.value + ' ' + group.unit));
      }
      const actualEntries = el('details');
      actualEntries.append(el('summary', 'Read the journal entries (' + result.events.length + ')'));
      const list = el('ul', '', 'report-entry-list');
      list.append(...result.events.map(entry => el('li', entry.reportedOn + ' · ' + entry.text)));
      actualEntries.append(list);
      const overview = el('div', '', 'visit-overview');
      const journalPanel = el('section', '', 'visit-subpanel');
      journalPanel.append(el('h3', 'Journal entries'), entries.childElementCount ? entries : el('p', 'No journal entries in this period.'));
      if (result.events.length) journalPanel.append(actualEntries);
      const wearablePanel = el('section', '', 'visit-subpanel');
      wearablePanel.append(el('h3', report.scope === 'fictional' ? 'Fictional wearable measurements' : 'Imported wearable measurements'),
        measurements.childElementCount ? measurements : el('p', 'No measurements recorded in this period.'));
      overview.append(journalPanel, wearablePanel);
      const detail = el('div', '', 'visit-overview');
      const sections = visitSections(report);
      for (const section of [sections[0], sections.at(-1)]) {
        const group = el('section', '', 'visit-subpanel');
        const list = el('ul', '', 'report-entry-list');
        list.append(...section.items.map(item => el('li', item)));
        group.append(el('h3', section.heading), list.childElementCount ? list : el('p', section.empty));
        detail.append(group);
      }
      reportBody.replaceChildren(overview, detail);
      renderInstructions(result.instructions);
      renderAwareness(result.awareness);
      const enableOutput = () => {
        if (version === reportVersion) download.disabled = print.disabled = false;
      };
      const windowSize = { weekly: 7, monthly: 30 }[result.period];
      if (windowSize && result.measurementCounts.length) {
        const trendPanel = el('section', '', 'visit-subpanel');
        const state = el('p', 'Loading trend observations…', 'small');
        trendPanel.append(el('h3', 'Wearable trend observations'), state);
        reportBody.append(trendPanel);
        api('insights?' + new URLSearchParams({ scope: report.scope, zone })).then(({ insights }) => {
          if (version !== reportVersion) return;
          report.trends = insights.filter(item => item.kind === 'wearable' && item.id.endsWith('-' + windowSize));
          if (!report.trends.length) {
            state.textContent = 'No recorded trend observations for this period.';
            return;
          }
          const trends = el('div', '', 'report-trends');
          for (const trend of report.trends) {
            const entry = el('article');
            entry.append(el('h4', trend.title), el('p', trend.observation), el('p', trend.limitations, 'small'));
            trends.append(entry);
          }
          state.replaceWith(trends);
        }).catch(() => {
          state.textContent = 'Trend observations could not be loaded.';
        }).finally(enableOutput);
      } else enableOutput();
    } catch (error) {
      if (version !== reportVersion) return;
      report = null;
      reportDate.textContent = '';
      const retry = button('Retry report', { secondary: true });
      retry.onclick = refreshReport;
      reportBody.replaceChildren(el('p', error.message), retry);
    } finally {
      if (version === reportVersion) reportBody.removeAttribute('aria-busy');
    }
  }

  sampleButton.onclick = () => {
    file.value = '';
    text.value = sample;
    fictional.checked = true;
    documentStatus.textContent = '';
    clearPreview();
  };
  text.oninput = clearPreview;
  file.onchange = async () => {
    const selected = file.files[0];
    if (!selected) return;
    clearPreview();
    fictional.checked = false;
    text.value = '';
    if (!selected.name.toLowerCase().endsWith('.txt') || selected.size > 48000) {
      file.value = '';
      documentStatus.textContent = 'Choose a .txt file with up to 12,000 characters.';
      return;
    }
    try {
      const content = await selected.text();
      if (file.files[0] !== selected) return;
      if (content.length > 12000) throw new Error('Choose a .txt file with up to 12,000 characters.');
      text.value = content;
      documentStatus.textContent = '';
    } catch (error) {
      documentStatus.textContent = error.message;
    }
  };

  form.onsubmit = async event => {
    event.preventDefault();
    clearPreview();
    const submitted = text.value;
    previewButton.disabled = true;
    documentStatus.textContent = 'Extracting excerpts…';
    try {
      const result = await api('clinician/preview', { text: submitted, fictional: fictional.checked });
      if (text.value !== submitted) {
        documentStatus.textContent = 'The document changed. Preview it again.';
        return;
      }
      preview = result;
      review.append(el('h3', 'Review extracted instructions'));
      for (const entry of result.instructions) {
        const choice = el('input');
        choice.type = 'checkbox';
        choice.value = entry.line;
        choice.checked = true;
        const instructionLabel = el('label');
        instructionLabel.append(choice, document.createTextNode(' Line ' + entry.line + ' · ' + entry.text));
        review.append(instructionLabel);
      }
      review.append(button('Confirm selected instructions', { submit: true }));
      review.hidden = false;
      documentStatus.textContent = 'Only selected excerpts will be saved.';
    } catch (error) {
      documentStatus.textContent = error.message;
    } finally {
      previewButton.disabled = false;
    }
  };

  review.onsubmit = async event => {
    event.preventDefault();
    if (!preview) return;
    const selected = Array.from(review.querySelectorAll('input:checked'), input => Number(input.value));
    if (!selected.length) {
      documentStatus.textContent = 'Select at least one instruction.';
      return;
    }
    const submit = review.querySelector('button');
    submit.disabled = true;
    try {
      const { saved } = await api('clinician/confirm', { draft: preview.draft, signature: preview.signature, confirmed: true, selected });
      clearPreview();
      documentStatus.textContent = saved ? 'Saved ' + saved + ' confirmed instructions.' : 'Those instructions are already confirmed.';
      scope.value = 'personal';
      window.dispatchEvent(new Event('vita:records-changed'));
    } catch (error) {
      documentStatus.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };

  period.onchange = refreshReport;
  scope.onchange = refreshReport;
  print.onclick = () => { if (report) printVisitSummary(report); };
  download.onclick = () => {
    if (!report) return;
    const url = URL.createObjectURL(new Blob([summarize(report)], { type: 'text/plain;charset=utf-8' }));
    const link = el('a');
    link.href = url;
    link.download = 'vita-visit-summary-' + report.through + '.txt';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  window.addEventListener('vita:records-changed', refreshReport);
  window.addEventListener('vita:show-instruction', async event => {
    const { id, source } = event.detail;
    window.dispatchEvent(new CustomEvent('vita:navigate', { detail: 'medical-documents' }));
    scope.value = source === 'fictional' ? 'fictional' : 'personal';
    if (!document.getElementById(id)) await refreshReport();
    const target = document.getElementById(id);
    (target || panel).scrollIntoView({ block: 'center' });
    target?.focus({ preventScroll: true });
  });
  refreshReport();
}
