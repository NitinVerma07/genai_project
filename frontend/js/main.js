/**
 * main.js — Application router (#landingView <-> #workspaceView <-> #historyView),
 * state management, and event wiring.
 */

import {
  clearToken,
  createSession,
  deleteSessionById,
  fetchCurrentUser,
  getSessionById,
  getToken,
  listSessions,
  sendFollowUp,
  setUnauthorizedHandler,
} from "./api.js";
import { initAuthModule } from "./auth.js";
import { ACADEMIC_STAGES, LANDING_PERSONALITIES } from "./personalities.js";
import {
  buildFollowUpReplyNode,
  buildHistoryCardNode,
  buildInitialGuidanceNode,
  buildPersonalityHeroCard,
  buildUserMessageNode,
  clearFeedback,
  createSpotlightController,
  setButtonBusy,
  showFeedback,
  showToast,
} from "./ui.js";

// ---------- Application State ----------
const state = {
  user: null,
  currentView: "landing", // "landing" | "workspace" | "history"
  selectedStage: ACADEMIC_STAGES[1], // Default: Class 11-12
  activeSession: null,
  askedQuestions: new Set(),
  isSendingFollowUp: false,
  historyItems: [],
};

// ---------- Cached DOM Elements ----------
const views = {
  landing: document.getElementById("landingView"),
  workspace: document.getElementById("workspaceView"),
  history: document.getElementById("historyView"),
};

const appNavbar = document.getElementById("appNavbar");
const navBrandBtn = document.getElementById("navBrandBtn");
const navNewDoubtBtn = document.getElementById("navNewDoubtBtn");
const navHistoryBtn = document.getElementById("navHistoryBtn");
const logoutBtn = document.getElementById("logoutBtn");
const userBadgeName = document.getElementById("userBadgeName");
const userBadgeTag = document.getElementById("userBadgeTag");

const composerSection = document.getElementById("composerSection");
const threadSection = document.getElementById("threadSection");
const stageChipGroup = document.getElementById("stageChipGroup");
const newSessionForm = document.getElementById("newSessionForm");
const doubtInput = document.getElementById("doubtInput");
const doubtCharCount = document.getElementById("doubtCharCount");
const goalContextInput = document.getElementById("goalContextInput");
const composerError = document.getElementById("composerError");
const startSessionBtn = document.getElementById("startSessionBtn");

const activeStageBadge = document.getElementById("activeStageBadge");
const activeSessionTitle = document.getElementById("activeSessionTitle");
const copyGuidanceBtn = document.getElementById("copyGuidanceBtn");
const chatThread = document.getElementById("chatThread");
const typingIndicator = document.getElementById("typingIndicator");
const followUpForm = document.getElementById("followUpForm");
const followUpInput = document.getElementById("followUpInput");
const followUpSendBtn = document.getElementById("followUpSendBtn");

const historyBackBtn = document.getElementById("historyBackBtn");
const historyNewBtn = document.getElementById("historyNewBtn");
const historyStageFilter = document.getElementById("historyStageFilter");
const historyCountLabel = document.getElementById("historyCountLabel");
const historyPersistenceNote = document.getElementById("historyPersistenceNote");
const historyFeedback = document.getElementById("historyFeedback");
const historyList = document.getElementById("historyList");

const spotlight = createSpotlightController({
  mountEl: document.getElementById("workspaceSpotlightCard"),
  dotsEl: document.getElementById("spotlightDots"),
  progressEl: document.getElementById("spotlightProgressFill"),
  prevBtn: document.getElementById("spotlightPrevBtn"),
  nextBtn: document.getElementById("spotlightNextBtn"),
});

// ---------- View Router ----------
function showView(viewName) {
  state.currentView = viewName;
  Object.entries(views).forEach(([key, el]) => {
    el.classList.toggle("is-hidden", key !== viewName);
  });

  const isAuthedView = viewName !== "landing";
  appNavbar.classList.toggle("is-hidden", !isAuthedView);
  navHistoryBtn.classList.toggle("is-active", viewName === "history");

  if (viewName === "workspace") {
    spotlight.start();
  } else {
    spotlight.stop();
  }
}

function updateUserHeader() {
  if (!state.user) return;
  const ageSuffix = state.user.age ? ` (${state.user.age})` : "";
  userBadgeName.textContent = `${state.user.full_name}${ageSuffix}`;

  userBadgeTag.classList.toggle("is-guest", Boolean(state.user.is_guest));
  if (state.user.is_guest) {
    userBadgeTag.textContent = "Guest Trial";
    historyPersistenceNote.textContent =
      "Guest trial session — stored only for this browser tab. Create an Account to keep history across days.";
  } else if (state.user.auth_provider === "google") {
    userBadgeTag.textContent = "Google";
    historyPersistenceNote.textContent =
      "Signed in with Google — your mentorship sessions are safely stored in PostgreSQL.";
  } else {
    userBadgeTag.textContent = "Account";
    historyPersistenceNote.textContent =
      "Only sessions belonging to your account are shown here and saved across days.";
  }
}

// ---------- Landing Personality Side Panels ----------
function mountLandingHeroes() {
  const leftSlot = document.getElementById("landingHeroLeft");
  const rightSlot = document.getElementById("landingHeroRight");
  leftSlot.replaceChildren(buildPersonalityHeroCard(LANDING_PERSONALITIES.left));
  rightSlot.replaceChildren(buildPersonalityHeroCard(LANDING_PERSONALITIES.right));
}

// ---------- Stage Chips & History Filter ----------
function initStageControls() {
  stageChipGroup.replaceChildren();
  ACADEMIC_STAGES.forEach((stage) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = `stage-chip${stage === state.selectedStage ? " is-selected" : ""}`;
    chip.setAttribute("role", "radio");
    chip.setAttribute("aria-checked", stage === state.selectedStage ? "true" : "false");
    chip.textContent = stage;
    chip.addEventListener("click", () => {
      state.selectedStage = stage;
      stageChipGroup.querySelectorAll(".stage-chip").forEach((el) => {
        const selected = el.textContent === stage;
        el.classList.toggle("is-selected", selected);
        el.setAttribute("aria-checked", selected ? "true" : "false");
      });
    });
    stageChipGroup.appendChild(chip);

    const opt = document.createElement("option");
    opt.value = stage;
    opt.textContent = stage;
    historyStageFilter.appendChild(opt);
  });
}

// ---------- Workspace Helpers ----------
function openNewDoubtComposer() {
  state.activeSession = null;
  state.askedQuestions.clear();
  clearFeedback(composerError);
  chatThread.replaceChildren();
  threadSection.classList.add("is-hidden");
  composerSection.classList.remove("is-hidden");
  showView("workspace");
  doubtInput.focus();
}

function appendMessageNode(message) {
  let node;
  if (message.role === "user") {
    node = buildUserMessageNode(message);
  } else if (message.kind === "initial_guidance") {
    node = buildInitialGuidanceNode(message, state.askedQuestions, handleRoiQuestionClick);
  } else {
    node = buildFollowUpReplyNode(message, state.askedQuestions, handleRoiQuestionClick);
  }
  chatThread.appendChild(node);
}

function renderActiveSession(session) {
  state.activeSession = session;
  state.askedQuestions.clear();

  // Track which follow-up questions were already asked so pills display a checkmark.
  session.messages.forEach((msg) => {
    if (msg.role === "user" && msg.kind === "roi_question") {
      state.askedQuestions.add(msg.content);
    }
  });

  activeStageBadge.textContent = session.stage;
  activeSessionTitle.textContent = session.title;
  chatThread.replaceChildren();
  session.messages.forEach(appendMessageNode);

  composerSection.classList.add("is-hidden");
  threadSection.classList.remove("is-hidden");
  showView("workspace");
}

function scrollToBottom() {
  window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
}

async function submitFollowUpMessage(messageText, kind, clickedChip = null) {
  if (!state.activeSession || state.isSendingFollowUp) return;
  const cleaned = messageText.trim();
  if (cleaned.length < 3) return;

  state.isSendingFollowUp = true;
  followUpInput.disabled = true;
  followUpSendBtn.disabled = true;
  typingIndicator.classList.remove("is-hidden");
  if (clickedChip) clickedChip.disabled = true;

  try {
    const res = await sendFollowUp(state.activeSession.id, {
      message: cleaned,
      kind,
    });

    state.activeSession.messages.push(res.user_message, res.assistant_message);
    if (kind === "roi_question") {
      state.askedQuestions.add(cleaned);
      // Update any matching ROI chip across the thread to show "Asked ✓".
      chatThread.querySelectorAll(".roi-chip").forEach((chip) => {
        if (chip.dataset.roiQuestion === cleaned) {
          chip.classList.add("is-asked");
          const label = chip.querySelector(".roi-chip-action");
          if (label) label.textContent = "Asked ✓";
        }
      });
    }

    appendMessageNode(res.user_message);
    appendMessageNode(res.assistant_message);
    followUpInput.value = "";
    scrollToBottom();
  } catch (err) {
    showToast(err.message || "Could not send follow-up question.", "error");
  } finally {
    state.isSendingFollowUp = false;
    followUpInput.disabled = false;
    followUpSendBtn.disabled = false;
    typingIndicator.classList.add("is-hidden");
    if (clickedChip) clickedChip.disabled = false;
  }
}

function handleRoiQuestionClick(question, chipBtn) {
  if (state.isSendingFollowUp) return;
  submitFollowUpMessage(question, "roi_question", chipBtn);
}

// ---------- History View ----------
function renderHistoryList() {
  const filterStage = historyStageFilter.value;
  const filtered =
    filterStage === "all"
      ? state.historyItems
      : state.historyItems.filter((item) => item.stage === filterStage);

  historyCountLabel.textContent = `${filtered.length} ${filtered.length === 1 ? "session" : "sessions"}`;
  historyList.replaceChildren();

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const title = document.createElement("h3");
    title.className = "empty-state-title";
    title.textContent =
      filterStage === "all" ? "No saved doubts yet" : `No sessions for ${filterStage}`;
    const text = document.createElement("p");
    text.className = "empty-state-text";
    text.textContent =
      "Start a new mentorship doubt to generate your stage-aware 4-part roadmap and interactive follow-up thread.";
    const cta = document.createElement("button");
    cta.type = "button";
    cta.className = "btn btn-primary btn-sm";
    cta.textContent = "+ Start Your First Doubt";
    cta.addEventListener("click", openNewDoubtComposer);
    empty.append(title, text, cta);
    historyList.appendChild(empty);
    return;
  }

  filtered.forEach((session) => {
    const card = buildHistoryCardNode(session, {
      onContinue: async (sessionId) => {
        try {
          const detail = await getSessionById(sessionId);
          renderActiveSession(detail);
          window.scrollTo({ top: 0, behavior: "smooth" });
        } catch (err) {
          showFeedback(historyFeedback, err.message);
        }
      },
      onDelete: async (sessionId, btnEl) => {
        setButtonBusy(btnEl, true, "Deleting...");
        try {
          await deleteSessionById(sessionId);
          state.historyItems = state.historyItems.filter((item) => item.id !== sessionId);
          if (state.activeSession && state.activeSession.id === sessionId) {
            state.activeSession = null;
          }
          renderHistoryList();
          showToast("Session deleted.", "success");
        } catch (err) {
          setButtonBusy(btnEl, false);
          showFeedback(historyFeedback, err.message);
        }
      },
    });
    historyList.appendChild(card);
  });
}

async function openHistoryView() {
  clearFeedback(historyFeedback);
  showView("history");
  historyList.replaceChildren();
  historyCountLabel.textContent = "Loading...";

  try {
    state.historyItems = await listSessions();
    renderHistoryList();
  } catch (err) {
    historyCountLabel.textContent = "0 sessions";
    showFeedback(historyFeedback, err.message);
  }
}

// ---------- Auth Lifecycle ----------
function handleAuthenticated(user) {
  state.user = user;
  updateUserHeader();
  openNewDoubtComposer();
  showToast(
    user.is_guest
      ? `Welcome, ${user.full_name}. Guest mode is active for this tab.`
      : `Welcome back, ${user.full_name}.`,
    "success"
  );
}

function handleLogout(reasonMessage = null) {
  clearToken();
  state.user = null;
  state.activeSession = null;
  state.historyItems = [];
  state.askedQuestions.clear();
  showView("landing");
  if (reasonMessage) {
    showToast(reasonMessage, "info");
  }
}

// ---------- Event Listeners ----------
function bindEvents() {
  navBrandBtn.addEventListener("click", () => {
    if (state.activeSession) {
      showView("workspace");
    } else {
      openNewDoubtComposer();
    }
  });

  navNewDoubtBtn.addEventListener("click", openNewDoubtComposer);
  navHistoryBtn.addEventListener("click", openHistoryView);
  historyBackBtn.addEventListener("click", () => showView("workspace"));
  historyNewBtn.addEventListener("click", openNewDoubtComposer);
  historyStageFilter.addEventListener("change", renderHistoryList);
  logoutBtn.addEventListener("click", () => handleLogout("Signed out cleanly."));

  // Live character counter + Ctrl+Enter submit shortcut
  doubtInput.addEventListener("input", () => {
    doubtCharCount.textContent = `${doubtInput.value.length} / 2000`;
  });
  doubtInput.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      newSessionForm.requestSubmit();
    }
  });

  // Start new mentorship session
  newSessionForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFeedback(composerError);

    const doubt = doubtInput.value.trim();
    const goalContext = goalContextInput.value.trim() || null;

    if (doubt.length < 10) {
      showFeedback(composerError, "Please explain your doubt in at least 10 characters.");
      return;
    }

    setButtonBusy(startSessionBtn, true, "Building Your 4-Part Roadmap...");
    try {
      const session = await createSession({
        stage: state.selectedStage,
        doubt,
        goal_context: goalContext,
      });
      doubtInput.value = "";
      doubtCharCount.textContent = "0 / 2000";
      goalContextInput.value = "";
      renderActiveSession(session);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      showFeedback(composerError, err.message);
    } finally {
      setButtonBusy(startSessionBtn, false);
    }
  });

  // Custom follow-up question in active thread
  followUpForm.addEventListener("submit", (event) => {
    event.preventDefault();
    submitFollowUpMessage(followUpInput.value, "follow_up");
  });

  // Copy structured guidance (plain text) to clipboard
  copyGuidanceBtn.addEventListener("click", async () => {
    if (!state.activeSession) return;
    const guidanceMsg = state.activeSession.messages.find(
      (msg) => msg.kind === "initial_guidance"
    );
    if (!guidanceMsg) {
      showToast("No guidance block available to copy yet.", "error");
      return;
    }

    const header = `Stage: ${state.activeSession.stage}\nDoubt: ${state.activeSession.initial_doubt}\n\n`;
    try {
      await navigator.clipboard.writeText(header + guidanceMsg.content);
      showToast("4-part guidance copied to clipboard.", "success");
    } catch {
      showToast("Clipboard permission denied. Select text to copy manually.", "error");
    }
  });
}

// ---------- App Bootstrap ----------
async function bootstrap() {
  mountLandingHeroes();
  initStageControls();
  bindEvents();
  initAuthModule({ onAuthenticated: handleAuthenticated });

  // Automatically return to landing view if a stored token expires mid-session.
  setUnauthorizedHandler((msg) => {
    if (state.currentView !== "landing") {
      handleLogout(msg || "Session expired. Please sign in again.");
    }
  });

  const existingToken = getToken();
  if (!existingToken) {
    showView("landing");
    return;
  }

  try {
    const user = await fetchCurrentUser();
    state.user = user;
    updateUserHeader();
    openNewDoubtComposer();
  } catch {
    clearToken();
    showView("landing");
  }
}

bootstrap();
