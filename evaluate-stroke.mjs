import { resolve } from 'node:path';
import { csv } from './datasets.mjs';

if (!process.argv[2]) throw new Error('Pass the path to healthcare-dataset-stroke-data.csv.');

const fields = ['age', 'hypertension', 'heart_disease', 'avg_glucose_level', 'bmi', 'smoking_status'];
const groups = [[], []];
let header;
const ids = new Set();
for await (const row of csv(resolve(process.argv[2]))) {
  if (!header) {
    header = row;
    if ([...fields, 'id', 'stroke'].some(field => !header.includes(field))) throw new Error('Unexpected stroke CSV schema.');
    continue;
  }
  const record = Object.fromEntries(header.map((key, index) => [key, row[index]]));
  if (row.length !== header.length || !record.id || ids.has(record.id) || !['0', '1'].includes(record.stroke))
    throw new Error('Invalid row or repeated participant ID.');
  ids.add(record.id);
  groups[Number(record.stroke)].push(record);
}

// Keep the holdout stratified and repeatable.
let seed = 42;
const training = [[], []];
const holdout = [[], []];
for (const [label, group] of groups.entries()) {
  for (let index = group.length - 1; index > 0; index--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const swap = seed % (index + 1);
    [group[index], group[swap]] = [group[swap], group[index]];
  }
  const count = Math.round(group.length * 0.2);
  if (!count || count === group.length) throw new Error('Each label needs enough records for a split.');
  holdout[label] = group.slice(0, count);
  training[label] = group.slice(count);
}

// Fixed bins and an explicit missing category keep preprocessing independent of the holdout.
const thresholds = { age: [18, 40, 55, 70], avg_glucose_level: [80, 100, 140, 200], bmi: [18.5, 25, 30, 40] };
function category(field, value) {
  const bins = thresholds[field];
  if (!bins) return value || 'missing';
  const number = Number(value);
  return value?.trim() && Number.isFinite(number) ? String(bins.filter(limit => number >= limit).length) : 'missing';
}

const counts = training.map(group => fields.map(field => {
  const tally = new Map();
  for (const record of group) {
    const key = category(field, record[field]);
    tally.set(key, (tally.get(key) || 0) + 1);
  }
  return tally;
}));
const sizes = fields.map((_, index) => new Set([...counts[0][index].keys(), ...counts[1][index].keys()]).size + 1);
function score(record, label) {
  // Equal class priors make the minority class visible despite the training imbalance.
  return fields.reduce((total, field, index) => {
    const observed = counts[label][index].get(category(field, record[field])) || 0;
    return total + Math.log((observed + 1) / (training[label].length + sizes[index]));
  }, 0);
}

function evaluate(predict) {
  const matrix = [[0, 0], [0, 0]];
  for (const [label, group] of holdout.entries()) {
    for (const record of group) matrix[label][predict(record)]++;
  }
  const [[tn, fp], [fn, tp]] = matrix;
  return {
    accuracy: (tn + tp) / (tn + fp + fn + tp),
    precision: tp / (tp + fp) || 0,
    recall: tp / (tp + fn) || 0,
    f1: (2 * tp) / (2 * tp + fp + fn) || 0,
    confusionMatrix: { tn, fp, fn, tp }
  };
}

console.log(JSON.stringify({
  training: training.map(group => group.length),
  holdout: holdout.map(group => group.length),
  model: evaluate(record => Number(score(record, 1) > score(record, 0))),
  majorityBaseline: evaluate(() => 0)
}, null, 2));
