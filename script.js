const theme = document.querySelector('.theme');
const root = document.documentElement;
function updateThemeLabel() {
  theme.textContent = root.dataset.theme === 'light' ? 'Dark mode' : 'Light mode';
}
theme.hidden = false;
updateThemeLabel();
theme.addEventListener('click', () => {
  const light = root.dataset.theme !== 'light';
  root.dataset.theme = light ? 'light' : 'dark';
  document.querySelector('meta[name="theme-color"]').content = light ? '#f7f5f0' : '#111110';
  updateThemeLabel();
  try { localStorage.setItem('portfolio-theme', root.dataset.theme); } catch {}
});

// Ease discrete wheel steps on the actual document so sticky content and
// browser history continue to work. Leave small continuous gestures native.
function setupWheelScrolling() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  let position, target, lastFrame;
  let lastWheel = -Infinity;
  let fineGesture = false;

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function advance(now) {
    // Time based easing keeps the same feel at different refresh rates.
    const elapsed = Math.max(0, now - lastFrame);
    lastFrame = now;
    position += (target - position) * (1 - Math.exp(-elapsed / 58));
    if (Math.abs(target - position) < .75) position = target;
    window.scrollTo({ top: position, behavior: 'instant' });
    frame = position === target ? 0 : requestAnimationFrame(advance);
  }

  function onWheel(event) {
    const { deltaMode, deltaX, deltaY } = event;
    if (event.timeStamp - lastWheel > 120) {
      fineGesture = deltaMode === 0 && (Math.abs(deltaY) < 40 || deltaX !== 0);
    }
    lastWheel = event.timeStamp;
    if (fineGesture || !event.cancelable || event.defaultPrevented || event.ctrlKey ||
        event.metaKey || event.shiftKey || event.altKey || Math.abs(deltaX) >= Math.abs(deltaY) ||
        event.target.closest?.('select, input, textarea, [contenteditable]')) {
      stop();
      return;
    }

    const unit = deltaMode === 1 ? parseFloat(getComputedStyle(document.body).lineHeight)
      : deltaMode === 2 ? innerHeight : 1;
    const limit = root.scrollHeight - innerHeight;
    if (!frame || (target - position) * deltaY < 0) target = position = window.scrollY;
    target = Math.max(0, Math.min(limit, target + deltaY * unit));
    if (target === position) return;
    event.preventDefault();
    if (!frame) {
      lastFrame = performance.now();
      frame = requestAnimationFrame(advance);
    }
  }

  function syncMotion() {
    stop();
    window.removeEventListener('wheel', onWheel);
    if (!reduced.matches) window.addEventListener('wheel', onWheel, { passive: false });
  }

  for (const event of ['keydown', 'pointerdown', 'touchstart', 'resize', 'pagehide', 'hashchange']) {
    window.addEventListener(event, stop, { passive: true });
  }
  reduced.addEventListener('change', syncMotion);
  syncMotion();
}
setupWheelScrolling();

// Only coarse source labels leave the page. Never send URLs, search terms or form data.
function trafficSource() {
  const campaign = new URLSearchParams(location.search).get('utm_source')?.trim().toLowerCase();
  let source = campaign || '';
  if (!source && document.referrer) {
    try {
      source = new URL(document.referrer).hostname.toLowerCase();
      if (['durvv.com', 'www.durvv.com', location.hostname].includes(source)) return 'Direct';
    } catch { return 'Direct'; }
  }
  if (!source) return 'Direct';
  const aliases = {
    LinkedIn: ['linkedin', 'linkedin.com', 'lnkd.in'], GitHub: ['github', 'github.com'],
    Google: ['google', 'google.com'], Bing: ['bing', 'bing.com'], DuckDuckGo: ['duckduckgo', 'duckduckgo.com'],
    YouTube: ['youtube', 'youtube.com', 'youtu.be'], Substack: ['substack', 'substack.com'],
    X: ['x', 'twitter', 'x.com', 'twitter.com', 't.co'], Email: ['email', 'mail', 'newsletter', 'mail.google.com'],
    Reddit: ['reddit', 'reddit.com'], ChatGPT: ['chatgpt', 'chatgpt.com', 'chat.openai.com'],
    Perplexity: ['perplexity', 'perplexity.ai']
  };
  if (source === 'mail.google.com') return 'Email';
  if (/^(www\.)?google\.(com?\.)?[a-z]{2,3}$/.test(source)) return 'Google';
  for (const [label, names] of Object.entries(aliases)) {
    if (names.some(name => source === name || (name.includes('.') && source.endsWith('.' + name)))) return label;
  }
  return 'Other';
}

function analyticsEnabled() {
  if (navigator.globalPrivacyControl || navigator.doNotTrack === '1') return false;
  if (['durvv.com', 'www.durvv.com'].includes(location.hostname)) return true;
  if (location.origin !== 'http://127.0.0.1:4173') return false;
  try {
    if (new URLSearchParams(location.search).get('stats_preview') === '1') sessionStorage.setItem('preview-counts', '1');
    return sessionStorage.getItem('preview-counts') === '1';
  } catch { return false; }
}

const measure = analyticsEnabled();
const profileVisits = document.querySelector('[data-profile-visits]');
function updateProfileVisits() {
  if (!profileVisits) return;
  // A homepage load counts once, even for repeat visitors. No user data is sent.
  fetch('/.netlify/functions/profile-visits', {
    method: measure ? 'POST' : 'GET', credentials: 'omit', mode: 'same-origin',
    referrerPolicy: 'origin', cache: 'no-store', keepalive: true
  }).then(response => {
    if (!response.ok) throw new Error('Counter unavailable');
    return response.json();
  }).then(({ count }) => {
    if (!Number.isSafeInteger(count) || count < Number(profileVisits.textContent)) throw new Error('Invalid count');
    profileVisits.textContent = count.toLocaleString('en-IN');
  }).catch(() => {
    // Keep the owner's starting value in a static local preview; never imply
    // that a failed production request returned the current total.
    if (location.hostname === '127.0.0.1') return;
    profileVisits.textContent = 'unavailable';
  });
}
if (document.prerendering) document.addEventListener('prerenderingchange', updateProfileVisits, { once: true });
else updateProfileVisits();

function count(event, fields = {}) {
  if (!measure) return;
  fetch('/.netlify/functions/visit-counter', {
    method: 'POST', credentials: 'omit', referrerPolicy: 'origin', mode: 'same-origin',
    headers: { 'Content-Type': 'application/json' }, keepalive: true,
    body: JSON.stringify({ event, ...fields })
  }).catch(() => {});
}

function recordView() {
  if (!measure) return;
  let gap = 0;
  // Store a day number, never a unique identifier. Zero skips visitor attribution.
  try {
    const day = Math.floor((Date.now() + 330 * 60000) / 86400000);
    const previous = Number(localStorage.getItem('portfolio-last-day'));
    localStorage.setItem('portfolio-last-day', String(day));
    gap = Math.max(0, Math.min(30, day - previous));
  } catch { /* Without storage only the page view is counted. */ }
  const project = location.pathname.match(/^\/projects\/([a-z0-9-]+)(?:\/|$)/)?.[1] || null;
  count('view', { project, source: trafficSource(), gap });
}
if (document.prerendering) document.addEventListener('prerenderingchange', recordView, { once: true });
else recordView();
document.querySelectorAll('[data-event]').forEach(link => {
  const track = () => count(link.dataset.event, { project: link.dataset.project });
  link.addEventListener('click', track);
  link.addEventListener('auxclick', event => {
    if (event.button === 1) track();
  });
});

// Native anchors control scrolling. The underline only reports the current section.
const sections = [...document.querySelectorAll('.sections a')];
const projects = document.getElementById('projects');
const header = document.querySelector('.site-header');
let frame;
function updateSection() {
  frame = null;
  const end = window.scrollY > 0 && window.scrollY + innerHeight >= root.scrollHeight - 2;
  const inProjects = !projects || projects.getBoundingClientRect().top <= header.offsetHeight + innerHeight * .25;
  const current = end ? '#contact' : inProjects ? '#projects' : '#about';
  sections.forEach(link => {
    if (link.hash === current) {
      if (!link.hasAttribute('aria-current')) link.setAttribute('aria-current', 'location');
    } else link.removeAttribute('aria-current');
  });
}
function requestSectionUpdate() {
  if (!frame) frame = requestAnimationFrame(updateSection);
}
addEventListener('scroll', requestSectionUpdate, { passive: true });
addEventListener('resize', requestSectionUpdate);
addEventListener('pageshow', requestSectionUpdate);
updateSection();

const copy = document.querySelector('.copy');
if (copy && navigator.clipboard?.writeText) {
  copy.hidden = false;
  const email = document.querySelector('.address a');
  const status = document.querySelector('.address [role="status"]');
  let timer;
  copy.addEventListener('click', async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(email.textContent);
      copy.textContent = 'Copied';
      status.textContent = 'Email address copied.';
      count('copy');
    } catch {
      const range = document.createRange();
      range.selectNodeContents(email);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      copy.textContent = 'Selected';
      status.textContent = 'Email selected. Use your device’s copy command.';
    }
    timer = setTimeout(() => {
      copy.textContent = 'Copy';
      status.textContent = '';
    }, 3200);
  });
}

const review = document.querySelector('#review');
if (review) {
  review.hidden = false;
  document.querySelector('#instructions').hidden = false;
  const status = review.querySelector('[role="status"]');
  review.addEventListener('input', () => { status.textContent = ''; });
  review.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(review);
    const amount = Number(data.get('amount'));
    const unit = data.get('unit');
    if (amount !== 1284 || unit !== 'kWh') {
      status.textContent = 'Check the consumption line on the bill. It reads 1,284 kWh.';
      return;
    }
    const file = new Blob([
      'provider,period,consumption,unit,total,currency\r\n',
      'Nordenergie,2026-01,' + amount + ',' + unit + ',312.88,EUR\r\n'
    ], { type: 'text/csv;charset=utf-8' });
    const download = document.createElement('a');
    download.href = URL.createObjectURL(file);
    download.download = 'verity-sample.csv';
    download.click();
    setTimeout(() => URL.revokeObjectURL(download.href), 5000);
    status.textContent = 'Verified. Your CSV contains one electricity record for January 2026.';
  });
}

// Keep the static calendar visible until newer public data passes validation.
const activity = document.querySelector('.activity');
if (activity) {
  let nextCheck = 0;
  async function refreshCalendar() {
    if (document.hidden || Date.now() < nextCheck) return;
    nextCheck = Date.now() + 600000;
    try {
      const response = await fetch('/.netlify/functions/github-activity', { signal: AbortSignal.timeout(8500) });
      if (!response.ok || response.status === 204) return;
      const data = await response.json();
      const { activityMarkup } = await import('/assets/activity.mjs');
      const markup = activityMarkup(data, activity.dataset.login);
      if (markup) {
        const template = document.createElement('template');
        template.innerHTML = markup;
        activity.replaceChildren(...template.content.firstElementChild.childNodes);
      }
    } catch { /* Offline or unavailable. Keep the dated snapshot. */ }
  }
  refreshCalendar();
  document.addEventListener('visibilitychange', refreshCalendar);
  setInterval(refreshCalendar, 600000);
}
