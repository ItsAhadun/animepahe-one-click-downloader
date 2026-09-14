// Submit only a validated download token, and only inside an authorized helper.
(async () => {
  const allowed = await chrome.runtime.sendMessage({ type: 'APD_HELPER', stage: 'kwik' }).catch(() => null);
  if (!allowed || !allowed.ok) return;
  const CFG = globalThis.APD_CONFIG;
  const t0 = Date.now();
  function validate(form) {
    try {
      const action = new URL(form.getAttribute('action') || '', location.href);
      if (action.origin !== location.origin || action.protocol !== 'https:' ||
          action.username || action.password || action.search || action.hash ||
          !/^\/d\/[A-Za-z0-9_-]+$/.test(action.pathname) ||
          (form.getAttribute('method') || '').toLowerCase() !== 'post' ||
          !['', '_self'].includes(form.getAttribute('target') || '')) return null;
      const fields = Array.from(form.elements).filter(el => el.name && !el.disabled);
      if (fields.length !== 1 || fields[0].tagName !== 'INPUT' ||
          fields[0].type !== 'hidden' || fields[0].name !== '_token' ||
          !fields[0].value || fields[0].value.length > 4096) return null;
      return { action: action.href, token: fields[0].value };
    } catch { return null; }
  }
  async function poll() {
    const forms = Array.from(document.forms).filter(form => validate(form));
    if (forms.length === 1) {
      const reply = await chrome.runtime.sendMessage({ type: 'APD_KWIK_READY' }).catch(() => null);
      if (!reply || !reply.ok) return;
      const data = validate(forms[0]);
      if (!data) return;
      const clean = document.createElement('form');
      clean.method = 'POST'; clean.action = data.action; clean.target = '_self';
      const input = document.createElement('input');
      input.type = 'hidden'; input.name = '_token'; input.value = data.token;
      clean.appendChild(input);
      document.documentElement.appendChild(clean);
      HTMLFormElement.prototype.submit.call(clean);
      return;
    }
    if (Date.now() - t0 > CFG.behavior.kwikMaxWaitMs) {
      await chrome.runtime.sendMessage({ type: 'APD_FAIL' }).catch(() => null);
      return;
    }
    setTimeout(poll, CFG.behavior.kwikScanIntervalMs);
  }
  await poll();
})();
