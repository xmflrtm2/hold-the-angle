// Builds the wind loop off the main thread: it is the one sound that takes ~100 ms per channel,
// long enough to make the title screen skip a few frames if it ran between them.
import { renderWindChannel } from './bank.js';

onmessage = e => {
  const x = renderWindChannel(e.data);
  postMessage({ ch: e.data, x }, [x.buffer]);
};
