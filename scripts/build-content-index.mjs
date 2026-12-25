import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { renderSite } from './render-site.mjs';

const root = process.cwd();
const readProjectConfigs = async () => {
  const directory = join(root, 'content', 'projects');
  const files = (await readdir(directory, { withFileTypes: true }))
    .filter(file => file.isFile() && extname(file.name).toLowerCase() === '.json')
    .map(file => file.name)
    .sort((left, right) => left.localeCompare(right));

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
    if (metadata.order !== undefined && (typeof metadata.order !== 'number' || !Number.isFinite(metadata.order))) {
      invalid('order must be a number.');
    }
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
    projects.push({ filename, metadata });
  }
  return projects.sort((left, right) =>
    (left.metadata.order ?? Infinity) - (right.metadata.order ?? Infinity) || left.filename.localeCompare(right.filename)
  );
};

const projectConfigs = await readProjectConfigs();
const projects = projectConfigs.map(({ metadata }) => ({ ...metadata, title: metadata.title.trim() }));
await renderSite(projects);
