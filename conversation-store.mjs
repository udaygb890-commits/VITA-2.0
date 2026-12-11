import { analyzeNote, draftConfirmedCorrection } from './gemini.mjs';
import { extract, kinds } from './extraction.mjs';

const noteLimit = 4000;
const queryPrefix = /^(?:what|when|where|which|how long|how many|did i|was it|do you remember|remind me)\b/i;
const journalTopic = /\b(?:journal|record(?:ed)?|log(?:ged)?|report(?:ed)?|eat|ate|meal|breakfast|lunch|dinner|walk(?:ed|ing)?|exercise|activity|sleep|slept|symptom|medicine|medication|felt)\b/i;
const topics = [
  ['meal', /\b(?:eat|ate|meal|breakfast|lunch|dinner|food)\b/i],
  ['activity', /\b(?:walk(?:ed|ing)?|run|ran|exercise|activity|gym|workout)\b/i],
  ['sleep', /\b(?:sleep|slept|nap)\b/i],
  ['symptom', /\b(?:symptom|dizzy|headache|discomfort|pain)\b/i],
  ['medication', /\b(?:medicine|medication|prescription|tablet|dose)\b/i],
  ['wellbeing', /\b(?:mood|wellbeing|well-being)\b/i]
];

function confirmed(entry) {
  return Number.isSafeInteger(entry.id) && entry.id > 0 && entry.source !== 'fictional';
}

function entrySnapshot(entry) {
  return { kind: entry.kind, text: entry.text, occurredOn: entry.occurredOn ?? null };
}

function validEntry(entry) {
  if (!entry || !kinds.includes(entry.kind) || typeof entry.text !== 'string' ||
    !entry.text.trim() || entry.text.length > noteLimit) return false;
  if (entry.occurredOn == null) return true;
  if (typeof entry.occurredOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.occurredOn)) return false;
  const date = new Date(entry.occurredOn);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === entry.occurredOn;
}

function isJournalQuestion(note, anchored) {
  if (!queryPrefix.test(note) || /\?\s*\S/.test(note)) return false;
  return anchored || (journalTopic.test(note) &&
    /\b(?:i|my|journal|record(?:s|ed)?|log(?:s|ged)?|report(?:s|ed)?)\b/i.test(note));
}

const datePattern = /\b\d{4}-\d{2}-\d{2}\b/;

function matchEntry(note, journal) {
  const topic = topics.find(([, pattern]) => pattern.test(note))?.[0];
  const mealTime = note.match(/\b(?:breakfast|lunch|dinner)\b/i)?.[0].toLowerCase();
  const date = note.match(datePattern)?.[0];
  return journal().find(entry => confirmed(entry) && (!topic || entry.kind === topic) &&
    (!mealTime || entry.text.toLowerCase().includes(mealTime)) &&
    (!date || entry.occurredOn === date));
}

function quoteEntry(entry) {
  const excerpt = entry.text.length > 600 ? entry.text.slice(0, 599) + '…' : entry.text;
  const date = entry.occurredOn ? 'Event date ' + entry.occurredOn + '.' : 'This entry has no confirmed event date.';
  return 'Confirmed journal entry #' + entry.id + ': “' + excerpt + '” ' + date;
}

export function createConversationRoutes({ db, body, RequestError, journal }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS conversation_turns (
      id INTEGER PRIMARY KEY,
      note TEXT NOT NULL,
      entry_id INTEGER,
      source TEXT NOT NULL,
      follow_up TEXT,
      reply TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
  `);
  const recent = db.prepare(`
    SELECT note, entry_id AS entryId, source, follow_up AS followUp, reply, created_at AS createdAt
    FROM conversation_turns ORDER BY id DESC LIMIT 20
  `);
  const contextTurns = db.prepare('SELECT note FROM conversation_turns WHERE entry_id IS ? ORDER BY id DESC LIMIT 3');
  const save = db.prepare('INSERT INTO conversation_turns (note, entry_id, source, follow_up, reply) VALUES (?, ?, ?, ?, ?)');
  const prune = db.prepare('DELETE FROM conversation_turns WHERE id NOT IN (SELECT id FROM conversation_turns ORDER BY id DESC LIMIT 100)');
  const clear = db.prepare('DELETE FROM conversation_turns');
  const findEvent = db.prepare('SELECT id, kind, text, occurred_on AS occurredOn, logged_at AS loggedAt FROM events WHERE id = ?');
  const updateEvent = db.prepare(`
    UPDATE events SET kind = ?, text = ?, occurred_on = ?
    WHERE id = ? AND kind = ? AND text = ? AND occurred_on IS ?
  `);
  let memoryVersion = 0;

  return {
    'GET /api/conversation/thread': () => ({ turns: recent.all().reverse() }),
    'DELETE /api/conversation/thread': () => {
      const cleared = Number(clear.run().changes);
      memoryVersion++;
      return { cleared };
    },
    'POST /api/conversation': async request => {
      const payload = await body(request);
      const { note, demoConsent = false, context = [], useSavedContext = false, remember = false, entryId = null } = payload ?? {};
      if (typeof note !== 'string' || !note.trim() || note.length > noteLimit)
        throw new RequestError('Enter a note of up to 4,000 characters.');
      if (typeof demoConsent !== 'boolean' || !Array.isArray(context) || context.length > 3 ||
        context.some(turn => typeof turn !== 'string' || !turn.trim() || turn.length > noteLimit) ||
        typeof useSavedContext !== 'boolean' || typeof remember !== 'boolean')
        throw new RequestError('Invalid conversation context.');
      if (entryId != null && (!Number.isSafeInteger(entryId) || entryId < 1))
        throw new RequestError('Select a confirmed journal entry.');
      const requestMemoryVersion = memoryVersion;
      const message = note.trim();
      const question = isJournalQuestion(message, entryId != null);
      const anchor = entryId == null ? question && matchEntry(message, journal) : findEvent.get(entryId);
      if (entryId != null && !anchor) throw new RequestError('This journal entry is no longer available.');
      let result;
      if (question) {
        const date = message.match(datePattern)?.[0];
        const match = anchor && (!date || anchor.occurredOn === date);
        result = { entries: [], followUp: null, source: 'offline', reply: match
          ? (entryId == null ? 'Latest match: ' : '') + quoteEntry(anchor) : 'I found no confirmed journal entry matching that question.' };
      } else if (anchor) {
        const replacement = draftConfirmedCorrection(message, anchor);
        if (replacement && validEntry(replacement)) {
          result = { entries: [], followUp: null, source: 'offline', reply: 'I drafted an update to the selected entry. Review it before confirming.',
            correction: { id: anchor.id, entry: replacement, expected: entrySnapshot(anchor) } };
        } else {
          result = await analyzeNote(message, { context });
          result.reply = quoteEntry(anchor);
        }
      } else {
        const isContinuation = useSavedContext && !context.length && !extract(message).length;
        const restored = isContinuation ? contextTurns.all(null).reverse().map(turn => turn.note) : [];
        result = await analyzeNote(message, {
          demoConsent: demoConsent && !restored.length,
          context: restored.length ? restored : context
        });
      }
      if (anchor) result.confirmedEntry = anchor;
      if (remember && requestMemoryVersion === memoryVersion) {
        save.run(message, anchor?.id ?? null, result.source, result.followUp, result.reply ?? null);
        prune.run();
      }
      return result;
    },
    'POST /api/events/correct': async request => {
      const payload = await body(request);
      const { id, entry, confirmed: isConfirmed, expected } = payload ?? {};
      if (isConfirmed !== true || !Number.isSafeInteger(id) || id < 1 || !validEntry(entry) ||
        (expected != null && !validEntry(expected)))
        throw new RequestError('Confirm a valid correction for an existing journal entry.');
      const current = findEvent.get(id);
      if (!current) throw new RequestError('This journal entry is no longer available.');
      const original = expected == null ? current : entrySnapshot(expected);
      const result = updateEvent.run(entry.kind, entry.text.trim(), entry.occurredOn ?? null,
        id, original.kind, original.text, original.occurredOn);
      if (!result.changes) throw new RequestError('This entry has changed. Reload it before confirming another correction.');
      return { entry: findEvent.get(id) };
    }
  };
}
