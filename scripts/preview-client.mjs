import { Counter, openActivity } from '/dist/activity.js';
const get = id => document.getElementById(id);
const counter = new Counter();

try {
  const response = await fetch('/sharpy.activity.json');
  if (!response.ok) throw new Error('manifest_missing');
  const manifest = await response.json();
  function renderMetadata() {
    const data = openActivity(manifest, get('locale').value);
    get('name').textContent = data.name;
    get('description').textContent = data.description;
  }
  function renderCounter() { get('counter').textContent = String(counter.value); }
  get('locale').addEventListener('change', renderMetadata);
  get('increment').addEventListener('click', () => { counter.increment(); renderCounter(); });
  get('reset').addEventListener('click', () => { counter.reset(); renderCounter(); });
  renderMetadata();
  renderCounter();
} catch {
  get('error').textContent = 'The local activity manifest could not be opened.';
  get('increment').disabled = true;
  get('reset').disabled = true;
}
