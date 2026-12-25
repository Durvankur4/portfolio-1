import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const fixture = await mkdtemp(join(tmpdir(), 'portfolio-projects-'));
const projects = join(fixture, 'content/projects');
const writeProject = (name, value) => writeFile(join(projects, name + '.json'), JSON.stringify(value));
const build = () => execFileSync(process.execPath, [join(projectRoot, 'scripts/build-content-index.mjs')], {
  cwd: fixture, encoding: 'utf8', stdio: 'pipe'
});
const page = (path = '') => readFile(join(fixture, 'dist', path, 'index.html'), 'utf8');
const failure = word => assert.throws(build, error => error.status !== 0 && String(error.stderr).includes(word));

try {
  for (const path of ['index.html', 'templates', 'cases', 'content', 'style.css', 'script.js', 'assets']) {
    await cp(join(projectRoot, path), join(fixture, path), { recursive: true, filter: source => !/\/(photos|optimized)$/.test(source) });
  }
  build();
  const home = await page();
  const slugs = ['verity', 'monitoring', 'retrieval', 'verapatch'];
  assert.deepEqual([...home.matchAll(/<article class="project" id="(.*?)"/g)].map(match => match[1]), slugs);
  assert.ok(home.indexOf('id="about"') < home.indexOf('id="projects"'));
  assert.match(home, /id="projects"/);
  assert.doesNotMatch(home, /case study|Open demo|View results|[·•–—]/i);
  assert.doesNotMatch(home, /preferably remote|plex-mono/i);
  assert.match(home, /Open to full-time roles<\/p>/);
  assert.match(home, /JSPM&#39;s BSIOTR/);
  assert.doesNotMatch(home, /Bhivarabai|Savitribai Phule|class="kind"/);
  const tiles = [...home.matchAll(/<article class="project"[^>]*>(.*?)<\/article>/gs)];
  for (const [index, slug] of slugs.entries()) {
    const html = await page('projects/' + slug);
    assert.ok(home.includes('href="/projects/' + slug + '/"'));
    const tile = tiles[index][1];
    assert.equal(tile.match(/<a /g)?.length, 1);
    assert.doesNotMatch(tile, /target=|new tab/i);
    assert.doesNotMatch(html, /<aside class="intro"/);
    const overview = tile.slice(tile.indexOf('<h3'), tile.indexOf('<ul')).trim();
    assert.match(tile, /class="category"/);
    assert.match(tile, /class="tools"/);
    assert.doesNotMatch(html, /class="(tools|activity|category)"/);
    assert.ok(html.includes(overview.replace('<h3', '<h1').replace('</h3>', '</h1>')), 'Matching preview for ' + slug);
    assert.equal(html.match(/<h1 /g)?.length, 1);
    const main = html.split('<main id="main">')[1].split('</main>')[0];
    assert.equal(main.match(/<a /g)?.length, 2);
    assert.match(main, /<a class="back-home" href="\/"[^>]*>\s*<svg/);
    assert.doesNotMatch(main, /class="kind"/);
    assert.deepEqual([...main.matchAll(/<h2>(.*?)<\/h2>/g)].map(match => match[1]),
      ['Problem', 'Approach', 'Results', 'Limits']);
    assert.doesNotMatch(html, /[·•]/);
    assert.doesNotMatch(html, /{{|github\.com\/Durvankur4\/Verapatch|[\u2013\u2014]/i);
  }
  assert.doesNotMatch(home, /{{|AI Native|Substacks|B\.S\. Computer|Portfolio visits|github\.com\/Durvankur4\/Verapatch/i);
  assert.match(home, /<strong>29\.3% fewer probe calls<\/strong>/);
  assert.match(await page('projects/retrieval'), /href="https:\/\/arxiv.org\/abs\/2611.37273"/);
  assert.match(home, /href="mailto:durvankurchavan9@gmail.com/);
  assert.match(home, /View résumé/);
  assert.match(await page('projects/verity'), /Try Verity/);
  assert.match(await page('projects/monitoring'), /View the results/);

  for (const html of [home, ...await Promise.all(slugs.map(slug => page('projects/' + slug)))]) {
    assert.doesNotMatch(html, /scroll-setting|data-scroll-mode|portfolio-scroll/);
    const newTabs = html.match(/<a [^>]*target="_blank"[^>]*>/g) || [];
    assert.equal(newTabs.length, html === home ? 1 : 0);
    if (html === home) assert.match(newTabs[0], /data-event="resume" target="_blank" rel="noopener"/);
    const controls = html.split('<div class="colophon">')[1].split('</div>')[0].trim();
    assert.match(controls, /^<button class="theme"[^>]*>Light mode<\/button>$/);
  }

  const profilePath = join(fixture, 'content/profile.json');
  const bio = JSON.parse(await readFile(profilePath, 'utf8'));
  await writeFile(profilePath, JSON.stringify({ ...bio, lead: 'Text <only>', showActivity: false }));
  build();
  assert.match(await page(), /Text &lt;only&gt;/);
  assert.doesNotMatch(await page(), /class="activity"/);
  await rm(projects, { recursive: true });
  await mkdir(projects);

  build();
  assert.match(await page(), /Email me for work samples/);
  await writeProject('first', { order: 3, title: 'First project', tags: ['AI'] });
  await writeProject('second', { order: 1, title: 'Second project', link: 'https://github.com/user/repo' });
  await writeProject('example', { published: false, title: 'Hidden project' });
  build();
  let html = await page();
  assert.ok(html.indexOf('Second project') < html.indexOf('First project'));
  assert.doesNotMatch(html, /Hidden project/);
  await assert.rejects(page('projects/verity'), { code: 'ENOENT' });

  await writeProject('new-project', {
    order: 2, title: 'A <new> project', description: 'Build & learn',
    link: 'https://example.com/?a=1&b=2', linkLabel: 'Live <demo>'
  });
  build();
  html = await page();
  assert.match(html, /Second project.*A &lt;new&gt; project.*First project/s);
  assert.match(html, /Build &amp; learn/);
  assert.match(html, /Live &lt;demo&gt;/);
  assert.match(html, /a=1&amp;b=2/);
  assert.match(html, /href="https:\/\/github.com\/user\/repo"[^>]*>GitHub</);
  assert.doesNotMatch(html, /href="#"/);

  await writeProject('first', { title: 'First project', description: 'Updated description',
    link: 'assets/projects/sample.pdf', download: true });
  await writeFile(join(fixture, 'assets/projects/sample.pdf'), 'file');
  await rm(join(projects, 'second.json'));
  build();
  html = await page();
  assert.match(html, /Updated description/);
  assert.doesNotMatch(html, /Second project/);
  assert.match(html, /href="\/assets\/projects\/sample.pdf" download/);
  assert.equal(await readFile(join(fixture, 'dist/assets/projects/sample.pdf'), 'utf8'), 'file');

  await writeProject('bad', { title: 'Unsafe', link: 'javascript:alert(1)' });
  failure('link must use http');
  await writeProject('bad', { title: 'Bad slug', slug: '../other' });
  failure('Invalid or duplicate');
  await writeFile(join(projects, 'bad.json'), '{ invalid json');
  failure('content/projects/bad.json');
  assert.equal(await page(), html);
  console.log('Passed static rendering, case pages, order, visibility, edits, downloads, escaped copy and input validation.');
} finally {
  await rm(fixture, { recursive: true, force: true });
}
