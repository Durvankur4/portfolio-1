import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { renderSite } from './render-site.mjs';

const root = process.cwd();
const readProjectConfigs = async () => {
  const directory = join(root, 'content', 'projects');
  const orderPath = 'content/project-order.json';
  let order;
  try {
    order = JSON.parse(await readFile(join(root, orderPath), 'utf8'));
  } catch (error) {
    throw new Error(`Could not read ${orderPath}: ${error.message}`);
  }
  if (!Array.isArray(order) || order.some(name => typeof name !== 'string' || !/^[^/]+\.json$/i.test(name)) ||
      new Set(order).size !== order.length) {
    throw new Error(orderPath + ': list each project filename once, including .json.');
  }
  // The list controls position only. New files appear automatically after listed ones.
  const positions = new Map(order.map((name, index) => [name, index]));
  const rank = name => positions.get(name) ?? order.length;
  const files = (await readdir(directory, { withFileTypes: true }))
    .filter(file => file.isFile() && extname(file.name).toLowerCase() === '.json')
    .map(file => file.name)
    .sort((left, right) => rank(left) - rank(right) || left.localeCompare(right));

  const projects = [];
  for (const filename of files) {
    const displayPath = `content/projects/${filename}`;
    let metadata;
    try {
      metadata = JSON.parse(await readFile(join(directory, filename), 'utf8'));
    } catch (error) {
      throw new Error(`Could not read ${displayPath}: ${error.message}`);
    }
    const invalid = message => { throw new Error(`${displayPath}: ${message}`); };
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) invalid('use a JSON object for the project.');
    if (metadata.published !== undefined && typeof metadata.published !== 'boolean') invalid('published must be true or false.');
    if (metadata.published === false) continue;
    if (typeof metadata.title !== 'string' || !metadata.title.trim()) invalid('title must be a non-empty string.');
    for (const key of ['description', 'link', 'linkLabel', 'category', 'slug', 'emphasis', 'source']) {
      if (metadata[key] !== undefined && typeof metadata[key] !== 'string') invalid(`${key} must be a string.`);
    }
    if (metadata.tags !== undefined && (!Array.isArray(metadata.tags) || metadata.tags.some(tag => typeof tag !== 'string'))) {
      invalid('tags must be a list of strings.');
    }
    // Copying the template to a new file creates its own URL and stats identity.
    const basename = filename.slice(0, -5);
    if (metadata.caseStudy && !metadata.slug) metadata.slug = basename;
    if (metadata.download !== undefined && typeof metadata.download !== 'boolean') invalid('download must be true or false.');
    if (metadata.emphasis && !metadata.description?.includes(metadata.emphasis)) {
      invalid('emphasis must be an exact phrase in the description.');
    }
    if (metadata.link) {
      let url;
      try { url = new URL(metadata.link, 'https://portfolio.invalid/'); } catch { invalid('link must be a valid URL or relative path.'); }
      if (!['http:', 'https:'].includes(url.protocol)) invalid('link must use http or https, or be a relative path.');
    }
    if (metadata.evidence && !/^[a-z0-9-]+$/.test(metadata.evidence)) invalid('invalid evidence filename.');
    if (metadata.slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(metadata.slug)) {
      for (const section of ['problem', 'approach', 'results', 'limits']) {
        const copy = metadata.caseStudy?.[section];
        if (!Array.isArray(copy) || !copy.length || copy.some(line => typeof line !== 'string' || !line.trim())) {
          invalid('caseStudy.' + section + ' needs a list of paragraphs.');
        }
      }
    }
    projects.push({
      ...metadata,
      title: metadata.title.trim(),
      projectId: metadata.slug || (metadata.link && metadata.link !== '#' ? 'link:' + basename : null)
    });
  }
  return projects;
};

await renderSite(await readProjectConfigs());
