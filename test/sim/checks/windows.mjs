// The client's own windows, at work in the real hub.
import assert from 'node:assert/strict';
import { inHub } from '../hub-page.mjs';

export default [
  ['the hub can close the client\'s windows', inHub({}, {}, async (hub) => {
    assert.equal(await hub.eval(async () => {
      const { closeWindow } = await import('/plugin/core/client-ui.js');
      const part = document.createElement('p');
      window.sim.windows.add({ data: { contents: part, okText: 'OK' } });
      return closeWindow(part) && !part.isConnected;
    }), true);
  })],
];
