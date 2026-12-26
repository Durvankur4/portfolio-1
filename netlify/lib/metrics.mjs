// A day boundary at midnight in Pune. Dates are integer days for simple range arithmetic.
export const today = (now = Date.now()) => Math.floor((now + 330 * 60000) / 86400000);
export const sources = ['LinkedIn', 'GitHub', 'Google', 'Bing', 'DuckDuckGo', 'YouTube', 'Substack',
  'X', 'Email', 'Reddit', 'ChatGPT', 'Perplexity', 'Other', 'Direct'];
const actions = ['resume', 'email', 'copy'];
const key = 'analytics/rolling-v1';

export function parseEvent(body, catalog) {
  if (!body || typeof body !== 'object') return null;
  const { event, project, gap, source } = body;
  if (actions.includes(event)) return { event };
  // Older tabs sent a single unnamed demo event, exclusively for Verity.
  if (event === 'demo' && project === undefined && Object.hasOwn(catalog, 'verity')) {
    return { event: 'project-link', project: 'verity' };
  }
  const known = typeof project === 'string' && Object.hasOwn(catalog, project);
  if (event === 'project-link') return known ? { event, project } : null;
  if (event !== 'view' || (project !== null && (!known || project.startsWith('link:')))) return null;
  if (!Number.isInteger(gap) || gap < 0 || gap > 30 || !sources.includes(source)) return null;
  return { event, project, gap, source };
}

function addCount(counts, id, count = 1) {
  counts[id] = (Object.hasOwn(counts, id) ? counts[id] : 0) + count;
}

export function record(days, hit, date) {
  for (const day of Object.keys(days)) {
    if (+day <= date - 30) delete days[day];
  }
  const row = days[date] ??= { home: 0, projects: {}, arrivals: {}, resume: 0, email: 0, copy: 0 };
  if (hit.event === 'project-link') {
    addCount(row.clicks ??= {}, hit.project);
    return;
  }
  if (hit.event !== 'view') {
    row[hit.event]++;
    return;
  }
  if (hit.project) addCount(row.projects, hit.project);
  else row.home++;
  if (hit.gap > 0) {
    const counts = row.arrivals[hit.gap] ??= {};
    counts[hit.source] = (counts[hit.source] || 0) + 1;
  }
}

export function summarize(days, date, length, catalog) {
  const empty = Object.fromEntries(Object.keys(catalog).map(slug => [slug, 0]));
  const totals = { visitors: 0, home: 0, views: 0, resume: 0, email: 0, copy: 0,
    projects: { ...empty }, clicks: { ...empty }, sources: {}, series: [] };
  for (let i = 0; i < length; i++) {
    const day = date - length + 1 + i;
    const row = days[day];
    let views = row?.home || 0;
    if (row) {
      for (const name of ['home', ...actions]) totals[name] += row[name] || 0;
      // Read existing daily aggregates in place. Never rewrite or double count them.
      if (row.demo) addCount(totals.clicks, 'verity', row.demo);
      for (const [slug, count] of Object.entries(row.clicks || {})) addCount(totals.clicks, slug, count);
      for (const [slug, count] of Object.entries(row.projects)) {
        addCount(totals.projects, slug, count);
        totals.views += count;
        views += count;
      }
      // Count a browser only when its previous visit predates this range.
      // This also attributes it to the first source in the selected period.
      for (const [gap, counts] of Object.entries(row.arrivals)) {
        if (+gap <= i) continue;
        for (const [source, count] of Object.entries(counts)) {
          totals.visitors += count;
          totals.sources[source] = (totals.sources[source] || 0) + count;
        }
      }
    }
    totals.series.push({ day, views });
  }
  return totals;
}

export async function saveHit(store, hit, date) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const current = await store.getWithMetadata(key, { type: 'json' });
    const days = current?.data || {};
    record(days, hit, date);
    const condition = current ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
    const result = await store.set(key, JSON.stringify(days), condition);
    if (result.modified) return;
    await new Promise(resolve => setTimeout(resolve, 10 * 2 ** attempt + Math.random() * 20));
  }
  throw new Error('Analytics store busy');
}

export const readDays = async store => (await store.get(key, { type: 'json' })) || {};

export async function collect(request, catalog, origin, save) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (request.headers.get('origin') !== origin || !request.headers.get('content-type')?.startsWith('application/json')) {
    return new Response(null, { status: 403 });
  }
  if (Number(request.headers.get('content-length')) > 512) return new Response(null, { status: 413 });
  const hit = parseEvent(await request.json().catch(() => null), catalog);
  if (!hit) return new Response(null, { status: 400 });
  try {
    await save(hit, today());
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
