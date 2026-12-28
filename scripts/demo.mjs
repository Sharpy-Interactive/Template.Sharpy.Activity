import { readFile } from 'node:fs/promises';
import { Counter, openActivity } from '../dist/activity.js';

const manifest = JSON.parse(await readFile(new URL('../sharpy.activity.json', import.meta.url), 'utf8'));
const activity = openActivity(manifest);
const counter = new Counter();
console.log({ activity, counter: [counter.value, counter.increment(), counter.increment()] });
