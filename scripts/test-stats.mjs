import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { readFile } from 'node:fs/promises';
import { collect, parseEvent, record, saveHit, summarize, today } from '../netlify/lib/metrics.mjs';
import { showStats } from '../netlify/functions/stats.mjs';
import { dashboard } from '../netlify/lib/stats-page.mjs';
import { PROFILE_VISITS_START, readProfileVisits, incrementProfileVisits, profileVisitResponse } from '../netlify/lib/profile-visits.mjs';

const catalog = { verity: 'Verity', monitoring: 'LLM monitoring', retrieval: 'LLM retrieval', verapatch: 'VeraPatch' };
const click = project => ({ event: 'project-link', project });
const days = {};
const now = today();
const view = (project, gap, source) => ({ event: 'view', project, gap, source });
assert.equal(today(Date.parse('2026-01-01T18:30:00Z')) - today(Date.parse('2026-01-01T18:29:59Z')), 1);
record(days, view(null, 30, 'Other'), now - 31);
record(days, view(null, 30, 'Google'), now - 10);
record(days, view(null, 30, 'LinkedIn'), now - 4);
record(days, view('verity', 0, 'Direct'), now - 4);
record(days, view(null, 6, 'Direct'), now - 4);
record(days, view('verity', 4, 'GitHub'), now);
record(days, view(null, 30, 'Email'), now);
for (const event of ['resume', 'email', 'copy']) record(days, { event }, now);
// This row predates per-project click tracking. Add new clicks on the same day.
days[now].demo = 2;
for (const id of Object.keys(catalog)) record(days, parseEvent(click(id), catalog), now);
record(days, click('monitoring'), now - 4);
record(days, click('retrieval'), now - 10);
assert(!days[now - 31]);
const week = summarize(days, now, 7, catalog);
assert.equal(week.home, 3);
assert.equal(week.views, 2);
assert.equal(week.projects.verity, 2);
assert.equal(week.visitors, 3);
assert.deepEqual(week.sources, { LinkedIn: 1, Direct: 1, Email: 1 });
assert.deepEqual(summarize(days, now, 30, catalog).sources, { Google: 1, LinkedIn: 1, Email: 1 });
assert.equal(summarize(days, now, 1, catalog).visitors, 2);
assert.equal(week.email + week.resume + week.copy, 3);
assert.deepEqual(week.clicks, { verity: 3, monitoring: 2, retrieval: 1, verapatch: 1 });
assert.deepEqual(summarize(days, now, 1, catalog).clicks, { verity: 3, monitoring: 1, retrieval: 1, verapatch: 1 });
assert.equal(summarize(days, now, 30, catalog).clicks.retrieval, 2);
assert.equal(summarize(days, now, 30, {}).clicks.verity, 3);
assert.equal(days[now].demo, 2);
assert.deepEqual(parseEvent({event:'demo'}, catalog), click('verity'));
assert.deepEqual(parseEvent(click('link:paper'), { 'link:paper': 'Paper' }), click('link:paper'));
assert.equal(parseEvent(view('link:paper', 30, 'Direct'), { 'link:paper': 'Paper' }), null);
for (const invalid of [null, undefined, 'fake', ['verity'], 'constructor', '__proto__']) {
  assert.equal(parseEvent(click(invalid), catalog), null);
}
assert.equal(parseEvent(view('fake', 1, 'Direct'), catalog), null);
assert.equal(parseEvent(view(null, 31, 'Direct'), catalog), null);
assert.equal(parseEvent(view(null, 30, 'https://example.com/path'), catalog), null);
const origin = 'https://durvv.com';
const request = (values, site = origin) => new Request(origin + '/.netlify/functions/visit-counter', {
  method: 'POST', headers: { Origin: site, 'Content-Type': 'application/json' }, body: JSON.stringify(values)
});
let saved;
const save = hit => { saved = hit; };
assert.equal((await collect(request({event:'email'}, 'https://example.com'), catalog, origin, save)).status, 403);
assert.equal((await collect(request({event:'unknown'}), catalog, origin, save)).status, 400);
assert.equal(saved, undefined);
assert.equal((await collect(request(click('missing')), catalog, origin, save)).status, 400);
assert.equal((await collect(request({...click('retrieval'), url:'private'}), catalog, origin, save)).status, 204);
assert.deepEqual(saved, click('retrieval'));
assert.equal((await collect(request({event:'resume', url:'private'}), catalog, origin, save)).status, 204);
assert.deepEqual(saved, {event:'resume'});

let attempts = 0;
const store = {
  async getWithMetadata() { return attempts ? {data:structuredClone(days), etag:'v2'} : null; },
  async set(key, body, options) {
    if (!attempts++) {
      assert.deepEqual(options, {onlyIfNew:true});
      return {modified:false};
    }
    assert.deepEqual(options, {onlyIfMatch:'v2'});
    assert.equal(JSON.parse(body)[now].resume, 2);
    return {modified:true};
  }
};
await saveHit(store, saved, now);
assert.equal(attempts, 2);

const password = randomUUID();
const read = async () => { throw Error('Private records were read without authentication'); };
const stats = origin + '/stats';
const submit = (value, site = origin) => new Request(stats, {
  method:'POST', headers:{ Origin:site }, body:new URLSearchParams({password:value})
});
const locked = await showStats(new Request(stats), undefined, read);
assert.equal(locked.status, 404);
const form = await showStats(new Request(stats), password, read);
assert.equal(form.status, 200);
const publicForm = await form.text();
assert.doesNotMatch(publicForm, /Unique visitors|LinkedIn|Link clicks|Profile visits/);
assert.match(publicForm, /rel="icon" href="\/assets\/favicon.png"/);
assert.match(form.headers.get('Content-Security-Policy'), /img-src 'self'/);
assert.equal((await showStats(submit('wrong'), password, read)).status, 401);
assert.equal((await showStats(submit(password, 'https://example.com'), password, read)).status, 403);
const report = await showStats(submit(password), password, async () => days, async () => 412);
assert.equal(report.status, 200);
assert.equal(report.headers.get('Cache-Control'), 'private, no-store');
const body = await report.text();
assert(body.includes('Unique visitors') && body.includes('LinkedIn') && !body.includes(password));
assert.equal(body.match(/>Link clicks<\/th>/g)?.length, 3);
const sample = dashboard(days, catalog);
assert.match(sample, /Verity<\/th>\s*<td>2<\/td><td>3<\/td>/);
assert.match(sample, /LLM monitoring<\/th>\s*<td>0<\/td><td>2<\/td>/);
assert.match(body, /Project link clicks <b>7<\/b>/);
assert.doesNotMatch(body, /Verity demo clicks/);
assert.equal(body.match(/<dt>Profile visits \(all time\)<\/dt><dd>412<\/dd>/g)?.length, 3);

// The public total survives rolling analytics changes, counts repeat loads,
// and exposes only a number. Conditional writes must not lose concurrent visits.
let stored = null;
let revision = 0;
const visitStore = {
  async get() { return stored; },
  async getWithMetadata() { return stored === null ? null : { data: stored, etag: String(revision) }; },
  async set(key, body, options) {
    assert.equal(key, 'profile-visits/lifetime-v1');
    if (options.onlyIfNew ? stored !== null : options.onlyIfMatch !== String(revision)) return { modified: false };
    stored = JSON.parse(body);
    revision++;
    return { modified: true };
  }
};
const profileRequest = (method = 'GET', site = origin) => new Request(origin + '/.netlify/functions/profile-visits', {
  method, headers: method === 'GET' ? {} : { Origin: site }
});
const handleProfile = req => profileVisitResponse(req, [origin],
  () => readProfileVisits(visitStore), () => incrementProfileVisits(visitStore));
let response = await handleProfile(profileRequest());
assert.equal(PROFILE_VISITS_START, 407);
assert.deepEqual(await response.json(), {count: 407});
assert.equal(response.headers.get('Cache-Control'), 'no-store');
assert.equal(stored, null);
assert.equal((await handleProfile(profileRequest('POST', 'https://other.example'))).status, 403);
assert.equal((await handleProfile(profileRequest('DELETE'))).status, 405);
assert.equal(stored, null);
assert.deepEqual(await (await handleProfile(profileRequest('POST'))).json(), {count: 408});
assert.deepEqual(await (await handleProfile(profileRequest('POST'))).json(), {count: 409});
const concurrent = await Promise.all(Array.from({length: 5}, () => handleProfile(profileRequest('POST'))));
assert(concurrent.every(r => r.status === 200));
const counts = await Promise.all(concurrent.map(async r => (await r.json()).count));
assert.deepEqual(counts.sort((a,b) => a-b), [410, 411, 412, 413, 414]);
assert.deepEqual(await (await handleProfile(profileRequest())).json(), {count:414});
assert.equal(typeof stored, 'number');
assert.equal(revision, 7);
stored = 'broken';
assert.equal((await handleProfile(profileRequest())).status, 503);
assert.equal((await handleProfile(profileRequest('POST'))).status, 503);
assert.equal(stored, 'broken');
// Exercise the actual client counter without opening or controlling a browser.
const publicScript = await readFile('dist/script.js', 'utf8');
const clientCode = publicScript.slice(publicScript.indexOf('const profileVisits ='), publicScript.indexOf('function count(event'));
async function clientCounter({ measure, home = true, fail = false, prerendering = false }) {
  const node = { textContent: '407' };
  const requests = [];
  let activate;
  runInNewContext(clientCode, {
    measure, document: {
      querySelector: () => home ? node : null,
      prerendering, addEventListener: (_, callback) => { activate = callback; }
    }, location: { hostname: 'durvv.com' },
    fetch: async (url, options) => {
      requests.push({ url, ...options });
      return { ok: !fail, json: async () => ({count: 408}) };
    }
  });
  if (prerendering) {
    assert.equal(requests.length, 0);
    activate();
  }
  await new Promise(resolve => setImmediate(resolve));
  return { node, requests };
}
const repeatLoad = await clientCounter({measure: true});
assert.equal(repeatLoad.requests.length, 1);
assert.equal(repeatLoad.requests[0].method, 'POST');
assert.equal(repeatLoad.requests[0].credentials, 'omit');
assert.equal(repeatLoad.requests[0].body, undefined);
assert.equal(repeatLoad.node.textContent, '408');
assert.equal((await clientCounter({measure: true})).requests[0].method, 'POST');
assert.equal((await clientCounter({measure: false})).requests[0].method, 'GET');
assert.equal((await clientCounter({measure: true, home: false})).requests.length, 0);
assert.equal((await clientCounter({measure: true, prerendering: true})).requests.length, 1);
assert.equal((await clientCounter({measure: true, fail: true})).node.textContent, 'unavailable');

for (const file of ['dist/index.html', 'dist/script.js']) {
  assert.doesNotMatch(await readFile(file, 'utf8'), /PORTFOLIO_STATS_PASSWORD|Portfolio stats|href="\/stats/);
}
console.log('Passed access control, private responses, event validation, concurrent writes, visitor estimates, sources and all reporting periods.');
