(() => {
  'use strict';

  const VSC = (window.VSC = window.VSC || {});
  const UI = VSC.UI;
  const CONFIG = VSC.CONFIG;

  function safeClick(el) {
    try {
      if (!el) return false;
      el.scrollIntoView?.({ block: 'center', inline: 'center' });
      el.click();
      return true;
    } catch {
      return false;
    }
  }

  function normalizeForCompare(s) {
    return String(s || '')
      .replace(/\u00A0/g, ' ')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .trim();
  }

  function findComposerInContainer(containerEl) {
    if (!containerEl) return null;
    const selectors = [
      'div.comments-comment-box__editor',
      'div.ql-editor[contenteditable="true"]',
      'div[role="textbox"][contenteditable="true"]'
    ];
    for (const sel of selectors) {
      try {
        const el = containerEl.querySelector(sel);
        if (el) return el;
      } catch {}
    }
    return null;
  }

  // IMPORTANT:
  // On feed, global fallbacks can pick the wrong post's editor.
  // Only use a global fallback if there is EXACTLY ONE composer on the page.
  function findAnyComposerUnique() {
    const selectors = [
      'div.comments-comment-box__editor',
      'div.ql-editor[contenteditable="true"]',
      'div[role="textbox"][contenteditable="true"]'
    ];
    for (const sel of selectors) {
      try {
        const els = Array.from(document.querySelectorAll(sel));
        if (els.length === 1) return els[0];
      } catch {}
    }
    return null;
  }

  function openCommentBoxForActionBar(actionBarEl) {
    try {
      if (!actionBarEl) return false;
      const commentBtn = VSC.findButtonByLabel(actionBarEl, 'comment');
      return safeClick(commentBtn);
    } catch {
      return false;
    }
  }
  VSC.openCommentBoxForActionBar = openCommentBoxForActionBar;

  // Detect LinkedIn "you can't comment" banner inside the post area.
  function isCommentsDisabledInContainer(containerEl) {
    try {
      if (!containerEl) return false;
      const block = containerEl.querySelector('.comments-disabled-comments-block');
      if (!block) return false;
      // if it exists, treat as disabled (LinkedIn uses it specifically for comment restrictions)
      return true;
    } catch {
      return false;
    }
  }

  // Find composer specifically for the post that was clicked.
  // This avoids the "insert goes into previous post" bug on the Feed.
  function findComposerForClickedPost(containerEl, actionBarEl) {
    // 1) Prefer within the stored post container
    let composer = findComposerInContainer(containerEl);
    if (composer) return composer;

    // 2) Try a tighter scope around the action bar (walk up a few parents)
    let el = actionBarEl;
    for (let i = 0; i < 10 && el; i++) {
      try {
        composer = findComposerInContainer(el);
        if (composer) return composer;
      } catch {}
      el = el.parentElement;
    }

    // 3) Very last resort: only if there is exactly one composer in the whole page
    return findAnyComposerUnique();
  }

  async function waitForComposer(containerEl, actionBarEl, timeoutMs) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const c = findComposerForClickedPost(containerEl, actionBarEl);
      if (c) return c;
      await new Promise((r) => setTimeout(r, CONFIG.INSERT_POLL_MS));
    }
    return null;
  }

  function setComposerText(composerEl, text) {
    if (!composerEl) return false;
    const targetText = String(text || '');

    try {
      composerEl.focus();

      try {
        const sel = window.getSelection?.();
        if (sel) {
          const range = document.createRange();
          range.selectNodeContents(composerEl);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      } catch {}

      let ok = false;
      try {
        document.execCommand('delete');
        ok = document.execCommand('insertText', false, targetText);
      } catch {
        ok = false;
      }

      if (!ok) composerEl.textContent = targetText;

      try {
        composerEl.dispatchEvent(new InputEvent('input', { bubbles: true }));
      } catch {
        composerEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
      composerEl.dispatchEvent(new Event('change', { bubbles: true }));

      return true;
    } catch {
      return false;
    }
  }

  VSC.handleInsertIntoLinkedIn = async function handleInsertIntoLinkedIn() {
    const now = Date.now();
    if (now - UI.lastInsertAt < CONFIG.INSERT_COOLDOWN_MS) {
      VSC.showStatus?.('Please wait a moment…', 'info');
      return;
    }
    UI.lastInsertAt = now;

    const textToInsert = (UI.editTextEl?.value || UI.originalSelectedText || '').trim();
    if (!textToInsert) {
      VSC.showStatus?.('Select a suggestion first.', 'warning');
      return;
    }

    const { containerEl, actionBarEl } = UI.currentPost || {};
    if (!containerEl || !actionBarEl) {
      VSC.showStatus?.('No post context found. Click Suggest on a post again.', 'warning');
      return;
    }

    // If LinkedIn says "Only connections can comment...", do NOT insert anywhere.
    if (isCommentsDisabledInContainer(containerEl)) {
      VSC.showStatus?.('Comments are disabled for this post. Cannot insert.', 'warning');
      return;
    }

    // Try to find composer for the clicked post without global "first match" mistakes.
    let composer = findComposerForClickedPost(containerEl, actionBarEl);

    // If missing, click Comment and wait for it to mount (still scoped to this post).
    if (!composer) {
      openCommentBoxForActionBar(actionBarEl);
      composer = await waitForComposer(containerEl, actionBarEl, CONFIG.INSERT_TIMEOUT_MS);
    }

    // If still missing, do not fall back to another post.
    if (!composer) {
      VSC.showStatus?.(
        'Could not open the comment box for this post. If comments are restricted, Insert is disabled.',
        'warning'
      );
      return;
    }

    const existing = normalizeForCompare(composer.innerText || composer.textContent || '');
    const desired = normalizeForCompare(textToInsert);

    if (existing === desired) {
      VSC.showStatus?.('Already inserted.', 'success');
      return;
    }

    const ok = setComposerText(composer, textToInsert);
    if (ok) VSC.showStatus?.('Inserted into LinkedIn.', 'success');
    else VSC.showStatus?.('Insert failed — click into the comment box then try again.', 'warning');
  };
})();
