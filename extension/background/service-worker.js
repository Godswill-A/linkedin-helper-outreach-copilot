/**
 * Background Service Worker — LinkedIn Helper
 */

console.log("[Background] Service worker booting");

// Keep pending text to populate UI
let pendingPostText = null;

function broadcastToSidePanel(payload) {
  try {
    chrome.runtime.sendMessage({ type: "set-post-text", payload }, () => {
      // IMPORTANT: read lastError or Chrome will spam "Unchecked runtime.lastError"
      const err = chrome.runtime.lastError;
      if (err) {
        // Sidepanel not open / no receiver — normal situation, ignore.
        return;
      }
    });
  } catch {
    // ignore
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  try {
    const type = message?.type;
    if (!type) {
      sendResponse?.({ success: false, error: "Missing message type" });
      return false;
    }

    // --- Bridge ACK handler (important) ---
    if (type === "VSC_AUTH_SESSION_SAVED") {
      console.log("[Background] VSC_AUTH_SESSION_SAVED received");
if (type === "VSC_AUTH_SESSION_CLEARED") {
  console.log("[Background] VSC_AUTH_SESSION_CLEARED received");
  try { sendResponse?.({ ok: true }); } catch {}
  return false;
}


      // ACK back so web-bridge can forward to page if needed
      try {
        chrome.runtime.sendMessage({ type: "VSC_SESSION_ACK" });
      } catch {}

      try {
        sendResponse?.({ ok: true });
      } catch {}
      return false;
    }

    // --- Existing overlay handlers ---
    if (type === "ping") {
      sendResponse({ success: true, message: "pong" });
      return false;
    }

    if (type === "open-with-text") {
      const payload = {
        text: message?.payload?.text || "",
        url: message?.payload?.url || "",
        fallback: !!message?.payload?.fallback,
        timestamp: Date.now(),
      };
      pendingPostText = payload;
      broadcastToSidePanel(payload);
      sendResponse({ success: true });
      return false;
    }

    if (type === "get-pending-text") {
      if (pendingPostText && Date.now() - pendingPostText.timestamp < 30000) {
        sendResponse({ success: true, data: pendingPostText });
        pendingPostText = null;
      } else {
        sendResponse({ success: false, error: "No pending text" });
      }
      return false;
    }

    sendResponse({ success: false, error: `Unknown message type: ${type}` });
    return false;
  } catch (e) {
    console.error("[Background] onMessage error:", e);
    try {
      sendResponse?.({ success: false, error: String(e?.message || e) });
    } catch {}
    return false;
  }
});
