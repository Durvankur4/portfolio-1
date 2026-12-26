import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { githubUser } from './github-calendar.mjs';
import { activityMarkup } from '../assets/activity.mjs';
import { PROFILE_VISITS_START } from '../netlify/lib/profile-visits.mjs';

const read = path => readFile(path, 'utf8');
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = value => String(value).replace(/[&<>"']/g, char => entities[char]);

// Templates provide markup. All values from JSON are escaped at their point of use.
function fill(template, values) {
  return template.replace(/{{(\w+)}}/g, (_, key) => {
    if (!Object.hasOwn(values, key)) throw new Error('Unknown template field: ' + key);
    return values[key];
  });
}

function external(url, label, options = {}) {
  const parsed = new URL(url, 'https://durvv.com/');
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Unsupported link: ' + url);
  const download = options.download ? ' download' : '';
  const metric = options.projectId ? ' data-event="project-link" data-project="' + escape(options.projectId) + '"' : '';
  return '<a href="' + escape(url) + '"' + download + metric + '>' + escape(label) + '</a>';
}

const socialLinks = profiles => Object.entries(profiles)
  .filter(([, url]) => url)
  .map(([name, url]) => external(url, name)).join('\n');

const projectLink = p => {
  if (!p.link || p.link === '#') return '';
  const label = p.linkLabel || (p.download ? 'Download PDF' : /github\.com\//.test(p.link) ? 'GitHub' : 'View project');
  const href = p.link.startsWith('assets/') ? '/' + p.link : p.link;
  return external(href, label, { download: p.download, projectId: p.projectId });
};

function summary(project) {
  const copy = escape(project.description || '');
  if (!project.emphasis) return copy;
  return copy.replace(escape(project.emphasis), text => '<strong>' + text + '</strong>');
}

function overview(template, p, heading) {
  return fill(template, {
    heading, id: p.slug ? ' id="' + p.slug + '-title"' : '', title: escape(p.title),
    summary: summary(p)
  });
}

const paragraphs = lines => lines.map(line => '<p>' + escape(line) + '</p>').join('\n');

async function caseBody(p) {
  const evidence = p.evidence ? await read('cases/' + p.evidence + '.html') : '';
  return ['Problem', 'Approach', 'Results', 'Limits'].map(title =>
    '<section><h2>' + title + '</h2>' + paragraphs(p.caseStudy[title.toLowerCase()]) +
    (title === 'Results' ? evidence : '') + '</section>'
  ).join('\n');
}

function projectRow(template, p) {
  const category = p.category ? '<span class="category">' + escape(p.category) + '</span>' : '';
  const tags = p.tags?.length ? '<ul class="tools" aria-label="Technologies">' +
    p.tags.map(tag => '<li>' + escape(tag) + '</li>').join('') + '</ul>' : '';
  const body = category + overview(template, p, 'h3') + tags;
  if (!p.slug) return '<article class="project standalone">' + body + projectLink(p) + '</article>';
  return `<article class="project" id="${p.slug}">
    <a class="project-link" href="/projects/${p.slug}/" aria-labelledby="${p.slug}-title">
      ${body}
    </a>
  </article>`;
}

export async function renderSite(projects) {
  const [shell, home, study, preview, profileTemplate, bio, snapshot] = await Promise.all([
    read('index.html'), read('templates/home.html'), read('templates/case.html'),
    read('templates/overview.html'), read('templates/profile.html'),
    read('content/profile.json').then(JSON.parse), read('assets/github-calendar.json').then(JSON.parse)
  ]);
  const fields = ['name', 'location', 'timezone', 'role', 'availability', 'lead', 'contact', 'degree', 'school', 'graduation', 'email'];
  for (const key of fields) {
    if (typeof bio[key] !== 'string' || !bio[key].trim()) throw new Error('Missing ' + key + ' in content/profile.json');
  }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(bio.graduation)) throw new Error('Use YYYY-MM for graduation.');
  const login = githubUser(bio);
  const common = {
    ...Object.fromEntries(fields.map(key => [key, escape(bio[key])])),
    socials: '<nav class="intro-profiles" aria-label="Social profiles">' + socialLinks(bio.socials) + '</nav>',
    mailto: 'mailto:' + escape(bio.email),
    about: paragraphs(bio.about),
    dateLabel: new Date(bio.graduation + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    activity: login ? activityMarkup(snapshot, login) || '<figure class="activity" data-login="' + login + '"></figure>' : ''
  };
  const profile = fill(profileTemplate, common);
  const page = ({ title, description, path, main }) => fill(shell, {
    ...common, pageClass: path === '/' ? 'home' : 'detail',
    profile: path === '/' ? profile : '',
    articleSocials: path === '/' ? '' : common.socials,
    profileVisits: path === '/' ? '<span class="profile-visits" aria-live="polite">Profile visits : <span data-profile-visits>' + PROFILE_VISITS_START + '</span></span>' : '',
    projectCurrent: path === '/' ? '' : ' aria-current="location"',
    title: escape(title), description: escape(description), path, main
  });
  const pages = new Map();
  const used = new Set();
  for (const p of projects) {
    if (!p.slug) continue;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug) || used.has(p.slug)) throw new Error('Invalid or duplicate project slug: ' + p.slug);
    used.add(p.slug);
    const path = '/projects/' + p.slug + '/';
    pages.set(path, page({
      title: p.title + ' | ' + bio.name,
      description: p.description || p.title, path,
      main: fill(study, {
        overview: overview(preview, p, 'h1'),
        action: projectLink(p),
        content: await caseBody(p)
      })
    }));
  }
  pages.set('/', page({
    title: bio.name + ' | ' + bio.role,
    description: [bio.role + ' in ' + bio.location, bio.lead, bio.availability].join(' '),
    path: '/',
    main: fill(home, { ...common, projects: projects.length
      ? projects.map(p => projectRow(preview, p)).join('\n')
      : '<p class="empty">Email me for work samples.</p>' })
  }));

  // Only the site, public documents and required media belong in the published folder.
  const output = join(process.cwd(), 'dist');
  await rm(output, { recursive: true, force: true });
  for (const [path, html] of pages) {
    const folder = join(output, path);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'index.html'), html);
  }
  const assets = new Set(['style.css', 'script.js', 'assets/activity.mjs', 'assets/favicon.svg', 'assets/favicon.png',
    'assets/fonts/plex-sans.woff2', 'assets/fonts/OFL.txt', 'assets/Durvankur_Resume.pdf', 'assets/projects/llm-architecture-comparison.pdf']);
  for (const p of projects) {
    if (p.link && p.link !== '/assets/projects/verapatch.webp' && !/^([a-z]+:|\/\/|#)/i.test(p.link)) {
      const local = decodeURIComponent(new URL(p.link, 'https://durvv.com').pathname.slice(1));
      if (/^assets\/[a-zA-Z0-9_ .-]+(\/[a-zA-Z0-9_ .-]+)*$/.test(local) && !local.split('/').includes('..')) {
        assets.add(local);
      }
    }
  }
  await Promise.all([...assets].map(path => cp(path, join(output, path), { recursive: true })));
  if (used.has('verapatch')) {
    await sharp('assets/projects/project-1.png').resize({ width: 1680, withoutEnlargement: true })
      .webp({ quality: 90 }).toFile(join(output, 'assets/projects/verapatch.webp'));
  }
  // The functions accept only published project slugs. Keep the catalog out of dist.
  await mkdir('netlify/generated', { recursive: true });
  const catalog = Object.fromEntries(projects.filter(p => p.projectId).map(p => [p.projectId, p.title]));
  await writeFile('netlify/generated/projects.json', JSON.stringify(catalog));
  console.log('Rendered ' + pages.size + ' static pages in dist.');
}
