import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLcu } from '../../plugin/core/lcu.js';

// A fetch that answers with `answers` in turn and records what was asked.
function fakeFetch(...answers) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, ...init });
    const a = answers.length > 1 ? answers.shift() : answers[0];
    const status = a.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => { if (!('json' in a)) throw new SyntaxError('Unexpected end of JSON input'); return a.json; },
    };
  };
  return { fetch, calls };
}

// Pengu's socket: observe(uri, listener) → { disconnect }. Like the real one, it finds a
// listener to drop by the function itself.
function fakeSocket() {
  const live = [];
  return {
    live,
    observe(uri, listener) {
      live.push([uri, listener]);
      return { disconnect() { const i = live.findIndex(([u, l]) => u === uri && l === listener); if (i >= 0) live.splice(i, 1); } };
    },
    emit(uri, event) { for (const [u, l] of [...live]) if (u === uri) l({ uri, ...event }); },
  };
}

test('get returns the parsed answer; an empty answer is null', async () => {
  const { fetch, calls } = fakeFetch({ json: { a: 1 } }, { status: 204 }, { status: 200 }, { json: 'None' });
  const lcu = createLcu({ fetch });
  assert.deepEqual(await lcu.get('/lol-x/v1/a'), { a: 1 });
  assert.equal(await lcu.get('/lol-x/v1/b'), null, '204');
  assert.equal(await lcu.get('/lol-x/v1/c'), null, '200 with no body');
  assert.equal(await lcu.get('/lol-gameflow/v1/gameflow-phase'), 'None', 'plain text values too');
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].url, '/lol-x/v1/a');
  assert.equal(calls[0].body, undefined);
});

test('post, put and patch send JSON with their method; a call without a body sends none', async () => {
  const { fetch, calls } = fakeFetch({ status: 204 });
  const lcu = createLcu({ fetch });
  await lcu.post('/p', { a: 1 });
  await lcu.put('/u', [1, 2]);
  await lcu.patch('/h', { championId: 0 });
  await lcu.post('/accept');
  await lcu.delete('/d');
  assert.deepEqual(calls.map((c) => [c.method, c.url, c.body]), [
    ['POST', '/p', '{"a":1}'], ['PUT', '/u', '[1,2]'], ['PATCH', '/h', '{"championId":0}'],
    ['POST', '/accept', undefined], ['DELETE', '/d', undefined],
  ]);
  assert.equal(calls[0].headers['Content-Type'], 'application/json');
});

test('false and 0 are bodies too (the client takes bare JSON values); null means no body', async () => {
  const { fetch, calls } = fakeFetch({ status: 204 });
  const lcu = createLcu({ fetch });
  await lcu.put('/x', false);
  await lcu.put('/x', 0);
  await lcu.post('/x', null);
  assert.deepEqual(calls.map((c) => c.body), ['false', '0', undefined]);
});

test('every write says it is JSON, also one without a body; reads and deletes send no such header', async () => {
  const { fetch, calls } = fakeFetch({ status: 204 });
  const lcu = createLcu({ fetch });
  await lcu.post('/accept');
  await lcu.put('/x', null);
  await lcu.patch('/x', {});
  await lcu.get('/x');
  await lcu.delete('/x');
  assert.deepEqual(calls.map((c) => c.headers?.['Content-Type']), ['application/json', 'application/json', 'application/json', undefined, undefined]);
});

test("a refused request throws with the status and the client's own message", async () => {
  const lcu = createLcu(fakeFetch({ status: 404, json: { errorCode: 'RPC_ERROR', message: 'No champ select session in progress.' } }));
  await assert.rejects(lcu.get('/lol-champ-select/v1/session'), (e) => {
    assert.ok(e instanceof Error);
    assert.equal(e.status, 404);
    assert.match(e.message, /No champ select session/);
    return true;
  });
});

test('a refusal without a message names the request, so a log line says what failed', async () => {
  const lcu = createLcu(fakeFetch({ status: 500 }));
  await assert.rejects(lcu.post('/lol-x/v1/a', {}), (e) => e.status === 500 && e.message === 'POST /lol-x/v1/a answered 500');
});

test('observe before bind waits, then attaches; unsubscribing disconnects', () => {
  const lcu = createLcu(fakeFetch({}));
  const seen = [];
  const off = lcu.observe('/a', (e) => seen.push(e.data));
  const socket = fakeSocket();
  lcu.bind(socket);
  socket.emit('/a', { data: 1, eventType: 'Update' });
  assert.deepEqual(seen, [1]);
  off();
  socket.emit('/a', { data: 2 });
  assert.deepEqual(seen, [1]);
  assert.equal(socket.live.length, 0);
  off(); // twice is harmless
});

test('observe after bind attaches at once and passes the whole event', () => {
  const lcu = createLcu(fakeFetch({}));
  const socket = fakeSocket();
  lcu.bind(socket);
  let got = null;
  lcu.observe('/a', (e) => { got = e; });
  socket.emit('/a', { data: null, eventType: 'Delete' });
  assert.deepEqual(got, { uri: '/a', data: null, eventType: 'Delete' });
});

test('an event already on its way is not delivered any more after unsubscribing or unbinding', () => {
  const lcu = createLcu(fakeFetch({}));
  const seen = [];
  const late = []; // Pengu hands an event over a moment after it came in
  lcu.bind({ observe: (uri, listener) => { late.push(() => listener({ uri, data: 1 })); return { disconnect() {} }; } });
  const off = lcu.observe('/a', () => seen.push('a'));
  lcu.observe('/b', () => seen.push('b'));
  off();
  late.forEach((deliver) => deliver());
  assert.deepEqual(seen, ['b']);
  lcu.unbind();
  late.forEach((deliver) => deliver());
  assert.deepEqual(seen, ['b']);
});

/** A client whose answer to the one question comes when the test says so. */
function slowClient() {
  let answer;
  const lcu = createLcu({ fetch: () => new Promise((done) => { answer = (json, status = 200) => done({ ok: status < 300, status, json: async () => json }); }) });
  const socket = fakeSocket();
  lcu.bind(socket);
  const seen = [];
  const off = lcu.follow('/a', (data) => seen.push(data));
  return { seen, socket, off, answer: async (...what) => { answer(...what); await new Promise(setImmediate); } };
}

test('follow: what is there now, then every change; null when it is gone or was never there', async () => {
  const { seen, socket, answer } = slowClient();
  await answer({ n: 1 });
  socket.emit('/a', { data: { n: 2 }, eventType: 'Update' });
  socket.emit('/a', { data: { n: 2 }, eventType: 'Delete' });
  assert.deepEqual(seen, [{ n: 1 }, { n: 2 }, null]);
  const other = slowClient();
  await other.answer({ message: 'not found' }, 404);
  assert.deepEqual(other.seen, [null]);
});

test('follow: an answer that is overtaken by a change is old and does not count', async () => {
  const { seen, socket, answer } = slowClient();
  socket.emit('/a', { data: 'new', eventType: 'Update' });
  await answer('old');
  assert.deepEqual(seen, ['new']);
});

test('follow: changes below the address are not about it; after unsubscribing nothing comes any more, not even the answer', async () => {
  const { seen, socket, off, answer } = slowClient();
  for (const [, listener] of socket.live) listener({ uri: '/a/b', data: 'below', eventType: 'Update' });
  assert.deepEqual(seen, []);
  off();
  await answer('late');
  assert.deepEqual([seen, socket.live.length], [[], 0]);
});

test('two watchers with the same function are separate: dropping one keeps the other', () => {
  const lcu = createLcu(fakeFetch({}));
  const socket = fakeSocket();
  lcu.bind(socket);
  let n = 0;
  const cb = () => { n += 1; };
  const off = lcu.observe('/a', cb);
  lcu.observe('/a', cb);
  off();
  socket.emit('/a', { data: 1 });
  assert.equal(n, 1);
});

test('unbind disconnects every listener; binding again brings them back once', () => {
  const lcu = createLcu(fakeFetch({}));
  const first = fakeSocket();
  lcu.observe('/a', () => {});
  lcu.observe('/b', () => {});
  lcu.bind(first);
  assert.equal(first.live.length, 2);
  lcu.unbind();
  assert.equal(first.live.length, 0);
  const second = fakeSocket();
  lcu.bind(second);
  lcu.bind(second);
  assert.equal(second.live.length, 2, 'not doubled');
});
