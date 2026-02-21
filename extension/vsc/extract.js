(() => {
  'use strict';

  const VSC = (window.VSC = window.VSC || {});
  const CONFIG = VSC.CONFIG;

  // ============================================================
  // 🔒 MILESTONE 3 (FROZEN) — DO NOT REFACTOR THIS LOGIC
  // ============================================================
  VSC.extractPostText = function extractPostText(containerEl) {
    const seeMoreSelectors = [
      'button.see-more',
      '.see-more-less-toggle',
      'button[aria-label*="See more"]',
      'button[aria-label*="see more"]',
      '.feed-shared-inline-show-more-text button',
      '[data-testid="expandable-text-box"] button'
    ];

    for (const sel of seeMoreSelectors) {
      try {
        containerEl.querySelectorAll(sel).forEach((b) => {
          try {
            if (b && b.offsetParent !== null) b.click();
          } catch {}
        });
      } catch {}
    }

    function normalizeKeepNewlines(input) {
      let t = String(input || '');
      t = t.replace(/\u00A0/g, ' ');
      t = t.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      t = t
        .split('\n')
        .map((line) => line.replace(/[ \t]+/g, ' ').trim())
        .join('\n');
      t = t.replace(/\n{3,}/g, '\n\n');
      return t.trim();
    }

    // BEST: expandable full text
    try {
      const expandable = containerEl.querySelector('[data-testid="expandable-text-box"]');
      if (expandable) {
        const full = normalizeKeepNewlines(expandable.innerText || expandable.textContent || '');
        if (full.length >= CONFIG.MIN_TEXT_LEN) return { success: true, text: full };
      }
    } catch {}

    // fallback selectors
    const textSelectors = [
      '.feed-shared-update-v2__description',
      '.feed-shared-text',
      '.feed-shared-inline-show-more-text',
      '.update-components-text',
      '.break-words',
      'span[dir="ltr"]'
    ];

    for (const sel of textSelectors) {
      try {
        const el = containerEl.querySelector(sel);
        if (!el) continue;

        const text = normalizeKeepNewlines(el.innerText || el.textContent || '');
        if (text.length >= CONFIG.MIN_TEXT_LEN) return { success: true, text };
      } catch {}
    }

    // last resort
    const raw = (containerEl.innerText || '').trim();
    if (raw.length >= CONFIG.MIN_TEXT_LEN) {
      const lines = raw
        .split('\n')
        .map((s) => s.trim())
        .filter((s) => s.length >= 20);
      if (lines.length) {
        const longest = lines.reduce((a, b) => (a.length > b.length ? a : b), '');
        return { success: true, text: longest.slice(0, CONFIG.MAX_FALLBACK_LEN), fallback: true };
      }
      return { success: true, text: raw.slice(0, CONFIG.MAX_FALLBACK_LEN), fallback: true };
    }

    return { success: false, error: 'Could not extract post text.' };
  };
})();
