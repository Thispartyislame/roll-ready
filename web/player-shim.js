// The player view inside the web app's full-screen layer. It gets the same small `window.table`
// vocabulary as the desktop player window, carried by messages to and from the GM page.
(() => {
  const handlers = { state: [], media: [] };
  let pending = null;
  const send = (m) => parent.postMessage(m, location.origin);
  window.addEventListener('message', (e) => {
    if (e.source !== parent || e.origin !== location.origin || !e.data) return;
    if (e.data.type === 'state') { if (pending) { pending(e.data.state); pending = null; } handlers.state.forEach((cb) => cb(e.data.state)); }
    else if (e.data.type === 'media') {
      const m = e.data.media;
      handlers.media.forEach((cb) => cb(m && m.blob ? { ...m, url: URL.createObjectURL(m.blob) } : m && m.update ? m : null));
    }
  });
  window.table = {
    clipAudio: (node) => { try { return parent.dm?.clipAudio?.(node) || null; } catch { return null; } },
    get: () => new Promise((ok) => { pending = ok; send({ type: 'get' }); }),
    onState: (cb) => handlers.state.push(cb),
    toggleFullscreen: () => send({ type: 'full' }),
    setTheme: (theme) => send({ type: 'theme', theme }),
    onMedia: (cb) => handlers.media.push(cb),
    mediaEnded: (token) => send({ type: 'ended', token }),
  };
  // Full screen is only offered where the device allows it (not on iPhone).
  document.addEventListener('DOMContentLoaded', () => { if (!parent.document.fullscreenEnabled) document.getElementById('full')?.setAttribute('hidden', ''); });
})();
