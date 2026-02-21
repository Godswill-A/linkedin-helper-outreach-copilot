(() => {
  'use strict';

  // -----------------------------
  // Debug
  // -----------------------------
  const dbgOn = () => document.documentElement.getAttribute('data-vsc-debug') === '1';
  const log = (...args) => dbgOn() && console.log('[VSC]', ...args);

  // -----------------------------
  // Config
  // -----------------------------
  const CONFIG = {
    BUTTON_CLASS: 'vsc-suggest-action',
    WRAPPER_CLASS: 'vsc-action-wrapper',
    INJECTED_ATTR: 'data-vsc-suggest-injected',
    THROTTLE_MS: 350,
    PULSE_MS: 500,
    PULSE_DURATION_MS: 16000,
    MIN_TEXT_LEN: 10,
    MAX_FALLBACK_LEN: 2500,

    // Overlay (UI-only)
    OVERLAY_ID: 'vsc-overlay-root',
    OVERLAY_WIDTH: 520,

    // MS5
    INSERT_TIMEOUT_MS: 6500
  };

  let lastUrl = location.href;
  let throttleTimer = null;
  const observers = [];

  const stats = {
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

  function publishStats() {
    try {
      document.documentElement.setAttribute(
        'data-vsc-stats',
        JSON.stringify({
          loadedAt: stats.loadedAt,
          scans: stats.scans,
          foundCandidates: stats.foundCandidates,
          lastInjected: stats.lastInjected,
          totalInjected: stats.totalInjected,
          lastReason: stats.lastReason,
          lastUrl: stats.lastUrl,
          lastSkipReasons: stats.lastSkipReasons,
          lastError: stats.lastError,
          observedRoots: stats.observedRoots
        })
      );
    } catch {}
  }

  function bumpSkip(reason) {
    stats.lastSkipReasons[reason] = (stats.lastSkipReasons[reason] || 0) + 1;
    return false;
  }

  function shouldRunHere() {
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
  }

  function isFeedHome() {
    const p = location.pathname;
    return p === '/feed' || p === '/feed/';
  }

  function getLayoutMode() {
    // stacked only on feed home (as you had it)
    return isFeedHome() ? 'stacked' : 'inline';
  }

  // -----------------------------
  // Small in-page toast
  // -----------------------------
  function toast(msg) {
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
      setTimeout(() => {
        el.style.opacity = '0';
      }, 2200);
    } catch {}
  }

  // ============================================================
  // Injected Overlay UI
  // ============================================================
  const UI = {
    root: null,
    postTextEl: null,
    toneSelectEl: null,
    generateBtnEl: null,
    suggestionsSectionEl: null,
    suggestionsListEl: null,
    editSectionEl: null,
    editTextEl: null,
    charCountEl: null,
    statusEl: null,
    selectedIndex: null,

    insertBtnEl: null,
    resetBtnEl: null,

    // MS5 state
    currentPost: null, // { containerEl, actionBarEl, scopeEl, url }
    originalSelectedText: '',
    lastInsertKey: null
  };

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = String(text || '');
    return div.innerHTML;
  }

  function showStatus(message, type = 'info') {
    if (!UI.statusEl) return;
    UI.statusEl.textContent = message;
    UI.statusEl.className = `vsc-status vsc-status-${type}`;
    UI.statusEl.classList.remove('vsc-hidden');
    setTimeout(() => UI.statusEl && UI.statusEl.classList.add('vsc-hidden'), 2200);
  }

  function updateCharCount() {
    if (UI.charCountEl && UI.postTextEl) {
      UI.charCountEl.textContent = `${UI.postTextEl.value.length} characters`;
    }
  }

  // Display-only cleanup (NOT reformatting):
  function sanitizeForDisplay(text) {
    let t = String(text || '');
    t = t.replace(/\s*(…|\.\.\.)\s*more\s*$/i, '');
    t = t.replace(/\s*see\s*more\s*$/i, '');
    t = t.replace(/\n\s*(…|\.\.\.)\s*more\s*$/i, '\n');
    t = t.replace(/\n\s*see\s*more\s*$/i, '\n');
    return t.trim();
  }

  function generateMockSuggestions(postText, tone) {
    const toneTemplates = {
      supportive: [
        "This really resonates with me! I've seen similar patterns in my own experience, and your point about {{topic}} is spot on. Thanks for sharing this perspective.",
        "Couldn't agree more! {{topic}} is something more people need to talk about. Your insights here are valuable for anyone navigating this space.",
        "Love this take! It's refreshing to see someone articulate {{topic}} so clearly. This is exactly the kind of content that makes LinkedIn worthwhile.",
        "This is so true! I've been thinking about {{topic}} a lot lately, and your post captures it perfectly. Appreciate you putting this out there.",
        "What a great reminder about {{topic}}! Sometimes we get so caught up in the day-to-day that we forget these fundamentals. Thanks for the perspective."
      ],
      insightful: [
        "Interesting perspective on {{topic}}. I'd add that the underlying trend here connects to broader shifts we're seeing in the industry, particularly around automation and efficiency.",
        "Building on your point about {{topic}} — I think there's also a psychological component at play here. People are increasingly seeking meaning alongside metrics.",
        "Your analysis of {{topic}} is spot on. One thing I'd layer in: the companies succeeding here are often the ones treating this as a cultural shift, not just a tactical one.",
        "This is a nuanced take on {{topic}}. What I find fascinating is how this mirrors patterns we saw in previous technological transitions — the principles remain, but the applications evolve.",
        "Great framework for thinking about {{topic}}. The key differentiator I've observed is intentionality — those who approach this deliberately tend to see compounding returns."
      ],
      curious: [
        "Fascinating take on {{topic}}! I'm curious — how do you see this evolving over the next 2-3 years? Are there specific signals you're watching?",
        "This raises an interesting question about {{topic}}. In your experience, what's the biggest misconception people have when approaching this?",
        "Love this perspective on {{topic}}. I wonder — do you think this applies differently across industries, or is it more universal than it appears?",
        "Great point about {{topic}}! What would you say to someone who argues the opposite? I'm genuinely curious how you'd address that counterpoint.",
        "This got me thinking about {{topic}}. How do you balance the short-term pressures with the long-term vision you're describing here?"
      ],
      contrarian: [
        "I appreciate this take on {{topic}}, though I wonder if we're oversimplifying. The reality I've observed is more nuanced — what works in one context often fails in another.",
        "Respectfully, I'd push back a bit on {{topic}}. While your points are valid in theory, the implementation challenges are often underestimated. What's your take on scaling this?",
        "Interesting framing of {{topic}}, but I'd offer an alternative view: sometimes the 'old way' persists not because of inertia, but because it solves problems we don't always see.",
        "While I agree with the spirit of this, I think {{topic}} deserves a more critical lens. Are we sure this isn't just recency bias dressed up as insight?",
        "This is a popular take on {{topic}}, and I get why. But playing devil's advocate — what if the opposite approach works better for certain contexts? Curious to hear your thoughts."
      ]
    };

    const words = postText.trim().split(/\s+/);
    const topic =
      words.length > 5 ? words.slice(0, 5).join(' ') + '...' : postText.substring(0, 50) || 'this topic';

    const templates = toneTemplates[tone] || toneTemplates.supportive;

    return templates.map((template, index) => ({
      id: index + 1,
      text: template.replace(/\{\{topic\}\}/g, topic)
    }));
  }

  function renderSuggestions(suggestions) {
    if (!UI.suggestionsListEl || !UI.suggestionsSectionEl) return;

    UI.suggestionsListEl.innerHTML = '';
    UI.suggestionsListEl.dataset.suggestions = JSON.stringify(suggestions);

    suggestions.forEach((s, idx) => {
      const card = document.createElement('div');
      card.className = 'vsc-suggestion-card';
      card.dataset.index = String(idx);

      card.innerHTML = `
        <p class="vsc-suggestion-text">${escapeHtml(s.text)}</p>
        <div class="vsc-suggestion-actions">
          <button class="vsc-btn vsc-btn-ghost vsc-select-btn" data-index="${idx}">Select</button>
        </div>
      `;
      UI.suggestionsListEl.appendChild(card);
    });

    UI.suggestionsSectionEl.classList.remove('vsc-hidden');
  }

  function selectSuggestion(index) {
    const suggestions = JSON.parse(UI.suggestionsListEl?.dataset?.suggestions || '[]');
    const suggestion = suggestions[index];
    if (!suggestion) return;

    UI.selectedIndex = index;
    UI.originalSelectedText = suggestion.text || '';
    UI.lastInsertKey = null;

    UI.root.querySelectorAll('.vsc-suggestion-card').forEach((card, i) => {
      card.classList.toggle('vsc-selected', i === index);
    });

    if (UI.editSectionEl) UI.editSectionEl.classList.remove('vsc-hidden');
    if (UI.editTextEl) {
      UI.editTextEl.value = suggestion.text;
      UI.editTextEl.focus();
    }
  }

  async function handleGenerate() {
    const postText = (UI.postTextEl?.value || '').trim();
    const tone = UI.toneSelectEl?.value || 'supportive';

    if (!postText) {
      UI.postTextEl?.focus();
      showStatus('Paste or load a post first.', 'warning');
      return;
    }

    UI.generateBtnEl.disabled = true;
    UI.generateBtnEl.textContent = 'Generating...';

    await new Promise((r) => setTimeout(r, 350));

    const suggestions = generateMockSuggestions(postText, tone);
    renderSuggestions(suggestions);

    UI.selectedIndex = null;
    UI.originalSelectedText = '';
    UI.lastInsertKey = null;

    if (UI.editSectionEl) UI.editSectionEl.classList.add('vsc-hidden');
    if (UI.editTextEl) UI.editTextEl.value = '';

    UI.generateBtnEl.disabled = false;
    UI.generateBtnEl.textContent = 'Generate suggestions';
  }

  function setPostTextInUI(text, meta = {}) {
    if (!UI.postTextEl) return;

    UI.postTextEl.value = sanitizeForDisplay(text || '');
    updateCharCount();

    UI.selectedIndex = null;
    UI.originalSelectedText = '';
    UI.lastInsertKey = null;

    if (UI.suggestionsSectionEl) UI.suggestionsSectionEl.classList.add('vsc-hidden');
    if (UI.suggestionsListEl) UI.suggestionsListEl.innerHTML = '';
    if (UI.editSectionEl) UI.editSectionEl.classList.add('vsc-hidden');
    if (UI.editTextEl) UI.editTextEl.value = '';

    if (meta?.fallback) showStatus('Text extracted (best effort) — verify if needed', 'warning');
    else showStatus('Post text loaded', 'success');

    UI.postTextEl.focus();
  }

  function ensureOverlay() {
    if (UI.root) return;

    const root = document.createElement('div');
    root.id = CONFIG.OVERLAY_ID;
    root.style.position = 'fixed';
    root.style.top = '0';
    root.style.right = '0';
    root.style.height = '100vh';
    root.style.width = `${CONFIG.OVERLAY_WIDTH}px`;
    root.style.maxWidth = 'min(560px, 92vw)';
    root.style.zIndex = '2147483646';
    root.style.background = '#fff';
    root.style.boxShadow = '0 0 0 1px rgba(0,0,0,0.08), 0 10px 30px rgba(0,0,0,0.18)';
    root.style.transform = `translateX(${CONFIG.OVERLAY_WIDTH}px)`;
    root.style.transition = 'transform 180ms ease';
    root.style.display = 'flex';
    root.style.flexDirection = 'column';
    root.style.fontFamily = 'system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif';

    const style = document.createElement('style');
    style.textContent = `
      #${CONFIG.OVERLAY_ID} .vsc-hidden { display: none !important; }
      #${CONFIG.OVERLAY_ID}, #${CONFIG.OVERLAY_ID} * { box-sizing: border-box !important; }

      #${CONFIG.OVERLAY_ID} .vsc-header {
        display:flex !important; align-items:center !important; justify-content:space-between !important;
        padding:12px 12px !important; border-bottom:1px solid rgba(0,0,0,0.08) !important;
      }
      #${CONFIG.OVERLAY_ID} .vsc-title { font-weight:800 !important; font-size:14px !important; color:rgba(0,0,0,0.85) !important; }
      #${CONFIG.OVERLAY_ID} .vsc-close {
        border:0 !important; background:transparent !important; cursor:pointer !important;
        font-size:16px !important; line-height:1 !important; padding:6px 8px !important;
        border-radius:8px !important; color:rgba(0,0,0,0.65) !important;
      }
      #${CONFIG.OVERLAY_ID} .vsc-close:hover { background:rgba(0,0,0,0.06) !important; }

      #${CONFIG.OVERLAY_ID} .vsc-body { padding:14px !important; overflow:auto !important; height:100% !important; }
      #${CONFIG.OVERLAY_ID} label { font-size:12px !important; font-weight:800 !important; color:rgba(0,0,0,0.75) !important; display:block !important; margin:14px 0 8px !important; }

      #${CONFIG.OVERLAY_ID} textarea {
        width:100% !important; min-height:180px !important; resize:vertical !important;
        border:1px solid rgba(0,0,0,0.15) !important; border-radius:12px !important;
        padding:12px !important; font-size:13px !important; line-height:1.4 !important;
        background:#fff !important; color:rgba(0,0,0,0.88) !important; outline:none !important;
        white-space: pre-wrap !important;
      }
      #${CONFIG.OVERLAY_ID} textarea:focus {
        border-color: rgba(10,102,194,0.65) !important;
        box-shadow: 0 0 0 3px rgba(10,102,194,0.15) !important;
      }

      #${CONFIG.OVERLAY_ID} select {
        width:100% !important; border:1px solid rgba(0,0,0,0.15) !important; border-radius:12px !important;
        padding:10px 12px !important; font-size:13px !important; line-height:1.2 !important;
        min-height:42px !important; background:#fff !important; color:rgba(0,0,0,0.88) !important;
        outline:none !important; appearance:auto !important; -webkit-appearance: menulist !important;
      }
      #${CONFIG.OVERLAY_ID} select:focus {
        border-color: rgba(10,102,194,0.65) !important;
        box-shadow: 0 0 0 3px rgba(10,102,194,0.15) !important;
      }

      #${CONFIG.OVERLAY_ID} .vsc-row { display:flex !important; align-items:center !important; justify-content:space-between !important; gap:10px !important; margin-top:8px !important; }
      #${CONFIG.OVERLAY_ID} .vsc-count { font-size:12px !important; color:rgba(0,0,0,0.55) !important; }

      #${CONFIG.OVERLAY_ID} .vsc-btn {
        width:100% !important; margin-top:12px !important; padding:10px 12px !important;
        border-radius:999px !important; border:0 !important; cursor:pointer !important;
        font-weight:800 !important; font-size:13px !important;
      }
      #${CONFIG.OVERLAY_ID} .vsc-btn-primary { background:#0A66C2 !important; color:#fff !important; }
      #${CONFIG.OVERLAY_ID} .vsc-btn-primary:disabled { opacity:0.6 !important; cursor:not-allowed !important; }
      #${CONFIG.OVERLAY_ID} .vsc-btn-ghost { background:rgba(0,0,0,0.06) !important; color:rgba(0,0,0,0.85) !important; width:auto !important; padding:8px 10px !important; margin:0 !important; border-radius:10px !important; }
      #${CONFIG.OVERLAY_ID} .vsc-btn-light { background:rgba(0,0,0,0.06) !important; color:rgba(0,0,0,0.85) !important; }

      #${CONFIG.OVERLAY_ID} .vsc-status { margin-top:10px !important; padding:8px 10px !important; border-radius:12px !important; font-size:12px !important; font-weight:800 !important; }
      #${CONFIG.OVERLAY_ID} .vsc-status-info { background:rgba(37,99,235,0.08) !important; color:#1d4ed8 !important; }
      #${CONFIG.OVERLAY_ID} .vsc-status-success { background:rgba(16,185,129,0.10) !important; color:#047857 !important; }
      #${CONFIG.OVERLAY_ID} .vsc-status-warning { background:rgba(245,158,11,0.12) !important; color:#92400e !important; }

      #${CONFIG.OVERLAY_ID} .vsc-section-title { margin-top:18px !important; margin-bottom:10px !important; font-weight:900 !important; font-size:12px !important; color:rgba(0,0,0,0.75) !important; }

      #${CONFIG.OVERLAY_ID} .vsc-suggestion-card { border:1px solid rgba(0,0,0,0.10) !important; border-radius:12px !important; padding:10px !important; margin-top:10px !important; background:#fff !important; }
      #${CONFIG.OVERLAY_ID} .vsc-suggestion-card.vsc-selected { outline:2px solid rgba(10,102,194,0.25) !important; }
      #${CONFIG.OVERLAY_ID} .vsc-suggestion-text { font-size:13px !important; line-height:1.4 !important; color:rgba(0,0,0,0.85) !important; margin:0 0 8px !important; white-space:pre-wrap !important; }
      #${CONFIG.OVERLAY_ID} .vsc-suggestion-actions { display:flex !important; justify-content:flex-end !important; }
      #${CONFIG.OVERLAY_ID} .vsc-edit textarea { min-height:120px !important; }

      #${CONFIG.OVERLAY_ID} .vsc-insert-row { display:flex !important; gap:10px !important; align-items:center !important; margin-top:12px !important; }
      #${CONFIG.OVERLAY_ID} .vsc-insert-row .vsc-btn { margin-top:0 !important; }
    `;
    root.appendChild(style);

    const header = document.createElement('div');
    header.className = 'vsc-header';
    header.innerHTML = `
      <div class="vsc-title">LinkedIn Helper</div>
      <button class="vsc-close" type="button" aria-label="Close">✕</button>
    `;
    root.appendChild(header);

    const body = document.createElement('div');
    body.className = 'vsc-body';
    body.innerHTML = `
      <label>Post text</label>
      <textarea id="vsc-post-text" placeholder="Click Suggest on a post to load text..."></textarea>
      <div class="vsc-row">
        <div class="vsc-count" id="vsc-char-count">0 characters</div>
      </div>

      <label>Tone</label>
      <select id="vsc-tone">
        <option value="supportive">Supportive</option>
        <option value="insightful">Insightful</option>
        <option value="curious">Curious</option>
        <option value="contrarian">Contrarian</option>
      </select>

      <button id="vsc-generate" class="vsc-btn vsc-btn-primary" type="button">Generate suggestions</button>

      <div id="vsc-status" class="vsc-status vsc-status-info vsc-hidden"></div>

      <div id="vsc-suggestions" class="vsc-hidden">
        <div class="vsc-section-title">Suggestions</div>
        <div id="vsc-suggestions-list"></div>
      </div>

      <div id="vsc-edit" class="vsc-edit vsc-hidden">
        <div class="vsc-section-title">Edit</div>
        <textarea id="vsc-edit-text"></textarea>

        <div class="vsc-insert-row">
          <button id="vsc-insert" class="vsc-btn vsc-btn-primary" type="button">Insert into LinkedIn</button>
          <button id="vsc-reset" class="vsc-btn vsc-btn-light" type="button">Reset</button>
        </div>
      </div>
    `;
    root.appendChild(body);

    document.documentElement.appendChild(root);

    // Bind UI elements
    UI.root = root;
    UI.postTextEl = root.querySelector('#vsc-post-text');
    UI.toneSelectEl = root.querySelector('#vsc-tone');
    UI.generateBtnEl = root.querySelector('#vsc-generate');
    UI.suggestionsSectionEl = root.querySelector('#vsc-suggestions');
    UI.suggestionsListEl = root.querySelector('#vsc-suggestions-list');
    UI.editSectionEl = root.querySelector('#vsc-edit');
    UI.editTextEl = root.querySelector('#vsc-edit-text');
    UI.charCountEl = root.querySelector('#vsc-char-count');
    UI.statusEl = root.querySelector('#vsc-status');
    UI.insertBtnEl = root.querySelector('#vsc-insert');
    UI.resetBtnEl = root.querySelector('#vsc-reset');

    // Events
    root.querySelector('.vsc-close')?.addEventListener('click', closeOverlay);
    UI.postTextEl.addEventListener('input', updateCharCount);
    UI.generateBtnEl.addEventListener('click', handleGenerate);

    UI.suggestionsListEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.vsc-select-btn');
      if (!btn) return;
      const idx = parseInt(btn.dataset.index, 10);
      if (Number.isFinite(idx)) selectSuggestion(idx);
    });

    UI.insertBtnEl.addEventListener('click', handleInsertIntoLinkedIn);

    UI.resetBtnEl.addEventListener('click', () => {
      if (!UI.editTextEl) return;
      UI.editTextEl.value = UI.originalSelectedText || UI.editTextEl.value || '';
      UI.editTextEl.focus();
      showStatus('Reset to original suggestion.', 'info');
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeOverlay();
    });

    updateCharCount();
    log('Overlay UI created');
  }

  function openOverlay() {
    ensureOverlay();
    UI.root.style.transform = 'translateX(0)';
  }

  function closeOverlay() {
    if (!UI.root) return;
    UI.root.style.transform = `translateX(${CONFIG.OVERLAY_WIDTH}px)`;
  }

  // -----------------------------
  // Deep DOM helpers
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

  function deepQueryAll(selector) {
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
  }

  // -----------------------------
  // Action bar detection by labels
  // -----------------------------
  function cleanText(s) {
    return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function buttonLabel(btn) {
    return cleanText(btn.innerText || btn.textContent || '');
  }

  function isActionButton(btn, label) {
    const t = buttonLabel(btn);
    return t === label || t.startsWith(label + ' ');
  }

  function findButtonByLabel(container, label) {
    const btns = Array.from(container.querySelectorAll('button'));
    return btns.find((b) => isActionButton(b, label)) || null;
  }

  function findButtonByLabels(container, labels) {
    const btns = Array.from(container.querySelectorAll('button'));
    return btns.find((b) => labels.some((lbl) => isActionButton(b, lbl))) || null;
  }

  function findPostActionBars() {
    const bars = new Set();
    const allButtons = deepQueryAll('button');
    const commentButtons = allButtons.filter((b) => isActionButton(b, 'comment'));

    for (const commentBtn of commentButtons) {
      let el = commentBtn.parentElement;
      let steps = 0;

      while (el && steps < 10) {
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
        if (btns.length < 3 || btns.length > 12) {
          el = el.parentElement;
          steps++;
          continue;
        }

        const likeBtn = findButtonByLabel(el, 'like');
        const commentBtn2 = findButtonByLabel(el, 'comment');
        const repostOrShareBtn = findButtonByLabels(el, ['repost', 'share']);
        const sendBtn = findButtonByLabel(el, 'send');

        if (likeBtn && commentBtn2 && repostOrShareBtn && sendBtn) {
          bars.add(el);
          break;
        }

        el = el.parentElement;
        steps++;
      }
    }

    return Array.from(bars);
  }

  // -----------------------------
  // Extraction anchor: avoid headers on feed
  // -----------------------------
  function findContainerForExtraction(actionBarEl) {
    if (isFeedHome()) {
      try {
        const postRoot =
          actionBarEl.closest('div.feed-shared-update-v2') ||
          actionBarEl.closest('div.occludable-update') ||
          actionBarEl.closest('article') ||
          actionBarEl.closest('div[data-urn^="urn:li:activity:"]') ||
          actionBarEl.closest('div[data-id^="urn:li:activity:"]');
        if (postRoot) return postRoot;
      } catch {}
    }

    let el = actionBarEl;
    let steps = 0;
    while (el && steps < 14) {
      if (el.tagName === 'MAIN') break;
      const textLen = (el.innerText || '').trim().length;
      if (textLen > 120) return el;
      el = el.parentElement;
      steps++;
    }
    return actionBarEl;
  }

  function extractPostText(containerEl) {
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
  }

  // -----------------------------
  // MS5: Comment open + insert (FIXED: scope = containerEl, not <article>)
  // -----------------------------
  function isInOverlay(el) {
    try {
      if (!el) return false;
      return !!el.closest(`#${CONFIG.OVERLAY_ID}`);
    } catch {
      return false;
    }
  }

  function isVisible(el) {
    try {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 6 || r.height < 6) return false;
      const style = window.getComputedStyle(el);
      return style && style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
    } catch {
      return false;
    }
  }

  function isLikelyShareBoxEditor(el) {
    try {
      if (!el) return false;

      // Narrow: only exclude obvious "Start a post" composer.
      const aria = (el.getAttribute && el.getAttribute('aria-label')) || '';
      const ph = (el.getAttribute && (el.getAttribute('placeholder') || el.getAttribute('data-placeholder'))) || '';
      const combined = `${aria} ${ph}`.toLowerCase();

      if (combined.includes('start a post')) return true;
      return false;
    } catch {
      return false;
    }
  }

  function isEditable(el) {
    try {
      if (!el) return false;
      if (isInOverlay(el)) return false;
      if (!isVisible(el)) return false;
      if (isLikelyShareBoxEditor(el)) return false;

      if (el.tagName === 'TEXTAREA') return true;

      const role = el.getAttribute && el.getAttribute('role');
      if (role === 'textbox' && el.isContentEditable) return true;
      if (el.isContentEditable) return true;

      return false;
    } catch {
      return false;
    }
  }

  function pickScopeEl(containerEl, actionBarEl) {
    // Primary: containerEl (MS3 extraction anchor)
    if (containerEl && containerEl.nodeType === 1) return containerEl;

    // Fallbacks (only if containerEl missing)
    try {
      const a = actionBarEl?.closest?.('article');
      if (a) return a;
    } catch {}
    try {
      const urn = actionBarEl?.closest?.('div[data-urn^="urn:li:activity:"], div[data-id^="urn:li:activity:"]');
      if (urn) return urn;
    } catch {}
    return actionBarEl || document;
  }

  function findComposerInScope(scopeEl) {
    if (!scopeEl) return null;

    const selectors = [
      // Most common LinkedIn comment editor
      'div[role="textbox"][contenteditable="true"]',
      // Sometimes nested editor nodes
      'div.comments-comment-box__editor[contenteditable="true"]',
      'div.ql-editor[contenteditable="true"]',
      // Textarea fallback
      'textarea'
    ];

    for (const sel of selectors) {
      try {
        const el = scopeEl.querySelector(sel);
        if (el && isEditable(el)) return el;
      } catch {}
    }

    // Fallback: any visible contenteditable within scope
    try {
      const all = scopeEl.querySelectorAll('[contenteditable="true"]');
      for (const el of all) {
        if (isEditable(el)) return el;
      }
    } catch {}

    return null;
  }

  function findCommentButtonRobust(actionBarEl) {
    if (!actionBarEl) return null;

    // 1) aria-label patterns
    const ariaMatchers = [
      'button[aria-label*="Comment"]',
      'button[aria-label*="comment"]',
      'button[aria-label^="Comment"]',
      'button[aria-label^="comment"]'
    ];

    for (const sel of ariaMatchers) {
      try {
        const b = actionBarEl.querySelector(sel);
        if (b) return b;
      } catch {}
    }

    // 2) Your original label-based (within action bar)
    try {
      const byText = findButtonByLabel(actionBarEl, 'comment');
      if (byText) return byText;
    } catch {}

    return null;
  }

  function forceClick(el) {
    try {
      if (!el) return false;
      try {
        el.scrollIntoView({ block: 'center', inline: 'center' });
      } catch {}
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      if (typeof el.click === 'function') el.click();
      return true;
    } catch {
      return false;
    }
  }

  function waitForComposer(scopeEl, timeoutMs = CONFIG.INSERT_TIMEOUT_MS) {
    return new Promise((resolve) => {
      const start = Date.now();

      const tick = () => {
        const el = findComposerInScope(scopeEl);
        if (el) return resolve(el);
        if (Date.now() - start > timeoutMs) return resolve(null);
        setTimeout(tick, 120);
      };

      tick();
    });
  }

  async function openCommentBoxForCurrentPost() {
    const cur = UI.currentPost;
    if (!cur?.actionBarEl || !cur?.scopeEl) return false;

    // If composer already exists in scope, we’re done
    const existing = findComposerInScope(cur.scopeEl);
    if (existing) return true;

    const commentBtn = findCommentButtonRobust(cur.actionBarEl);
    if (!commentBtn) return false;

    showStatus('Opening comment box…', 'info');
    forceClick(commentBtn);

    const composer = await waitForComposer(cur.scopeEl, CONFIG.INSERT_TIMEOUT_MS);
    return !!composer;
  }

  function insertTextIntoComposer(composerEl, text) {
    if (!composerEl) return false;
    const value = String(text || '');

    try {
      composerEl.focus();

      if (composerEl.tagName === 'TEXTAREA') {
        composerEl.value = value;
        composerEl.dispatchEvent(new Event('input', { bubbles: true }));
        composerEl.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }

      if (composerEl.isContentEditable) {
        // Clear + insert
        try {
          const sel = window.getSelection();
          if (sel) {
            sel.removeAllRanges();
            const range = document.createRange();
            range.selectNodeContents(composerEl);
            sel.addRange(range);
          }
          document.execCommand('delete');
        } catch {}

        // Insert text
        try {
          document.execCommand('insertText', false, value);
        } catch {
          composerEl.textContent = value;
        }

        try {
          composerEl.dispatchEvent(
            new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value })
          );
        } catch {
          composerEl.dispatchEvent(new Event('input', { bubbles: true }));
        }

        return true;
      }

      composerEl.textContent = value;
      composerEl.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    } catch {
      return false;
    }
  }

  async function handleInsertIntoLinkedIn() {
    const cur = UI.currentPost;
    if (!cur?.scopeEl) {
      showStatus('No target post selected. Click Suggest first.', 'warning');
      return;
    }

    const textToInsert = (UI.editTextEl?.value || '').trim();
    if (!textToInsert) {
      showStatus('Nothing to insert. Select a suggestion first.', 'warning');
      return;
    }

    const key = `${cur.url || location.href}::${textToInsert}`;
    if (UI.lastInsertKey === key) {
      showStatus('Already inserted (same text).', 'info');
      return;
    }

    if (UI.insertBtnEl) {
      UI.insertBtnEl.disabled = true;
      UI.insertBtnEl.textContent = 'Inserting...';
    }

    try {
      // Make sure comment box is open
      const opened = await openCommentBoxForCurrentPost();
      if (!opened) {
        showStatus('Could not open comment box. Click Comment then try Insert.', 'warning');
        return;
      }

      const composer = await waitForComposer(cur.scopeEl, CONFIG.INSERT_TIMEOUT_MS);
      if (!composer) {
        showStatus('Could not find comment editor for this post.', 'warning');
        return;
      }

      const ok = insertTextIntoComposer(composer, textToInsert);
      if (!ok) {
        showStatus('Insert failed. Click into the editor then try again.', 'warning');
        return;
      }

      UI.lastInsertKey = key;
      showStatus('Inserted into LinkedIn.', 'success');
    } finally {
      if (UI.insertBtnEl) {
        UI.insertBtnEl.disabled = false;
        UI.insertBtnEl.textContent = 'Insert into LinkedIn';
      }
    }
  }

  // -----------------------------
  // UI Button
  // -----------------------------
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

    btn.addEventListener('mouseenter', () => {
      btn.style.background = 'rgba(0,0,0,0.06)';
    });
    btn.addEventListener('mouseleave', () => {
      btn.style.background = 'transparent';
    });
  }

  // Optional: keep sending to background (harmless, future-proof)
  function sendOpenWithText(payload) {
    try {
      chrome.runtime.sendMessage(
        { source: 'content-script', type: 'open-with-text', payload },
        () => {
          const err = chrome.runtime.lastError;
          if (err && dbgOn()) console.warn('[VSC] sendMessage error:', err.message);
        }
      );
    } catch (e) {
      if (dbgOn()) console.warn('[VSC] sendMessage threw', e);
    }
  }

  function createSuggestButton(containerEl, actionBarEl) {
    const btn = document.createElement('button');
    btn.className = CONFIG.BUTTON_CLASS;
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Suggest comment');

    const layout = getLayoutMode();
    btn.innerHTML = `${messageIconSvg()}<span>Suggest</span>`;
    applyLinkedInActionStyles(btn, layout);

    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();

      btn.disabled = true;
      btn.style.opacity = '0.6';

      try {
        const result = extractPostText(containerEl);

        if (!result?.success || !result.text) {
          toast('Could not read post text — click “See more” then Suggest again.');
          return;
        }

        openOverlay();
        setPostTextInUI(result.text, { fallback: !!result.fallback });

        // MS5 target: scope anchored to containerEl (NOT article)
        const scopeEl = pickScopeEl(containerEl, actionBarEl);

        UI.currentPost = {
          containerEl,
          actionBarEl,
          scopeEl,
          url: location.href
        };

        // Option A: open comment box on Suggest
        await openCommentBoxForCurrentPost();

        // background (optional)
        sendOpenWithText({
          text: result.text,
          url: location.href,
          fallback: !!result.fallback
        });
      } finally {
        btn.disabled = false;
        btn.style.opacity = '1';
      }
    });

    return btn;
  }

  function insertBetweenCommentAndRepost(actionBarEl, wrapperEl) {
    const repostBtn = findButtonByLabels(actionBarEl, ['repost', 'share']);
    const commentBtn = findButtonByLabel(actionBarEl, 'comment');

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

  function injectIntoActionBar(actionBarEl) {
    if (!actionBarEl) return bumpSkip('noActionBar');

    if (actionBarEl.hasAttribute(CONFIG.INJECTED_ATTR)) return bumpSkip('alreadyInjected');
    if (actionBarEl.querySelector('.' + CONFIG.BUTTON_CLASS)) {
      actionBarEl.setAttribute(CONFIG.INJECTED_ATTR, '1');
      return bumpSkip('alreadyInjected');
    }

    const containerEl = findContainerForExtraction(actionBarEl);

    const wrapper = document.createElement('span');
    wrapper.className = CONFIG.WRAPPER_CLASS;
    wrapper.style.display = 'inline-flex';
    wrapper.style.alignItems = 'center';
    wrapper.style.margin = '0 4px';

    wrapper.appendChild(createSuggestButton(containerEl, actionBarEl));
    insertBetweenCommentAndRepost(actionBarEl, wrapper);

    actionBarEl.setAttribute(CONFIG.INJECTED_ATTR, '1');
    return true;
  }

  // -----------------------------
  // Scanning lifecycle
  // -----------------------------
  function scan(reason = 'scan') {
    try {
      if (!shouldRunHere()) return;

      ensureOverlay();

      stats.scans += 1;
      stats.lastReason = reason;
      stats.lastUrl = location.href;
      stats.lastSkipReasons = {};
      stats.lastError = null;

      const bars = findPostActionBars();
      stats.foundCandidates = bars.length;

      let injected = 0;
      for (const bar of bars) if (injectIntoActionBar(bar)) injected += 1;

      stats.lastInjected = injected;
      stats.totalInjected += injected;
      publishStats();

      if (dbgOn() || injected) log('scan', { reason, candidates: bars.length, injected });
    } catch (e) {
      stats.lastError = String(e && e.message ? e.message : e);
      publishStats();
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
    const injectedAtStart = stats.totalInjected;

    const timer = setInterval(() => {
      scan(`pulse:${reason}`);
      if (stats.totalInjected > injectedAtStart) clearInterval(timer);
      if (Date.now() - start > CONFIG.PULSE_DURATION_MS) clearInterval(timer);
    }, CONFIG.PULSE_MS);
  }

  function delayedRescan(tag) {
    setTimeout(() => scan(`delay:${tag}+300ms`), 300);
    setTimeout(() => scan(`delay:${tag}+1000ms`), 1000);
    setTimeout(() => scan(`delay:${tag}+2500ms`), 2500);
    setTimeout(() => scan(`delay:${tag}+5000ms`), 5000);
    setTimeout(() => scan(`delay:${tag}+9000ms`), 9000);
  }

  function handleUrlChange(source) {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    scan(`nav:${source}`);
    delayedRescan(source);
    pulseScan(`nav:${source}`);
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

    stats.observedRoots = observers.length;
    publishStats();
  }

  function init() {
    console.log('✅ VSC CONTENT SCRIPT LOADED (Overlay UI + MS5 Insert)', Date.now(), location.href);
    patchHistory();
    attachObservers();
    scan('init');
    delayedRescan('init');
    pulseScan('init');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
