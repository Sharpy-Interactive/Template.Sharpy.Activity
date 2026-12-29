import activities from '/sdk/activities.js';
import activityWorker from '/sdk/activity-worker.js';

const element = id => document.getElementById(id);
let active = null;
let generation = 0;
const close = () => {
  generation++;
  if (active) {
    clearTimeout(active.timer);
    active.session.close();
    active.worker.terminate();
  }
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
    const view = element('view').value;
    if (!activity.getViews().includes(view)) return fail('This view is not declared in the activity manifest.');
    const session = activityWorker.createViewSession({ activityId: activity.getId(), view });
    let worker;
    try { worker = new Worker('/' + activity.getEntrypoint(), { name: activity.getId() }); }
    catch { session.close(); return fail('Worker could not be started.'); }
    const running = { worker, session, timer: null };
    active = running;
    element('error').textContent = '';
    element('status').textContent = 'Waiting for first render…';
    let renderRevision = 0;
    const current = () => currentGeneration === generation && active === running;
    running.timer = setTimeout(() => { if (current() && !renderRevision) fail('Worker did not render within 5 seconds.'); }, 5000);
    worker.addEventListener('error', () => { if (current()) fail('Worker execution failed.'); });
    worker.addEventListener('messageerror', () => { if (current()) fail('Worker message could not be decoded.'); });
    worker.addEventListener('message', event => {
      if (!current()) return;
      const view = session.receive(event.data);
      if (!view) return fail('Worker sent a message outside the supported protocol.');
      clearTimeout(running.timer);
      element('status').textContent = 'Running verified artifact';
      const revision = ++renderRevision;
      element('activity').replaceChildren(buildNode(view, id => {
        if (!current() || revision !== renderRevision) return;
        const event = session.press(id);
        if (event) worker.postMessage(event);
      }));
    });
    worker.postMessage(session.getInitMessage());
  }
  element('locale').addEventListener('change', metadata);
  element('view').addEventListener('change', launch);
  window.addEventListener('pagehide', close);
  metadata();
  launch();
} catch {
  fail('Could not load the activity artifact. Run npm run build and restart the preview.');
}
