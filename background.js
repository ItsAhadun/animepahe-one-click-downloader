importScripts('config.js');
const CFG = globalThis.APD_CONFIG;
const KEY = 'apd_requests';
let pending = Promise.resolve();
function serial(fn) {
  const result = pending.then(fn);
  pending = result.catch(() => {});
  return result;
}
const read = async () => (await chrome.storage.session.get(KEY))[KEY] || {};
const write = value => chrome.storage.session.set({ [KEY]: value });
function parsed(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port ? u : null;
  } catch { return null; }
}
function play(value) {
  const u = parsed(value);
  return !!u && CFG.animepaheTlds.some(tld => u.hostname === 'animepahe.' + tld) && u.pathname.startsWith('/play/');
}
function pahe(value) {
  const u = parsed(value);
  return !!u && u.hostname === 'pahe.win';
}
function kwik(value) {
  const u = parsed(value);
  return !!u && ['kwik.cx', 'kwik.si'].includes(u.hostname) && /^\/f\/[A-Za-z0-9_-]+$/.test(u.pathname) && !u.search && !u.hash;
}
async function notify(entry, state) {
  try {
    await chrome.tabs.sendMessage(entry.originTabId, { type: 'APD_STATUS', state }, { documentId: entry.originDocumentId });
  } catch { /* Origin document has closed or navigated. */ }
}
async function finish(id, manual) {
  const reg = await read();
  const entry = reg[id];
  if (!entry) return;
  delete reg[id];
  await write(reg);
  await chrome.alarms.clear('apd:' + id);
  if (manual) await notify(entry, 'manual');
  try {
    if (manual) await chrome.tabs.update(Number(id), { active: true });
    else await chrome.tabs.remove(Number(id));
  } catch { /* Already closed. */ }
}
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  serial(async () => {
    if (!msg || sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.tab || !sender.documentId) return { ok: false };
    if (msg.type === 'APD_START') {
      if (!play(sender.url) || !pahe(msg.paheUrl)) return { ok: false };
      const reg = await read();
      if (Object.keys(reg).length >= 10) return { ok: false };
      const tab = await chrome.tabs.create({ url: msg.paheUrl, active: false });
      const entry = { originTabId: sender.tab.id, originDocumentId: sender.documentId, state: 'pahe', paheUrl: msg.paheUrl };
      reg[tab.id] = entry;
      await write(reg);
      await chrome.alarms.create('apd:' + tab.id, { when: Date.now() + CFG.behavior.overallTimeoutMs });
      await notify(entry, 'opening');
      return { ok: true };
    }
    const reg = await read();
    const entry = reg[sender.tab.id];
    if (!entry) return { ok: false };
    const onPahe = pahe(sender.url) && sender.url === entry.paheUrl;
    const onKwik = kwik(sender.url) && sender.url === entry.kwikUrl;
    if (msg.type === 'APD_HELPER') {
      if (msg.stage === 'pahe' && onPahe && entry.state === 'pahe') return { ok: true };
      if (msg.stage === 'kwik' && onKwik && entry.state === 'resolving') {
        entry.kwikDocumentId = sender.documentId;
        entry.state = 'kwik';
        await write(reg);
        return { ok: true };
      }
    }
    if (msg.type === 'APD_PROGRESS' && onPahe && entry.state === 'pahe' && kwik(msg.url)) {
      entry.state = 'resolving';
      entry.kwikUrl = msg.url;
      await write(reg);
      await notify(entry, 'resolving');
      return { ok: true };
    }
    if (msg.type === 'APD_KWIK_READY' && onKwik && entry.state === 'kwik' && entry.kwikDocumentId === sender.documentId) {
      entry.state = 'submitted';
      await write(reg);
      await notify(entry, 'submitting');
      return { ok: true };
    }
    if (msg.type === 'APD_FAIL' && (onPahe || onKwik)) await finish(sender.tab.id, true);
    return { ok: false };
  }).then(respond, () => respond({ ok: false }));
  return true;
});
// Never inspect or publish filenames. Require an exact helper referrer.
chrome.downloads.onCreated.addListener(item => {
  serial(async () => {
    if (!parsed(item.url) || item.mime !== 'video/mp4') return;
    const reg = await read();
    const matches = Object.entries(reg).filter(([, e]) => e.state === 'submitted' && e.kwikUrl === item.referrer);
    if (matches.length !== 1) return;
    const [id, entry] = matches[0];
    entry.downloadId = item.id;
    entry.state = 'downloading';
    await write(reg);
    await chrome.alarms.clear('apd:' + id);
    await notify(entry, 'started');
  }).catch(() => {});
});
chrome.downloads.onChanged.addListener(delta => {
  serial(async () => {
    if (!delta.state || !['complete', 'interrupted'].includes(delta.state.current)) return;
    const found = Object.entries(await read()).find(([, e]) => e.downloadId === delta.id);
    if (found) await finish(found[0], delta.state.current === 'interrupted');
  }).catch(() => {});
});
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name.startsWith('apd:')) serial(() => finish(alarm.name.slice(4), true)).catch(() => {});
});
chrome.tabs.onRemoved.addListener(id => {
  serial(async () => {
    const reg = await read();
    delete reg[id];
    await write(reg);
    await chrome.alarms.clear('apd:' + id);
  }).catch(() => {});
});
