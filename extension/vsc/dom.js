(() => {
  'use strict';

  const VSC = (window.VSC = window.VSC || {});
  const CONFIG = VSC.CONFIG || {};

  // -----------------------------
  // Debug helpers
  // -----------------------------
  VSC.dbgOn =
    VSC.dbgOn ||
    (() => window.__VSC_DEBUG__ === true || document.documentElement.getAttribute('data-vsc-debug') === '1');
  VSC.log = VSC.log || ((...args) => (VSC.dbgOn() ? console.log('[VSC]', ...args) : void 0));

  // -----------------------------
  // Page gating
  // -----------------------------
  VSC.shouldRunHere = function shouldRunHere() {
    const p = location.pathname || '';
    return (
      p === '/feed' ||
      p === '/feed/' ||
      p.startsWith('/feed/') ||
      p.startsWith('/feed/update/') ||
      p.includes('/posts/') ||
      p.includes('/update/') ||
      p.includes('/recent-activity') ||
      p.startsWith('/in/')
    );
  };

  VSC.isFeedHome = function isFeedHome() {
    const p = location.pathname || '';
    return p === '/feed' || p === '/feed/';
  };

  // stacked only on feed home, inline elsewhere (keeps your established UI behaviour)
  VSC.getLayoutMode = function getLayoutMode() {
    return VSC.isFeedHome() ? 'stacked' : 'inline';
  };

  // -----------------------------
  // Deep DOM helpers (supports iframes + shadow DOM best-effort)
  // -----------------------------
  function getAllRoots() {
    const roots = [document];
    for (const f of document.querySelectorAll('iframe')) {
      try {
        if (f.contentDocument) roots.push(f.contentDocument);
      } catch {}
    }
    return roots;
  }

  function deepWalk(root, visit) {
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (!node) continue;

      if (node instanceof Document) {
        if (node.documentElement) stack.push(node.documentElement);
        continue;
      }

      if (node instanceof ShadowRoot || node instanceof DocumentFragment) {
        const kids = node.children || [];
        for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
        continue;
      }

      if (node instanceof Element) {
        visit(node);
        if (node.shadowRoot) stack.push(node.shadowRoot);
        const kids = node.children || [];
        for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
      }
    }
  }

  VSC.deepQueryAll = function deepQueryAll(selector) {
    const results = [];
    for (const root of getAllRoots()) {
      try {
        root.querySelectorAll(selector).forEach((el) => results.push(el));
      } catch {}
      try {
        deepWalk(root, (el) => {
          try {
            if (el.matches(selector)) results.push(el);
          } catch {}
        });
      } catch {}
    }
    return results;
  };

  // -----------------------------
  // Button label matching (IMPORTANT: include aria-label/title for icon-only cases)
  // -----------------------------
  function cleanText(s) {
    return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function buttonLabel(btn) {
    if (!btn) return '';
    // LinkedIn often uses icon-only buttons + aria-labels
    const t1 = cleanText(btn.innerText || btn.textContent || '');
    const t2 = cleanText(btn.getAttribute('aria-label') || '');
    const t3 = cleanText(btn.getAttribute('title') || '');
    // prefer visible text, but fallback to aria/title
    return t1 || t2 || t3;
  }

  function isActionButton(btn, label) {
    const t = buttonLabel(btn);
    const lbl = cleanText(label);
    // allow "comment" or "comment on ..." etc.
    return t === lbl || t.startsWith(lbl + ' ') || t.includes(lbl);
  }

  VSC.findButtonByLabel = function findButtonByLabel(container, label) {
    try {
      const btns = Array.from(container.querySelectorAll('button'));
      return btns.find((b) => isActionButton(b, label)) || null;
    } catch {
      return null;
    }
  };

  VSC.findButtonByLabels = function findButtonByLabels(container, labels) {
    try {
      const btns = Array.from(container.querySelectorAll('button'));
      return btns.find((b) => labels.some((lbl) => isActionButton(b, lbl))) || null;
    } catch {
      return null;
    }
  };

  // -----------------------------
  // Action bar detection
  // -----------------------------
  // ✅ STRICT matcher for ACTION buttons only (avoids social-counts buttons like "2 comments on ...")
  function isLikelyActionControl(btn, label) {
    if (!btn) return false;

    // Never treat social-counts area as an action bar
    try {
      if (btn.closest('.social-details-social-counts')) return false;
    } catch {}

    const lbl = cleanText(label);

    const visible = cleanText(btn.innerText || btn.textContent || '');
    const aria = cleanText(btn.getAttribute('aria-label') || '');
    const title = cleanText(btn.getAttribute('title') || '');

    const text = visible || aria || title;

    // Exclude count/summary buttons (these caused your issue)
    // Examples:
    // "2 comments on Emma Large’s post"
    // "15 reposts of Emma Large’s post"
    // "91 reactions"
    if (aria.includes(' reactions')) return false;
    if (aria.includes('comments on')) return false;
    if (aria.includes('reposts of')) return false;
    if (aria.includes('likes')) return false;

    // Also exclude obvious social-details classes
    try {
      const cls = (btn.className || '').toString().toLowerCase();
      if (cls.includes('social-details-social-counts')) return false;
      if (cls.includes('social-details-social-counts__')) return false;
    } catch {}

    // Now accept real action controls:
    // - exact label ("comment")
    // - starts with label ("comment", "comment on ...") BUT we already excluded "comments on"
    // - visible text contains label (rare on LI, but safe)
    return text === lbl || text.startsWith(lbl) || visible.includes(lbl);
  }

  function findButtonByLabelStrict(container, label) {
    try {
      const btns = Array.from(container.querySelectorAll('button'));
      return btns.find((b) => isLikelyActionControl(b, label)) || null;
    } catch {
      return null;
    }
  }

  function findButtonByLabelsStrict(container, labels) {
    try {
      const btns = Array.from(container.querySelectorAll('button'));
      return btns.find((b) => labels.some((lbl) => isLikelyActionControl(b, lbl))) || null;
    } catch {
      return null;
    }
  }

  VSC.findPostActionBars = function findPostActionBars() {
    const bars = new Set();

    // Find all possible REAL "comment" buttons (NOT counts)
    const allButtons = VSC.deepQueryAll('button');
    const commentButtons = allButtons.filter((b) => isLikelyActionControl(b, 'comment'));

    for (const commentBtn of commentButtons) {
      let el = commentBtn.parentElement;
      let steps = 0;

      while (el && steps < 12) {
        // Never accept a bar inside social-counts area
        try {
          if (el.closest('.social-details-social-counts')) {
            el = el.parentElement;
            steps++;
            continue;
          }
        } catch {}

        let inMain = false;
        try {
          inMain = !!el.closest('main, [role="main"]');
        } catch {}
        if (!inMain) {
          el = el.parentElement;
          steps++;
          continue;
        }

        let btns = [];
        try {
          btns = Array.from(el.querySelectorAll('button'));
        } catch {}

        // typical LI action bars have a handful of buttons
        if (btns.length < 3 || btns.length > 16) {
          el = el.parentElement;
          steps++;
          continue;
        }

        // ✅ Use strict matching here to avoid selecting count rows
        const likeBtn = findButtonByLabelStrict(el, 'like');
        const commentBtn2 = findButtonByLabelStrict(el, 'comment');
        const repostOrShareBtn = findButtonByLabelsStrict(el, ['repost', 'share']);
        const sendBtn = findButtonByLabelStrict(el, 'send');

        // This combo strongly indicates we're at the ACTION bar (not counts)
        if (likeBtn && commentBtn2 && repostOrShareBtn && sendBtn) {
          bars.add(el);
          break;
        }

        el = el.parentElement;
        steps++;
      }
    }

    return Array.from(bars);
  };

  // -----------------------------
  // Post root / container resolution (CRITICAL FOR FEED EXTRACTION)
  // -----------------------------
  function findFeedPostRootFromActionBar(actionBarEl) {
    // Feed page: action bar sits inside feed-shared-update-v2 / occludable-update etc.
    // These are the safest anchors to avoid extracting the action bar text.
    try {
      return (
        actionBarEl.closest('div.feed-shared-update-v2') ||
        actionBarEl.closest('div.occludable-update') ||
        actionBarEl.closest('article') ||
        actionBarEl.closest('div[data-urn^="urn:li:activity:"]') ||
        actionBarEl.closest('div[data-id^="urn:li:activity:"]') ||
        null
      );
    } catch {
      return null;
    }
  }

  // MS4-style extraction container selection (kept for robustness)
  VSC.findContainerForExtraction = function findContainerForExtraction(actionBarEl) {
    // Prefer strong post roots on feed
    if (VSC.isFeedHome()) {
      const root = findFeedPostRootFromActionBar(actionBarEl);
      if (root) return root;
    }

    // General fallback: climb until we hit a container with meaningful text,
    // but DO NOT stop on the action bar itself.
    let el = actionBarEl;
    let steps = 0;
    while (el && steps < 16) {
      if (el.tagName === 'MAIN') break;

      // Skip the action bar itself and tiny wrappers
      const textLen = cleanText(el.innerText || '').length;
      if (textLen > 120) return el;

      el = el.parentElement;
      steps++;
    }

    // As absolute fallback: use closest article/post root if any
    return findFeedPostRootFromActionBar(actionBarEl) || actionBarEl.closest('article') || actionBarEl;
  };

  // This is what inject.js expects: VSC.findPostRootFromActionBar(actionBarEl)
  VSC.findPostRootFromActionBar = function findPostRootFromActionBar(actionBarEl) {
    if (!actionBarEl) return null;

    // 1) Strongest post roots first
    const strong =
      findFeedPostRootFromActionBar(actionBarEl) ||
      actionBarEl.closest('div[data-urn^="urn:li:activity:"]') ||
      actionBarEl.closest('div[data-id^="urn:li:activity:"]') ||
      actionBarEl.closest('article');

    if (strong) return strong;

    // 2) Fallback to MS4 container heuristic
    return VSC.findContainerForExtraction(actionBarEl);
  };
})();
