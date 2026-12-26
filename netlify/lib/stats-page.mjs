import { summarize, today } from './metrics.mjs';
import { PROFILE_VISITS_START } from './profile-visits.mjs';

const css = `
@font-face{font-family:Plex;src:url('/assets/fonts/plex-sans.woff2');font-weight:400 700;font-display:swap}
*{box-sizing:border-box}
body{margin:0;background:#111110;color:#f1f0ec;font:400 16px/1.5 Plex,system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{width:min(100% - 44px,1000px);margin:auto;padding-bottom:48px}
header,.row,.time,.axis,.minor,.notice{display:flex;justify-content:space-between;gap:12px;align-items:center}
header{min-height:78px;border-bottom:1px solid #353532}
header strong{font-size:18px;letter-spacing:-.02em}
a{color:#efaa92;text-underline-offset:4px}
small,.meta,.axis,header span,.notice,p{font-size:14px;color:#bab9b4}
h1,h2,p,dl,dd,figure{margin:0}
h1{font-size:clamp(32px,4vw,46px);line-height:1.15;letter-spacing:-.025em;margin-bottom:8px}
h2,figcaption,.projects thead th:first-child{font-size:21px;font-weight:600;letter-spacing:-.01em}
.notice{background:#201c19;color:#eec3ae;padding:12px 16px;margin-top:20px;border-radius:6px;flex-wrap:wrap}
.time{margin:38px 0 28px;flex-wrap:wrap;gap:24px}
.switch{display:flex;align-items:center;gap:3px;border:1px solid #41413d;padding:3px;border-radius:8px}
.switch label{padding:9px 14px;border-radius:5px;font-size:14px;cursor:pointer;color:#cac9c3}
.switch input{position:absolute;opacity:0;width:1px;height:1px}
.switch input:checked+label{background:#eeede9;color:#181815;font-weight:600}
.switch input:focus-visible+label,a:focus-visible,button:focus-visible,input:focus-visible{outline:2px solid #ef9679;outline-offset:3px}
.period{display:none}
main:has(#r1:checked) #p1,main:has(#r7:checked) #p7,main:has(#r30:checked) #p30{display:block}
.summary{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));border-block:1px solid #464642;padding:24px 0;gap:22px}
dt{color:#c6c5bf;font-size:15px}
dd{font-weight:600;font-size:clamp(30px,4vw,44px);line-height:1.2;margin-top:6px}
.breakdown{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6%;margin-block:34px}
.projects{width:100%;border-spacing:0;align-self:start;text-align:left}
.projects th,.projects td{padding:0}
.projects thead th{vertical-align:baseline}
.projects thead th+th{font-weight:500;font-size:14px;color:#c6c5bf}
.projects tbody th{font-weight:400;overflow-wrap:anywhere}
.projects th+th,.projects td{text-align:right;padding-left:16px;white-space:nowrap;width:1%}
.projects td{font-weight:600}
.projects tbody tr{background:linear-gradient(#de9174,#de9174) left bottom/var(--fill) 2px no-repeat,linear-gradient(#343432,#343432) left bottom/100% 1px no-repeat}
.projects tbody :is(th,td){padding-block:14px 15px}
.row{padding:14px 0;border-bottom:1px solid #343432;position:relative}
.row span{overflow-wrap:anywhere}
.row:after{content:'';position:absolute;inset:auto auto -1px 0;height:2px;background:#de9174;width:var(--fill)}
.minor{border-block:1px solid #343432;padding:18px 0;flex-wrap:wrap;color:#bab9b4;font-size:14px}
.minor b{color:#efeee9;margin-left:6px}
figure{margin-top:32px}
.chart{display:flex;gap:clamp(3px,1vw,10px);height:116px;align-items:end;margin:10px 0;border-bottom:1px solid #464642}
.chart div{background:#888882;flex:1;height:var(--bar);max-height:90%;border-radius:2px 2px 0 0;min-height:2px}
.chart div:last-child{background:#ef9679}
.chart div:hover{background:#eee}
.chart div:focus-visible{outline:2px solid #ef9679}
.axis{font-size:13px}
.footnote{margin-top:22px;max-width:75ch}
form{max-width:380px;margin:14vh auto 0}
form label{display:block;margin-top:30px}
form input,form button{width:100%;font:inherit;border:1px solid #73736e;border-radius:6px;background:#191918;color:inherit;padding:12px;margin:8px 0}
form button{background:#f1f0ec;color:#111110;font-weight:600;cursor:pointer}
.error{color:#efaa92}
@media(max-width:900px){.summary{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:680px){
  main{width:calc(100% - 36px)}
  header{min-height:64px}
  .summary{grid-template-columns:1fr 1fr}
  .breakdown{grid-template-columns:1fr;gap:28px}
  .time{margin-top:28px}
  .minor{align-items:start;flex-direction:column;gap:8px}
  .switch{width:100%}.switch label{text-align:center;flex:1;padding-inline:4px}
}
`;

const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const number = value => value.toLocaleString('en-IN');
const dayLabel = day => new Date(day * 86400000).toLocaleDateString('en-GB', {
  day: 'numeric', month: 'short', timeZone: 'UTC'
});

function layout(body, local = false) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex,nofollow">
    <link rel="icon" href="/assets/favicon.png" type="image/png">
    <title>Portfolio stats | durvv.com</title><style>${css}</style></head>
    <body><main><header><strong>durvv.com</strong><span>${local ? 'Local preview' : 'Private analytics'}</span></header>
    ${body}</main></body></html>`;
}

export function login(failed = false) {
  return layout(`<form method="post" action="/stats">
    <h1>Portfolio stats</h1>
    <p>Enter your dashboard password to view activity.</p>
    <label for="password">Password</label>
    <input type="password" id="password" name="password" autocomplete="current-password" required maxlength="256">
    ${failed ? '<p class="error" role="alert">Check the password and try again.</p>' : ''}
    <button type="submit">View stats</button>
  </form>`);
}

function projectBreakdown({ projects, clicks }, catalog) {
  // Retain historical rows even if a project was unpublished during the period.
  const ids = Object.keys({ ...projects, ...clicks });
  if (!ids.length) return '<section><h2>Projects</h2><p class="footnote">No published projects.</p></section>';
  const views = id => projects[id] || 0;
  ids.sort((a, b) => views(b) - views(a) || (clicks[b] || 0) - (clicks[a] || 0));
  const max = Math.max(1, views(ids[0]));
  const rows = ids.map(id => `<tr style="--fill:${100 * views(id) / max}%">
    <th scope="row">${escape(Object.hasOwn(catalog, id) ? catalog[id] : id)}</th>
    <td>${number(views(id))}</td><td>${number(clicks[id] || 0)}</td></tr>`).join('');
  return `<table class="projects" aria-label="Project activity">
    <thead><tr><th scope="col">Projects</th><th scope="col">Views</th><th scope="col">Link clicks</th></tr></thead>
    <tbody>${rows}</tbody></table>`;
}

function trafficSources(sources) {
  const entries = Object.entries(sources).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, entries[0]?.[1] || 0);
  const rows = entries.map(([name, count]) =>
    `<div class="row" style="--fill:${100 * count / max}%"><span>${escape(name)}</span><b>${number(count)}</b></div>`
  ).join('');
  return `<section><h2>Traffic sources</h2>${rows || '<p class="footnote">No recorded visitors in this period.</p>'}</section>`;
}

function period(days, catalog, end, length, profileVisits) {
  const s = summarize(days, end, length, catalog);
  const max = Math.max(1, ...s.series.map(d => d.views));
  const chart = s.series.map(d => {
    const label = dayLabel(d.day) + ', ' + d.views + (d.views === 1 ? ' page view' : ' page views');
    return `<div role="img" aria-label="${label}" title="${label}" style="--bar:${90 * d.views / max}%"></div>`;
  }).join('');
  const tile = (title, value) => `<div><dt>${title}</dt><dd>${number(value)}</dd></div>`;
  return `<section id="p${length}" class="period">
    <dl class="summary">${tile('Profile visits (all time)', profileVisits)}${tile('Unique visitors', s.visitors)}${tile('Project views', s.views)}
      ${tile('Résumé clicks', s.resume)}${tile('Email clicks', s.email)}</dl>
    ${length > 1 ? `<figure><figcaption>Daily page views</figcaption>
      <div class="chart">${chart}</div><div class="axis"><span>${dayLabel(end-length+1)}</span><span>${dayLabel(end)}</span></div></figure>` : ''}
    <div class="breakdown">
      ${projectBreakdown(s, catalog)}
      ${trafficSources(s.sources)}
    </div>
    <div class="minor">
      <span>Homepage views <b>${number(s.home)}</b></span>
      <span>Email copies <b>${number(s.copy)}</b></span>
      <span>Project link clicks <b>${number(Object.values(s.clicks).reduce((sum, count) => sum + count, 0))}</b></span>
    </div>
    <p class="footnote">Profile visits count repeated homepage loads, starting from the restored total of 407. Opening a case study adds a view. Selecting its main link adds a click.</p>
    <p class="footnote">Unique visitors estimate distinct browsers. Sources show each browser’s first visit in this period. Direct includes unknown referrers. Email clicks count requests to open a mail app.</p>
  </section>`;
}

export function dashboard(days, catalog, local = false, profileVisits = PROFILE_VISITS_START) {
  const end = today();
  const periods = [1, 7, 30];
  const choices = periods.map(n =>
    `<input type="radio" name="period" id="r${n}" ${n === 7 ? 'checked' : ''}><label for="r${n}">${n === 1 ? 'Today' : n+' days'}</label>`
  ).join('');
  return layout(`${local ? '<div class="notice">Test activity on this computer only. <a href="/?stats_preview=1">Start a test visit</a></div>' : ''}
    <div class="time"><div><h1>Portfolio stats</h1>
      <p>Through ${dayLabel(end)} at ${new Date().toLocaleTimeString('en-GB', {timeZone:'Asia/Kolkata', hour:'2-digit', minute:'2-digit'})} IST</p></div>
      <div class="switch" role="radiogroup" aria-label="Reporting period">${choices}</div></div>
    ${periods.map(n => period(days, catalog, end, n, profileVisits)).join('')}`, local);
}
