import { getStore } from '@netlify/blobs';
import catalog from '../generated/projects.json' with { type: 'json' };
import { collect, saveHit } from '../lib/metrics.mjs';

export default async request => {
  const origin = request.headers.get('origin');
  if (!['https://durvv.com', 'https://www.durvv.com'].includes(origin)) return new Response(null, { status: 403 });
  return collect(request, catalog, origin, (hit, date) =>
    saveHit(getStore({ name: 'portfolio-metrics', consistency: 'strong' }), hit, date));
};
