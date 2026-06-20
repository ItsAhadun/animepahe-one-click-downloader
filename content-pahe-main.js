// Runs in the page's MAIN world at document_start on pahe.win, so it can override the page's own
// window.open before any ad scripts call it. Neutralizes pop-under/pop-up ads the interstitial may
// spawn. Pure defense-in-depth — harmless if the page never opens a popup.
(() => {
  try {
    window.open = function () {
      return null;
    };
  } catch (e) {
    /* ignore */
  }
})();
