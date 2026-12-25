// This renderer runs at build time and when a newer calendar arrives on Netlify.
// Only numbers, validated dates and GitHub usernames can reach the markup.
export function activityMarkup(data, login) {
  if (!login || !data || data.login !== login || !/^[a-z\d-]{1,39}$/i.test(login)) return '';
  const { start, counts, levels } = data;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(Date.parse(start)) ||
      !Array.isArray(counts) || counts.length < 365 || counts.length > 371 ||
      typeof levels !== 'string' || !/^[0-4]+$/.test(levels) || levels.length !== counts.length ||
      counts.some(n => !Number.isSafeInteger(n) || n < 0)) return '';

  const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const day = i => date.format(Date.parse(start) + i * 86400000);
  const total = counts.reduce((sum, count) => sum + count, 0).toLocaleString('en-US');
  const last = day(counts.length - 1);
  const cells = counts.map((n, i) =>
    '<span data-level="' + levels[i] + '" title="' + day(i) + ', ' + n + (n === 1 ? ' contribution' : ' contributions') + '"></span>'
  ).join('');
  return `<figure class="activity" data-login="${login}">
    <figcaption><span>GitHub activity</span><span>${total} contributions</span></figcaption>
    <div class="calendar" role="img" aria-label="Daily contributions from ${day(0)} to ${last}. Active on ${counts.filter(Boolean).length} days."
      style="--weeks:${Math.ceil(counts.length / 7)}">${cells}</div>
    <div class="calendar-period" aria-hidden="true"><span>${day(0)}</span><span>${last}</span></div>
  </figure>`;
}
