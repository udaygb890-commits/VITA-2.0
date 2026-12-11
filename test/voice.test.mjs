import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeNote } from '../gemini.mjs';

test('conversation stays local without explicit consent and applies a contextual duration reply', async t => {
  const previousKey = process.env.GEMINI_API_KEY;
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  });
  process.env.GEMINI_API_KEY = 'mock-key';
  const network = t.mock.method(globalThis, 'fetch');
  const first = await analyzeNote('I had soup for lunch. I felt dizzy during my walk.');
  assert.equal(first.source, 'offline');
  assert.deepEqual(first.entries.map(entry => entry.kind), ['meal', 'activity', 'symptom']);
  assert.match(first.followUp, /How long did the symptom/);
  const reply = await analyzeNote('About ten minutes.', { context: ['I felt dizzy.'] });
  assert.equal(reply.entries[0].text, 'I felt dizzy. · About ten minutes.');
  assert.equal(reply.followUp, null);
  assert.equal(network.mock.callCount(), 0);
});

test('Gemini accepts grounded structured drafts and falls back on invalid output', async t => {
  const previousKey = process.env.GEMINI_API_KEY;
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  });
  process.env.GEMINI_API_KEY = 'mock-key';
  let text = 'I walked the dog.';
  const network = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      candidates: [{ finishReason: 'STOP', content: {
        parts: [{ text: JSON.stringify({ entries: [{ kind: 'activity', text, occurredOn: null }] }) }]
      } }]
    })
  }));
  const result = await analyzeNote(text, { demoConsent: true });
  assert.equal(result.source, 'gemini');
  assert.equal(result.entries[0].text, text);
  const [url, options] = network.mock.calls[0].arguments;
  assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\//);
  assert.equal(options.headers['x-goog-api-key'], 'mock-key');
  assert.equal(JSON.parse(options.body).generationConfig.responseFormat.text.mimeType, 'APPLICATION_JSON');
  text = 'I walked for five hours.';
  const invalid = await analyzeNote('I walked the dog.', { demoConsent: true });
  assert.equal(invalid.source, 'offline');
  assert.equal(invalid.fallback, 'service-unavailable');
  assert.equal(invalid.entries[0].text, 'I walked the dog.');
});

test('multi-event extraction captures medications and accepts severity follow-up replies', async () => {
  const first = await analyzeNote('I took a 500 mg paracetamol tablet. I had a headache.');
  assert.deepEqual(first.entries.map(entry => entry.kind), ['medication', 'symptom']);
  assert.match(first.followUp, /how severe/i);
  const reply = await analyzeNote('It was moderate.', { context: ['I had a headache.'] });
  assert.equal(reply.entries[0].text, 'I had a headache. · It was moderate.');
});
