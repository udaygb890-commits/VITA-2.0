import { readFile } from 'node:fs/promises';
import { csv } from './datasets.mjs';

export const observationFiles = [
  'dailyActivity_merged.csv',
  'hourlySteps_merged.csv',
  'Indian_Food_Nutrition_Processed.csv',
  'AQI and Lat Long of Countries.csv',
];
export const modelArtifact = new URL('./model-results.json', import.meta.url);

async function* records(filename, required) {
  let columns;
  for await (const row of csv(filename)) {
    if (!columns) {
      columns = row;
      if (required.some(field => !columns.includes(field))) throw new Error('Unexpected CSV schema');
      continue;
    }
    yield row.length === columns.length
      ? Object.fromEntries(required.map(field => [field, row[columns.indexOf(field)]]))
      : null;
  }
}

function amount(value) {
  if (!value?.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function pearson(pairs) {
  if (pairs.length < 2) return null;
  const means = [0, 1].map(index =>
    pairs.reduce((sum, pair) => sum + pair[index], 0) / pairs.length);
  let cross = 0;
  let stepVariance = 0;
  let activityVariance = 0;
  for (const [steps, activity] of pairs) {
    const stepDelta = steps - means[0];
    const activityDelta = activity - means[1];
    cross += stepDelta * activityDelta;
    stepVariance += stepDelta ** 2;
    activityVariance += activityDelta ** 2;
  }
  const scale = Math.sqrt(stepVariance * activityVariance);
  return scale ? cross / scale : null;
}

async function fitbit() {
  const minutes = ['VeryActiveMinutes', 'FairlyActiveMinutes', 'LightlyActiveMinutes'];
  const pairs = [];
  for await (const row of records('dailyActivity_merged.csv', ['TotalSteps', ...minutes])) {
    if (!row) continue;
    const steps = amount(row.TotalSteps);
    const active = minutes.map(field => amount(row[field]));
    if (steps !== null && active.every(value => value !== null)) {
      pairs.push([steps, active.reduce((sum, value) => sum + value, 0)]);
    }
  }
  const hourly = Array.from({ length: 24 }, () => ({ count: 0, steps: 0 }));
  for await (const row of records('hourlySteps_merged.csv', ['ActivityHour', 'StepTotal'])) {
    if (!row) continue;
    const time = / (1[012]|[1-9]):[0-5]\d:[0-5]\d (AM|PM)$/i.exec(row.ActivityHour);
    const steps = amount(row.StepTotal);
    if (!time || steps === null) continue;
    const hour = Number(time[1]) % 12 + (time[2].toUpperCase() === 'PM' ? 12 : 0);
    hourly[hour].count++;
    hourly[hour].steps += steps;
  }
  return {
    pairedRecords: pairs.length,
    activityCorrelation: pearson(pairs),
    hours: hourly.map(({ count, steps }, hour) => ({ hour, count, mean: count ? steps / count : null })),
  };
}

function quantile(sorted, probability) {
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * probability;
  const lower = Math.floor(position);
  const fraction = position - lower;
  return sorted[lower] + fraction * (sorted[Math.ceil(position)] - sorted[lower]);
}

async function nutrition() {
  const fields = ['Protein (g)', 'Carbohydrates (g)', 'Fats (g)', 'Fibre (g)', 'Sodium (mg)'];
  const values = new Map(fields.map(name => [name, []]));
  let dishes = 0;
  for await (const row of records('Indian_Food_Nutrition_Processed.csv', ['Dish Name', ...fields])) {
    if (!row?.['Dish Name']?.trim()) continue;
    dishes++;
    for (const field of fields) {
      const value = amount(row[field]);
      if (value !== null) values.get(field).push(value);
    }
  }
  return {
    dishes,
    nutrients: Array.from(values, ([name, observations]) => {
      observations.sort((a, b) => a - b);
      return {
        name, count: observations.length,
        lowerQuartile: quantile(observations, 0.25),
        median: quantile(observations, 0.5),
        upperQuartile: quantile(observations, 0.75),
      };
    }),
  };
}

function increment(map, key) {
  map.set(key, (map.get(key) || 0) + 1);
}

async function airQuality() {
  const countries = new Map();
  const categories = new Map();
  const observations = new Set();
  let unavailable = 0;
  let repeated = 0;
  for await (const row of records('AQI and Lat Long of Countries.csv', ['Country', 'City', 'AQI Value', 'AQI Category'])) {
    const country = row?.Country.trim();
    const city = row?.City.trim();
    const category = row?.['AQI Category'].trim();
    const aqi = amount(row?.['AQI Value']);
    if (!country || !city || !category || aqi === null) {
      unavailable++;
      continue;
    }
    const key = JSON.stringify([country, city, aqi, category]);
    if (observations.has(key)) {
      repeated++;
      continue;
    }
    observations.add(key);
    if (!countries.has(country)) countries.set(country, new Map());
    increment(countries.get(country), category);
    increment(categories, category);
  }
  return {
    observations: observations.size, unavailable, repeated,
    categories: Object.fromEntries(categories),
    countries: Array.from(countries, ([name, values]) => ({ name, counts: Object.fromEntries(values) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export async function loadIntelligence() {
  const [[fitbitResult, nutritionResult, airResult], models] = await Promise.all([
    Promise.allSettled([fitbit(), nutrition(), airQuality()]),
    readFile(modelArtifact, 'utf8')
      .then(JSON.parse)
      .catch(error => {
        if (error.code === 'ENOENT') return null;
        throw error;
      }),
  ]);
  return {
    models,
    observations: {
      fitbit: fitbitResult.value ?? null,
      nutrition: nutritionResult.value ?? null,
      airQuality: airResult.value ?? null,
    },
  };
}
