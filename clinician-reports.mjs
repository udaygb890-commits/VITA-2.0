import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const chestSource = { label: 'NHS chest pain guidance', url: 'https://www.nhs.uk/symptoms/chest-pain/' };
const breathingSource = { label: 'NHS shortness of breath guidance', url: 'https://www.nhs.uk/symptoms/shortness-of-breath/' };
const strokeSource = {
  label: 'American Heart Association warning signs',
  url: 'https://www.heart.org/en/about-us/heart-attack-and-stroke-symptoms'
};
const kinds = { meal: 'Meals', activity: 'Activity', symptom: 'Symptoms', medication: 'Medication events', sleep: 'Sleep', wellbeing: 'Well-being' };
const units = { steps: 'steps', heart_rate: 'bpm', sleep: 'minutes', spo2: '%' };
const labels = { steps: 'Steps', heart_rate: 'Heart rate', sleep: 'Sleep', spo2: 'Blood oxygen' };
const periods = { daily: 1, weekly: 7, monthly: 30 };
const maximumDocumentLength = 12000;

export function extractClinicianInstructions(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > maximumDocumentLength) {
    throw new TypeError('Enter a fictional document of up to 12,000 characters.');
  }
  const lines = text.trim().split(/\r?\n/).map(line => line.trim());
  if (!/^fictional\b/i.test(lines[0])) throw new TypeError('Start the document with a Fictional label.');
  const title = lines[0].slice(0, 100);
  const instructions = [];
  let category = null;
  for (const [index, line] of lines.entries()) {
    const field = /^(clinician instructions?|instructions?|follow[- ]?up|directions)\s*:\s*(.*)$/i.exec(line);
    const bullet = /^[-*•]\s+(.+)$/.exec(line);
    if (!line || (!field && !bullet && /^[\w ]+:/.test(line))) category = null;
    if (field) category = /^follow/i.test(field[1]) ? 'follow-up' : 'instruction';
    const excerpt = field?.[2] || (category ? bullet?.[1] : '');
    if (excerpt) instructions.push({ line: index + 1, text: excerpt, category });
  }
  if (!instructions.length) throw new TypeError('Use an Instructions, Directions, or Follow-up field, with optional bullet points underneath.');
  if (instructions.length > 30 || instructions.some(instruction => instruction.text.length > 500)) {
    throw new TypeError('Use up to 30 instructions of at most 500 characters each.');
  }
  return { title, instructions };
}

function mention(text, pattern) {
  return text.split(/[.!?;\n]|\bbut\b/i).some(clause => {
    const match = pattern.exec(clause);
    if (!match) return false;
    const before = clause.slice(0, match.index);
    return !/\b(?:no|never|without|denied|did not have|didn't have)\b(?:[\s\w,]*\s)?$/i.test(before);
  });
}

export function contextualAwareness(entries) {
  const symptoms = entries.filter(entry => entry.kind === 'symptom');
  const chestPattern = /\bchest\s+(?:pain|pressure|tightness|discomfort|(?:felt|feels|was|is) (?:tight|heavy))\b/i;
  const strokePattern = /\b(?:facial droop(?:ing)?|face (?:was |is )?droop(?:ed|ing)?|slurred speech|speech (?:was |is )?slurred|one[- ]sided (?:arm )?(?:weakness|numbness)|(?:left|right) arm (?:weakness|numbness))\b/i;
  const breathingPattern = /\b(?:severe difficulty breathing|struggl(?:ed|ing) to breathe|(?:could not|couldn't|cannot|can't) breathe|gasping for (?:air|breath))\b/i;
  const exertion = /\b(?:exercise|exertion|running|cycling|stairs|workout|gym|bench press|walking)\b/i;
  const chest = symptoms.filter(entry => mention(entry.text, chestPattern));
  const stroke = symptoms.filter(entry => mention(entry.text, strokePattern));
  const breathing = symptoms.filter(entry => mention(entry.text, breathingPattern));
  const cards = [];
  if (stroke.length) cards.push({
    severity: 'urgent',
    title: 'Possible urgent warning signs mentioned',
    message: 'If sudden facial drooping, one-sided weakness, or speech changes are happening now or just happened, call your local emergency number immediately, even if they have eased.',
    source: strokeSource,
    entries: stroke.map(entry => entry.id)
  });
  if (breathing.length) cards.push({
    severity: 'urgent',
    title: 'Severe breathing difficulty mentioned',
    message: 'If you are having severe difficulty breathing now, call your local emergency number immediately. This includes gasping, choking, or being unable to speak because of breathlessness.',
    source: breathingSource,
    entries: breathing.map(entry => entry.id)
  });
  if (chest.length) cards.push({
    severity: 'urgent',
    title: chest.some(entry => exertion.test(entry.text)) ? 'Chest discomfort mentioned with activity' : 'Chest discomfort mentioned',
    message: 'If sudden chest discomfort is ongoing, spreads to your arm, neck, jaw, or back, or comes with shortness of breath, sweating, nausea, or lightheadedness, call your local emergency number. If it has passed or keeps returning, seek medical advice.',
    source: chestSource,
    entries: chest.map(entry => entry.id)
  });
  return cards;
}

function localDay(date, formatter) {
  const parts = Object.fromEntries(formatter.formatToParts(new Date(date)).map(({ type, value }) => [type, value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}

export function buildReport({ period, zone, scope = 'personal', events, measurements, instructions, now = new Date() }) {
  const formatter = new Intl.DateTimeFormat('en', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const through = localDay(now, formatter);
  const beginning = new Date(through);
  beginning.setUTCDate(beginning.getUTCDate() - periods[period] + 1);
  const from = beginning.toISOString().slice(0, 10);
  const inPeriod = day => day >= from && day <= through;
  const inScope = row => (row.source === 'fictional' || Number(row.id) < 0) === (scope === 'fictional');
  const datedEvents = events.filter(inScope)
    .map(event => ({ ...event, reportedOn: event.occurredOn || localDay(event.loggedAt, formatter) }))
    .filter(event => inPeriod(event.reportedOn))
    .sort((a, b) => b.reportedOn.localeCompare(a.reportedOn) || b.id - a.id);
  const measured = measurements.filter(entry => inScope(entry) && inPeriod(localDay(entry.measuredAt, formatter)));
  const journalCounts = Object.entries(kinds).map(([kind, label]) => ({
    kind, label, count: datedEvents.filter(event => event.kind === kind).length
  })).filter(item => item.count);
  const measurementCounts = Object.entries(labels).map(([type, label]) => {
    const readings = measured.filter(entry => entry.type === type);
    return { type, label, unit: units[type], count: readings.length, latest: readings[0] || null };
  }).filter(item => item.count);
  return {
    period, from, through, zone, scope, journalCounts, measurementCounts, events: datedEvents,
    instructions: instructions.filter(inScope),
    awareness: contextualAwareness(datedEvents)
  };
}

export function createReportRoutes({ db, journal, measurements, body, RequestError }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS clinician_instructions (
      id INTEGER PRIMARY KEY,
      document_key TEXT NOT NULL,
      document_title TEXT NOT NULL,
      line INTEGER NOT NULL,
      text TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'instruction',
      confirmed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      UNIQUE (document_key, line)
    );
  `);
  const columns = db.prepare('PRAGMA table_info(clinician_instructions)').all();
  if (!columns.some(column => column.name === 'category')) {
    db.exec("ALTER TABLE clinician_instructions ADD COLUMN category TEXT NOT NULL DEFAULT 'instruction'");
  }
  const getInstructions = db.prepare(`
    SELECT id, document_title AS title, line, text, category, confirmed_at AS confirmedAt
    FROM clinician_instructions ORDER BY confirmed_at DESC, document_title, line
  `);
  const insert = db.prepare(`
    INSERT INTO clinician_instructions(document_key, document_title, line, text, category)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT (document_key, line) DO UPDATE SET category = excluded.category
    WHERE clinician_instructions.category <> excluded.category
  `);
  const key = randomBytes(32);
  const sign = value => createHmac('sha256', key).update(value).digest();

  return {
    'GET /api/clinician/instructions': () => getInstructions.all(),
    'POST /api/clinician/preview': async request => {
      const payload = await body(request);
      if (payload?.fictional !== true) throw new RequestError('Confirm that the document is fictional.');
      let preview;
      try {
        preview = extractClinicianInstructions(payload.text);
      } catch (error) {
        throw new RequestError(error.message);
      }
      const documentKey = createHash('sha256').update(payload.text.trim()).digest('hex');
      const draft = Buffer.from(JSON.stringify({ ...preview, documentKey })).toString('base64url');
      return { ...preview, draft, signature: sign(draft).toString('base64url') };
    },
    'POST /api/clinician/confirm': async request => {
      const payload = await body(request);
      if (payload?.confirmed !== true || typeof payload.draft !== 'string' || typeof payload.signature !== 'string' ||
        !Array.isArray(payload.selected) || !payload.selected.length) {
        throw new RequestError('Select and confirm instructions from the preview.');
      }
      const signature = Buffer.from(payload.signature, 'base64url');
      if (signature.length !== 32 || !timingSafeEqual(signature, sign(payload.draft))) {
        throw new RequestError('This preview could not be verified. Preview the document again.');
      }
      const draft = JSON.parse(Buffer.from(payload.draft, 'base64url').toString('utf8'));
      const lines = new Set(draft.instructions.map(instruction => instruction.line));
      if (payload.selected.some(line => !lines.has(line))) throw new RequestError('Select instructions from this preview.');
      const selected = new Set(payload.selected);
      let saved = 0;
      db.exec('BEGIN');
      try {
        for (const instruction of draft.instructions) {
          if (selected.has(instruction.line)) {
            saved += Number(insert.run(draft.documentKey, draft.title, instruction.line, instruction.text, instruction.category).changes);
          }
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return { saved };
    },
    'GET /api/reports': (_, url) => {
      const period = url.searchParams.get('period') || 'weekly';
      if (!Object.hasOwn(periods, period)) throw new RequestError('Choose a daily, weekly, or monthly report.');
      const zone = url.searchParams.get('zone') || 'UTC';
      const scope = url.searchParams.get('scope') || 'personal';
      if (!['personal', 'fictional'].includes(scope)) throw new RequestError('Choose a personal or fictional report scope.');
      try {
        new Intl.DateTimeFormat('en', { timeZone: zone });
      } catch {
        throw new RequestError('Provide a valid report time zone.');
      }
      return buildReport({ period, zone, scope, events: journal(), measurements: measurements(), instructions: getInstructions.all() });
    }
  };
}
