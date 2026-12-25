import { readFile, writeFile } from 'node:fs/promises';
import { fetchCalendar, githubUser } from './github-calendar.mjs';

const profile = JSON.parse(await readFile('content/profile.json', 'utf8'));
const data = await fetchCalendar(githubUser(profile));
await writeFile('assets/github-calendar.json', JSON.stringify(data) + '\n');
console.log('Saved ' + data.counts.length + ' days for ' + data.login + '.');
