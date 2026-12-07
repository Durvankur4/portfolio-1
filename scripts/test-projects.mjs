import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const fixture = await mkdtemp(join(tmpdir(), 'portfolio-projects-'));
const projectsPath = join(fixture, 'assets', 'projects');
const writeProject = (name, value) => writeFile(join(projectsPath, name), JSON.stringify(value));
const build = () => execFileSync(process.execPath, [join(projectRoot, 'scripts', 'build-content-index.mjs')], {
  cwd: fixture,
  encoding: 'utf8',
  stdio: 'pipe'
});
const readProjects = async () => {
  const context = { window: {} };
  vm.runInNewContext(await readFile(join(fixture, 'assets', 'content.js'), 'utf8'), context);
  return JSON.parse(JSON.stringify(context.window.PORTFOLIO_CONTENT.projects));
};

try {
  await mkdir(projectsPath, { recursive: true });
  await mkdir(join(fixture, 'assets', 'photos'), { recursive: true });
  await writeProject('first.json', { order: 3, title: 'First project', tags: ['AI'] });
  await writeProject('second.json', { order: 1, title: 'Second project', link: 'https://github.com/user/repo' });
  await writeProject('example.json', { published: false });
  build();
  let projects = await readProjects();
  assert.deepEqual(projects.map(project => project.title), ['Second project', 'First project']);
  assert.equal(projects[1].image, '', 'A project must not need an image');

  await writeProject('new-project.json', {
    order: 2, title: 'A <new> project', description: 'Build & learn',
    link: 'https://example.com/?a=1&b=2', linkLabel: 'Live <demo>'
  });
  build();
  projects = await readProjects();
  assert.deepEqual(projects.map(project => project.title), ['Second project', 'A <new> project', 'First project']);

  const nodes = new Map();
  const element = () => ({ setAttribute() {}, addEventListener() {} });
  const document = {
    documentElement: { dataset: {} },
    querySelector(selector) { if (!nodes.has(selector)) nodes.set(selector, element()); return nodes.get(selector); },
    querySelectorAll() { return []; },
    addEventListener(name, callback) { if (name === 'DOMContentLoaded') callback(); }
  };
  vm.runInNewContext(await readFile(join(projectRoot, 'script.js'), 'utf8'), {
    document, window: { PORTFOLIO_CONTENT: { projects }, PORTFOLIO_SOCIALS: [] },
    localStorage: { setItem() {} }, fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({ count: 1 }) })
  });
  const rendered = nodes.get('#project-grid').innerHTML;
  assert.match(rendered, /A &lt;new&gt; project/);
  assert.match(rendered, /Build &amp; learn/);
  assert.match(rendered, /Live &lt;demo&gt;/);
  assert.match(rendered, /a=1&amp;b=2/);
  assert.match(rendered, /GitHub ↗/);
  assert.doesNotMatch(rendered, /href="#"/);

  await writeProject('first.json', { order: 3, title: 'First project', description: 'Updated description' });
  await rm(join(projectsPath, 'second.json'));
  build();
  projects = await readProjects();
  assert.deepEqual(projects.map(project => project.title), ['A <new> project', 'First project']);
  assert.equal(projects[1].description, 'Updated description');

  await writeFile(join(projectsPath, 'broken.json'), '{ invalid json');
  assert.throws(build, error => error.status !== 0 && String(error.stderr).includes('assets/projects/broken.json'));
  console.log('Passed: add, edit, remove, order and hide projects without images; links, safe rendering and invalid JSON.');
} finally {
  await rm(fixture, { recursive: true, force: true });
}
