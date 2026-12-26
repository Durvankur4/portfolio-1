// A lifetime total, independent of the rolling analytics and any browser identity.
export const PROFILE_VISITS_START = 407;
const key = 'profile-visits/lifetime-v1';

function validCount(value) {
  if (!Number.isSafeInteger(value) || value < PROFILE_VISITS_START) {
    throw new Error('Invalid profile visit count');
  }
  return value;
}

export async function readProfileVisits(store) {
  const current = await store.get(key, { type: 'json' });
  return current === null || current === undefined ? PROFILE_VISITS_START : validCount(current);
}

export async function incrementProfileVisits(store) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const current = await store.getWithMetadata(key, { type: 'json' });
    const count = validCount((current ? validCount(current.data) : PROFILE_VISITS_START) + 1);
    const condition = current ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
    const result = await store.set(key, JSON.stringify(count), condition);
    if (result.modified) return count;
    await new Promise(resolve => setTimeout(resolve, 10 * 2 ** attempt + Math.random() * 20));
  }
  throw new Error('Profile visit counter busy');
}

export async function profileVisitResponse(request, origins, read, increment) {
  const headers = { 'Cache-Control': 'no-store', 'Netlify-CDN-Cache-Control': 'no-store' };
  if (!['GET', 'POST'].includes(request.method)) {
    return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, POST' } });
  }
  if (request.method === 'POST' && (!origins.includes(request.headers.get('origin')) ||
      Number(request.headers.get('content-length')) > 0)) {
    return new Response(null, { status: 403, headers });
  }
  try {
    const count = validCount(await (request.method === 'POST' ? increment() : read()));
    return Response.json({ count }, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
