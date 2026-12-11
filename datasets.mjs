import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const directory = resolve(process.env.VITA_DATASETS || '../datasets');
const fieldPattern = /(?:^|,)("(?:[^"]|"")*"|[^,]*)/gy;

export function csvFields(record) {
  if (!record.includes('"')) return record.split(',');
  return Array.from(record.matchAll(fieldPattern), ([, field]) =>
    field.startsWith('"') ? field.slice(1, -1).replaceAll('""', '"') : field);
}

export async function* csv(name) {
  const lines = createInterface({ input: createReadStream(resolve(directory, name), { encoding: 'utf8' }), crlfDelay: Infinity });
  let record = '';
  let withinQuotes = false;
  for await (const line of lines) {
    record += record ? '\n' + line : line.replace(/^\uFEFF/, '');
    for (let quote = line.indexOf('"'); quote !== -1; quote = line.indexOf('"', quote + 1))
      withinQuotes = !withinQuotes;
    if (withinQuotes) continue;
    if (record) {
      yield csvFields(record);
    }
    record = '';
  }
  if (withinQuotes) throw new Error('Unclosed CSV quote in ' + name);
}

export async function datasetSignature({ files, artifacts = [] } = {}) {
  const names = files ?? await readdir(directory).then(entries =>
    entries.filter(name => name.endsWith('.csv')).sort()
  ).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const targets = [...names.map(name => resolve(directory, name)), ...artifacts];
  const entries = await Promise.all(targets.map(async target => {
    try {
      const { size, mtimeMs, ctimeMs } = await stat(target);
      return [String(target), size, mtimeMs, ctimeMs];
    } catch (error) {
      if (error.code === 'ENOENT') return [String(target), 'missing'];
      throw error;
    }
  }));
  return JSON.stringify([directory, ...entries]);
}

export async function inventory() {
  const files = (await readdir(directory)).filter(name => name.endsWith('.csv')).sort();
  const results = [];
  for (const name of files) {
    let columns;
    let rows = 0;
    let malformed = 0;
    let missing;
    for await (const row of csv(name)) {
      if (!columns) {
        columns = row;
        missing = row.map(() => 0);
        continue;
      }
      rows++;
      if (row.length !== columns.length) malformed++;
      columns.forEach((_, index) => {
        if (!row[index]?.trim()) missing[index]++;
      });
    }
    results.push({ name, rows, malformed, columns: columns ?? [], missing: missing ?? [] });
  }
  return results;
}

export async function analytics() {
  const days = new Map();
  const participants = new Set();
  let activityRows = 0;
  let totalSteps = 0;
  let header;
  for await (const row of csv('dailyActivity_merged.csv')) {
    if (!header) {
      header = Object.fromEntries(row.map((field, index) => [field, index]));
      if (['Id', 'ActivityDate', 'TotalSteps'].some(field => !(field in header))) throw new Error('Unexpected Fitbit schema');
      continue;
    }
    const id = row[header.Id];
    const [month, day, year] = (row[header.ActivityDate] || '').split('/');
    const steps = Number(row[header.TotalSteps]);
    if (!id || !year || !row[header.TotalSteps]?.trim() || !Number.isFinite(steps) || steps < 0) continue;
    const date = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
    const entry = days.get(date) || { date, count: 0, steps: 0 };
    entry.count++;
    entry.steps += steps;
    days.set(date, entry);
    participants.add(id);
    activityRows++;
    totalSteps += steps;
  }
  return {
    activityRows,
    participants: participants.size,
    averageSteps: activityRows ? Math.round(totalSteps / activityRows) : null,
    days: Array.from(days.values()).sort((a, b) => a.date.localeCompare(b.date))
      .map(({ date, count, steps }) => ({ date, count, averageSteps: Math.round(steps / count) }))
  };
}

export async function foodNames() {
  const names = [];
  for await (const row of csv('Indian_Food_Nutrition_Processed.csv')) {
    if (row[0] && row[0] !== 'Dish Name') names.push(row[0]);
  }
  return names;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(JSON.stringify(await inventory(), null, 2));
}
