// GitHub Contents API sync. The token is only ever sent in the Authorization header.
import { mergeEvents, sanitizeEvents } from '../core/events.js';

export { sanitizeEvents } from '../core/events.js';

const MAX_ATTEMPTS = 3;

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64(b64) {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

const validName = (s) => typeof s === 'string' && s.length > 0 && !/[\s/]/.test(s);

function statusFor(httpStatus) {
  return httpStatus === 401 || httpStatus === 403 ? 'auth' : 'error';
}

export function createGithubStore({ owner, repo, path = 'data.json', token, fetchImpl = fetch }) {
  const valid = validName(owner) && validName(repo) && typeof path === 'string' && path.length > 0 && !!token;
  const url = valid
    ? `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path.split('/').map(encodeURIComponent).join('/')}`
    : null;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  // Returns the response, or null when the network failed.
  async function call(method, body, accept) {
    try {
      const opts = { method, headers: { ...headers, ...(body && { 'Content-Type': 'application/json' }), ...(accept && { Accept: accept }) } };
      if (method === 'GET') opts.cache = 'no-store'; // a cached copy has a stale sha and would fail the PUT
      if (body) opts.body = JSON.stringify(body);
      return await fetchImpl(url, opts);
    } catch {
      return null;
    }
  }

  // The parsed file -> { status: 'ok', data, sha } | { status: 'missing'|'offline'|'auth'|'error' }
  async function fetchFile() {
    const res = await call('GET');
    if (!res) return { status: 'offline' };
    if (res.status === 404) return { status: 'missing' };
    if (!res.ok) return { status: statusFor(res.status) };
    try {
      const file = await res.json();
      if (file.encoding !== 'none') return { status: 'ok', data: JSON.parse(fromBase64(file.content)), sha: file.sha };
      // Over 1 MB GitHub leaves the content out; the raw form has it. Should the file change between
      // the two requests, the older sha makes a later PUT fail with 409 and push() starts over.
      const raw = await call('GET', undefined, 'application/vnd.github.raw+json');
      if (!raw) return { status: 'offline' };
      if (!raw.ok) return { status: statusFor(raw.status) };
      return { status: 'ok', data: JSON.parse(await raw.text()), sha: file.sha };
    } catch {
      return { status: 'error' };
    }
  }

  // -> { status: 'ok', events, sha } | { status: 'offline'|'auth'|'error' }
  async function fetchRemote() {
    const file = await fetchFile();
    if (file.status === 'missing') return { status: 'ok', events: [], sha: undefined };
    if (file.status !== 'ok') return file;
    if (!file.data || !Array.isArray(file.data.events)) return { status: 'error' };
    return { status: 'ok', events: sanitizeEvents(file.data.events), sha: file.sha };
  }

  // Throws Error('github: auth' | 'github: offline' | 'github: error') on failure.
  async function pull() {
    if (!valid) throw new Error('github: error');
    const remote = await fetchRemote();
    if (remote.status !== 'ok') throw new Error(`github: ${remote.status}`);
    return remote.events;
  }

  async function push(localEvents) {
    const local = sanitizeEvents(localEvents);
    const fail = (status) => ({ ok: false, status, events: localEvents });
    if (!valid) return fail('error');
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const remote = await fetchRemote();
      if (remote.status !== 'ok') return fail(remote.status);
      const merged = mergeEvents(local, remote.events);
      // The remote file already holds every event: nothing to write, no empty commit.
      if (remote.sha && merged.length === new Set(remote.events.map((e) => e.id)).size) {
        return { ok: true, status: 'synced', events: merged };
      }
      const body = { message: 'sync', content: toBase64(JSON.stringify({ version: 1, events: merged })) };
      if (remote.sha) body.sha = remote.sha;
      const res = await call('PUT', body);
      if (!res) return fail('offline');
      if (res.ok) return { ok: true, status: 'synced', events: merged };
      if (res.status !== 409 && res.status !== 422) return fail(statusFor(res.status));
    }
    return fail('error');
  }

  // The parsed file, or null when it is missing or cannot be read. For files the app only reads.
  async function readJson() {
    const file = valid ? await fetchFile() : null;
    return file && file.status === 'ok' ? file.data : null;
  }

  return { pull, push, readJson };
}
