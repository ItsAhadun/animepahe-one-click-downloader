// Runs on pahe.win interstitial pages (inside the hidden helper tab).
// The countdown there is client-side only, so instead of waiting we read the kwik URL out of the
// page (anchor href first, then any <script>/HTML) and navigate straight to it. We go to the URL
// as-found (the kwik /f/ "file" page, which itself carries the DOWNLOAD form) rather than rewriting
// to /d/ — /d/ is the form's POST target and visiting it via GET can fail.
(async () => {
  const allowed = await chrome.runtime.sendMessage({ type: 'APD_HELPER', stage: 'pahe' }).catch(() => null);
  if (!allowed || !allowed.ok) return;
  const CFG = globalThis.APD_CONFIG;
  const KWIK_RE = CFG.kwikRe;
  const t0 = Date.now();

  function findKwikUrl() {
    // The "Continue" button's href is the kwik URL. Scan all anchors for a kwik href first (most
    // reliable — the interstitial's other buttons like Login would otherwise mislead a class
    // selector), then fall back to scanning <script> tags and the raw HTML.
    for (const a of document.querySelectorAll('a[href]')) {
      const m = (a.href || '').match(KWIK_RE);
      if (m) return m[0];
    }
    for (const s of document.querySelectorAll('script')) {
      const m = (s.textContent || '').match(KWIK_RE);
      if (m) return m[0];
    }
    const m = document.documentElement.innerHTML.match(KWIK_RE);
    return m ? m[0] : null;
  }

  (async function poll() {
    const url = findKwikUrl();
    if (url) {
      const reply = await chrome.runtime.sendMessage({ type: 'APD_PROGRESS', stage: 'resolving', url }).catch(() => null);
      if (!reply || !reply.ok) return;
      location.href = url; // navigate the helper tab to the kwik file page (carries the DOWNLOAD form)
      return;
    }
    if (Date.now() - t0 > CFG.behavior.paheMaxWaitMs) {
      chrome.runtime.sendMessage({ type: 'APD_FAIL', stage: 'pahe' }, () => void chrome.runtime.lastError);
      return;
    }
    setTimeout(poll, CFG.behavior.paheScanIntervalMs);
  })();
})();
