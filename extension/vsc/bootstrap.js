(() => {
  'use strict';

  const VSC = (window.VSC = window.VSC || {});
  const CONFIG = VSC.CONFIG;

  let lastUrl = location.href;
  let throttleTimer = null;
  const observers = [];

  function isAllActivityPage() {
    const p = location.pathname || '';
    return p.includes('/recent-activity');
  }

  // ✅ All Activity hydration helper: LinkedIn hydrates late + in chunks
  let allActivityTickTimer = null;
  function startAllActivityHydrationTicks(tag) {
    if (!isAllActivityPage()) return;

    if (allActivityTickTimer) {
      clearInterval(allActivityTickTimer);
      allActivityTickTimer = null;
    }

    const startedAt = Date.now();
    const startInjected = VSC.stats.totalInjected;

    allActivityTickTimer = setInterval(() => {
      // stop after ~25s
      if (Date.now() - startedAt > 25000) {
        clearInterval(allActivityTickTimer);
        allActivityTickTimer = null;
        return;
      }

      scan(`allActivityTick:${tag}`);

      // stop early if we injected anything new
      if (VSC.stats.totalInjected > startInjected) {
        clearInterval(allActivityTickTimer);
        allActivityTickTimer = null;
      }
    }, 1000);
  }

  function scan(reason = 'scan') {
    try {
      if (!VSC.shouldRunHere()) return;

      VSC.ensureOverlay();

      VSC.stats.scans += 1;
      VSC.stats.lastReason = reason;
      VSC.stats.lastUrl = location.href;
      VSC.stats.lastSkipReasons = {};
      VSC.stats.lastError = null;

      const bars = VSC.findPostActionBars();
      VSC.stats.foundCandidates = bars.length;

      let injected = 0;
      for (const bar of bars) if (VSC.injectIntoActionBar(bar)) injected += 1;

      VSC.stats.lastInjected = injected;
      VSC.stats.totalInjected += injected;
      VSC.publishStats();

      if (VSC.dbgOn() || injected) VSC.log('scan', { reason, candidates: bars.length, injected });
    } catch (e) {
      VSC.stats.lastError = String(e && e.message ? e.message : e);
      VSC.publishStats();
      console.error('[VSC] scan error:', e);
    }
  }

  function throttledScan(reason) {
    if (throttleTimer) return;
    throttleTimer = setTimeout(() => {
      throttleTimer = null;
      scan(reason);
    }, CONFIG.THROTTLE_MS);
  }

  function pulseScan(reason) {
    const start = Date.now();
    const injectedAtStart = VSC.stats.totalInjected;

    const timer = setInterval(() => {
      scan(`pulse:${reason}`);
      if (VSC.stats.totalInjected > injectedAtStart) clearInterval(timer);
      if (Date.now() - start > CONFIG.PULSE_DURATION_MS) clearInterval(timer);
    }, CONFIG.PULSE_MS);
  }

  function delayedRescan(tag) {
    setTimeout(() => scan(`delay:${tag}+300ms`), 300);
    setTimeout(() => scan(`delay:${tag}+1000ms`), 1000);
    setTimeout(() => scan(`delay:${tag}+2500ms`), 2500);
    setTimeout(() => scan(`delay:${tag}+5000ms`), 5000);
    setTimeout(() => scan(`delay:${tag}+9000ms`), 9000);

    // ✅ All Activity ONLY: LinkedIn often hydrates late here.
    if (isAllActivityPage()) {
      setTimeout(() => scan(`delay:${tag}+15000ms`), 15000);
      setTimeout(() => scan(`delay:${tag}+25000ms`), 25000);
      // ✅ Extra: 1s ticks for up to ~25s (stops early if injection happens)
      startAllActivityHydrationTicks(tag);
    }
  }

  function handleUrlChange(source) {
    if (location.href === lastUrl) return;
    lastUrl = location.href;

    scan(`nav:${source}`);
    delayedRescan(source);
    pulseScan(`nav:${source}`);

    if (isAllActivityPage()) startAllActivityHydrationTicks(`nav:${source}`);
  }

  function patchHistory() {
    const push = history.pushState;
    const rep = history.replaceState;

    history.pushState = function (...args) {
      push.apply(this, args);
      handleUrlChange('pushState');
    };
    history.replaceState = function (...args) {
      rep.apply(this, args);
      handleUrlChange('replaceState');
    };
    window.addEventListener('popstate', () => handleUrlChange('popstate'));
  }

  function clearObservers() {
    while (observers.length) {
      try {
        observers.pop().disconnect();
      } catch {}
    }
  }

  function observeDocument(doc, label) {
    try {
      const root = doc.body || doc.documentElement;
      if (!root) return;

      const mo = new MutationObserver(() => throttledScan(`mutation:${label}`));
      mo.observe(root, { childList: true, subtree: true, attributes: true });
      observers.push(mo);
    } catch {}
  }

  function attachObservers() {
    clearObservers();
    observeDocument(document, 'top');

    const frames = Array.from(document.querySelectorAll('iframe'));
    for (const f of frames) {
      try {
        if (f.contentDocument) observeDocument(f.contentDocument, 'iframe');
      } catch {}
      try {
        f.addEventListener('load', () => {
          attachObservers();
          scan('iframeLoaded');
          delayedRescan('iframeLoaded');
          pulseScan('iframeLoaded');
        });
      } catch {}
    }

    VSC.stats.observedRoots = observers.length;
    VSC.publishStats();
  }

  function init() {
    console.log('✅ VSC CONTENT SCRIPT LOADED (Modular, MS3 frozen + MS5 insert)', Date.now(), location.href);
    patchHistory();
    attachObservers();

    scan('init');
    delayedRescan('init');
    pulseScan('init');

    // ✅ Extra safety: when tab regains focus, All Activity often finishes rendering
    window.addEventListener('focus', () => {
      if (isAllActivityPage()) {
        delayedRescan('focus');
        startAllActivityHydrationTicks('focus');
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && isAllActivityPage()) {
        delayedRescan('visible');
        startAllActivityHydrationTicks('visible');
      }
    });

    if (isAllActivityPage()) startAllActivityHydrationTicks('init');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
