// overlay.js (FULL UPDATED VERSION — UI polish + auth gating + MS7 AI suggestions)
// Scope: UI-only improvements + require login for Generate/Insert + AI generation (fallback to mock).
// Does NOT change extraction, injection, insertion modules.

(() => {
  "use strict";

  const VSC = (window.VSC = window.VSC || {});
  const UI = VSC.UI;
  const CONFIG = VSC.CONFIG || {};

  // -----------------------------
  // Status banner (persistent + dismissible)
  // -----------------------------
  function hideStatus() {
    if (!UI.statusEl) return;

    const msg = UI.statusEl.querySelector(".vsc-status-msg");
    if (msg) msg.textContent = "";

    UI.statusEl.classList.add("vsc-hidden");

    if (UI._statusTimer) {
      clearTimeout(UI._statusTimer);
      UI._statusTimer = null;
    }
  }

  function showStatus(message, type = "info", autoHideMs = 0) {
    if (!UI.statusEl) return;

    if (UI._statusTimer) {
      clearTimeout(UI._statusTimer);
      UI._statusTimer = null;
    }

    const msg = UI.statusEl.querySelector(".vsc-status-msg");
    if (msg) msg.textContent = message || "";

    UI.statusEl.dataset.type = type || "info";
    UI.statusEl.classList.remove("vsc-hidden");

    if (autoHideMs && autoHideMs > 0 && type !== "warning") {
      UI._statusTimer = setTimeout(() => hideStatus(), autoHideMs);
    }
  }
  VSC.showStatus = showStatus;
  VSC.hideStatus = hideStatus;

  function updateCharCount() {
    if (UI.charCountEl && UI.postTextEl) {
      UI.charCountEl.textContent = `${UI.postTextEl.value.length} characters`;
    }
  }
  VSC.updateCharCount = updateCharCount;

  // -----------------------------
  // Auth helpers (storage-first)
  // -----------------------------
  const TOKEN_KEY = "vsc_auth_token";
  const REFRESH_KEY = "vsc_auth_refresh_token";
  const USER_KEY = "vsc_auth_user_email";

  function setAuthBusy(isBusy) {
    if (!UI.loginSubmitBtnEl || !UI.signupBtnEl || !UI.emailInputEl || !UI.passwordInputEl) return;
    UI.loginSubmitBtnEl.disabled = isBusy;
    UI.signupBtnEl.disabled = isBusy;
    UI.emailInputEl.disabled = isBusy;
    UI.passwordInputEl.disabled = isBusy;
    UI.loginSubmitBtnEl.textContent = isBusy ? "Signing in…" : "Log in";
  }

  function setLoggedOutUIState(isOut) {
    if (UI.generateBtnEl) UI.generateBtnEl.disabled = !!isOut;
    if (UI.insertBtnEl) UI.insertBtnEl.disabled = !!isOut;
    if (UI.needLoginEl) UI.needLoginEl.classList.toggle("vsc-hidden", !isOut);
  }

  function readStoredAuth(cb) {
  try {
    if (!chrome?.storage?.local) {
      // 🔥 Critical guard — prevents undefined crash
      cb({ loggedIn: false, email: null, token: null, refresh: null });
      return;
    }

    chrome.storage.local.get([TOKEN_KEY, REFRESH_KEY, USER_KEY], (res) => {
      const token = res?.[TOKEN_KEY] || null;
      const refresh = res?.[REFRESH_KEY] || null;
      const email = res?.[USER_KEY] || null;
      const loggedIn = !!token && !!refresh;
      cb({ loggedIn, email, token, refresh });
    });
  } catch (err) {
  // During extension reload/update, old page scripts can keep running briefly.
  // Any chrome.* call can throw "Extension context invalidated" — ignore + stop.
  const msg = String(err?.message || err || "");
  if (/context invalidated/i.test(msg)) {
  return; // do not spam console, do not keep looping
}

  console.warn("[VSC] readStoredAuth failed:", err);
  cb({ loggedIn: false, email: null, token: null, refresh: null });
}

}

  async function isLoggedIn() {
    return new Promise((resolve) => {
      readStoredAuth(({ loggedIn }) => resolve(!!loggedIn));
    });
  }

  async function getAccessToken() {
  return new Promise((resolve) => {
    try {
      if (!chrome?.storage?.local) {
        resolve(null);
        return;
      }

      readStoredAuth(({ token }) => resolve(token || null));
    } catch {
      resolve(null);
    }
  });
}

  async function refreshAuthUI({ quiet = true } = {}) {
    if (!UI.authStatusEl || !UI.logoutBtnEl || !UI.authFormEl) return;

    return new Promise((resolve) => {
      readStoredAuth(({ loggedIn, email }) => {
        UI._isLoggedIn = !!loggedIn;

        UI.authStatusEl.textContent = loggedIn
          ? `Logged in${email ? ` • ${email}` : ""}`
          : "Not logged in";
        UI.authStatusEl.className = `vsc-auth-status ${loggedIn ? "vsc-auth-in" : "vsc-auth-out"}`;

        UI.logoutBtnEl.classList.toggle("vsc-hidden", !loggedIn);
        UI.authFormEl.classList.toggle("vsc-hidden", loggedIn);

        setLoggedOutUIState(!loggedIn);

        if (!loggedIn && UI.passwordInputEl) UI.passwordInputEl.value = "";

        if (!quiet) {
          if (loggedIn) showStatus("You’re signed in ✅", "success", 0);
          else showStatus("Not signed in — please log in to continue.", "warning", 0);
        }

        resolve();
      });
    });
  }

  async function handleLoginSubmit() {
    if (!VSC.auth || typeof VSC.auth.signIn !== "function") {
      showStatus("Sign-in not available: update auth.js (Supabase signIn).", "warning");
      return;
    }

    const email = (UI.emailInputEl?.value || "").trim();
    const password = UI.passwordInputEl?.value || "";

    if (!email) {
      UI.emailInputEl?.focus();
      showStatus("Enter your email address.", "warning");
      return;
    }
    if (!password) {
      UI.passwordInputEl?.focus();
      showStatus("Enter your password.", "warning");
      return;
    }

    try {
      setAuthBusy(true);
      showStatus("Signing you in…", "info", 0);
      await VSC.auth.signIn(email, password);

      await refreshAuthUI({ quiet: true });
      setTimeout(() => refreshAuthUI({ quiet: true }), 300);

      showStatus("Signed in ✅", "success", 0);
    } catch (e) {
      const raw = String(e?.message || e || "Login failed");
      const lower = raw.toLowerCase();
      if (lower.includes("invalid login credentials")) {
        showStatus(
          "Account not found or password incorrect. If you don’t have an account yet, click “Create account”.",
          "warning"
        );
      } else {
        showStatus(raw, "warning");
      }
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignup() {
    if (!VSC.auth || typeof VSC.auth.signUp !== "function") {
      showStatus("Sign-up not available: update auth.js (Supabase signUp).", "warning");
      return;
    }

    const email = (UI.emailInputEl?.value || "").trim();
    const password = UI.passwordInputEl?.value || "";

    if (!email) {
      UI.emailInputEl?.focus();
      showStatus("Enter an email address to create an account.", "warning");
      return;
    }
    if (!password || password.length < 6) {
      UI.passwordInputEl?.focus();
      showStatus("Choose a password (6+ characters).", "warning");
      return;
    }

    try {
      setAuthBusy(true);
      showStatus("Creating your account…", "info", 0);
      const res = await VSC.auth.signUp(email, password);

      if (res?.loggedIn) showStatus("Account created + signed in ✅", "success", 0);
      else
        showStatus(
          "Account created. Check your email to confirm — you’ll be signed in automatically after confirmation.",
          "info",
          0
        );

      await refreshAuthUI({ quiet: true });
      setTimeout(() => refreshAuthUI({ quiet: true }), 300);
    } catch (e) {
      showStatus(String(e?.message || e || "Sign up failed"), "warning");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    try {
      try {
        chrome.storage.local.remove([TOKEN_KEY, REFRESH_KEY, USER_KEY], () => {});
      } catch {}

      if (typeof VSC.auth?.signOut === "function") await VSC.auth.signOut();
      else if (typeof VSC.auth?.clearToken === "function") await VSC.auth.clearToken();

      showStatus("Signed out", "info", 0);
      await refreshAuthUI({ quiet: true });
    } catch {
      showStatus("Logout failed (try again).", "warning");
    }
  }

  function wireAuthAutoRefresh() {
    if (UI._authAutoRefreshWired) return;
    UI._authAutoRefreshWired = true;

    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "local") return;
        if (changes[TOKEN_KEY] || changes[REFRESH_KEY] || changes[USER_KEY]) {
          refreshAuthUI({ quiet: true });
        }
      });
    } catch {}

    window.addEventListener("message", (e) => {
      if (e?.source !== window) return;
      const t = e?.data?.type;
      if (t === "VSC_AUTH_SESSION_SAVED" || t === "VSC_SESSION_ACK") {
        refreshAuthUI({ quiet: true });
      }
    });

    window.addEventListener("focus", () => refreshAuthUI({ quiet: true }));
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") refreshAuthUI({ quiet: true });
    });
  }

  // -----------------------------
  // MS7: AI generation (fallback to mock)
  // -----------------------------
  function getAiEndpoint() {
    // If someone adds an explicit URL later, we’ll respect it.
    if (CONFIG?.AI_SUGGESTIONS_URL) return String(CONFIG.AI_SUGGESTIONS_URL);

    // Otherwise, default to the Supabase project + your existing function name.
    const base = CONFIG?.SUPABASE_URL ? String(CONFIG.SUPABASE_URL).replace(/\/+$/, "") : "";
    if (!base) return "";
    return `${base}/functions/v1/generate-comment`;
  }

  function coerceSuggestionsShape(data) {
    const raw = data?.suggestions ?? data?.items ?? data?.results ?? data;
    const arr = Array.isArray(raw) ? raw : [];
    const out = [];

    for (let i = 0; i < arr.length; i++) {
      const item = arr[i];
      const text = typeof item === "string" ? item : (item?.text || item?.content || "");
      if (!text || typeof text !== "string") continue;
      out.push({ id: i + 1, text: text.trim() });
    }
    return out.slice(0, 5);
  }

  async function fetchAiSuggestions({ postText, tone }) {
    const endpoint = getAiEndpoint();
    if (!endpoint) {
      const err = new Error("AI endpoint not configured (missing SUPABASE_URL).");
      err.code = "NO_ENDPOINT";
      throw err;
    }

    const token = await getAccessToken();
    if (!token) {
      const err = new Error("Not logged in (missing access token).");
      err.code = "NO_TOKEN";
      throw err;
    }

    const controller = new AbortController();
    const timeoutMs = 15000;
    const t = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(endpoint, {
        method: "POST",
       headers: {
  "Content-Type": "application/json",
  "apikey": VSC.CONFIG.SUPABASE_ANON_KEY,
  "Authorization": `Bearer ${token}`
},

        body: JSON.stringify({
          postText,
          tone,
          source: "extension-overlay",
          v: 1
        }),
        signal: controller.signal
      });

      let payload = null;
      try {
        payload = await res.json();
      } catch {}

      if (!res.ok) {
        const msg = payload?.error || payload?.message || `AI request failed (${res.status})`;
        const err = new Error(String(msg));
        err.code = "HTTP_ERROR";
        err.status = res.status;
        throw err;
      }

      const suggestions = coerceSuggestionsShape(payload);
      if (!suggestions.length) {
        const err = new Error("AI returned no suggestions (unexpected response shape).");
        err.code = "BAD_SHAPE";
        throw err;
      }

      return suggestions;
    } finally {
      clearTimeout(t);
    }
  }

  // -----------------------------
  // Existing mock suggestion flow (unchanged)
  // -----------------------------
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
    const topic = words.length > 5 ? words.slice(0, 5).join(" ") + "..." : postText.substring(0, 50) || "this topic";

    const templates = toneTemplates[tone] || toneTemplates.supportive;
    return templates.map((template, index) => ({
      id: index + 1,
      text: template.replace(/\{\{topic\}\}/g, topic)
    }));
  }

  function renderSuggestions(suggestions) {
    if (!UI.suggestionsListEl || !UI.suggestionsSectionEl) return;

    UI.suggestionsListEl.innerHTML = "";
    UI.suggestionsListEl.dataset.suggestions = JSON.stringify(suggestions);

    suggestions.forEach((s, idx) => {
      const card = document.createElement("div");
      card.className = "vsc-suggestion-card";
      card.dataset.index = String(idx);

      card.innerHTML = `
        <p class="vsc-suggestion-text">${VSC.escapeHtml(s.text)}</p>
        <div class="vsc-suggestion-actions">
          <button class="vsc-btn vsc-btn-ghost vsc-select-btn" data-index="${idx}">Select</button>
        </div>
      `;
      UI.suggestionsListEl.appendChild(card);
    });

    UI.suggestionsSectionEl.classList.remove("vsc-hidden");
  }

  function selectSuggestion(index) {
    const suggestions = JSON.parse(UI.suggestionsListEl?.dataset?.suggestions || "[]");
    const suggestion = suggestions[index];
    if (!suggestion) return;

    UI.selectedIndex = index;
    UI.originalSelectedText = suggestion.text || "";

    UI.root.querySelectorAll(".vsc-suggestion-card").forEach((card, i) => {
      card.classList.toggle("vsc-selected", i === index);
    });

    if (UI.editSectionEl) UI.editSectionEl.classList.remove("vsc-hidden");
    if (UI.editTextEl) {
      UI.editTextEl.value = suggestion.text;
      UI.editTextEl.focus();
    }
  }
  VSC.selectSuggestion = selectSuggestion;

  async function handleGenerate() {
    if (!(await isLoggedIn())) {
      showStatus("Please log in to generate suggestions.", "warning");
      return;
    }

    const postText = (UI.postTextEl?.value || "").trim();
    const tone = UI.toneSelectEl?.value || "supportive";

    if (!postText) {
      UI.postTextEl?.focus();
      showStatus("Paste or load a post first.", "warning");
      return;
    }

    UI.generateBtnEl.disabled = true;
    UI.generateBtnEl.textContent = "Generating...";
    showStatus("Generating suggestions…", "info", 0);

    await new Promise((r) => setTimeout(r, 150));

    try {
      const suggestions = await fetchAiSuggestions({ postText, tone });
      renderSuggestions(suggestions);

      UI.selectedIndex = null;
      UI.originalSelectedText = "";
      if (UI.editSectionEl) UI.editSectionEl.classList.add("vsc-hidden");
      if (UI.editTextEl) UI.editTextEl.value = "";

      UI.generateBtnEl.disabled = false;
      UI.generateBtnEl.textContent = "Generate suggestions";

      showStatus("Suggestions ready ✅", "success", 0);
      return;
    } catch (e) {
      const msg = String(e?.message || e || "AI generation failed");
      VSC.log?.("[VSC] AI generate failed → fallback:", msg);

      const suggestions = generateMockSuggestions(postText, tone);
      renderSuggestions(suggestions);

      UI.selectedIndex = null;
      UI.originalSelectedText = "";
      if (UI.editSectionEl) UI.editSectionEl.classList.add("vsc-hidden");
      if (UI.editTextEl) UI.editTextEl.value = "";

      UI.generateBtnEl.disabled = false;
      UI.generateBtnEl.textContent = "Generate suggestions";

      showStatus(`AI unavailable — showing fallback suggestions. (${msg})`, "warning", 0);
    }
  }
  VSC.handleGenerate = handleGenerate;

  function handleResetEdit() {
    if (!UI.editTextEl) return;
    UI.editTextEl.value = UI.originalSelectedText || "";
    UI.editTextEl.focus();
    showStatus("Reset to original suggestion", "info", 0);
  }
  VSC.handleResetEdit = handleResetEdit;

  VSC.setPostTextInUI = function setPostTextInUI(text, meta = {}) {
    if (!UI.postTextEl) return;

    UI.postTextEl.value = VSC.sanitizeForDisplay(text || "");
    updateCharCount();

    UI.selectedIndex = null;
    UI.originalSelectedText = "";
    if (UI.suggestionsSectionEl) UI.suggestionsSectionEl.classList.add("vsc-hidden");
    if (UI.suggestionsListEl) UI.suggestionsListEl.innerHTML = "";
    if (UI.editSectionEl) UI.editSectionEl.classList.add("vsc-hidden");
    if (UI.editTextEl) UI.editTextEl.value = "";

    const loggedIn = !!UI._isLoggedIn;

    if (meta?.fallback) {
      showStatus(
        loggedIn
          ? "Text extracted (best effort) — verify if needed"
          : "Text extracted — log in to generate suggestions.",
        "warning"
      );
    } else {
      if (loggedIn) showStatus("Post text loaded", "success", 0);
      else showStatus("Post text loaded — log in to generate suggestions.", "info", 0);
    }

    UI.postTextEl.focus();
  };

  // -----------------------------
  // UI + Styles + Mount
  // -----------------------------
  VSC.ensureOverlay = function ensureOverlay() {
    if (UI.root) return;

    const root = document.createElement("div");
    root.id = CONFIG.OVERLAY_ID;
    root.style.position = "fixed";
    root.style.top = "0";
    root.style.right = "0";
    root.style.height = "100vh";
    root.style.width = `${CONFIG.OVERLAY_WIDTH}px`;
    root.style.maxWidth = "min(560px, 92vw)";
    root.style.zIndex = "2147483646";
    root.style.background = "#fff";
    root.style.boxShadow = "0 0 0 1px rgba(0,0,0,0.08), 0 10px 30px rgba(0,0,0,0.18)";
    root.style.transform = `translateX(${CONFIG.OVERLAY_WIDTH}px)`;
    root.style.transition = "transform 180ms ease";
    root.style.display = "flex";
    root.style.flexDirection = "column";
    root.style.fontFamily = "system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif";

    const style = document.createElement("style");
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

      #${CONFIG.OVERLAY_ID} label {
        font-size:12px !important; font-weight:800 !important; color:rgba(0,0,0,0.75) !important;
        display:block !important; margin:14px 0 6px !important;
      }
      #${CONFIG.OVERLAY_ID} .vsc-icon-btn {
        width: 30px !important;
        height: 30px !important;
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        border: 1px solid rgba(0,0,0,0.12) !important;
        background: #fff !important;
        border-radius: 10px !important;
        cursor: pointer !important;
        color: rgba(0,0,0,0.65) !important;
        font-weight: 900 !important;
        line-height: 1 !important;
        padding: 0 !important;
      }
      #${CONFIG.OVERLAY_ID} .vsc-icon-btn:hover { background: rgba(0,0,0,0.05) !important; }

      #${CONFIG.OVERLAY_ID} .vsc-auth-top {
        display: flex !important;
        align-items: center !important;
        gap: 8px !important;
        margin-bottom: 6px !important;
      }
      #${CONFIG.OVERLAY_ID} #vsc-logout { margin-left: auto !important; }

      /* Status banner */
      #${CONFIG.OVERLAY_ID} .vsc-status {
        margin: 10px 0 6px !important;
        padding:10px 12px !important;
        border-radius:12px !important;
        font-size:12px !important;
        font-weight:700 !important;
        border: 1px solid rgba(0,0,0,0.08) !important;
        display:flex !important;
        align-items:flex-start !important;
        justify-content:space-between !important;
        gap:10px !important;
      }
      #${CONFIG.OVERLAY_ID} .vsc-status-msg { flex:1 !important; line-height:16px !important; }
      #${CONFIG.OVERLAY_ID} .vsc-status-x {
        border:0 !important; background:transparent !important; cursor:pointer !important;
        font-size:14px !important; line-height:1 !important;
        padding:2px 6px !important; border-radius:8px !important;
        color: rgba(0,0,0,0.55) !important;
      }
      #${CONFIG.OVERLAY_ID} .vsc-status-x:hover { background: rgba(0,0,0,0.06) !important; }

      #${CONFIG.OVERLAY_ID} #vsc-status[data-type="info"]    { background:rgba(37,99,235,0.08) !important; border-color:rgba(37,99,235,0.18) !important; color:#1d4ed8 !important; }
      #${CONFIG.OVERLAY_ID} #vsc-status[data-type="success"] { background:rgba(16,185,129,0.10) !important; border-color:rgba(16,185,129,0.22) !important; color:#047857 !important; }
      #${CONFIG.OVERLAY_ID} #vsc-status[data-type="warning"] { background:rgba(239,68,68,0.10) !important; border-color:rgba(239,68,68,0.22) !important; color:#991b1b !important; }

      /* Auth */
      #${CONFIG.OVERLAY_ID} .vsc-auth-row {
        display:flex !important; align-items:flex-start !important; justify-content:space-between !important;
        gap:10px !important; margin-top:8px !important; margin-bottom:10px !important;
        padding:10px 10px !important; border:1px solid rgba(0,0,0,0.10) !important; border-radius:12px !important;
        background: rgba(0,0,0,0.02) !important;
      }
      #${CONFIG.OVERLAY_ID} .vsc-auth-status {
        font-size:12px !important; font-weight:900 !important;
        padding:6px 10px !important; border-radius:999px !important;
        display:inline-block !important;
      }
      #${CONFIG.OVERLAY_ID} .vsc-auth-in { background: rgba(16,185,129,0.10) !important; color:#047857 !important; }
      #${CONFIG.OVERLAY_ID} .vsc-auth-out { background: rgba(245,158,11,0.12) !important; color:#92400e !important; }

      #${CONFIG.OVERLAY_ID} .vsc-auth-form { margin-top:10px !important; }

      #${CONFIG.OVERLAY_ID} .vsc-input {
        width:100% !important; border:1px solid rgba(0,0,0,0.15) !important; border-radius:12px !important;
        padding:10px 12px !important; font-size:13px !important; line-height:1.2 !important;
        min-height:42px !important; background:#fff !important; color:rgba(0,0,0,0.88) !important;
        outline:none !important;
      }
      #${CONFIG.OVERLAY_ID} .vsc-input:focus {
        border-color: rgba(10,102,194,0.65) !important;
        box-shadow: 0 0 0 3px rgba(10,102,194,0.15) !important;
      }
      #${CONFIG.OVERLAY_ID} .vsc-auth-actions { display:flex !important; gap:8px !important; margin-top:10px !important; }

      #${CONFIG.OVERLAY_ID} textarea {
        width:100% !important; min-height:170px !important; resize:vertical !important;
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
      #${CONFIG.OVERLAY_ID} .vsc-btn-secondary { background:rgba(0,0,0,0.07) !important; color:rgba(0,0,0,0.85) !important; }

      #${CONFIG.OVERLAY_ID} .vsc-section-title {
        margin-top:16px !important;
        margin-bottom:10px !important;
        font-weight:900 !important; font-size:12px !important; color:rgba(0,0,0,0.75) !important;
      }

      #${CONFIG.OVERLAY_ID} .vsc-suggestion-card { border:1px solid rgba(0,0,0,0.10) !important; border-radius:12px !important; padding:10px !important; margin-top:10px !important; background:#fff !important; }
      #${CONFIG.OVERLAY_ID} .vsc-suggestion-card.vsc-selected { outline:2px solid rgba(10,102,194,0.25) !important; }
      #${CONFIG.OVERLAY_ID} .vsc-suggestion-text { font-size:13px !important; line-height:1.4 !important; color:rgba(0,0,0,0.85) !important; margin:0 0 8px !important; white-space:pre-wrap !important; }
      #${CONFIG.OVERLAY_ID} .vsc-suggestion-actions { display:flex !important; justify-content:flex-end !important; }

      #${CONFIG.OVERLAY_ID} .vsc-edit textarea { min-height:120px !important; }
      #${CONFIG.OVERLAY_ID} .vsc-edit-actions { display:flex !important; gap:10px !important; margin-top:12px !important; }
      #${CONFIG.OVERLAY_ID} .vsc-edit-actions .vsc-btn { margin-top:0 !important; }
      #${CONFIG.OVERLAY_ID} .vsc-helper {
        margin-top: 6px !important;
        font-size: 12px !important;
        color: rgba(0,0,0,0.55) !important;
      }
    `;
    root.appendChild(style);

    const header = document.createElement("div");
    header.className = "vsc-header";
    header.innerHTML = `
      <div class="vsc-title">LinkedIn Helper</div>
      <button class="vsc-close" type="button" aria-label="Close">✕</button>
    `;
    root.appendChild(header);

    const body = document.createElement("div");
    body.className = "vsc-body";
    body.innerHTML = `
      <div id="vsc-status" class="vsc-status vsc-hidden" data-type="info" role="status" aria-live="polite">
        <div class="vsc-status-msg"></div>
        <button id="vsc-status-close" class="vsc-status-x" type="button" aria-label="Dismiss">✕</button>
      </div>

      <div class="vsc-auth-row">
        <div style="flex:1 !important;">
          <div class="vsc-section-title" style="margin:0 0 8px !important;">Account</div>

          <div class="vsc-auth-top">
            <div id="vsc-auth-status" class="vsc-auth-status vsc-auth-out">Not logged in</div>

            <button id="vsc-auth-refresh" class="vsc-icon-btn" type="button" title="Refresh login" aria-label="Refresh login">↻</button>

            <button id="vsc-logout" class="vsc-btn vsc-btn-ghost vsc-hidden" type="button">Log out</button>
          </div>

          <div id="vsc-auth-form" class="vsc-auth-form">
            <label style="margin:10px 0 6px !important;">Email</label>
            <input id="vsc-email" class="vsc-input" type="email" placeholder="you@example.com" autocomplete="email" />

            <label style="margin:10px 0 6px !important;">Password</label>
            <input id="vsc-password" class="vsc-input" type="password" placeholder="••••••••" autocomplete="current-password" />

            <div class="vsc-auth-actions">
              <button id="vsc-login-submit" class="vsc-btn vsc-btn-primary" type="button">Log in</button>
              <button id="vsc-signup" class="vsc-btn vsc-btn-secondary" type="button">Create account</button>
            </div>
          </div>
        </div>
      </div>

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
      <div id="vsc-need-login" class="vsc-helper vsc-hidden">Log in to generate suggestions</div>

      <div id="vsc-suggestions" class="vsc-hidden">
        <div class="vsc-section-title">Suggestions</div>
        <div id="vsc-suggestions-list"></div>
      </div>

      <div id="vsc-edit" class="vsc-edit vsc-hidden">
        <div class="vsc-section-title">Edit</div>
        <textarea id="vsc-edit-text"></textarea>
        <div class="vsc-edit-actions">
          <button id="vsc-insert" class="vsc-btn vsc-btn-primary" type="button">Insert into LinkedIn</button>
          <button id="vsc-reset" class="vsc-btn vsc-btn-secondary" type="button">Reset</button>
        </div>
      </div>
    `;
    root.appendChild(body);

    document.documentElement.appendChild(root);

    UI.root = root;
    UI.postTextEl = root.querySelector("#vsc-post-text");
    UI.toneSelectEl = root.querySelector("#vsc-tone");
    UI.generateBtnEl = root.querySelector("#vsc-generate");
    UI.suggestionsSectionEl = root.querySelector("#vsc-suggestions");
    UI.suggestionsListEl = root.querySelector("#vsc-suggestions-list");
    UI.editSectionEl = root.querySelector("#vsc-edit");
    UI.editTextEl = root.querySelector("#vsc-edit-text");
    UI.insertBtnEl = root.querySelector("#vsc-insert");
    UI.resetBtnEl = root.querySelector("#vsc-reset");
    UI.charCountEl = root.querySelector("#vsc-char-count");
    UI.statusEl = root.querySelector("#vsc-status");
    UI.needLoginEl = root.querySelector("#vsc-need-login");

    root.querySelector("#vsc-status-close")?.addEventListener("click", hideStatus);

    UI.authStatusEl = root.querySelector("#vsc-auth-status");
    UI.logoutBtnEl = root.querySelector("#vsc-logout");
    UI.authRefreshBtnEl = root.querySelector("#vsc-auth-refresh");
    UI.authFormEl = root.querySelector("#vsc-auth-form");
    UI.emailInputEl = root.querySelector("#vsc-email");
    UI.passwordInputEl = root.querySelector("#vsc-password");
    UI.loginSubmitBtnEl = root.querySelector("#vsc-login-submit");
    UI.signupBtnEl = root.querySelector("#vsc-signup");

    root.querySelector(".vsc-close")?.addEventListener("click", VSC.closeOverlay);

    UI.postTextEl.addEventListener("input", updateCharCount);
    UI.generateBtnEl.addEventListener("click", handleGenerate);

    UI.suggestionsListEl.addEventListener("click", (e) => {
      const btn = e.target.closest(".vsc-select-btn");
      if (!btn) return;
      const idx = parseInt(btn.dataset.index, 10);
      if (Number.isFinite(idx)) selectSuggestion(idx);
    });

    UI.insertBtnEl.addEventListener("click", async () => {
      if (!(await isLoggedIn())) {
        showStatus("Please log in to insert into LinkedIn.", "warning");
        return;
      }
      VSC.handleInsertIntoLinkedIn();
    });

    UI.resetBtnEl.addEventListener("click", handleResetEdit);

    UI.loginSubmitBtnEl?.addEventListener("click", handleLoginSubmit);
    UI.signupBtnEl?.addEventListener("click", handleSignup);
    UI.logoutBtnEl?.addEventListener("click", handleLogout);

    UI.authRefreshBtnEl?.addEventListener("click", async () => {
      showStatus("Checking login…", "info", 0);
      await refreshAuthUI({ quiet: false });
    });

    UI.passwordInputEl?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") handleLoginSubmit();
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") VSC.closeOverlay();
    });

    wireAuthAutoRefresh();
    updateCharCount();
    refreshAuthUI({ quiet: true });

    VSC.log("Overlay UI created");
  };

  VSC.openOverlay = function openOverlay() {
    VSC.ensureOverlay();
    UI.root.style.transform = "translateX(0)";

    refreshAuthUI({ quiet: true });
    setTimeout(() => refreshAuthUI({ quiet: true }), 600);
  };

  VSC.closeOverlay = function closeOverlay() {
    if (!UI.root) return;
    UI.root.style.transform = `translateX(${CONFIG.OVERLAY_WIDTH}px)`;
  };
})();
