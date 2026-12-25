// Read public counts only. GitHub sends rows by weekday, so sort the ISO dates.
export function githubUser(profile) {
  if (!profile.showActivity || !profile.socials.GitHub) return '';
  const match = /^https:\/\/github\.com\/([a-z\d-]{1,39})\/?$/i.exec(profile.socials.GitHub);
  if (!match) throw new Error('Use a GitHub profile URL in content/profile.json.');
  return match[1];
}

export function parseCalendar(source, login) {
  const totals = new Map();
  for (const [, id, value] of source.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>\s*(No|[\d,]+) contributions? on /gi)) {
    totals.set(id, value === 'No' ? 0 : Number(value.replaceAll(',', '')));
  }
  const days = [];
  for (const [tag] of source.matchAll(/<td\b[^>]*\bdata-date="[^"]+"[^>]*>/gi)) {
    const attr = name => tag.match(new RegExp(' ' + name + '="([^"]+)"'))?.[1];
    const date = attr("data-date");
    const level = Number(attr('data-level'));
    const count = totals.get(attr('id'));
    if (!Number.isInteger(count) || !Number.isInteger(level) || level < 0 || level > 4 || Boolean(level) !== Boolean(count)) {
      throw new Error('Incomplete contribution data for ' + date);
    }
    days.push({ date, level, count });
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  const start = days[0]?.date;
  const first = Date.parse(start);
  if (days.length < 365 || days.length > 371 || new Date(first).getUTCDay() !== 0 ||
      days.some((day, i) => Date.parse(day.date) !== first + i * 86400000)) {
    throw new Error('Expected one continuous year of GitHub activity.');
  }
  const reported = source.match(/([\d,]+)\s+contributions? in the last year/i)?.[1];
  if (reported && Number(reported.replaceAll(',', '')) !== days.reduce((sum, day) => sum + day.count, 0)) {
    throw new Error('Calendar total differs from GitHub.');
  }
  return { login, start, counts: days.map(day => day.count), levels: days.map(day => day.level).join('') };
}

export async function fetchCalendar(login) {
  if (!/^[a-z\d-]{1,39}$/i.test(login)) throw new Error('Missing GitHub username.');
  const response = await fetch('https://github.com/users/' + login + '/contributions', {
    headers: { 'Accept-Language': 'en', 'User-Agent': 'durvv-portfolio-calendar' },
    signal: AbortSignal.timeout(6500)
  });
  if (!response.ok) throw new Error('GitHub returned ' + response.status);
  return parseCalendar(await response.text(), login);
}
