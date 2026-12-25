import profile from '../../content/profile.json' with { type: 'json' };
import { fetchCalendar, githubUser } from '../../scripts/github-calendar.mjs';

let cache;
export default async request => {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const login = githubUser(profile);
  if (!login) return new Response(null, { status: 204 });
  try {
    if (!cache || Date.now() > cache.expires) {
      cache = { expires: Date.now() + 300000, calendar: fetchCalendar(login) };
    }
    return Response.json(await cache.calendar, {
      headers: {
        'Cache-Control': 'public, max-age=60',
        'Netlify-CDN-Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600'
      }
    });
  } catch {
    cache = undefined;
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  }
};
