(() => {
  "use strict";

  const VSC = (window.VSC = window.VSC || {});
  const CONFIG = VSC.CONFIG || {};

  const TOKEN_KEY = "vsc_auth_token";
  const REFRESH_KEY = "vsc_auth_refresh_token";
  const USER_KEY = "vsc_auth_user_email";

  function supabaseHeaders() {
    const key = CONFIG.SUPABASE_PUBLISHABLE_KEY;
    return {
      "Content-Type": "application/json",
      apikey: key,
      Authorization: `Bearer ${key}`,
    };
  }

  async function saveSession(session) {
    const access = session?.access_token || null;
    const refresh = session?.refresh_token || null;
    const email = session?.user?.email || null;

    await new Promise((resolve) => {
      chrome.storage.local.set({ [TOKEN_KEY]: access, [REFRESH_KEY]: refresh, [USER_KEY]: email }, resolve);
    });

    return { access, refresh, email };
  }

  async function clearSession() {
    await new Promise((resolve) => {
      chrome.storage.local.remove([TOKEN_KEY, REFRESH_KEY, USER_KEY], resolve);
    });
  }

  async function getStored(keys) {
    return new Promise((resolve) => chrome.storage.local.get(keys, resolve));
  }

  function getEmailRedirectTo() {
    // Prefer config if you ever want to override per-env; otherwise default
    return CONFIG.SUPABASE_EMAIL_REDIRECT_TO || "https://linkedinhelper.lovable.app/auth/callback";
  }

  VSC.auth = {
    // Backwards-compatible (MS6B)
    async getToken() {
      const res = await getStored([TOKEN_KEY]);
      return res[TOKEN_KEY] || null;
    },

    async setToken(token) {
      return new Promise((resolve) => {
        chrome.storage.local.set({ [TOKEN_KEY]: token }, resolve);
      });
    },

    async clearToken() {
      await clearSession();
    },

    // New: status
    async getEmail() {
      const res = await getStored([USER_KEY]);
      return res[USER_KEY] || null;
    },

    // New: sign up (email/password)
    async signUp(email, password) {
      const url = `${CONFIG.SUPABASE_URL}/auth/v1/signup`;

      // Controls where the confirmation email sends the user after they click confirm.
      const email_redirect_to = getEmailRedirectTo();

      const resp = await fetch(url, {
        method: "POST",
        headers: supabaseHeaders(),
        body: JSON.stringify({
          email,
          password,
          email_redirect_to,
        }),
      });

      const data = await resp.json().catch(() => ({}));

      if (!resp.ok) {
        const msg = data?.error_description || data?.msg || data?.message || "Sign up failed";
        throw new Error(msg);
      }

      if (data?.session) {
        await saveSession(data.session);
        return { loggedIn: true, needsEmailConfirm: false };
      }

      return { loggedIn: false, needsEmailConfirm: true };
    },

    // New: sign in (email/password)
    async signIn(email, password) {
      const url = `${CONFIG.SUPABASE_URL}/auth/v1/token?grant_type=password`;
      const resp = await fetch(url, {
        method: "POST",
        headers: supabaseHeaders(),
        body: JSON.stringify({ email, password }),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const msg = data?.error_description || data?.msg || data?.message || "Login failed";
        throw new Error(msg);
      }

      // token endpoint returns access_token/refresh_token and user
      await saveSession(data);
      return true;
    },

    // New: refresh token (optional, but good hygiene)
    async refresh() {
      const res = await getStored([REFRESH_KEY]);
      const refreshToken = res[REFRESH_KEY];
      if (!refreshToken) return false;

      const url = `${CONFIG.SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`;
      const resp = await fetch(url, {
        method: "POST",
        headers: supabaseHeaders(),
        body: JSON.stringify({ refresh_token: refreshToken }),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) return false;

      await saveSession(data);
      return true;
    },

    async signOut() {
      // optional server revoke, but local clear is enough for now
      await clearSession();
      return true;
    },
  };
})();
