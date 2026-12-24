// The League client's own API (LCU): JSON requests over the client's origin, and live
// updates over Pengu's socket.

async function readJson(res) {
  if (res.status === 204) return null;
  try { return await res.json(); } catch (_) { return null; } // empty body
}

export function createLcu({ fetch = (url, init) => globalThis.fetch(url, init) } = {}) {
  async function request(method, url, body) {
    const init = { method };
    if (method !== 'GET' && method !== 'DELETE') init.headers = { 'Content-Type': 'application/json' };
    if (body !== undefined && body !== null) init.body = JSON.stringify(body);
    const res = await fetch(url, init);
    const answer = await readJson(res);
    if (!res.ok) {
      const error = new Error((answer && answer.message) || `${method} ${url} answered ${res.status}`);
      error.status = res.status;
      throw error;
    }
    return answer;
  }

  let socket = null;
  const watchers = new Set();

  function attach(w) {
    // Its own function per watcher: Pengu drops listeners by function, so a shared one
    // would take every watcher that uses it down together. And it hands events over a moment
    // later, so one can still arrive after the end.
    if (socket && !w.link) w.link = socket.observe(w.uri, (event) => { if (w.link) w.listener(event); });
  }
  function detach(w) {
    if (w.link) w.link.disconnect();
    w.link = null;
  }

  /** Calls listener({ data, eventType, uri }) on every change of `uri`, and of what is below it; returns unsubscribe. */
  function observe(uri, listener) {
    const w = { uri, listener, link: null };
    watchers.add(w);
    attach(w);
    return () => { watchers.delete(w); detach(w); };
  }

  /**
   * Calls listener(data) with what is at `uri` now, and again on every change; null: nothing there.
   * An answer that is overtaken by a change is older than that and does not count. Returns unsubscribe.
   */
  function follow(uri, listener) {
    let asking = true;
    const stop = observe(uri, (event) => {
      if (event.uri !== uri) return; // something below it
      asking = false;
      listener(event.eventType === 'Delete' ? null : event.data);
    });
    request('GET', uri).catch(() => null).then((data) => { if (asking) listener(data); });
    return () => { asking = false; stop(); };
  }

  return {
    get: (url) => request('GET', url),
    post: (url, body) => request('POST', url, body),
    put: (url, body) => request('PUT', url, body),
    patch: (url, body) => request('PATCH', url, body),
    delete: (url) => request('DELETE', url),
    observe,
    follow,

    bind(nextSocket) {
      watchers.forEach(detach);
      socket = nextSocket;
      watchers.forEach(attach);
    },
    unbind() {
      watchers.forEach(detach);
      socket = null;
    },
  };
}

export const lcu = createLcu();
