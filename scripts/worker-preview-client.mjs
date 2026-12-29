import activities from '/sdk/activities.js';
import { parseActivityWorkerMessage } from '/sdk/activity-worker.js';

const element = id => document.getElementById(id);
let active = null;
let generation = 0;
const close = () => {
  generation++;
  active?.terminate();
  active = null;
  element('activity').replaceChildren();
};
const fail = message => {
  close();
  element('status').textContent = 'Stopped';
  element('error').textContent = message;
};
function buildNode(node, press) {
  const tag = { heading: 'h2', text: 'p', row: 'div', stack: 'div', button: 'button' }[node.type];
  const result = document.createElement(tag);
  if (node.type === 'row' || node.type === 'stack') {
    result.className = 'activity-' + node.type;
    result.append(...node.children.map(child => buildNode(child, press)));
  } else if (node.type === 'button') {
    result.type = 'button';
    result.textContent = node.label;
    result.disabled = Boolean(node.disabled);
    if (!result.disabled) result.addEventListener('click', () => press(node.id));
  } else result.textContent = node.text;
  return result;
}

try {
  const response = await fetch('/sharpy.activity.json');
  if (!response.ok) throw new Error('manifest_missing');
  const activity = activities.openManifest(await response.json());
  function metadata() {
    const locale = element('locale').value;
    element('name').textContent = activity.getName(locale);
    element('description').textContent = activity.getDescription(locale);
  }
  for (const view of activity.getViews()) {
    const option = document.createElement('option');
    option.value = option.textContent = view;
    element('view').append(option);
  }
  function launch() {
    close();
    const currentGeneration = generation;
    const worker = new Worker('/' + activity.getEntrypoint(), { name: activity.getId() });
    active = worker;
    element('error').textContent = '';
    element('status').textContent = 'Waiting for first render…';
    let renderRevision = 0;
    const current = () => currentGeneration === generation && active === worker;
    const timer = setTimeout(() => { if (current() && !renderRevision) fail('Worker did not render within 5 seconds.'); }, 5000);
    worker.addEventListener('error', () => { if (current()) fail('Worker execution failed.'); });
    worker.addEventListener('messageerror', () => { if (current()) fail('Worker message could not be decoded.'); });
    worker.addEventListener('message', event => {
      if (!current()) return;
      const message = parseActivityWorkerMessage(event.data);
      if (!message) return fail('Worker sent a message outside the supported protocol.');
      clearTimeout(timer);
      element('status').textContent = 'Running verified artifact';
      const revision = ++renderRevision;
      element('activity').replaceChildren(buildNode(message.view, id => {
        if (current() && revision === renderRevision) worker.postMessage({ kind: 'event', id, action: 'press' });
      }));
    });
    worker.postMessage({ kind: 'init', context: { activityId: activity.getId(), view: element('view').value } });
  }
  element('locale').addEventListener('change', metadata);
  element('view').addEventListener('change', launch);
  window.addEventListener('pagehide', close);
  metadata();
  launch();
} catch {
  fail('Could not load the activity artifact. Run npm run build and restart the preview.');
}
