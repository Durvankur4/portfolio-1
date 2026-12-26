import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { collect, parseEvent, record, saveHit, summarize, today } from '../netlify/lib/metrics.mjs';
import { showStats } from '../netlify/functions/stats.mjs';
import { dashboard } from '../netlify/lib/stats-page.mjs';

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
assert.doesNotMatch(publicForm, /Unique visitors|LinkedIn|Link clicks/);
assert.match(publicForm, /rel="icon" href="\/assets\/favicon.png"/);
assert.match(form.headers.get('Content-Security-Policy'), /img-src 'self'/);
assert.equal((await showStats(submit('wrong'), password, read)).status, 401);
assert.equal((await showStats(submit(password, 'https://example.com'), password, read)).status, 403);
const report = await showStats(submit(password), password, async () => days);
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
for (const file of ['dist/index.html', 'dist/script.js']) {
  assert.doesNotMatch(await readFile(file, 'utf8'), /PORTFOLIO_STATS_PASSWORD|Portfolio stats|href="\/stats/);
}
console.log('Passed access control, private responses, event validation, concurrent writes, visitor estimates, sources and all reporting periods.');
