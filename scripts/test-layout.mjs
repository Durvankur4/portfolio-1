import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const baseURL = 'http://127.0.0.1:4173';
const widths = [320, 344, 349, 360, 375, 389, 390, 393, 414, 430, 480, 620, 640, 641, 720, 767, 768,
  820, 900, 950, 976, 977, 980, 1024, 1100, 1136, 1137, 1180, 1280, 1352, 1366, 1440, 1920];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const context = await browser.newContext({ baseURL, reducedMotion: 'reduce' });
const page = await context.newPage();
page.setDefaultTimeout(5000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('response', response => {
  if (response.status() >= 400) errors.push(response.url());
});
page.on('request', request => {
  if (!request.url().startsWith(baseURL) && !request.url().startsWith('blob:')) errors.push(request.url());
});

function layoutIssues() {
  const issues = [];
  const box = node => node.getBoundingClientRect();
  const all = selector => [...document.querySelectorAll(selector)].filter(node => node.offsetHeight);
  const label = node => node.className || node.textContent.trim().slice(0, 24);
  if (document.documentElement.scrollWidth > innerWidth) issues.push('page overflow');
  for (const node of all('p, .shell, nav, h1, h2, h3, .intro, .project-title, .actions, .example, .contact-email')) {
    if (node.scrollWidth > node.clientWidth + 1) issues.push('overflow ' + label(node));
  }
  const links = all('a:not(.skip), button, select, input');
  for (const [index, link] of links.entries()) {
    const a = box(link);
    for (const other of links.slice(index + 1)) {
      const b = box(other);
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) {
        issues.push('overlap ' + label(link) + ' and ' + label(other));
      }
    }
  }
  const x = box(document.querySelector('main')).left;
  for (const node of all('.project-title, .summary, .tools, .eyebrow, .study-body section, footer')) {
    if (Math.abs(box(node).left - x) > 1) issues.push('alignment ' + label(node));
  }
  if (document.querySelector('.home')) {
    const visits = box(document.querySelector('.profile-visits'));
    const footerRow = box(document.querySelector('.colophon'));
    const toggle = box(document.querySelector('.theme'));
    if (Math.abs(visits.right - footerRow.right) > 1 || visits.left < toggle.right || Math.abs((visits.top + visits.bottom) - (toggle.top + toggle.bottom)) > 2) {
      issues.push('profile visits footer alignment');
    }
    for (const part of all('#projects, #contact')) {
      if (getComputedStyle(part).borderTopWidth !== '2px') issues.push('section divider');
    }
    if (all('.project + .project').some(row => getComputedStyle(row).borderTopWidth !== '1px')) {
      issues.push('project divider');
    }
    const rail = box(document.querySelector('.intro'));
    const grid = box(document.querySelector('.calendar'));
    const about = box(document.querySelector('#about'));
    if (Math.abs(rail.width - grid.width) > 1) issues.push('calendar width');
    if (innerWidth >= 768 && (rail.right > x || Math.abs(rail.top - about.top) > 1)) issues.push('columns');
    if (innerWidth < 768 && Math.abs(rail.left - x) > 1) issues.push('stack alignment');
  }
  const name = document.querySelector('.name');
  if (name.offsetHeight > 48) issues.push('name wrapped');
  if (all('.project .project-title').some(node => node.offsetHeight > 48)) issues.push('heading wrapped');
  const type = all('body *').filter(node => [...node.childNodes].some(child =>
    child.nodeType === 3 && child.textContent.trim())).map(node => getComputedStyle(node));
  if (new Set(type.map(style => style.fontFamily)).size > 1) issues.push('typeface mismatch');
  if (new Set(type.map(style => style.fontSize)).size > 7) issues.push('type scale mismatch');
  if (all('.intro-profiles').some(nav => nav.offsetHeight > 45)) issues.push('wrapped social links');
  return issues;
}

function measureProfile() {
  const offsets = [0, .25, .5, .75, 1].map(fraction => {
    scrollTo(0, fraction * (document.documentElement.scrollHeight - innerHeight));
    const rail = document.querySelector('.intro').getBoundingClientRect();
    return [rail.y, rail.bottom, document.querySelector('.site-header').getBoundingClientRect().y];
  });
  scrollTo(0, 0);
  return offsets;
}

try {
  await page.goto('/');
  const pages = ['/', ...await page.locator('.project-link').evaluateAll(links => links.map(link => link.pathname))];
  const projectCount = await page.locator('.project').count();
  const catalog = JSON.parse(await readFile('netlify/generated/projects.json', 'utf8'));
  assert.equal(pages.length - 1, Object.keys(catalog).filter(id => !id.startsWith('link:')).length);
  assert(await page.locator('.calendar [data-level]').count() >= 365);
  assert.equal(await page.locator('.project .tools').count(), projectCount);
  assert.equal(await page.locator('.project .category').count(), projectCount);
  for (const path of pages) {
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 810 });
      const issues = await page.evaluate(layoutIssues);
      if (issues.length) errors.push({ path, width, issues });
    }
    if (path !== '/') continue;
    for (const [width, height] of [[768, 1024], [820, 1180], [977, 500], [1024, 600], [1100, 641], [1352, 762], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      const offsets = await page.evaluate(measureProfile);
      if (offsets.some(([top, bottom, header]) => top !== offsets[0][0] || header !== 0 || bottom > height)) {
        errors.push({ path, width, height, offsets });
      }
    }
  }
  if (errors.length) console.error(errors.slice(0, 4));
  assert.equal(errors.length, 0);
  console.log(pages.length + ' pages, ' + widths.length + ' widths, zero profile drift at eight tablet and desktop sizes.');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.testCopy = text; } } });
  });
  await page.goto('/');
  assert.equal(await page.locator('.intro-profiles a').count(), 5);
  assert.equal(await page.locator('.availability').innerText(), 'Open to full-time roles');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  assert.equal(new URL(page.url()).hash, '#main');
  for (const id of ['contact', 'about', 'projects']) {
    await page.locator('.sections [href$="#' + id + '"]').click();
    await page.waitForSelector('.sections [aria-current][href$="#' + id + '"]');
    const target = await page.locator('#' + id).boundingBox();
    const header = await page.locator('.site-header').boundingBox();
    assert(target.y >= header.height && target.y < 844);
  }
  await page.locator('.copy').click();
  const email = await page.locator('.address a').innerText();
  assert.equal(await page.evaluate(() => window.testCopy), email);
  assert.equal(await page.locator('.copy').innerText(), 'Copied');
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw Error('blocked'); }; });
  await page.locator('.copy').click();
  assert.equal(await page.evaluate(() => getSelection().toString()), email);
  const resume = await context.request.get(await page.locator('[data-event=resume]').getAttribute('href'));
  assert.equal(resume.headers()['content-type'], 'application/pdf');
  await page.locator('.theme').click();
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  await page.locator('.theme').click();

  const behavior = () => page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);
  assert.equal(await behavior(), 'auto');
  assert.equal(await page.locator('.colophon button').count(), 1);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  assert.equal(await behavior(), 'smooth');
  await page.setViewportSize({ width: 1352, height: 762 });
  for (const path of pages) {
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(680, 350);
    await page.evaluate(() => {
      window.samples = [];
      window.addEventListener('scroll', () => window.samples.push(window.scrollY));
    });
    await page.mouse.wheel(0, 200);
    await page.waitForFunction(() => window.scrollY === 200);
    assert(await page.evaluate(() => window.samples.some(y => y > 0 && y < 200)), 'Wheel easing on ' + path);
    await page.mouse.wheel(0, -200);
    await page.waitForFunction(() => window.scrollY === 0);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.setViewportSize({ width: 390, height: 844 });

  for (const path of pages.slice(1)) {
    const link = page.locator('a[href="' + path + '"]');
    await link.scrollIntoViewIfNeeded();
    const startY = await page.evaluate(() => scrollY);
    await link.click();
    await page.waitForURL(baseURL + path);
    assert.equal(context.pages().length, 1);
    assert.equal(await page.locator('.intro').count(), 0);
    await page.goBack();
    await page.waitForURL(baseURL + '/');
    await page.waitForFunction(y => Math.abs(scrollY - y) <= 1, startY);
    assert.equal(await page.evaluate(() => scrollY), startY);
  }
  if (pages.length > 1) {
    await page.goto(pages[1]);
    await page.getByRole('link', { name: 'Back to home' }).click();
    await page.waitForURL(baseURL + '/');
  }
  if (pages.includes('/projects/verity/')) {
    await page.goto('/projects/verity/');
    const submit = page.locator('#review button');
    await submit.click();
    assert.equal(await page.locator('select:invalid').count(), 1);
    await page.locator('select').selectOption('MWh');
    await submit.click();
    assert.match(await page.locator('#review [role=status]').innerText(), /Check/);
    await page.locator('select').selectOption('kWh');
    const download = page.waitForEvent('download');
    await submit.click();
    assert.match(await readFile(await (await download).path(), 'utf8'), /Nordenergie,2026-01,1284,kWh,312.88,EUR/);
  }

  // A later response must replace the initial snapshot without changing the layout.
  const live = await context.newPage();
  const calendar = JSON.parse(await readFile('assets/github-calendar.json', 'utf8'));
  const count = calendar.counts.reduce((sum, n) => sum + n, 0);
  calendar.counts[0] += 1;
  await live.route('**/.netlify/functions/github-activity', route => route.fulfill({ json: calendar }));
  await live.goto('/');
  await live.getByText((count + 1).toLocaleString('en-US') + ' contributions', { exact: true }).waitFor({ timeout: 3500 });
  await live.route('**/.netlify/functions/github-activity', route => route.fulfill({ status: 503 }));
  await live.reload();
  assert.equal(await live.locator('.activity figcaption span:last-child').innerText(),
    count.toLocaleString('en-US') + ' contributions');
  await live.close();

  const noJS = await browser.newPage({ javaScriptEnabled: false });
  await noJS.goto(baseURL);
  assert.equal(await noJS.locator('.project').count(), projectCount);
  assert.equal(await noJS.locator('.copy').isVisible(), false);
  if (pages.length > 1) {
    await noJS.locator('.project-link').first().click();
    await noJS.waitForURL(baseURL + pages[1]);
    assert.equal(await noJS.locator('.study h1').innerText(), catalog[pages[1].split('/')[2]]);
    assert.equal(await noJS.locator('#review').isVisible(), false);
  }
  assert.deepEqual(errors, []);
  console.log('Passed navigation, copy and fallback, résumé, theme, details, CSV validation and export, live calendar refresh, fallback and static access.');
} finally {
  await browser.close();
}
