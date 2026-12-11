import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { analytics, datasetSignature, foodNames, inventory } from './datasets.mjs';
import { extract, kinds } from './extraction.mjs';
import { parseMeasurements } from './wearables.mjs';
import { createReportRoutes } from './clinician-reports.mjs';
import { createDemoRoutes } from './demo-profile.mjs';
import { createLongitudinalRoutes } from './longitudinal.mjs';
import { createConversationRoutes } from './conversation-store.mjs';
import { loadIntelligence, modelArtifact, observationFiles } from './data-intelligence.mjs';

class RequestError extends Error {}
class DatasetUnavailableError extends Error {}

const db = new DatabaseSync(process.env.VITA_DB || 'vita.sqlite');
db.exec(`
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    occurred_on TEXT,
    logged_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE TABLE IF NOT EXISTS measurements (
    id INTEGER PRIMARY KEY,
    measured_at TEXT NOT NULL,
    type TEXT NOT NULL,
    value REAL NOT NULL,
    UNIQUE (measured_at, type, value)
  );
  CREATE TABLE IF NOT EXISTS dataset_cache (
    key TEXT PRIMARY KEY,
    signature TEXT NOT NULL,
    payload TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE TABLE IF NOT EXISTS sample_events (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    occurred_on TEXT,
    logged_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
`);
const readCache = db.prepare('SELECT signature, payload FROM dataset_cache WHERE key = ?');
const writeCache = db.prepare(`
  INSERT INTO dataset_cache (key, signature, payload) VALUES (?, ?, ?)
  ON CONFLICT (key) DO UPDATE SET signature = excluded.signature, payload = excluded.payload, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
`);

const pendingDatasets = new Map();

async function cachedDataset(key, loader, targets) {
  const signature = await datasetSignature(targets);
  const existing = readCache.get(key);
  if (existing && existing.signature === signature) return JSON.parse(existing.payload);
  const pending = pendingDatasets.get(key);
  if (pending?.signature === signature) return pending.result;
  const result = loader().then(value => {
    if (pendingDatasets.get(key)?.result === result) writeCache.run(key, signature, JSON.stringify(value));
    return value;
  }).catch(error => {
    if (error.code === 'ENOENT') throw new DatasetUnavailableError('The dataset files are unavailable. Set VITA_DATASETS to the folder containing the supplied CSVs.');
    throw error;
  }).finally(() => {
    if (pendingDatasets.get(key)?.result === result) pendingDatasets.delete(key);
  });
  pendingDatasets.set(key, { signature, result });
  return result;
}
const demoRoutes = createDemoRoutes({ db, body, RequestError });
const insert = db.prepare('INSERT INTO events (kind, text, occurred_on) VALUES (?, ?, ?)');
const insertSample = db.prepare('INSERT INTO sample_events (kind, text, occurred_on) VALUES (?, ?, ?)');
const deleteSample = db.prepare('DELETE FROM sample_events');
const eventQuery = db.prepare(`
  SELECT * FROM (
    SELECT id, kind, text, occurred_on AS occurredOn, logged_at AS loggedAt, NULL AS source FROM events
    UNION ALL
    SELECT -id, kind, text, occurred_on, logged_at, 'fictional' FROM demo_events
    UNION ALL
    SELECT -1000000000-id, kind, text, occurred_on, logged_at, 'sample' FROM sample_events
  ) ORDER BY COALESCE(occurredOn, substr(loggedAt, 1, 10)) DESC, id DESC
`);
const measurementInsert = db.prepare('INSERT OR IGNORE INTO measurements (measured_at, type, value) VALUES (?, ?, ?)');
const measurementQuery = db.prepare(`
  SELECT id, measured_at AS measuredAt, type, value, NULL AS source FROM measurements
  UNION ALL
  SELECT -id, measured_at, type, value, 'fictional' FROM demo_measurements
  ORDER BY measuredAt DESC, id DESC
`);
const assets = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
  '/shell.css': ['shell.css', 'text/css'],
  '/shell.js': ['shell.js', 'text/javascript'],
  '/voice.css': ['voice.css', 'text/css'],
  '/views.css': ['views.css', 'text/css'],
  '/chart-polish.js': ['chart-polish.js', 'text/javascript'],
  '/timeline-polish.js': ['timeline-polish.js', 'text/javascript'],
  '/voice.js': ['voice.js', 'text/javascript'],
  '/reports.js': ['reports.js', 'text/javascript'],
  '/intelligence.js': ['intelligence.js', 'text/javascript'],
  '/sample-wearable.csv': ['sample-wearable.csv', 'text/csv']
};
async function body(request) {
  const contentType = request.headers['content-type']?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') throw new RequestError('Expected application/json.');
  let payload = '';
  request.setEncoding('utf8');
  for await (const chunk of request) {
    payload += chunk;
    if (payload.length > 100_000) throw new RequestError('Request is too large.');
  }
  try {
    return JSON.parse(payload);
  } catch {
    throw new RequestError('Expected JSON.');
  }
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function withProvenance(query) {
  return query.all().map(({ source, ...record }) => {
    if (source === 'sample') return { ...record, source: 'fictional', sample: true };
    return source ? { ...record, source } : record;
  });
}

const journal = () => withProvenance(eventQuery);
const measurements = () => withProvenance(measurementQuery);
const reportRoutes = createReportRoutes({ db, journal, measurements, body, RequestError });
const conversationRoutes = createConversationRoutes({ db, body, RequestError, journal });
const longitudinalRoutes = createLongitudinalRoutes({
  journal, measurements, RequestError,
  getInstructions: reportRoutes['GET /api/clinician/instructions']
});
const routes = {
  ...demoRoutes,
  ...reportRoutes,
  ...longitudinalRoutes,
  ...conversationRoutes,
  'GET /api/status': () => ({ geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()) }),
  'GET /api/events': journal,
  'POST /api/sample/reset': async request => {
    if ((await body(request))?.confirmed !== true) throw new RequestError('Confirm removal of sample entries.');
    return { removed: Number(deleteSample.run().changes) };
  },
  'GET /api/intelligence': () => cachedDataset('intelligence', loadIntelligence, { files: observationFiles, artifacts: [modelArtifact] }),
  'GET /api/evaluation': async () => JSON.parse(await readFile(new URL('./stroke-evaluation.json', import.meta.url), 'utf8')),
  'GET /api/measurements': measurements,
  'POST /api/measurements/import': async request => {
    const payload = await body(request);
    let entries;
    try {
      entries = parseMeasurements(payload?.csv);
    } catch (error) {
      throw new RequestError(error.message);
    }
    db.exec('BEGIN');
    let saved = 0;
    try {
      for (const entry of entries) saved += Number(measurementInsert.run(entry.measuredAt, entry.type, entry.value).changes);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return { saved, duplicates: entries.length - saved };
  },
  'GET /api/analytics': () => cachedDataset('analytics', analytics, { files: ['dailyActivity_merged.csv'] }),
  'GET /api/datasets': () => cachedDataset('datasets', inventory),
  'GET /api/foods': async (_, url) => {
    const query = (url.searchParams.get('q') || '').trim().toLowerCase();
    if (query.length < 2) return [];
    const names = await cachedDataset('nutrition-names', foodNames, { files: ['Indian_Food_Nutrition_Processed.csv'] });
    return names.filter(name => name.toLowerCase().includes(query)).slice(0, 12);
  },
  'POST /api/extract': async request => {
    const payload = await body(request);
    if (typeof payload?.note !== 'string' || !payload.note.trim() || payload.note.length > 4000)
      throw new RequestError('Enter a note of up to 4,000 characters.');
    return extract(payload.note);
  },
  'POST /api/events': async request => {
    const payload = await body(request);
    const entries = payload?.entries;
    if (payload?.confirmed !== true || !Array.isArray(entries) || !entries.length || entries.length > 50)
      throw new RequestError('Confirm 1 to 50 entries to save.');
    if (payload.source !== undefined && payload.source !== 'sample') throw new RequestError('Unknown journal source.');
    const save = payload.source === 'sample' ? insertSample : insert;
    for (const entry of entries) {
      if (!kinds.includes(entry?.kind) || typeof entry.text !== 'string' || !entry.text.trim()
        || entry.text.length > 4000 || (entry.occurredOn != null && !validDate(entry.occurredOn)))
        throw new RequestError('Provide a category, a note, and a valid date if known.');
    }
    db.exec('BEGIN');
    try {
      for (const entry of entries) save.run(entry.kind, entry.text.trim(), entry.occurredOn ?? null);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return { saved: entries.length };
  }
};

const port = Number(process.env.VITA_PORT || 4173);
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    const route = routes[request.method + ' ' + url.pathname];
    if (route) {
      const result = await route(request, url);
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(result));
    } else if (request.method === 'GET' && Object.hasOwn(assets, url.pathname)) {
      const [file, type] = assets[url.pathname];
      const content = await readFile(new URL('./public/' + file, import.meta.url));
      response.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
      response.end(content);
    } else {
      response.writeHead(404).end();
    }
  } catch (error) {
    const status = error instanceof RequestError ? 400 : error instanceof DatasetUnavailableError ? 503 : 500;
    if (status === 500) console.error(error);
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ error: status === 500 ? 'The request could not be completed.' : error.message }));
  }
});
server.listen(port, '127.0.0.1', () => {
  console.log('VITA is ready at http://127.0.0.1:' + server.address().port);
  if (!process.env.VITA_DB) {
    const counts = db.prepare(`
      SELECT (SELECT COUNT(*) FROM events) + (SELECT COUNT(*) FROM demo_events) + (SELECT COUNT(*) FROM sample_events) AS total
    `).get();
    if (!counts.total) {
      demoRoutes['POST /api/demo']({ action: 'load', zone: 'Asia/Kolkata' }).catch(() => {});
    }
    cachedDataset('analytics', analytics, { files: ['dailyActivity_merged.csv'] }).catch(() => {});
  }
});
