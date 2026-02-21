/**
 * ⚠️ FROZEN / LEGACY FILE
 * This file is retained for backward compatibility only.
 * Current MS6+ auth uses vsc/web-bridge.js + vsc/auth.js with keys:
 * - vsc_auth_token / vsc_auth_refresh_token / vsc_auth_user_email
 *
 * Do not modify or reintroduce this into the active auth flow without an explicit migration plan.
 */

/**
 * Extension Authentication Module (MS6C)
 * Handles OAuth flow via chrome.identity.launchWebAuthFlow
 */
(() => {
  "use strict";

  const SESSION_KEY = "supabase_session";
  const AUTH_URL = "https://linkedinhelper.lovable.app/extension/connect";

  function base64UrlToBase64(str) {
    // base64url -> base64
    return str.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(str.length / 4) * 4, "=");
  }

  const auth = {
    /**
     * Launch interactive OAuth flow and store session
     * @returns {Promise<{session: object|null, error: Error|null}>}
     */
    async login() {
      try {
        const redirectUrl = chrome.identity.getRedirectURL();
        const authUrl = `${AUTH_URL}?redirect_uri=${encodeURIComponent(redirectUrl)}`;

        const responseUrl = await new Promise((resolve, reject) => {
          chrome.identity.launchWebAuthFlow(
            { url: authUrl, interactive: true },
            (redirectedUrl) => {
              if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
              } else if (!redirectedUrl) {
                reject(new Error("No redirect URL received"));
              } else {
                resolve(redirectedUrl);
              }
            }
          );
        });

        const session = this._parseAuthResponse(responseUrl);

        if (!session.access_token) {
          return { session: null, error: new Error("No access token in response") };
        }

        await this._storeSession(session);
        return { session, error: null };
      } catch (error) {
        console.error("[auth] Login failed:", error);
        return { session: null, error };
      }
    },

    /**
     * Parse auth response URL for tokens and user info
     * @param {string} url
     * @returns {object}
     */
    _parseAuthResponse(url) {
      const session = {
        access_token: null,
        refresh_token: null,
        expires_in: null,
        expires_at: null,
        token_type: null,
        user: null
      };

      try {
        const urlObj = new URL(url);
        const hashParams = new URLSearchParams(urlObj.hash.substring(1));

        session.access_token = hashParams.get("access_token");
        session.refresh_token = hashParams.get("refresh_token");
        session.token_type = hashParams.get("token_type") || "bearer";

        const expiresIn = hashParams.get("expires_in");
        if (expiresIn) {
          session.expires_in = parseInt(expiresIn, 10);
          session.expires_at = Math.floor(Date.now() / 1000) + session.expires_in;
        }

        const userEmail = hashParams.get("email") || hashParams.get("user_email");
        if (userEmail) {
          session.user = { email: userEmail };
        }

        if (session.access_token && !session.user) {
          session.user = this._decodeUserFromToken(session.access_token);
        }
      } catch (error) {
        console.error("[auth] Failed to parse auth response:", error);
      }

      return session;
    },

    /**
     * Decode user info from JWT access token
     * @param {string} token
     * @returns {object|null}
     */
    _decodeUserFromToken(token) {
      try {
        const parts = token.split(".");
        if (parts.length !== 3) return null;

        const payloadJson = atob(base64UrlToBase64(parts[1]));
        const payload = JSON.parse(payloadJson);

        return {
          id: payload.sub,
          email: payload.email,
          role: payload.role,
          aud: payload.aud
        };
      } catch (error) {
        console.error("[auth] Failed to decode token:", error);
        return null;
      }
    },

    _storeSession(session) {
      return new Promise((resolve) => {
        chrome.storage.local.set({ [SESSION_KEY]: session }, resolve);
      });
    },

    async getSession() {
      return new Promise((resolve) => {
        chrome.storage.local.get([SESSION_KEY], (result) => {
          const session = result[SESSION_KEY] || null;

          if (session && session.expires_at) {
            const now = Math.floor(Date.now() / 1000);
            if (now >= session.expires_at) {
              console.log("[auth] Session expired");
              this.logout().then(() => resolve(null));
              return;
            }
          }

          resolve(session);
        });
      });
    },

    async isLoggedIn() {
      const session = await this.getSession();
      return session !== null && session.access_token !== null;
    },

    logout() {
      return new Promise((resolve) => {
        chrome.storage.local.remove([SESSION_KEY], () => {
          console.log("[auth] Session cleared");
          resolve();
        });
      });
    },

    async getAccessToken() {
      const session = await this.getSession();
      return session?.access_token || null;
    }
  };

  // Export to global scope (works in service worker + extension pages)
  globalThis.ExtensionAuth = auth;
})();
