const days = 7;
const profile = [
  { meal: 'Breakfast was poha with peanuts.', activity: 'I walked to the bus stop for 15 minutes.', steps: 4420, sleep: 418, heartRate: 74 },
  { meal: 'I had dal, rice and cucumber for lunch.', activity: 'I took a 25-minute evening walk.', symptom: 'I felt mild chest tightness while walking for about 5 minutes.', steps: 5930, sleep: 432, heartRate: 72 },
  { meal: 'I had idli with sambar for breakfast.', activity: 'I did a short yoga session at home.', steps: 3670, sleep: 405, heartRate: 73 },
  { meal: 'Lunch was chana masala and roti.', activity: 'I walked home from work for 20 minutes.', steps: 5180, sleep: 447, heartRate: 71 },
  { meal: 'I had upma for breakfast and curd rice for lunch.', activity: 'I climbed the stairs to my apartment.', symptom: 'I felt brief chest tightness after climbing stairs for a few minutes.', steps: 4650, sleep: 427, heartRate: 73 },
  { meal: 'I had rajma and rice for lunch.', activity: 'I cycled to the market in the afternoon.', steps: 4820, sleep: 443, heartRate: 72 },
  { meal: 'Breakfast was masala dosa and sambar.', activity: 'I took a 20-minute morning walk.', steps: 5410, sleep: 456, heartRate: 71 }
];

function sampleDates(now, zone) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });
  const wallTime = instant => {
    const parts = Object.fromEntries(formatter.formatToParts(instant).map(part => [part.type, part.value]));
    return parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute + ':' + parts.second;
  };
  const today = wallTime(now).slice(0, 10);
  return profile.map((_, index) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - (days - 1 - index));
    const day = date.toISOString().slice(0, 10);
    // Noon is an unambiguous local time across ordinary daylight-saving transitions.
    const noon = Date.parse(day + 'T12:00:00Z');
    const offset = Date.parse(wallTime(noon) + 'Z') - noon;
    const measuredAt = day === today ? now.toISOString() : new Date(noon - offset).toISOString();
    return { day, measuredAt };
  });
}

export function createDemoRoutes({ db, body, RequestError, clock = () => new Date() }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS demo_events (
      id INTEGER PRIMARY KEY,
      kind TEXT NOT NULL,
      text TEXT NOT NULL,
      occurred_on TEXT NOT NULL,
      logged_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS demo_measurements (
      id INTEGER PRIMARY KEY,
      measured_at TEXT NOT NULL,
      type TEXT NOT NULL,
      value REAL NOT NULL
    );
  `);
  const event = db.prepare('INSERT INTO demo_events (kind, text, occurred_on, logged_at) VALUES (?, ?, ?, ?)');
  const measurement = db.prepare('INSERT INTO demo_measurements (measured_at, type, value) VALUES (?, ?, ?)');
  const status = db.prepare('SELECT EXISTS (SELECT 1 FROM demo_events) AS active');
  const state = () => ({ active: Boolean(status.get().active), days });
  return {
    'GET /api/demo': state,
    'POST /api/demo': async request => {
      const { action, zone = 'Asia/Kolkata' } = await body(request) || {};
      if (action !== 'load' && action !== 'remove') throw new RequestError('Choose to load or remove the fictional profile.');
      const current = state();
      if (action === 'load' ? current.active : !current.active) return current;
      let dates;
      if (action === 'load') {
        if (typeof zone !== 'string' || zone.length > 100) throw new RequestError('Provide a valid time zone.');
        try { dates = sampleDates(clock(), zone); }
        catch (error) {
          if (error instanceof RangeError) throw new RequestError('Provide a valid time zone.');
          throw error;
        }
      }
      db.exec('BEGIN');
      try {
        if (action === 'remove') {
          db.exec('DELETE FROM demo_events; DELETE FROM demo_measurements;');
        } else {
          for (const [index, entry] of profile.entries()) {
            const { day, measuredAt } = dates[index];
            for (const kind of ['meal', 'activity', 'symptom']) {
              if (entry[kind]) event.run(kind, entry[kind], day, measuredAt);
            }
            measurement.run(measuredAt, 'steps', entry.steps);
            measurement.run(measuredAt, 'heart_rate', entry.heartRate);
            measurement.run(measuredAt, 'sleep', entry.sleep);
          }
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return state();
    }
  };
}
