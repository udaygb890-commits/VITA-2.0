import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import test from 'node:test';
import { extract } from '../extraction.mjs';

test('extracts candidates and preserves reported wording and unknown dates', () => {
  const entries = extract('I had two idlis. I walked home. I had a headache.');
  assert.deepEqual(entries.map(entry => entry.kind), ['meal', 'activity', 'symptom']);
  assert.equal(entries[0].text, 'I had two idlis.');
  assert.ok(entries.every(entry => entry.occurredOn === null));
});

test('serves app and real data; saves confirmed entries atomically across restarts', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vita-test-'));
  let child;
  let base;
  async function start() {
    child = spawn(process.execPath, ['server.mjs'], {
      env: { ...process.env, VITA_DB: join(directory, 'test.sqlite'), VITA_PORT: '0' }
    });
    const [message] = await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(([code]) => { throw new Error('Server exited with ' + code); })
    ]);
    base = String(message).trim().split(' ').at(-1);
  }
  async function stop() {
    if (!child || child.exitCode !== null) return;
    const done = once(child, 'exit');
    child.kill();
    await done;
  }
  const post = (path, data) => fetch(base + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  const listing = async () => (await fetch(base + '/api/events')).json();
  try {
    await start();
    assert.match(await (await fetch(base)).text(), /How was/);
    const analytics = await (await fetch(base + '/api/analytics')).json();
    assert.ok(analytics.participants > 0 && analytics.days.length > 0);
    assert.equal(analytics.days.reduce((sum, day) => sum + day.count, 0), analytics.activityRows);
    const foods = await (await fetch(base + '/api/foods?q=idli')).json();
    assert.ok(foods.some(name => /idli/i.test(name)));
    const extraction = await post('/api/extract', { note: 'I walked home.' });
    const entries = await extraction.json();
    assert.equal(extraction.status, 200);
    assert.equal(entries[0].kind, 'activity');
    const conversation = await post('/api/conversation', { note: 'I walked home.' });
    const firstTurn = await conversation.json();
    assert.equal(conversation.status, 200);
    assert.equal(firstTurn.source, 'offline');
    assert.match(firstTurn.followUp, /how long/i);
    const reply = await (await post('/api/conversation', { note: 'About 20 minutes.', context: ['I walked home.'] })).json();
    assert.match(reply.entries[0].text, /20 minutes/);
    assert.deepEqual(await listing(), []);
    assert.equal((await post('/api/events', { entries })).status, 400);
    assert.equal((await post('/api/events', { confirmed: true, entries: [...entries, { ...entries[0], occurredOn: '2026-02-30' }] })).status, 400);
    assert.deepEqual(await listing(), []);
    assert.equal((await post('/api/events', { entries, confirmed: true })).status, 200);
    const wearable = 'timestamp,type,value\n2026-12-10T18:30:00+05:30,heart_rate,88';
    const importCsv = csv => post('/api/measurements/import', { csv });
    const measurements = async () => (await fetch(base + '/api/measurements')).json();
    assert.equal((await importCsv(wearable + '\n2026-02-30T18:30:00Z,steps,200')).status, 400);
    assert.deepEqual(await measurements(), []);
    assert.deepEqual(await (await importCsv(wearable)).json(), { saved: 1, duplicates: 0 });
    assert.deepEqual(await (await importCsv(wearable.replace('18:30:00+05:30', '13:00:00Z'))).json(), { saved: 0, duplicates: 1 });
    const evaluation = await (await fetch(base + '/api/evaluation')).json();
    assert.equal(evaluation.model.confusionMatrix.tp + evaluation.model.confusionMatrix.fn, evaluation.holdout[1]);
    const clinician = await (await post('/api/clinician/preview', {
      text: 'Fictional clinic note\nInstructions: Bring your demo journal to the review.', fictional: true
    })).json();
    assert.ok(clinician.signature);
    assert.equal((await post('/api/clinician/confirm', {
      draft: clinician.draft, signature: clinician.signature, selected: [2], confirmed: true
    })).status, 200);
    assert.equal((await post('/api/demo', { action: 'load', zone: 'Asia/Kolkata' })).status, 200);
    assert.ok((await listing()).some(entry => entry.id < 0 && entry.source === 'fictional'));
    assert.equal((await measurements()).filter(entry => entry.id < 0 && entry.source === 'fictional').length, 21);
    await stop();
    await start();
    assert.deepEqual(await (await fetch(base + '/api/demo')).json(), { active: true, days: 7 });
    assert.equal((await post('/api/demo', { action: 'remove' })).status, 200);
    const persisted = await listing();
    assert.equal(persisted.length, 1);
    assert.equal(persisted[0].text, 'I walked home.');
    assert.equal(persisted[0].occurredOn, null);
    assert.deepEqual(await measurements(), [{ id: 1, measuredAt: '2026-12-10T13:00:00.000Z', type: 'heart_rate', value: 88 }]);
    const visit = await (await fetch(base + '/api/reports?period=weekly&zone=Asia%2FKolkata')).json();
    assert.equal(visit.events[0].text, 'I walked home.');
    assert.equal(visit.instructions[0].text, 'Bring your demo journal to the review.');
  } finally {
    await stop();
    await rm(directory, { recursive: true, force: true });
  }
});
