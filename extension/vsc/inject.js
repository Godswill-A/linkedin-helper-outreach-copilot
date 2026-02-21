(() => {
  'use strict';

  const VSC = (window.VSC = window.VSC || {});
  const UI = VSC.UI;
  const CONFIG = VSC.CONFIG;

  function messageIconSvg() {
    return `
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path fill="currentColor"
          d="M20 3H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h3v3.5a.5.5 0 0 0 .8.4L12 18h8a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 13H11.6l-.2.1L9 18v-2H4V5h16v11z"/>
      </svg>
    `;
  }

  function applyLinkedInActionStyles(btn, layout) {
    btn.style.display = 'inline-flex';
    btn.style.alignItems = 'center';
    btn.style.justifyContent = 'center';
    btn.style.gap = layout === 'inline' ? '6px' : '2px';
    btn.style.flexDirection = layout === 'inline' ? 'row' : 'column';
    btn.style.border = '0';
    btn.style.outline = 'none';
    btn.style.boxShadow = 'none';
    btn.style.background = 'transparent';
    btn.style.padding = '6px 10px';
    btn.style.borderRadius = '8px';
    btn.style.fontSize = '12px';
    btn.style.fontWeight = '700';
    btn.style.lineHeight = '1.1';
    btn.style.color = 'rgba(0,0,0,0.75)';
    btn.style.cursor = 'pointer';

    btn.addEventListener('mouseenter', () => (btn.style.background = 'rgba(0,0,0,0.06)'));
    btn.addEventListener('mouseleave', () => (btn.style.background = 'transparent'));
  }

  function insertBetweenCommentAndRepost(actionBarEl, wrapperEl) {
    const repostBtn = VSC.findButtonByLabels(actionBarEl, ['repost', 'share']);
    const commentBtn = VSC.findButtonByLabel(actionBarEl, 'comment');

    if (repostBtn && repostBtn.parentNode) {
      repostBtn.parentNode.insertBefore(wrapperEl, repostBtn);
      return true;
    }
    if (commentBtn && commentBtn.parentNode) {
      if (commentBtn.nextSibling) commentBtn.parentNode.insertBefore(wrapperEl, commentBtn.nextSibling);
      else commentBtn.parentNode.appendChild(wrapperEl);
      return true;
    }
    actionBarEl.appendChild(wrapperEl);
    return false;
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function isCommentingBlocked(containerEl) {
    try {
      const root = containerEl || document;
      const block = root.querySelector('.comments-disabled-comments-block');
      if (block) return true;

      const text = (root.innerText || '').toLowerCase();
      if (text.includes('only connections can comment on this post')) return true;
      return false;
    } catch {
      return false;
    }
  }

  function clearCurrentPostContext() {
    UI.currentPost = UI.currentPost || {};
    UI.currentPost.containerEl = null;
    UI.currentPost.actionBarEl = null;
    UI.currentPost.url = null;
    UI.currentPost.composerEl = null;
    UI.currentPost.blocked = true;
  }

  // ✅ FEED-only: if comment button is disabled, Suggest should also be disabled
  function isCommentButtonDisabled(commentBtn) {
    try {
      if (!commentBtn) return false;
      if (commentBtn.disabled) return true;

      const aria = (commentBtn.getAttribute('aria-disabled') || '').toLowerCase();
      if (aria === 'true') return true;

      // LinkedIn sometimes uses disabled styling/classes instead of true disabled
      const cls = (commentBtn.className || '').toString().toLowerCase();
      if (cls.includes('disabled') || cls.includes('is-disabled')) return true;

      // If the button is not interactable via pointer events, treat as disabled
      try {
        const pe = window.getComputedStyle(commentBtn).pointerEvents;
        if (pe === 'none') return true;
      } catch {}

      return false;
    } catch {
      return false;
    }
  }

  function setSuggestDisabled(btn, disabled) {
    try {
      btn.disabled = !!disabled;
      btn.style.opacity = disabled ? '0.35' : '1';
      btn.style.cursor = disabled ? 'not-allowed' : 'pointer';
    } catch {}
  }

  function createSuggestButton(postRootEl, actionBarEl) {
    const btn = document.createElement('button');
    btn.className = CONFIG.BUTTON_CLASS;
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Suggest comment');

    const layout = VSC.getLayoutMode();
    btn.innerHTML = `${messageIconSvg()}<span>Suggest</span>`;
    applyLinkedInActionStyles(btn, layout);

    // Initial FEED-only disable sync
    if (VSC.isFeedHome?.()) {
      const commentBtn = VSC.findButtonByLabel(actionBarEl, 'comment');
      setSuggestDisabled(btn, isCommentButtonDisabled(commentBtn));
    }

    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();

      // Re-check FEED-only disabled state at click time (prevents stale enabling)
      if (VSC.isFeedHome?.()) {
        const commentBtn = VSC.findButtonByLabel(actionBarEl, 'comment');
        if (isCommentButtonDisabled(commentBtn)) {
          clearCurrentPostContext();
          VSC.toast?.('Comments are disabled for this post.');
          return;
        }
      }

      btn.disabled = true;
      btn.style.opacity = '0.6';

      try {
        // Reset per-click context (prevents “stale insert”)
        UI.currentPost = UI.currentPost || {};
        UI.currentPost.containerEl = postRootEl;
        UI.currentPost.actionBarEl = actionBarEl;
        UI.currentPost.url = location.href;
        UI.currentPost.composerEl = null;
        UI.currentPost.blocked = false;

        // Try opening the comment box ASAP
        VSC.openCommentBoxForActionBar?.(actionBarEl);

        // Give LinkedIn a moment to either mount composer OR show the blocked message.
        await sleep(250);

        // If commenting is blocked, do NOT proceed (prevents poisoning context).
        if (isCommentingBlocked(postRootEl)) {
          clearCurrentPostContext();
          VSC.toast?.('You can’t comment on this post (connections-only).');
          return;
        }

        const result = VSC.extractPostText(postRootEl);

        if (!result?.success || !result.text) {
          VSC.toast?.('Could not read post text — click “See more” then Suggest again.');
          return;
        }

        VSC.openOverlay();
        VSC.setPostTextInUI(result.text, { fallback: !!result.fallback });

        VSC.sendOpenWithText?.({
          text: result.text,
          url: location.href,
          fallback: !!result.fallback
        });
      } finally {
        // Restore enabled state; keep FEED-only disable sync
        btn.disabled = false;
        btn.style.opacity = '1';

        if (VSC.isFeedHome?.()) {
          const commentBtn = VSC.findButtonByLabel(actionBarEl, 'comment');
          setSuggestDisabled(btn, isCommentButtonDisabled(commentBtn));
        }
      }
    });

    return btn;
  }

  VSC.injectIntoActionBar = function injectIntoActionBar(actionBarEl) {
    if (!actionBarEl) return VSC.bumpSkip?.('noActionBar');

    if (actionBarEl.hasAttribute(CONFIG.INJECTED_ATTR)) return VSC.bumpSkip?.('alreadyInjected');
    if (actionBarEl.querySelector('.' + CONFIG.BUTTON_CLASS)) {
      actionBarEl.setAttribute(CONFIG.INJECTED_ATTR, '1');
      return VSC.bumpSkip?.('alreadyInjected');
    }

    const postRootEl = VSC.findPostRootFromActionBar(actionBarEl);

    const wrapper = document.createElement('span');
    wrapper.className = CONFIG.WRAPPER_CLASS;
    wrapper.style.display = 'inline-flex';
    wrapper.style.alignItems = 'center';
    wrapper.style.margin = '0 4px';

    wrapper.appendChild(createSuggestButton(postRootEl, actionBarEl));
    insertBetweenCommentAndRepost(actionBarEl, wrapper);

    actionBarEl.setAttribute(CONFIG.INJECTED_ATTR, '1');
    return true;
  };
})();
