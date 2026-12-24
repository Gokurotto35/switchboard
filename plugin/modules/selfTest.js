/**
 * Hub self-test: checks that the League client still has every route the modules use.
 * An unknown route answers 404 RESOURCE_NOT_FOUND "Invalid URI format"; anything else
 * (200, 405 wrong method, an RPC error about the current state) means it exists.
 * Probes use GET only, which never changes anything.
 */
export function routeVerdict(status, body) {
  if (!status) return 'unknown';
  if (status === 404 && body && body.errorCode === 'RESOURCE_NOT_FOUND' && /Invalid URI format/i.test(body.message || '')) return 'missing';
  return 'ok';
}

export const probePath = (route) => route.replace(/\{[^}]*\}/g, '0');

export async function runSelfTest(routesByFile, get) {
  const cache = new Map();
  const check = (route) => {
    if (!cache.has(route)) {
      const probe = (p) => get(probePath(p)).then((r) => routeVerdict(r.status, r.body)).catch(() => 'unknown');
      // Modules often add the last part at run time ('/ranked-stats/' + id), so a route only
      // counts as gone when it is missing both as written and with one more part.
      cache.set(route, probe(route).then((v) => (v === 'missing' ? probe(`${route}/{x}`) : v)));
    }
    return cache.get(route);
  };
  const out = [];
  for (const [file, routes] of Object.entries(routesByFile)) {
    const res = { file, ok: 0, missing: [], unknown: [] };
    for (const r of routes) {
      const v = await check(r);
      if (v === 'ok') res.ok++; else res[v].push(r);
    }
    out.push(res);
  }
  return out;
}
