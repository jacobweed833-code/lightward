importScripts('data.js', 'engine.js', 'ai.js');
self.onmessage = (ev) => {
  const { id, state, level } = ev.data;
  try {
    const i = self.LWAI.pick(state, level);
    self.postMessage({ id, i });
  } catch (err) {
    self.postMessage({ id, i: 0, error: String(err && err.stack || err) });
  }
};
