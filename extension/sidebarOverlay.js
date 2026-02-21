// LinkedIn Helper — Injected Sidebar Overlay (UI-only)
// IMPORTANT: This file does NOT change Milestone 3 extraction/button logic.
// It only provides a LinkedIn-only sidebar overlay and a safe API to open/update it.

(() => {
  // LinkedIn-only guard
  try {
    if (!location || !location.hostname || !location.hostname.includes("linkedin.com")) return;
  } catch (e) {
    return;
  }

  const ROOT_ID = "lih-sidebar-root";
  const STYLE_ID = "lih-sidebar-style";

  // --- Auth state ---
  let currentSession = null;

  function ensureStyleInjected() {
    if (document.getElementById(STYLE_ID)) return;

    const link = document.createElement("link");
    link.id = STYLE_ID;
    link.rel = "stylesheet";

    try {
      link.href = chrome.runtime.getURL("sidebar.css");
    } catch (e) {
      return;
    }

    document.documentElement.appendChild(link);
  }

  // --- Auth helpers (messaging to background) ---

  function sendAuthMessage(type) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type }, (response) => {
          if (chrome.runtime.lastError) {
            resolve({ session: null, email: null, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(response || { session: null, email: null });
        });
      } catch (e) {
        resolve({ session: null, email: null, error: String(e) });
      }
    });
  }

  function updateAuthUI(root) {
    if (!root) return;
    const badge = root.querySelector("#lih-auth-badge");
    const loginBtn = root.querySelector("#lih-auth-login");
    const logoutBtn = root.querySelector("#lih-auth-logout");
    if (!badge || !loginBtn || !logoutBtn) return;

    if (currentSession && currentSession.access_token) {
      const email = currentSession.user?.email || "unknown";
      badge.textContent = `Logged in as ${email}`;
      badge.classList.remove("lih-badge-out");
      badge.classList.add("lih-badge-in");
      loginBtn.style.display = "none";
      logoutBtn.style.display = "";
    } else {
      badge.textContent = "Not logged in";
      badge.classList.remove("lih-badge-in");
      badge.classList.add("lih-badge-out");
      loginBtn.style.display = "";
      logoutBtn.style.display = "none";
    }
  }

  async function fetchSessionAndUpdate(root) {
    const res = await sendAuthMessage("LIH_AUTH_GET_SESSION");
    currentSession = res?.session || null;
    updateAuthUI(root);
  }

  function ensureSidebar() {
    let root = document.getElementById(ROOT_ID);
    if (root) return root;

    ensureStyleInjected();

    root = document.createElement("aside");
    root.id = ROOT_ID;
    root.setAttribute("aria-label", "LinkedIn Helper Sidebar");
    root.innerHTML = `
      <div class="lih-header">
        <div class="lih-title">
          <h2>LinkedIn Helper</h2>
          <p>Comment suggestions</p>
        </div>
        <div class="lih-auth-section">
          <span id="lih-auth-badge" class="lih-badge lih-badge-out">Not logged in</span>
          <button id="lih-auth-login" type="button" class="lih-auth-btn">Log in</button>
          <button id="lih-auth-logout" type="button" class="lih-auth-btn" style="display:none;">Log out</button>
        </div>
        <button class="lih-close" type="button" aria-label="Close sidebar" title="Close">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4z"/>
          </svg>
        </button>
      </div>

      <div class="lih-body">
        <div class="lih-card">
          <p class="lih-card-title">Post</p>
          <p id="lih-post-text"></p>
          <p class="lih-hint" id="lih-empty-hint" style="display:none;">Click "Suggest" on a LinkedIn post to load the text here.</p>
        </div>

        <div class="lih-card">
          <p class="lih-card-title">Tone</p>
          <div class="lih-row">
            <div style="display:flex; flex-direction:column; gap:6px; flex:1;">
              <span class="lih-label">Select tone</span>
              <select id="lih-tone">
                <option value="thoughtful">Thoughtful</option>
                <option value="supportive">Supportive</option>
                <option value="curious">Curious</option>
                <option value="confident">Confident</option>
                <option value="concise">Concise</option>
                <option value="friendly">Friendly</option>
                <option value="expert">Expert</option>
              </select>
            </div>

            <button id="lih-generate" type="button">Generate</button>
          </div>
        </div>

        <div class="lih-card">
          <p class="lih-card-title">Suggestions</p>
          <p id="lih-output" class="lih-hint">Suggestions will appear here.</p>
        </div>
      </div>
    `;

    // Close button
    const closeBtn = root.querySelector(".lih-close");
    closeBtn?.addEventListener("click", () => closeSidebar());

    // Generate button — single, clean mock generator (MS5 behaviour)
    const genBtn = root.querySelector("#lih-generate");
    genBtn?.addEventListener("click", () => {
      const tone = (root.querySelector("#lih-tone")?.value || "thoughtful").trim();
      const postText = (root.querySelector("#lih-post-text")?.textContent || "").trim();
      const output = root.querySelector("#lih-output");
      if (!output) return;

      if (!postText) {
        output.textContent = 'No post text loaded yet. Click "Suggest" on a post first.';
        output.classList.add("lih-hint");
        return;
      }

      const excerpt = postText.slice(0, 110).replace(/\s+/g, " ").trim();

      output.classList.remove("lih-hint");
      output.textContent =
        `Tone: ${tone}\n\n` +
        `1) Thanks for sharing this \u2014 the part about "${excerpt}" really resonated.\n\n` +
        `2) This is a strong insight. Curious \u2014 what would you say was the biggest trade-off you had to make?\n\n` +
        `3) Love how clearly you've framed this. I'm taking away a few practical points here.`;
    });

    // Auth buttons
    const loginBtn = root.querySelector("#lih-auth-login");
    loginBtn?.addEventListener("click", async () => {
      loginBtn.disabled = true;
      loginBtn.textContent = "Logging in\u2026";
      try {
        const res = await sendAuthMessage("LIH_AUTH_LOGIN");
        currentSession = res?.session || null;
      } catch (e) {
        // ignore
      }
      loginBtn.disabled = false;
      loginBtn.textContent = "Log in";
      updateAuthUI(root);
    });

    const logoutBtn = root.querySelector("#lih-auth-logout");
    logoutBtn?.addEventListener("click", async () => {
      logoutBtn.disabled = true;
      try {
        await sendAuthMessage("LIH_AUTH_LOGOUT");
        currentSession = null;
      } catch (e) {
        // ignore
      }
      logoutBtn.disabled = false;
      updateAuthUI(root);
    });

    document.body.appendChild(root);

    // Fetch initial auth state
    fetchSessionAndUpdate(root);

    return root;
  }

  function openSidebar() {
    const root = ensureSidebar();
    root.classList.add("lih-open");
  }

  function closeSidebar() {
    const root = document.getElementById(ROOT_ID);
    if (!root) return;
    root.classList.remove("lih-open");
  }

  function setPostText(text) {
    const root = ensureSidebar();
    const postEl = root.querySelector("#lih-post-text");
    const hintEl = root.querySelector("#lih-empty-hint");
    if (!postEl) return;

    const cleaned = (text ?? "").toString().trim();
    postEl.textContent = cleaned;

    if (hintEl) hintEl.style.display = cleaned ? "none" : "block";
  }

  /**
   * Public API for Milestone 3 click handler — unchanged.
   */
  window.LinkedInHelperSidebar = {
    openWithPostText: (text) => {
      try {
        openSidebar();
        setPostText(text);
      } catch (e) {
        // Never break Milestone 3 flow
      }
    },
    open: () => {
      try { openSidebar(); } catch (e) {}
    },
    close: () => {
      try { closeSidebar(); } catch (e) {}
    },
    setPostText: (text) => {
      try { setPostText(text); } catch (e) {}
    }
  };

  // Runtime messaging support (unchanged)
  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "LIH_SIDEBAR_OPEN") {
        window.LinkedInHelperSidebar.openWithPostText(msg.postText || "");
      } else if (msg.type === "LIH_SIDEBAR_SET_TEXT") {
        window.LinkedInHelperSidebar.setPostText(msg.postText || "");
      } else if (msg.type === "LIH_SIDEBAR_CLOSE") {
        window.LinkedInHelperSidebar.close();
      }
    });
  } catch (e) {
    // ignore
  }
})();
