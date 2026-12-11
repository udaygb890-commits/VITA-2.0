import assert from 'node:assert/strict';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createConversationRoutes } from '../conversation-store.mjs';
import { extract } from '../extraction.mjs';

class RequestError extends Error {}

function connect(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,
      kind TEXT NOT NULL,
      text TEXT NOT NULL,
      occurred_on TEXT,
      logged_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
  `);
  const all = db.prepare('SELECT id, kind, text, occurred_on AS occurredOn, logged_at AS loggedAt FROM events ORDER BY id DESC');
  const journal = () => [{ id: -1, source: 'fictional', kind: 'meal', text: 'Fictional breakfast.' }, ...all.all()];
  const routes = createConversationRoutes({ db, body: async request => request, RequestError, journal });
  return { db, journal, routes };
}

test('optional transcript context persists and an explicit continuation restores it locally', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vita-conversation-'));
  const path = join(directory, 'conversation.sqlite');
  let session;
  try {
    session = connect(path);
    const conversation = session.routes['POST /api/conversation'];
    await conversation({ note: 'I walked home.', remember: true });
    await conversation({ note: 'I ate plain rice.', remember: false });
    session.db.close();
    session = connect(path);
    const current = session.routes;
    const { turns } = current['GET /api/conversation/thread']();
    assert.deepEqual(turns.map(turn => turn.note), ['I walked home.']);
    const result = await current['POST /api/conversation']({ note: 'About twenty minutes.', useSavedContext: true, demoConsent: true });
    assert.equal(result.source, 'offline');
    assert.match(result.entries[0].text, /I walked home.*twenty minutes/);
    assert.deepEqual(current['DELETE /api/conversation/thread'](), { cleared: 1 });
    assert.deepEqual(current['GET /api/conversation/thread'](), { turns: [] });
  } finally {
    session?.db.close();
    await unlink(path);
    await rmdir(directory);
  }
});

test('confirmed entries ground local replies and corrections require fresh confirmation', async () => {
  const { db, journal, routes } = connect(':memory:');
  try {
    db.exec("INSERT INTO events (kind, text, occurred_on) VALUES ('meal', 'I ate dosa for breakfast.', '2026-12-10')");
    const conversation = routes['POST /api/conversation'];
    const correct = routes['POST /api/events/correct'];
    const question = await conversation({ note: 'What did I eat for breakfast?' });
    assert.equal(question.confirmedEntry.id, 1);
    assert.deepEqual(question.entries, []);
    assert.match(question.reply, /dosa for breakfast/);
    const anchoredQuestion = await conversation({ note: 'When was it?', entryId: 1 });
    assert.match(anchoredQuestion.reply, /2026-12-10/);
    assert.equal(anchoredQuestion.followUp, null);
    const onRecordedDate = await conversation({ note: 'What did I log on 2026-12-10?' });
    assert.equal(onRecordedDate.confirmedEntry.id, 1);
    const onOtherDate = await conversation({ note: 'What did I log on 2026-12-09?' });
    assert.equal(onOtherDate.confirmedEntry, undefined);
    assert.match(onOtherDate.reply, /no confirmed/i);
    const discussion = await conversation({ note: 'Actually, I ate idli for breakfast.', entryId: 1, remember: true });
    const proposed = discussion.correction;
    assert.equal(proposed.entry.text, 'I ate idli for breakfast.');
    assert.equal(journal()[1].text, 'I ate dosa for breakfast.');
    await assert.rejects(correct({ ...proposed, confirmed: false }), RequestError);
    const corrected = await correct({ ...proposed, confirmed: true });
    assert.equal(corrected.entry.id, 1);
    assert.equal(corrected.entry.text, 'I ate idli for breakfast.');
    await assert.rejects(correct({ ...proposed, confirmed: true }), /has changed/);
    await assert.rejects(conversation({ note: 'Tell me more', entryId: -1 }), RequestError);
  } finally {
    db.close();
  }
});

test('offline extraction recognizes Indian dishes and common activities in one note', () => {
  const entries = extract('Poha and chai this morning; I took the stairs and played cricket. I had no nausea. I cooked dosa for dinner.');
  assert.deepEqual(entries.map(entry => entry.kind), ['meal', 'activity', 'activity']);
  assert.equal(entries[0].text, 'Poha and chai this morning');
});
