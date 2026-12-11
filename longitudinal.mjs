import { contextualAwareness } from './clinician-reports.mjs';
import { units } from './wearables.mjs';

const symptomGroups = {
  'chest discomfort': /\bchest\s+(?:pain|pressure|tightness|discomfort|(?:felt|feels|was|is) (?:tight|heavy))\b/i,
  headache: /\b(?:headaches?|migraines?)\b/i,
  dizziness: /\b(?:dizzy|dizziness|lightheaded(?:ness)?|light-headed(?:ness)?)\b/i,
  nausea: /\b(?:nausea|nauseous|felt sick)\b/i,
  breathlessness: /\b(?:shortness of breath|short of breath|breathless(?:ness)?)\b/i,
  cough: /\bcough(?:ed|ing|s)?\b/i,
  fever: /\bfever(?:ish|s)?\b/i,
  fatigue: /\b(?:fatigue|fatigued|extremely tired)\b/i,
  'joint discomfort': /\b(?:joint|knee|ankle|shoulder|hip|wrist)\s+(?:pain|ache|discomfort)\b/i,
  'abdominal discomfort': /\b(?:stomach ?ache|stomach pain|abdominal pain|belly ache)\b/i
};

const activities = {
  walking: /\bwalk(?:ed|ing|s)?\b/i,
  running: /\b(?:ran|runn?ing|run|jog(?:ged|ging)?)\b/i,
  cycling: /\b(?:bik(?:e|ing|ed)|cycl(?:e|ing|ed))\b/i,
  stairs: /\bstairs?\b/i,
  exercise: /\b(?:gym|work ?out|exercise|exertion|bench press|weightlifting|lifting weights)\b/i,
  yoga: /\byoga\b/i,
  sports: /\b(?:cricket|football|badminton|basketball|swam|swimming|tennis)\b/i
};

const mealLabels = {
  breakfast: /\bbreakfast\b/i,
  lunch: /\blunch\b/i,
  dinner: /\b(?:dinner|supper)\b/i,
  snack: /\bsnack(?:s|ed|ing)?\b/i
};
const measurementLabels = { steps: 'Step readings', heart_rate: 'Heart rate', sleep: 'Sleep duration', spo2: 'Blood oxygen' };
const measurementUnits = { ...units, sleep: 'minutes' };
const followUpPattern = /\b(?:follow[ -]?up|appointment|check[ -]?in|return visit|review visit)\b/i;
const relatedMovement = /\b(?:during|while|after|when|following)\b/i;
const evidenceLimit = 18;

function dateLocal(value, formatter) {
  const instant = new Date(value);
  if (!value || !Number.isFinite(instant.getTime())) return null;
  const fields = Object.fromEntries(formatter.formatToParts(instant).map(({ type, value }) => [type, value]));
  return fields.year + '-' + fields.month + '-' + fields.day;
}

function shift(day, interval) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + interval);
  return date.toISOString().slice(0, 10);
}

function validDate(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

function matches(text, pattern) {
  return text.split(/[.!?;\n]|\bbut\b/i).some(clause => {
    const match = pattern.exec(clause);
    if (!match) return false;
    const prefix = clause.slice(0, match.index).match(/\b[\w']+\b/g)?.slice(-5).join(' ') || '';
    return !/\b(?:no|not|never|without|denied|didn't|didn’t)\b/i.test(prefix);
  });
}

function mentionsTimedActivity(text, pattern) {
  return text.split(/[.!?;\n]|\bbut\b/i).some(clause => {
    const match = pattern.exec(clause);
    if (!match || !matches(clause, pattern)) return false;
    return relatedMovement.test(clause.slice(Math.max(0, match.index - 60), match.index));
  });
}

function evidence(row, kind) {
  return {
    id: row.id,
    kind,
    date: row.date,
    text: kind === 'measurement' ? row.value + ' ' + measurementUnits[row.type] : row.text,
    source: row.source === 'fictional' || Number(row.id) < 0 ? 'fictional' : kind === 'measurement' ? 'imported' : 'confirmed'
  };
}

function insight({ id, kind, title, observation, limitations, nextStep, severity = 'info', records, sources = [] }) {
  const all = records.map(([kind, row]) => evidence(row, kind));
  return { id, kind, title, observation, limitations, nextStep, severity, evidence: all.slice(0, evidenceLimit), evidenceCount: all.length, sources };
}

const daysOf = rows => new Set(rows.map(row => row.date));
const journalRecords = rows => rows.map(row => ['journal', row]);
const inRange = (rows, from, to) => rows.filter(row => row.date >= from && row.date <= to);
const newest = (a, b) => b.date.localeCompare(a.date) || b.id - a.id;

function symptomInsights(events) {
  const symptoms = events.filter(row => row.kind === 'symptom');
  const activitiesLogged = events.filter(row => row.kind === 'activity');
  const alerts = contextualAwareness(symptoms).map((card, index) => {
    const entries = symptoms.filter(row => card.entries.includes(row.id));
    return insight({
      id: 'guidance-' + index,
      kind: 'escalation',
      title: card.title,
      observation: `Confirmed symptom notes mention this on ${daysOf(entries).size} logged or reported date(s).`,
      limitations: 'Journal wording cannot establish the cause, severity, or whether symptoms are still present.',
      nextStep: card.message,
      severity: card.severity,
      records: journalRecords(entries),
      sources: [card.source]
    });
  });
  const groups = Object.entries(symptomGroups).map(([label, pattern]) => ({
    label, rows: symptoms.filter(row => matches(row.text, pattern))
  })).filter(({ rows }) => daysOf(rows).size > 1);
  const recurrence = groups.map(({ label, rows }) => {
    const dates = [...daysOf(rows)].sort();
    return insight({
      id: 'recurring-' + label, kind: 'recurrence', title: `Repeated notes about ${label}`,
      observation: `${rows.length} confirmed entries mention ${label} across ${dates.length} dates (${dates.join(', ')}) in the last 30 days.`,
      limitations: 'Multiple notes can describe one episode. When an event date is missing, the app uses its logging date.',
      nextStep: 'If it happens again, record when it started, how long it lasted, severity, and what you were doing. Share the pattern with a clinician if it keeps recurring or concerns you.',
      records: journalRecords(rows)
    });
  });
  const associations = Object.entries(activities).flatMap(([name, pattern]) => {
    const direct = symptoms.filter(row => mentionsTimedActivity(row.text, pattern));
    const activityOn = new Set(activitiesLogged.filter(row => matches(row.text, pattern)).map(row => row.date));
    const symptomOn = daysOf(symptoms.filter(row => activityOn.has(row.date)));
    const directOn = daysOf(direct);
    const common = new Set([...directOn, ...symptomOn]);
    if (common.size < 2) return [];
    const evidenceRows = events.filter(row => (row.kind === 'symptom' && (direct.includes(row) || symptomOn.has(row.date))) ||
      (row.kind === 'activity' && symptomOn.has(row.date) && matches(row.text, pattern)));
    return [insight({
      id: 'movement-' + name, kind: 'association', title: `Symptoms and ${name} in the journal`,
      observation: `On ${common.size} dates, a symptom note named ${name} with a time cue or both topics appeared in notes from the same date. ${directOn.size} date(s) had a time cue.`,
      limitations: 'A shared date does not establish timing or cause. Missing event dates use the logging date.',
      nextStep: 'Record whether symptoms began before, during, or after the activity and how long they lasted. Bring these notes to a clinician if symptoms recur.',
      records: journalRecords(evidenceRows)
    })];
  });
  return [...alerts, ...recurrence, ...associations];
}

function mean(values) {
  return values.reduce((total, value, index) => total + (value - total) / (index + 1), 0);
}

function dailyMean(rows) {
  const dates = new Map();
  for (const row of rows) {
    if (!dates.has(row.date)) dates.set(row.date, []);
    dates.get(row.date).push(row.value);
  }
  return mean([...dates.values()].map(mean));
}

function wearableInsights(measurements, day) {
  const number = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
  return [7, 30].flatMap(period => {
    const start = shift(day, 1 - period);
    const earlierEnd = shift(start, -1);
    const earlierStart = shift(earlierEnd, 1 - period);
    return Object.entries(measurementLabels).flatMap(([type, label]) => {
      const readings = measurements.filter(row => row.type === type);
      const current = inRange(readings, start, day);
      if (!current.length) return [];
      const earlier = inRange(readings, earlierStart, earlierEnd);
      const currentDays = daysOf(current).size;
      const earlierDays = daysOf(earlier).size;
      const unit = measurementUnits[type];
      const compare = currentDays >= 2 && earlierDays >= 2;
      const earlierText = compare
        ? ` The preceding ${period} days averaged ${number.format(dailyMean(earlier))} ${unit} across ${earlierDays} recorded dates.`
        : ' A period comparison needs at least two recorded dates in each window.';
      const comparisonRows = compare
        ? [...current.slice(0, evidenceLimit / 2), ...earlier.slice(0, evidenceLimit / 2),
          ...current.slice(evidenceLimit / 2), ...earlier.slice(evidenceLimit / 2)] : current;
      return [insight({
        id: `wearable-${type}-${period}`, kind: 'wearable', title: `${label} over ${period} days`,
        observation: `The average of recorded daily means was ${number.format(dailyMean(current))} ${unit} across ${currentDays} dates.` + earlierText,
        limitations: 'This summarizes available readings and gives each recorded date equal weight. Device, recording time, and missing dates can affect the comparison.' +
          (type === 'steps' ? ' These values are averages of readings and may represent different recording intervals.' : ''),
        nextStep: 'Review the individual readings for context. When comparing periods, use recordings taken under similar conditions.',
        records: comparisonRows.map(row => ['measurement', row])
      })];
    });
  });
}

function mealInsight(events) {
  const meals = events.filter(row => row.kind === 'meal');
  if (!meals.length) return [];
  const counts = Object.entries(mealLabels).flatMap(([label, pattern]) => {
    const count = meals.filter(row => matches(row.text, pattern)).length;
    return count ? [`${label} (${count})`] : [];
  });
  return [insight({
    id: 'meal-pattern', kind: 'meal', title: 'Meal journaling pattern',
    observation: `There are ${meals.length} meal entries across ${daysOf(meals).size} dates in the last 30 days.` +
      (counts.length ? ' Explicitly named meal types include ' + counts.join(', ') + '.' : ' The meal entries contain no recognized meal-time labels.'),
    limitations: 'Entries reflect what was recorded. They do not establish total intake, nutrition, or whether a meal was skipped.',
    nextStep: 'If meal timing is useful to you, add it to future journal entries.',
    records: journalRecords(meals)
  })];
}

function reminderInsights(instructions, day) {
  if (!instructions.length) return [];
  const general = insight({
    id: 'clinician-instructions', kind: 'instruction', title: 'Confirmed clinician instructions',
    observation: `${instructions.length} confirmed instruction excerpt(s) are saved from fictional documents.`,
    limitations: 'The excerpts are a local demo record. They do not establish whether an instruction is current or completed.',
    nextStep: 'Review the exact excerpts and check the original document or care team if any instruction is unclear.',
    records: instructions.map(row => ['instruction', row])
  });
  const followUps = instructions.filter(row => row.category === 'follow-up' || followUpPattern.test(row.text)).map(row => {
    const dates = [...new Set(row.text.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [])].filter(validDate);
    return { row, date: dates.length === 1 ? dates[0] : null };
  });
  if (!followUps.length) return [general];
  const upcoming = followUps.filter(item => item.date && item.date >= day).sort((a, b) => a.date.localeCompare(b.date));
  const earlier = followUps.filter(item => item.date && item.date < day).sort((a, b) => b.date.localeCompare(a.date));
  const undated = followUps.filter(item => !item.date);
  const dated = upcoming[0]
    ? ` The next explicitly written date is ${upcoming[0].date}.`
    : earlier[0] ? ` The most recent written date was ${earlier[0].date}.` : '';
  const followUp = insight({
    id: 'clinician-followup', kind: 'follow-up', title: 'Follow-up mentioned in confirmed instructions',
    observation: `${followUps.length} confirmed excerpt(s) mention a follow-up.` + dated +
      (undated.length ? ` ${undated.length} excerpt(s) lack a single explicit ISO date.` : ''),
    limitations: 'Dates come from the written excerpts. The app cannot establish appointment status or interpret ambiguous dates.',
    nextStep: 'Review the original wording and verify the time and date with the care team or your calendar.',
    records: [...upcoming, ...earlier, ...undated].map(({ row }) => ['instruction', row])
  });
  return [general, followUp];
}

function medicationInsight(events) {
  const meds = events.filter(row => row.kind === 'medication');
  if (!meds.length) return [];
  const dates = [...daysOf(meds)].sort();
  return [insight({
    id: 'medication-pattern', kind: 'medication', title: 'Medication notes in the journal',
    observation: `${meds.length} confirmed medication note(s) were logged across ${dates.length} date(s) (${dates.join(', ')}) in the last 30 days.`,
    limitations: 'Journal notes reflect what was recorded and do not verify dosage, timing, or prescription adherence.',
    nextStep: 'Review these notes alongside your confirmed clinician instructions or prescription label, and check with a clinician or pharmacist before changing any medication.',
    records: journalRecords(meds)
  })];
}

function sleepInsight(events) {
  const sleeps = events.filter(row => row.kind === 'sleep');
  if (daysOf(sleeps).size < 2) return [];
  const dates = [...daysOf(sleeps)].sort();
  return [insight({
    id: 'sleep-pattern', kind: 'sleep', title: 'Sleep journaling pattern',
    observation: `${sleeps.length} confirmed sleep note(s) were logged across ${dates.length} dates (${dates.join(', ')}) in the last 30 days.`,
    limitations: 'Self-reported sleep notes reflect recall and may differ from wearable sleep duration estimates.',
    nextStep: 'If ongoing sleep changes concern you, share these dated notes and any wearable sleep trends with a clinician.',
    records: journalRecords(sleeps)
  })];
}

export function buildLongitudinalInsights({ zone = 'UTC', scope = 'personal', events = [], measurements = [], instructions = [], now = new Date() }) {
  const formatter = new Intl.DateTimeFormat('en', { timeZone: zone, calendar: 'gregory', year: 'numeric', month: '2-digit', day: '2-digit' });
  const asOf = dateLocal(now, formatter);
  const inScope = row => (row.source === 'fictional' || Number(row.id) < 0) === (scope === 'fictional');
  const withDate = (records, date) => records.filter(inScope).map(row => ({ ...row, date: date(row) }))
    .filter(row => row.date).sort(newest);
  const journal = withDate(events, row => row.occurredOn || dateLocal(row.loggedAt, formatter));
  const recent = inRange(journal, shift(asOf, -29), asOf);
  const wearable = withDate(measurements, row => dateLocal(row.measuredAt, formatter));
  const confirmed = withDate(instructions, row => dateLocal(row.confirmedAt, formatter));
  return {
    asOf, zone, scope,
    insights: [
      ...symptomInsights(recent),
      ...reminderInsights(confirmed, asOf),
      ...medicationInsight(recent),
      ...sleepInsight(recent),
      ...mealInsight(recent),
      ...wearableInsights(wearable, asOf)
    ]
  };
}

export function createLongitudinalRoutes({ journal, measurements, getInstructions, RequestError }) {
  return {
    'GET /api/insights': async (_, url) => {
      const zone = url.searchParams.get('zone') || 'UTC';
      const scope = url.searchParams.get('scope') || 'personal';
      if (!['personal', 'fictional'].includes(scope)) throw new RequestError('Choose a personal or fictional insight scope.');
      try {
        new Intl.DateTimeFormat('en', { timeZone: zone });
      } catch {
        throw new RequestError('Provide a valid insight time zone.');
      }
      const [events, readings, instructions] = await Promise.all([
        journal(), measurements(), scope === 'personal' ? getInstructions() : []
      ]);
      return buildLongitudinalInsights({ zone, scope, events, measurements: readings, instructions });
    }
  };
}
