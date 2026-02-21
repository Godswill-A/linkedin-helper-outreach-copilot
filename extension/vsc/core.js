(() => {
  'use strict';

  const VSC = (window.VSC = window.VSC || {});

  VSC.dbgOn = () => document.documentElement.getAttribute('data-vsc-debug') === '1';
  VSC.log = (...args) => VSC.dbgOn() && console.log('[VSC]', ...args);

  VSC.CONFIG = {
  BUTTON_CLASS: 'vsc-suggest-action',
  WRAPPER_CLASS: 'vsc-action-wrapper',
  INJECTED_ATTR: 'data-vsc-suggest-injected',

  SUPABASE_URL: "https://ebbniohosjybubpqxsxh.supabase.co",

  // ✅ Use this (Legacy anon key) for apikey + supabase-js clients
  SUPABASE_ANON_KEY: "sb_publishable_b-lk9jRRy-ta5oUnQxXRAA_ylkp1ZtC",

  // Optional: keep if you want, but do NOT use it for auth.getUser validation
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_b-lk9jRRy-ta5oUnQxXRAA_ylkp1ZtC",

  THROTTLE_MS: 350,
  PULSE_MS: 500,
  PULSE_DURATION_MS: 16000,

  MIN_TEXT_LEN: 10,
  MAX_FALLBACK_LEN: 2500,

  OVERLAY_ID: 'vsc-overlay-root',
  OVERLAY_WIDTH: 520,

  INSERT_POLL_MS: 150,
  INSERT_TIMEOUT_MS: 3500,
  INSERT_COOLDOWN_MS: 600,

  AI_ENABLED: false,
  AI_PROXY_BASE_URL: ""
};


  VSC.stats = {
    loadedAt: Date.now(),
    scans: 0,
    foundCandidates: 0,
    lastInjected: 0,
    totalInjected: 0,
    lastReason: '',
    lastUrl: location.href,
    lastSkipReasons: {},
    lastError: null,
    observedRoots: 0
  };

  VSC.publishStats = function publishStats() {
    try {
      document.documentElement.setAttribute(
        'data-vsc-stats',
        JSON.stringify({
          loadedAt: VSC.stats.loadedAt,
          scans: VSC.stats.scans,
          foundCandidates: VSC.stats.foundCandidates,
          lastInjected: VSC.stats.lastInjected,
          totalInjected: VSC.stats.totalInjected,
          lastReason: VSC.stats.lastReason,
          lastUrl: VSC.stats.lastUrl,
          lastSkipReasons: VSC.stats.lastSkipReasons,
          lastError: VSC.stats.lastError,
          observedRoots: VSC.stats.observedRoots
        })
      );
    } catch {}
  };

  VSC.bumpSkip = function bumpSkip(reason) {
    VSC.stats.lastSkipReasons[reason] = (VSC.stats.lastSkipReasons[reason] || 0) + 1;
    return false;
  };

  VSC.shouldRunHere = function shouldRunHere() {
    const p = location.pathname;
    return (
      p === '/feed' ||
      p.startsWith('/feed/') ||
      p.startsWith('/feed/update/') ||
      p.includes('/posts/') ||
      p.includes('/update/') ||
      p.includes('/recent-activity') ||
      p.startsWith('/in/')
    );
  };

  VSC.isFeedHome = function isFeedHome() {
    const p = location.pathname;
    return p === '/feed' || p === '/feed/';
  };

  VSC.getLayoutMode = function getLayoutMode() {
    return VSC.isFeedHome() ? 'stacked' : 'inline';
  };

  VSC.toast = function toast(msg) {
    try {
      const id = 'vsc-toast';
      let el = document.getElementById(id);
      if (!el) {
        el = document.createElement('div');
        el.id = id;
        el.style.position = 'fixed';
        el.style.zIndex = '2147483647';
        el.style.left = '16px';
        el.style.bottom = '16px';
        el.style.maxWidth = '360px';
        el.style.padding = '10px 12px';
        el.style.borderRadius = '10px';
        el.style.background = 'rgba(0,0,0,0.80)';
        el.style.color = '#fff';
        el.style.fontSize = '13px';
        el.style.fontWeight = '600';
        el.style.boxShadow = '0 6px 20px rgba(0,0,0,0.25)';
        el.style.pointerEvents = 'none';
        el.style.opacity = '0';
        el.style.transition = 'opacity 180ms ease';
        document.body.appendChild(el);
      }
      el.textContent = msg;
      el.style.opacity = '1';
      setTimeout(() => (el.style.opacity = '0'), 2200);
    } catch {}
  };

  VSC.escapeHtml = function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = String(text || '');
    return div.innerHTML;
  };

  // Display-only cleanup (do NOT reformat)
  VSC.sanitizeForDisplay = function sanitizeForDisplay(text) {
    let t = String(text || '');
    t = t.replace(/\s*(…|\.\.\.)\s*more\s*$/i, '');
    t = t.replace(/\s*see\s*more\s*$/i, '');
    t = t.replace(/\n\s*(…|\.\.\.)\s*more\s*$/i, '\n');
    t = t.replace(/\n\s*see\s*more\s*$/i, '\n');
    return t.trim();
  };

  // UI shared state
  VSC.UI = {
    root: null,
    postTextEl: null,
    toneSelectEl: null,
    generateBtnEl: null,
    suggestionsSectionEl: null,
    suggestionsListEl: null,
    editSectionEl: null,
    editTextEl: null,
    insertBtnEl: null,
    resetBtnEl: null,
    charCountEl: null,
    statusEl: null,

    // MS5 state
    selectedIndex: null,
    originalSelectedText: '',
    currentPost: {
      containerEl: null,
      actionBarEl: null
    },
    lastInsertAt: 0
  };

  // Small helper: safe message
  VSC.sendOpenWithText = function sendOpenWithText(payload) {
    try {
      chrome.runtime.sendMessage(
        { source: 'content-script', type: 'open-with-text', payload },
        () => {
          const err = chrome.runtime.lastError;
          if (err && VSC.dbgOn()) console.warn('[VSC] sendMessage error:', err.message);
        }
      );
    } catch (e) {
      if (VSC.dbgOn()) console.warn('[VSC] sendMessage threw', e);
    }
  };
})();
