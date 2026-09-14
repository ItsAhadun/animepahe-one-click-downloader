// Runs on animepahe /play/* pages.
// Intercepts clicks on the existing Download options (the <a href="https://pahe.win/..."> anchors)
// and hands the URL to the service worker, which walks pahe.win -> kwik -> .mp4 in a helper tab.
// A live progress toast narrates each stage so the user can see it's working during the ~few seconds
// the redirect chain takes.
(() => {
  const CFG = globalThis.APD_CONFIG;
  const optionSelector = CFG.selectors.play.option;

  // Capture phase so we run before the site's own handlers and before the anchor navigates.
  document.addEventListener(
    'click',
    (e) => {
      const a = e.target.closest(optionSelector);
      if (!a || !e.isTrusted || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      showStatus('starting');
      chrome.runtime.sendMessage(
        { type: 'APD_START', paheUrl: a.href, label: (a.textContent || '').trim() },
        () => void chrome.runtime.lastError // ignore "receiving end" while the SW wakes
      );
    },
    true
  );

  // Live stage updates pushed back from the service worker.
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.type !== 'APD_STATUS') return;
    showStatus(msg.state, msg.detail);
  });

  // state -> [text, kind]. kind 'progress' shows a spinner and stays until the next update;
  // 'ok'/'warn' show an icon and auto-hide.
  const STATES = {
    starting: ['Starting…', 'progress'],
    opening: ['Opening download page…', 'progress'],
    resolving: ['Got the link — loading download page…', 'progress'],
    submitting: ['Sending to your downloads…', 'progress'],
    started: ['Download started', 'ok'],
    downloading: ['Downloading', 'ok'], // detail = filename
    manual: ['Couldn’t finish automatically — opened the page so you can click Download', 'warn'],
  };

  function showStatus(state, detail) {
    const [text, kind] = STATES[state] || [String(state), 'progress'];
    toast(detail ? text + ' ' + detail : text, kind);
  }

  // --- progress toast (built in the page DOM; a <style> carries the spinner keyframes) ---
  let toastEl, iconEl, textEl, hideTimer;
  let styleInjected = false;
  function ensureToast() {
    if (!styleInjected) {
      const st = document.createElement('style');
      st.textContent =
        '@keyframes apd-spin{to{transform:rotate(360deg)}}' +
        '#apd-toast{position:fixed;z-index:2147483647;right:16px;bottom:16px;display:flex;' +
        'align-items:center;gap:10px;max-width:360px;padding:11px 15px;border-radius:10px;' +
        'font:500 13px/1.45 system-ui,-apple-system,sans-serif;color:#fff;' +
        'box-shadow:0 6px 20px rgba(0,0,0,.4);transition:opacity .25s;opacity:0}' +
        '#apd-toast .apd-sp{width:15px;height:15px;border:2px solid rgba(255,255,255,.35);' +
        'border-top-color:#fff;border-radius:50%;animation:apd-spin .7s linear infinite;flex:0 0 auto}' +
        '#apd-toast .apd-ico{font-size:15px;line-height:1;flex:0 0 auto}';
      (document.head || document.documentElement).appendChild(st);
      styleInjected = true;
    }
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.id = 'apd-toast';
      iconEl = document.createElement('span');
      textEl = document.createElement('span');
      toastEl.append(iconEl, textEl);
      (document.body || document.documentElement).appendChild(toastEl);
    }
  }
  function toast(text, kind) {
    ensureToast();
    toastEl.style.background =
      { progress: '#2b6cb0', ok: '#2f855a', warn: '#c05621' }[kind] || '#2b6cb0';
    textEl.textContent = text;
    if (kind === 'progress') {
      iconEl.className = 'apd-sp';
      iconEl.textContent = '';
    } else {
      iconEl.className = 'apd-ico';
      iconEl.textContent = kind === 'ok' ? '✓' : '⚠';
    }
    toastEl.style.opacity = '1';
    clearTimeout(hideTimer);
    if (kind !== 'progress') {
      hideTimer = setTimeout(() => {
        if (toastEl) toastEl.style.opacity = '0';
      }, kind === 'warn' ? 9000 : 5000);
    }
  }
})();
