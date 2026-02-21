/**
 * Messaging Utilities
 * Shared helpers for message passing between extension components
 */

/**
 * Send a message to the background service worker
 * @param {string} type - Message type
 * @param {object} payload - Message payload
 * @returns {Promise<object>} Response from background
 */
export async function sendToBackground(type, payload = {}) {
  try {
    const response = await chrome.runtime.sendMessage({
      source: 'content-script',
      type,
      payload
    });
    return response;
  } catch (error) {
    console.error('[Messaging] Error sending to background:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Create a message handler with logging
 * @param {string} componentName - Name of the component for logging
 * @param {object} handlers - Map of message types to handler functions
 * @returns {function} Message listener function
 */
export function createMessageHandler(componentName, handlers) {
  return (message, sender, sendResponse) => {
    console.log(`[${componentName}] Received:`, message.type, message);

    const handler = handlers[message.type];
    if (handler) {
      Promise.resolve(handler(message, sender))
        .then(sendResponse)
        .catch((error) => {
          console.error(`[${componentName}] Handler error:`, error);
          sendResponse({ success: false, error: error.message });
        });
      return true; // Keep channel open for async response
    }

    console.warn(`[${componentName}] Unknown message type:`, message.type);
    sendResponse({ success: false, error: 'Unknown message type' });
    return false;
  };
}

/**
 * Storage utilities for the extension
 */
export const storage = {
  async get(key) {
    const result = await chrome.storage.local.get(key);
    return result[key];
  },

  async set(key, value) {
    await chrome.storage.local.set({ [key]: value });
  },

  async remove(key) {
    await chrome.storage.local.remove(key);
  },

  async clear() {
    await chrome.storage.local.clear();
  }
};
