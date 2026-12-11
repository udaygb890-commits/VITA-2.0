const host = document.getElementById('health-intelligence');
const numbers = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const integers = new Intl.NumberFormat();
const percentages = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 2 });
const metricFields = [
  ['accuracy', 'Accuracy'], ['precision', 'Precision'], ['recall', 'Recall'], ['f1', 'F1'],
  ['rocAuc', 'ROC-AUC'],
];
const featureLabels = {
  HighBP: 'High blood pressure', HighChol: 'High cholesterol', CholCheck: 'Cholesterol check',
  HeartDiseaseorAttack: 'Heart disease or heart attack', PhysActivity: 'Physical activity',
  HvyAlcoholConsump: 'Heavy alcohol consumption', AnyHealthcare: 'Healthcare access',
  NoDocbcCost: 'Could not see doctor due to cost', GenHlth: 'General health',
  MentHlth: 'Mental health days', PhysHlth: 'Physical health days', DiffWalk: 'Difficulty walking',
  avg_glucose_level: 'Average glucose level', Residence_type: 'Residence type', bmi: 'BMI',
};

function html(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function selectField(label, options) {
  const select = html('select');
  for (const [name, value] of options) select.add(new Option(name, value));
  const container = html('label', label);
  container.append(document.createElement('br'), select);
  return { container, select };
}

function block(title) {
  const section = html('section', undefined, 'study-section');
  section.append(html('h3', title));
  return section;
}

function table(headers, rows, options = {}) {
  const container = html('div', undefined, 'table-wrap');
  container.tabIndex = 0;
  container.setAttribute('role', 'region');
  container.setAttribute('aria-label', options.label || 'Dataset results');
  const grid = html('table', undefined, options.diagonal ? 'study-matrix' : undefined);
  const headerRow = grid.createTHead().insertRow();
  for (const name of headers) {
    const heading = html('th', name);
    heading.scope = 'col';
    headerRow.append(heading);
  }
  const body = grid.createTBody();
  rows.forEach(([label, ...values], rowIndex) => {
    const row = body.insertRow();
    const heading = html('th', label);
    heading.scope = 'row';
    row.append(heading);
    values.forEach((value, columnIndex) => {
      const cell = row.insertCell();
      cell.textContent = value;
      if (options.diagonal && rowIndex === columnIndex) cell.dataset.diagonal = '';
    });
  });
  container.append(grid);
  return container;
}

function bars(entries, scale = Math.max(...entries.map(item => Math.abs(item.value)), Number.EPSILON)) {
  const chart = html('ul', undefined, 'study-bars');
  for (const { name, value, display } of entries) {
    const line = html('li', undefined, 'study-bar');
    const meter = html('meter');
    meter.max = scale;
    meter.value = Math.abs(value);
    meter.setAttribute('aria-hidden', 'true');
    if (value < 0) line.dataset.negative = '';
    line.append(html('span', name), html('strong', display), meter);
    chart.append(line);
  }
  return chart;
}

function displayFeature(name) {
  return featureLabels[name] || name.replaceAll('_', ' ').replace(/^./, character => character.toUpperCase());
}

function comparison(study, selected) {
  const section = block('Performance comparison');
  section.classList.add('study-comparison');
  const controls = selectField('Metric', metricFields.map(([key, label]) => [label, key]));
  const chart = html('div', undefined, 'comparison-chart');
  const description = html('p', undefined, 'small');
  description.setAttribute('role', 'status');
  const ticks = html('div', undefined, 'comparison-ticks');
  ticks.setAttribute('aria-hidden', 'true');
  for (const tick of ['0%', '25%', '50%', '75%', '100%']) ticks.append(html('span', tick));
  function draw() {
    const key = controls.select.value;
    const title = metricFields.find(item => item[0] === key)[1];
    const rows = study.models.map((model, index) => {
      const row = html('div', undefined, 'comparison-row');
      row.dataset.series = index;
      if (index === selected) row.dataset.selected = '';
      const details = html('div', undefined, 'comparison-legend');
      details.append(html('span', model.name), html('strong', percentages.format(model[key])));
      const value = html('div', undefined, 'comparison-value');
      value.style.setProperty('--score', 100 * model[key] + '%');
      const track = html('div', undefined, 'comparison-track');
      track.setAttribute('aria-hidden', 'true');
      track.append(value);
      row.append(details, track);
      return row;
    });
    chart.replaceChildren(...rows, ticks);
    description.textContent = title + ' on the common holdout split. ' + study.metricAveraging + '.';
  }
  controls.select.value = 'f1';
  controls.select.onchange = draw;
  draw();
  section.append(controls.container, chart, description);
  return section;
}

function renderStudy(study, selected, output) {
  const model = study.models[selected];
  const distribution = block('Label distribution');
  distribution.append(
    html('p', `${integers.format(study.rows)} source records · Target ${study.target}`),
    bars(study.labels.map((name, index) => {
      const value = study.classCounts[index] / study.rows;
      return { name, value, display: integers.format(study.classCounts[index]) + ' · ' + percentages.format(value) };
    }), 1),
  );
  const methods = html('details');
  methods.append(
    html('summary', 'Data and evaluation methods'),
    html('p', study.file + ' · ' + study.features.length + ' features · Training/holdout kept identical predictor profiles together.'),
    html('p', 'Preprocessing was fitted on training data. Logistic regression used balanced class weights. Random forest calculated balanced class weights for each tree’s bootstrap sample.'),
  );
  const missing = Object.entries(study.missing).filter(([, count]) => count);
  methods.append(html('p', missing.length
    ? 'Missing inputs: ' + missing.map(([name, count]) => displayFeature(name) + ' (' + integers.format(count) + ')').join(', ') + '.'
    : 'All modeled features were populated in the source.'),
  html('p', 'These results measure classification on one held-out split of the source file. Predictor measurements may reflect an existing condition. External and prospective performance were not evaluated.'));
  if (study.target === 'Diabetes_012') {
    methods.append(html('p', 'This processed cross-sectional survey sample omits survey weights. Its class proportions describe the file.'));
  } else if (study.target === 'stroke') {
    methods.append(html('p', 'The stroke label identifies whether a stroke was recorded. Timing of stroke relative to the predictors was unavailable.'));
  }
  distribution.append(methods);

  const metrics = block('Held-out comparison');
  const count = values => integers.format(values.reduce((total, value) => total + value, 0));
  metrics.append(
    html('p', count(study.trainCounts) + ' training records · ' + count(study.holdoutCounts) + ' held-out records'),
    table(['Model', ...metricFields.map(([, label]) => label)], study.models.map(item => [
      item.name, ...metricFields.map(([key]) => percentages.format(item[key])),
    ]), { label: 'Held-out model metrics' }),
    html('p', study.metricAveraging + '.', 'small'),
  );
  const confusion = block(model.name + ' confusion matrix');
  confusion.append(
    table(
      ['Observed / predicted', ...study.labels],
      model.confusionMatrix.map((row, index) => [study.labels[index], ...row.map(value => integers.format(value))]),
      { diagonal: true, label: model.name + ' confusion matrix' },
    ),
  );
  const classDetails = html('details');
  classDetails.append(
    html('summary', 'Per-class precision and recall'),
    table(['Observed label', 'Precision', 'Recall', 'F1', 'Support'], model.perClass.map((item, index) => [
      study.labels[index], percentages.format(item.precision), percentages.format(item.recall),
      percentages.format(item.f1), integers.format(item.support),
    ]), { label: model.name + ' per-class metrics' }),
  );
  confusion.append(classDetails);
  const importance = block('Feature importance');
  importance.classList.add('study-importance');
  const ranked = model.importance.slice(0, 8);
  if (ranked.length) {
    importance.append(
      html('p', 'Mean ROC-AUC change after shuffling a feature over three repeats on ' +
        integers.format(study.importanceRows) + ' held-out records. Positive values indicate a performance drop.', 'small'),
      bars(ranked.map(item => ({
        name: displayFeature(item.feature),
        value: item.mean,
        display: (item.mean > 0 ? '+' : '') + numbers.format(item.mean * 100) + ' pp',
      }))),
      html('p', 'Importance measures model reliance within this sample and does not establish cause and effect.', 'small'),
    );
  } else {
    importance.append(html('p', 'The majority baseline uses the most frequent training label for every prediction.'));
  }
  const overview = html('div', undefined, 'research-summary');
  for (const [name, value] of [
    ['Source records', integers.format(study.rows)],
    ['Holdout records', count(study.holdoutCounts)],
    [model.name + ' ROC-AUC', percentages.format(model.rocAuc)]
  ]) {
    const stat = html('div', undefined, 'research-stat');
    stat.append(html('span', name), html('strong', value));
    overview.append(stat);
  }
  const grid = html('div', undefined, 'research-grid');
  grid.append(comparison(study, selected), distribution, confusion, importance);
  output.replaceChildren(overview, grid, metrics);
}

function modelsView(results) {
  const wrapper = html('div');
  if (!results?.studies?.length) {
    wrapper.append(html('p', 'Model evaluation results are unavailable. Run the offline model evaluation to generate them.'));
    return wrapper;
  }
  const tools = html('div', undefined, 'filter-row study-tools');
  const studySelect = selectField('Dataset', results.studies.map((study, index) => [study.title, index]));
  const modelSelect = selectField('Model to inspect', []);
  const output = html('div');
  tools.append(studySelect.container, modelSelect.container);
  wrapper.append(tools, output);
  function setStudy() {
    const study = results.studies[Number(studySelect.select.value)];
    modelSelect.select.replaceChildren(...study.models.map((model, index) => new Option(model.name, index)));
    renderStudy(study, 0, output);
  }
  studySelect.select.onchange = setStudy;
  modelSelect.select.onchange = () => renderStudy(
    results.studies[Number(studySelect.select.value)], Number(modelSelect.select.value), output
  );
  setStudy();
  return wrapper;
}

function fitbitView(data) {
  const section = block('Observed Fitbit activity');
  if (!data) {
    section.append(html('p', 'Fitbit activity statistics are unavailable.'));
    return section;
  }
  const correlation = data.activityCorrelation === null ? 'unavailable' : numbers.format(data.activityCorrelation);
  section.append(html('p', `Steps and combined active minutes had a Pearson correlation of ${correlation} across ${integers.format(data.pairedRecords)} Fitbit participant-days. People can contribute multiple days, and both measures come from the same tracker.`));
  const time = selectField('Observed hour', data.hours.map(item => [
    String(item.hour).padStart(2, '0') + ':00', item.hour,
  ]));
  const detail = html('p');
  detail.setAttribute('role', 'status');
  time.select.value = '12';
  time.select.onchange = () => {
    const { count, mean } = data.hours[Number(time.select.value)];
    detail.textContent = mean === null ? 'No records at this hour.' :
      numbers.format(mean) + ' mean steps across ' + integers.format(count) + ' participant-hour records.';
  };
  time.select.onchange();
  section.append(time.container, detail);
  return section;
}

function nutritionView(data) {
  const section = block('Indian food nutrient reference');
  if (!data) {
    section.append(html('p', 'Food composition statistics are unavailable.'));
    return section;
  }
  section.append(html('p', `Reported nutrient values for ${integers.format(data.dishes)} dish entries. The source does not specify a common serving basis.`));
  const field = selectField('Nutrient', data.nutrients.map((item, index) => [item.name, index]));
  const detail = html('p');
  detail.setAttribute('role', 'status');
  field.select.onchange = () => {
    const item = data.nutrients[Number(field.select.value)];
    detail.textContent = item.count
      ? 'Median ' + numbers.format(item.median) + ' · Middle 50% ' + numbers.format(item.lowerQuartile) +
        '–' + numbers.format(item.upperQuartile) + ' · ' + integers.format(item.count) + ' values'
      : 'No values for this nutrient.';
  };
  field.select.onchange();
  section.append(field.container, detail);
  return section;
}

function airView(data) {
  const section = block('Observed air-quality categories');
  if (!data) {
    section.append(html('p', 'Air-quality statistics are unavailable.'));
    return section;
  }
  const country = selectField('Country', [
    ['All listed countries', 'all'],
    ...data.countries.map(({ name }, index) => [name, index]),
  ]);
  const detail = html('div');
  country.select.onchange = () => {
    const counts = country.select.value === 'all' ? data.categories : data.countries[Number(country.select.value)].counts;
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
    const metrics = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({
      name, value: count / total, display: integers.format(count) + ' · ' + percentages.format(count / total),
    }));
    detail.replaceChildren(html('p', integers.format(total) + ' distinct observations'), bars(metrics, 1));
  };
  country.select.onchange();
  section.append(
    html('p', 'Supplied city records were grouped by reported country and category. Exact repeats of country, city, AQI, and category were collapsed. The source omits observation dates, and the number of records varies across countries.'),
    country.container, detail,
  );
  return section;
}

async function load() {
  host.append(html('h2', 'Model evaluation'),
    html('p', 'Explore educational model evaluations and observed dataset summaries. These results describe the supplied samples.', 'study-summary'));
  const state = html('div', undefined, 'research-loading');
  const status = html('p', 'Loading dataset results…');
  status.setAttribute('role', 'status');
  const skeleton = html('div', undefined, 'research-skeleton');
  skeleton.setAttribute('aria-hidden', 'true');
  skeleton.append(html('div'), html('div'), html('div'));
  state.append(status, skeleton);
  host.append(state);
  try {
    const response = await fetch('/api/intelligence');
    if (!response.ok) throw new Error('Unable to load dataset results.');
    const { models, observations } = await response.json();
    const observed = html('div', undefined, 'study-observations');
    observed.append(fitbitView(observations.fitbit), nutritionView(observations.nutrition), airView(observations.airQuality));
    state.replaceWith(modelsView(models), observed);
  } catch {
    status.textContent = 'Dataset results could not be loaded.';
    const retry = html('button', 'Retry dataset results', 'secondary');
    retry.type = 'button';
    retry.onclick = () => {
      host.replaceChildren();
      load();
    };
    skeleton.replaceWith(retry);
  }
}

if (host) load();
