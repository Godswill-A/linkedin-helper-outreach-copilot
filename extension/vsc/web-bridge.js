(() => {
  "use strict";

  console.log("[VSC] web-bridge alive on", window.location.href);

  const TOKEN_KEY = "vsc_auth_token";
  const REFRESH_KEY = "vsc_auth_refresh_token";
  const USER_KEY = "vsc_auth_user_email";

  // NEW: includes legacy key too (harmless if missing)
  const AUTH_KEYS = [TOKEN_KEY, REFRESH_KEY, USER_KEY, "supabase_session"];

  function isValidMsg(event) {
    // Must be the same page
    if (event.source !== window) return false;
    // Must be same origin
    if (event.origin !== window.location.origin) return false;

    const d = event.data;
    if (!d) return false;

    // Allow save + clear
    if (d.type !== "VSC_AUTH_SESSION" && d.type !== "VSC_AUTH_CLEAR_SESSION") return false;

    // Only validate tokens for save
    if (d.type === "VSC_AUTH_SESSION") {
      if (typeof d.access_token !== "string" || d.access_token.length < 20) return false;
      // Supabase refresh tokens can be short — just require a non-empty string
      if (typeof d.refresh_token !== "string" || d.refresh_token.length < 6) return false;
    }

    return true;
  }

  // 1) Page -> Extension (save tokens OR clear tokens)
  window.addEventListener("message", (event) => {
    if (!isValidMsg(event)) return;

    // NEW: clear handler
    if (event.data.type === "VSC_AUTH_CLEAR_SESSION") {
      chrome.storage.local.remove(AUTH_KEYS, () => {
        const err = chrome.runtime.lastError;
        if (err) {
          console.error("[VSC] storage.remove failed:", err);
          window.postMessage(
            { type: "VSC_AUTH_SESSION_CLEAR_ERROR", error: String(err.message || err) },
            window.location.origin
          );
          return;
        }

        console.log("[VSC] cleared session from chrome.storage.local");
        window.postMessage({ type: "VSC_AUTH_SESSION_CLEARED" }, window.location.origin);

        try {
          chrome.runtime.sendMessage({ type: "VSC_AUTH_SESSION_CLEARED" }, () => {
            const e2 = chrome.runtime.lastError;
            if (e2) console.warn("[VSC] sendMessage to background lastError:", e2.message);
          });
        } catch (e) {
          console.warn("[VSC] sendMessage failed:", e);
        }
      });

      return;
    }

    // Existing: save handler
    const { access_token, refresh_token, email } = event.data;

    chrome.storage.local.set(
      {
        [TOKEN_KEY]: access_token,
        [REFRESH_KEY]: refresh_token,
        [USER_KEY]: typeof email === "string" ? email : null,
      },
      () => {
        const err = chrome.runtime.lastError;
        if (err) {
          console.error("[VSC] storage.set failed:", err);
          window.postMessage(
            { type: "VSC_AUTH_SESSION_ERROR", error: String(err.message || err) },
            window.location.origin
          );
          return;
        }

        console.log("[VSC] saved session to chrome.storage.local");

        window.postMessage({ type: "VSC_AUTH_SESSION_SAVED" }, window.location.origin);

        try {
          chrome.runtime.sendMessage({ type: "VSC_AUTH_SESSION_SAVED" }, () => {
            const e2 = chrome.runtime.lastError;
            if (e2) console.warn("[VSC] sendMessage to background lastError:", e2.message);
          });
        } catch (e) {
          console.warn("[VSC] sendMessage failed:", e);
        }
      }
    );
  });

  // 2) Background -> web-bridge -> Page (forward ACK)
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || !msg.type) return;

    if (msg.type === "VSC_SESSION_ACK" || msg.type === "VSC_AUTH_SESSION_SAVED") {
      window.postMessage({ type: "VSC_AUTH_SESSION_SAVED" }, window.location.origin);
    }

    if (msg.type === "VSC_AUTH_SESSION_CLEARED") {
      window.postMessage({ type: "VSC_AUTH_SESSION_CLEARED" }, window.location.origin);
    }
  });
})();
