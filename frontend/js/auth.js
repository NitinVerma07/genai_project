/**
 * auth.js — Handles all 3 landing-page entry modes:
 *   - Mode A: Quick Guest Trial (sessionStorage)
 *   - Mode B: Username/Password Register & Login (localStorage)
 *   - Mode C: Google Identity Services OAuth (with graceful fallback notice)
 */

import {
  fetchAuthConfig,
  googleSignIn,
  guestSignIn,
  loginAccount,
  registerAccount,
  saveToken,
} from "./api.js";
import { clearFeedback, setButtonBusy, showFeedback } from "./ui.js";

const GIS_SCRIPT_URL = "https://accounts.google.com/gsi/client";

/** Dynamically load Google Identity Services script only when configured on the backend. */
function loadGoogleGisScript() {
  return new Promise((resolve, reject) => {
    if (window.google && window.google.accounts && window.google.accounts.id) {
      resolve();
      return;
    }
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Failed to load Google script.")), {
        once: true,
      });
      return;
    }
    const script = document.createElement("script");
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Google Identity Services."));
    document.head.appendChild(script);
  });
}

/** Render a safe, informative setup notice when GOOGLE_CLIENT_ID is not yet configured. */
function renderGoogleSetupNotice(container, message) {
  container.replaceChildren();

  const title = document.createElement("strong");
  title.textContent = "Google Sign-In Setup Required";

  const body = document.createElement("p");
  body.style.margin = "6px 0 0";
  body.textContent = message;

  const hint = document.createElement("p");
  hint.style.margin = "6px 0 0";
  hint.append("Add ");
  const code = document.createElement("code");
  code.textContent = "GOOGLE_CLIENT_ID=your-id.apps.googleusercontent.com";
  hint.append(code, " to ");
  const envCode = document.createElement("code");
  envCode.textContent = "backend/engine/.env";
  hint.append(envCode, " and restart uvicorn.");

  container.append(title, body, hint);
  container.classList.remove("is-hidden");
}

/**
 * Initialize tab switching, forms, and Google Sign-In on #landingView.
 * @param {{ onAuthenticated: (user: object) => void }} callbacks
 */
export function initAuthModule({ onAuthenticated }) {
  const feedbackEl = document.getElementById("authFeedback");
  const tabButtons = document.querySelectorAll("[data-auth-tab]");
  const panels = {
    guest: document.getElementById("panelGuest"),
    account: document.getElementById("panelAccount"),
    google: document.getElementById("panelGoogle"),
  };

  let accountMode = "login"; // "login" | "register"
  let googleInitialized = false;

  // ---------- 3-Tab Switcher ----------
  function switchTab(tabName) {
    clearFeedback(feedbackEl);
    tabButtons.forEach((btn) => {
      const active = btn.dataset.authTab === tabName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    Object.entries(panels).forEach(([key, panel]) => {
      panel.classList.toggle("is-active", key === tabName);
    });

    if (tabName === "google" && !googleInitialized) {
      setupGoogleAuth();
    }
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.authTab));
  });

  // ---------- Mode A: Guest Trial ----------
  const guestForm = document.getElementById("guestForm");
  const guestSubmitBtn = document.getElementById("guestSubmitBtn");

  guestForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFeedback(feedbackEl);

    const name = document.getElementById("guestName").value.trim();
    const ageRaw = document.getElementById("guestAge").value.trim();
    const age = Number.parseInt(ageRaw, 10);

    if (name.length < 2) {
      showFeedback(feedbackEl, "Please enter your name (at least 2 characters).");
      return;
    }
    if (!Number.isInteger(age) || age < 10 || age > 80) {
      showFeedback(feedbackEl, "Please enter a valid age between 10 and 80.");
      return;
    }

    setButtonBusy(guestSubmitBtn, true, "Starting Guest Session...");
    try {
      const auth = await guestSignIn({ name, age });
      saveToken(auth.access_token, auth.storage_mode); // "session" -> sessionStorage
      guestForm.reset();
      onAuthenticated(auth.user);
    } catch (err) {
      showFeedback(feedbackEl, err.message);
    } finally {
      setButtonBusy(guestSubmitBtn, false);
    }
  });

  // ---------- Mode B: Account Login / Register Toggle ----------
  const accountModeBtns = document.querySelectorAll("[data-account-mode]");
  const registerExtras = document.getElementById("registerExtraFields");
  const registerNameInput = document.getElementById("registerName");
  const registerAgeInput = document.getElementById("registerAge");
  const accountPasswordInput = document.getElementById("accountPassword");
  const accountSubmitBtn = document.getElementById("accountSubmitBtn");

  function setAccountMode(mode) {
    accountMode = mode;
    clearFeedback(feedbackEl);
    const isRegister = mode === "register";

    accountModeBtns.forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.accountMode === mode);
    });

    registerExtras.classList.toggle("is-hidden", !isRegister);
    registerNameInput.required = isRegister;
    registerAgeInput.required = isRegister;
    accountPasswordInput.setAttribute(
      "autocomplete",
      isRegister ? "new-password" : "current-password"
    );
    accountSubmitBtn.textContent = isRegister
      ? "Create Account & Enter →"
      : "Sign In to Workspace →";
  }

  accountModeBtns.forEach((btn) => {
    btn.addEventListener("click", () => setAccountMode(btn.dataset.accountMode));
  });

  const accountForm = document.getElementById("accountForm");
  accountForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFeedback(feedbackEl);

    const username = document.getElementById("accountUsername").value.trim().toLowerCase();
    const password = accountPasswordInput.value;

    if (username.length < 3) {
      showFeedback(feedbackEl, "Username must be at least 3 characters.");
      return;
    }
    if (!password) {
      showFeedback(feedbackEl, "Please enter your password.");
      return;
    }

    if (accountMode === "register") {
      const name = registerNameInput.value.trim();
      const age = Number.parseInt(registerAgeInput.value.trim(), 10);

      if (password.length < 6) {
        showFeedback(feedbackEl, "Password must be at least 6 characters.");
        return;
      }
      if (name.length < 2) {
        showFeedback(feedbackEl, "Please enter your full name.");
        return;
      }
      if (!Number.isInteger(age) || age < 10 || age > 80) {
        showFeedback(feedbackEl, "Please enter a valid age between 10 and 80.");
        return;
      }

      setButtonBusy(accountSubmitBtn, true, "Creating Account...");
      try {
        const auth = await registerAccount({ username, password, name, age });
        saveToken(auth.access_token, auth.storage_mode); // "local" -> localStorage
        accountForm.reset();
        onAuthenticated(auth.user);
      } catch (err) {
        showFeedback(feedbackEl, err.message);
      } finally {
        setButtonBusy(accountSubmitBtn, false);
      }
      return;
    }

    setButtonBusy(accountSubmitBtn, true, "Signing In...");
    try {
      const auth = await loginAccount({ username, password });
      saveToken(auth.access_token, auth.storage_mode); // "local" -> localStorage
      accountForm.reset();
      onAuthenticated(auth.user);
    } catch (err) {
      showFeedback(feedbackEl, err.message);
    } finally {
      setButtonBusy(accountSubmitBtn, false);
    }
  });

  // ---------- Mode C: Google Identity Services ----------
  async function setupGoogleAuth() {
    googleInitialized = true;
    const mount = document.getElementById("googleButtonMount");
    const notice = document.getElementById("googleSetupNotice");
    mount.replaceChildren();
    notice.classList.add("is-hidden");

    try {
      const config = await fetchAuthConfig();
      if (!config.google_enabled || !config.google_client_id) {
        renderGoogleSetupNotice(
          notice,
          "Google OAuth isn't enabled on this server yet. You can continue instantly using Guest Trial or Username/Password."
        );
        return;
      }

      await loadGoogleGisScript();
      window.google.accounts.id.initialize({
        client_id: config.google_client_id,
        callback: async (response) => {
          clearFeedback(feedbackEl);
          const ageRaw = document.getElementById("googleAge").value.trim();
          const parsedAge = ageRaw ? Number.parseInt(ageRaw, 10) : null;
          const payload = {
            credential: response.credential,
            ...(Number.isInteger(parsedAge) && parsedAge >= 10 && parsedAge <= 80
              ? { age: parsedAge }
              : {}),
          };

          try {
            const auth = await googleSignIn(payload);
            saveToken(auth.access_token, auth.storage_mode); // "local" -> localStorage
            onAuthenticated(auth.user);
          } catch (err) {
            showFeedback(feedbackEl, err.message);
          }
        },
      });

      window.google.accounts.id.renderButton(mount, {
        theme: "filled_black",
        size: "large",
        shape: "pill",
        text: "continue_with",
        width: 300,
      });
    } catch (err) {
      renderGoogleSetupNotice(
        notice,
        err.message || "Could not initialize Google Sign-In. Please check your connection."
      );
    }
  }
}
