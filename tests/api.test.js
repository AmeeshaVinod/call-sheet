import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { GET, POST } from '../api/parse.js';

const post = (body, headers = {}) =>
  new Request('http://localhost/api/parse', {
    method: 'POST', headers: { host: 'localhost', ...headers }, body: JSON.stringify(body),
  });
// A stand-in for Claude, so these tests need no key and cost nothing.
const fakeClient = (reply, calls = []) => ({
  calls,
  beta: { messages: { parse: async (params) => { calls.push(params); if (reply instanceof Error) throw reply; return reply; } } },
});

beforeEach(() => {
  delete process.env.ANTHROPIC_API_KEY;
});

test('says whether the AI helper is set up', async () => {
  assert.deepEqual(await GET().json(), { ai: false });
  process.env.ANTHROPIC_API_KEY = 'test-value';
  assert.deepEqual(await GET().json(), { ai: true });
});

test('without a key it answers 503, so the browser uses its own reader', async () => {
  assert.equal((await POST(post({ text: 'Scene 1' }))).status, 503);
});

test('rejects empty text, huge text and other websites', async () => {
  const client = fakeClient({});
  assert.equal((await POST(post({ text: '  ' }), { client })).status, 400);
  assert.equal((await POST(post({ text: 'a'.repeat(12_001) }), { client })).status, 413);
  assert.equal((await POST(post({ text: 'x' }, { origin: 'https://elsewhere.example' }), { client })).status, 403);
  assert.equal(client.calls.length, 0);
});

test('cleans up what the model returns', async () => {
  const client = fakeClient({
    stop_reason: 'end_turn',
    parsed_output: {
      date: 'tomorrow', location: 'Stage 2', callTime: '07:00',
      scenes: [{ number: '12', description: 'INT. KITCHEN', time: 'about 9' }], cast: [], unread: ['bring umbrellas'],
    },
  });
  const response = await POST(post({ text: 'Scene 12' }, { origin: 'http://localhost' }), { client });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    date: '', location: 'Stage 2', callTime: '07:00',
    scenes: [{ number: '12', description: 'INT. KITCHEN', time: '' }], cast: [], unread: ['bring umbrellas'],
  });
});

test('a refusal, a cut-off reply or an error becomes a 502', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const reply of [{ stop_reason: 'refusal', parsed_output: null }, { stop_reason: 'max_tokens', parsed_output: {} }, new Error('down')]) {
    assert.equal((await POST(post({ text: 'Scene 1' }), { client: fakeClient(reply) })).status, 502);
  }
});
