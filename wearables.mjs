import { csvFields } from './datasets.mjs';

export const units = { steps: 'steps', heart_rate: 'bpm', sleep: 'min', spo2: '%' };

function timestamp(value) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return null;
  const [, day, hours, minutes, seconds = '00'] = match;
  const date = new Date(day);
  const instant = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day ||
    !Number.isFinite(instant.getTime()) || Number(hours) > 23 || Number(minutes) > 59 || Number(seconds) > 59) return null;
  return instant.toISOString();
}

export function parseMeasurements(csv) {
  if (typeof csv !== 'string' || !csv.trim()) throw new Error('Choose a wearable CSV.');
  const lines = csv.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const columns = csvFields(lines.shift()).map(value => value.trim().toLowerCase());
  const fields = ['timestamp', 'type', 'value'];
  if (columns.length !== fields.length || fields.some(field => !columns.includes(field)))
    throw new Error('CSV header must contain timestamp,type,value.');
  if (!lines.length || lines.length > 2000) throw new Error('Include 1 to 2,000 measurements.');
  return lines.map((line, index) => {
    const row = csvFields(line).map(value => value.trim());
    const [date, type, raw] = fields.map(field => row[columns.indexOf(field)]);
    const measuredAt = timestamp(date);
    const value = raw && /^\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
    const valid = Number.isFinite(value) && Object.hasOwn(units, type) &&
      (type !== 'steps' || Number.isSafeInteger(value)) &&
      (type !== 'spo2' || value <= 100) &&
      (type !== 'heart_rate' || value > 0);
    if (row.length !== fields.length || !measuredAt || !valid)
      throw new Error('Invalid measurement on CSV line ' + (index + 2) + '. Check the timestamp, type, and value.');
    return { measuredAt, type, value };
  });
}
