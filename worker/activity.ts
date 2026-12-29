import activityWorker, { type ActivityWorkerTransport } from '@sharpichka/sdk/activity-worker';
import { Counter } from '../src/activity.js';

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
worker.createApp(port, {
  onInit(_, app) {
    app.render(worker.view().addHeading('Hello counter')
      .addText(String(counter.value)).addNode(worker.view('row')
        .addButton('increment', '+1').addButton('reset', 'Reset')));
  },
  onPress(id, app) {
    if (id === 'increment') counter.increment();
    else if (id === 'reset') counter.reset();
    app.render(worker.view().addHeading('Hello counter')
      .addText(String(counter.value)).addNode(worker.view('row')
        .addButton('increment', '+1', counter.value >= 1000).addButton('reset', 'Reset')));
  },
});
