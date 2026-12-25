import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { collect, parseEvent, record, saveHit, summarize, today } from '../netlify/lib/metrics.mjs';
import { showStats } from '../netlify/functions/stats.mjs';

const catalog = { verity: 'Verity' };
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
for (const event of ['resume', 'email', 'copy', 'demo']) record(days, { event }, now);
assert(!days[now - 31]);
const week = summarize(days, now, 7, catalog);
assert.equal(week.home, 3);
assert.equal(week.views, 2);
assert.equal(week.projects.verity, 2);
assert.equal(week.visitors, 3);
assert.deepEqual(week.sources, { LinkedIn: 1, Direct: 1, Email: 1 });
assert.deepEqual(summarize(days, now, 30, catalog).sources, { Google: 1, LinkedIn: 1, Email: 1 });
assert.equal(summarize(days, now, 1, catalog).visitors, 2);
assert.equal(week.email + week.resume + week.copy + week.demo, 4);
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
assert.doesNotMatch(await form.text(), /Unique visitors|LinkedIn/);
assert.equal((await showStats(submit('wrong'), password, read)).status, 401);
assert.equal((await showStats(submit(password, 'https://example.com'), password, read)).status, 403);
const report = await showStats(submit(password), password, async () => days);
assert.equal(report.status, 200);
assert.equal(report.headers.get('Cache-Control'), 'private, no-store');
const body = await report.text();
assert(body.includes('Unique visitors') && body.includes('LinkedIn') && !body.includes(password));
for (const file of ['dist/index.html', 'dist/script.js']) {
  assert.doesNotMatch(await readFile(file, 'utf8'), /PORTFOLIO_STATS_PASSWORD|Portfolio stats|href="\/stats/);
}
console.log('Passed access control, private responses, event validation, concurrent writes, visitor estimates, sources and all reporting periods.');
