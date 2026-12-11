import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { buildReport, createReportRoutes } from '../clinician-reports.mjs';
import { buildLongitudinalInsights, createLongitudinalRoutes } from '../longitudinal.mjs';

const now = new Date('2026-12-10T22:00:00Z');
const zone = 'Asia/Kolkata';
const note = (id, kind, text, occurredOn) => ({ id, kind, text, occurredOn, loggedAt: now.toISOString() });
const reading = (id, value, measuredAt) => ({ id, type: 'steps', value, measuredAt });

test('multi-day insights attach evidence and separate distinct event dates from logging dates', () => {
  const events = [
    note(1, 'symptom', 'Had a headache after walking.', '2026-12-05'),
    note(2, 'symptom', 'Headache while walking.'),
    note(3, 'symptom', 'No headache today.', '2026-12-08'),
    note(4, 'meal', 'Had idli for breakfast.', '2026-12-06'),
    note(5, 'meal', 'Packed rasam for lunch.'),
    note(6, 'symptom', 'Had a headache.', '2026-01-01'),
    note(7, 'symptom', 'Had a headache.', '2026-12-05'),
    note(8, 'symptom', 'Chest felt tight after walking.', '2026-12-07'),
    note(9, 'symptom', 'I was gasping for air.', '2026-12-07')
  ];
  const { asOf, insights } = buildLongitudinalInsights({ zone, now, events });
  assert.equal(asOf, '2026-12-11');
  const byId = Object.fromEntries(insights.map(value => [value.id, value]));
  assert.deepEqual(byId['recurring-headache'].evidence.map(({ id, date }) => [id, date]),
    [[2, '2026-12-11'], [7, '2026-12-05'], [1, '2026-12-05']]);
  assert.match(byId['recurring-headache'].observation, /3 confirmed entries.*2 dates/);
  assert.match(byId['movement-walking'].observation, /3 dates/);
  assert.match(byId['meal-pattern'].observation, /breakfast \(1\), lunch \(1\)/);
  assert.equal(insights.filter(value => value.severity === 'urgent').length, 2);
  for (const alert of insights.filter(value => value.severity === 'urgent')) {
    assert.match(alert.nextStep, /call your local emergency number/i);
    assert.match(alert.sources[0].url, /^https:\/\/www\.nhs\.uk\//);
    assert.equal(alert.evidence[0].kind, 'journal');
  }
  for (const item of insights) {
    assert.ok(item.observation && item.limitations && item.nextStep && item.evidence.length);
  }
});

test('wearable comparisons weight dates equally and require coverage in both periods', () => {
  const measurements = [
    reading(1, 100, '2026-12-10T19:00:00Z'),
    reading(2, 300, '2026-12-10T20:00:00Z'),
    reading(3, 400, '2026-12-10T13:00:00Z'),
    reading(4, 400, '2026-12-01T12:00:00Z'),
    reading(5, 600, '2026-12-02T12:00:00Z'),
    reading(6, 700, '2026-11-01T12:00:00Z'),
    reading(7, 900, '2026-11-08T12:00:00Z')
  ];
  const { insights } = buildLongitudinalInsights({ zone, now, measurements });
  const weekly = insights.find(({ id }) => id === 'wearable-steps-7');
  const monthly = insights.find(({ id }) => id === 'wearable-steps-30');
  assert.match(weekly.observation, /300 steps across 2 dates.*500 steps across 2 recorded dates/);
  assert.match(monthly.observation, /400 steps across 4 dates.*800 steps across 2 recorded dates/);
  assert.equal(weekly.evidenceCount, 5);
  assert.equal(monthly.evidenceCount, 7);
  assert.ok(weekly.evidence.every(item => item.kind === 'measurement' && item.source === 'imported'));
  const sparse = buildLongitudinalInsights({ zone, now, measurements: measurements.slice(0, 2) });
  assert.match(sparse.insights[0].observation, /needs at least two recorded dates/);
});

test('report and insight scopes exclude the other record source', () => {
  const events = [
    note(1, 'meal', 'Personal breakfast.'),
    { ...note(-1, 'meal', 'Fictional lunch.'), source: 'fictional' },
  ];
  const measurements = [
    reading(1, 100, '2026-12-10T19:00:00Z'),
    { ...reading(-1, 222, '2026-12-10T19:00:00Z'), source: 'fictional' }
  ];
  const input = { events, measurements, zone, now, instructions: [] };
  for (const [scope, expected] of [['personal', 1], ['fictional', -1]]) {
    const report = buildReport({ ...input, scope, period: 'weekly' });
    assert.deepEqual(report.events.map(row => row.id), [expected]);
    assert.equal(report.measurementCounts[0].latest.id, expected);
    const { insights } = buildLongitudinalInsights({ ...input, scope });
    assert.ok(insights.length);
    assert.ok(insights.every(item => item.evidence.every(row => row.id === expected)));
  }
});

test('an explicit follow-up field retains its meaning through confirmation and schema migration', async () => {
  const db = new DatabaseSync(':memory:');
  class RequestError extends Error {}
  try {
    db.exec(`
      CREATE TABLE clinician_instructions (
        id INTEGER PRIMARY KEY,
        document_key TEXT NOT NULL,
        document_title TEXT NOT NULL,
        line INTEGER NOT NULL,
        text TEXT NOT NULL,
        confirmed_at TEXT NOT NULL DEFAULT '2026-12-11T00:00:00Z',
        UNIQUE (document_key, line)
      );
      INSERT INTO clinician_instructions(document_key, document_title, line, text)
      VALUES ('old', 'Fictional visit', 2, 'Bring your journal.');
    `);
    const deps = { db, journal: () => [], measurements: () => [], body: payload => payload, RequestError };
    const reports = createReportRoutes(deps);
    const getInstructions = reports['GET /api/clinician/instructions'];
    const preview = await reports['POST /api/clinician/preview']({
      fictional: true, text: 'Fictional visit\nFollow-up: 2026-12-21'
    });
    assert.equal(preview.instructions[0].category, 'follow-up');
    const { draft, signature } = preview;
    await reports['POST /api/clinician/confirm']({ draft, signature, confirmed: true, selected: [2] });
    assert.equal(getInstructions().find(row => row.text === 'Bring your journal.').category, 'instruction');
    const route = createLongitudinalRoutes({ ...deps, getInstructions })['GET /api/insights'];
    const personal = await route(null, new URL('http://localhost/api/insights?zone=Asia%2FKolkata'));
    const followUp = personal.insights.find(row => row.kind === 'follow-up');
    assert.equal(followUp.evidence[0].text, '2026-12-21');
    const fictional = await route(null, new URL('http://localhost/api/insights?scope=fictional'));
    assert.deepEqual(fictional.insights, []);
    await assert.rejects(route(null, new URL('http://localhost/api/insights?zone=unknown')), RequestError);
    await assert.rejects(route(null, new URL('http://localhost/api/insights?scope=all')), RequestError);
  } finally {
    db.close();
  }
});

test('medication, sleep, and exertional chest tightness insights include dated evidence and conservative guidance', () => {
  const events = [
    note(1, 'medication', 'Took 500 mg metformin tablet after breakfast.', '2026-12-08'),
    note(2, 'sleep', 'Slept 6 hours.', '2026-12-08'),
    note(3, 'sleep', 'Slept 7 hours.', '2026-12-10'),
    note(4, 'symptom', 'Mild chest tightness during brisk walking for 5 minutes.', '2026-12-09'),
    note(5, 'symptom', 'Chest tightness after climbing stairs.', '2026-12-10')
  ];
  const { insights } = buildLongitudinalInsights({ zone, now, events });
  const byId = Object.fromEntries(insights.map(item => [item.id, item]));
  assert.ok(byId['medication-pattern']);
  assert.match(byId['medication-pattern'].observation, /2026-12-08/);
  assert.match(byId['medication-pattern'].nextStep, /clinician or pharmacist/i);
  assert.ok(byId['sleep-pattern']);
  assert.match(byId['sleep-pattern'].observation, /2 dates \(2026-12-08, 2026-12-10\)/);
  assert.ok(byId['recurring-chest discomfort']);
  assert.match(byId['recurring-chest discomfort'].observation, /2026-12-09, 2026-12-10/);
  const urgent = insights.find(item => item.kind === 'escalation');
  assert.ok(urgent);
  assert.match(urgent.title, /Chest discomfort mentioned with activity/);
  assert.equal(urgent.evidenceCount, 2);
});
