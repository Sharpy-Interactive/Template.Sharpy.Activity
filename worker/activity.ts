import activityWorker, { type ActivityWorkerApp, type ActivityWorkerTransport } from '@sharpichka/sdk/activity-worker';
import manifest from '../sharpy.activity.json' with { type: 'json' };
import { Counter } from '../src/activity.js';
import { localCounterProgress, localCounterTarget, localCounterTitle } from '../src/local-achievements.js';

/** The host sends only the protocol's activity/view context and button events. */
const port: ActivityWorkerTransport = {
  postMessage: message => self.postMessage(message),
  onmessage: null,
};
self.addEventListener('message', event => {
  if ('data' in event) port.onmessage?.({ data: event.data });
});

const worker = activityWorker;
const counter = new Counter();
function render(app: ActivityWorkerApp) {
  const localGoal = localCounterProgress(counter.value);
  app.render(worker.view().addHeading(manifest.name.en)
    .addText(String(counter.value)).addNode(worker.view('row')
      .addButton('increment', '+1', counter.value >= 1000).addButton('reset', 'Reset'))
    .addText('Local demo only · ' + localCounterTitle + ': ' + localGoal.progress + '/' + localCounterTarget +
      (localGoal.completed ? ' (goal reached)' : '')));
}
worker.createApp(port, {
  onInit(_, app) { render(app); },
  onPress(id, app) {
    if (id === 'increment') counter.increment();
    else if (id === 'reset') counter.reset();
    render(app);
  },
});
