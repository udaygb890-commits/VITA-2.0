import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createDemoRoutes } from '../demo-profile.mjs';

test('seven-day fictional profile is time-zone aware, idempotent and isolated from user records', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE events (id INTEGER PRIMARY KEY, text TEXT);
    CREATE TABLE measurements (id INTEGER PRIMARY KEY, value REAL);
    INSERT INTO events VALUES (1, 'My confirmed note');
    INSERT INTO measurements VALUES (1, 72);
  `);
  class RequestError extends Error {}
  const routes = createDemoRoutes({
    db, body: async request => request, RequestError,
    clock: () => new Date('2026-12-10T20:00:00Z')
  });
  const status = routes['GET /api/demo'];
  const change = routes['POST /api/demo'];
  assert.deepEqual(status(), { active: false, days: 7 });
  await assert.rejects(change({ action: 'load', zone: 'Unknown/City' }), RequestError);
  await assert.rejects(change({ action: 'replace' }), RequestError);
  assert.deepEqual(await change({ action: 'load', zone: 'Asia/Kolkata' }), { active: true, days: 7 });
  const dayRange = db.prepare('SELECT DISTINCT occurred_on FROM demo_events ORDER BY occurred_on').all().map(row => row.occurred_on);
  assert.deepEqual(dayRange, ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
  assert.equal(db.prepare('SELECT count(*) AS count FROM demo_measurements').get().count, 21);
  await change({ action: 'load', zone: 'UTC' });
  assert.equal(db.prepare('SELECT count(*) AS count FROM demo_events').get().count, 16);
  assert.deepEqual(await change({ action: 'remove' }), { active: false, days: 7 });
  assert.deepEqual(await change({ action: 'remove' }), status());
  assert.equal(db.prepare('SELECT count(*) AS count FROM demo_measurements').get().count, 0);
  assert.equal(db.prepare('SELECT text FROM events WHERE id = 1').get().text, 'My confirmed note');
  assert.equal(db.prepare('SELECT value FROM measurements WHERE id = 1').get().value, 72);
});
