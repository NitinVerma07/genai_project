/**
 * ui.js — Strictly XSS-safe DOM builders (.textContent & createElement only).
 * Never uses .innerHTML anywhere for user text, LLM outputs, or dynamic markup.
 */

import { WORKSPACE_SPOTLIGHT_PERSONALITIES } from "./personalities.js";

/** Create a safe external https:// link or fallback to "#". */
function safeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "#";
  } catch {
    return "#";
  }
}

/** Format ISO timestamps into readable IST/local strings. */
export function formatTimestamp(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Display an inline error/info/success banner safely. */
export function showFeedback(element, message, variant = "error") {
  element.textContent = message;
  element.classList.remove("is-hidden", "is-info", "is-success");
  if (variant === "info") element.classList.add("is-info");
  if (variant === "success") element.classList.add("is-success");
}

export function clearFeedback(element) {
  element.textContent = "";
  element.classList.add("is-hidden");
  element.classList.remove("is-info", "is-success");
}

/** Show a transient toast notification in the bottom-right corner. */
export function showToast(message, variant = "info", durationMs = 3200) {
  const container = document.getElementById("toastContainer");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast is-${variant}`;
  toast.textContent = message;
  container.appendChild(toast);

  window.setTimeout(() => {
    toast.remove();
  }, durationMs);
}

/** Temporarily disable a button and swap its text during async requests. */
export function setButtonBusy(button, busy, busyText = "Working...") {
  if (!button) return;
  if (busy) {
    if (!button.dataset.originalText) {
      button.dataset.originalText = button.textContent;
    }
    button.disabled = true;
    button.textContent = busyText;
  } else {
    button.disabled = false;
    if (button.dataset.originalText) {
      button.textContent = button.dataset.originalText;
      delete button.dataset.originalText;
    }
  }
}

/** Build a Personality Hero Card using safe DOM APIs only. */
export function buildPersonalityHeroCard(person) {
  const card = document.createElement("article");
  card.className = "hero-card";

  // Top identity row
  const top = document.createElement("div");
  top.className = "hero-card-top";

  const avatar = document.createElement("div");
  avatar.className = "hero-avatar";
  avatar.setAttribute("data-theme", person.id);
  avatar.setAttribute("aria-hidden", "true");

  const renderFallbackCrest = () => {
    avatar.replaceChildren();
    const initials = document.createElement("span");
    initials.className = "hero-avatar-initials";
    initials.textContent = person.initials;
    const crest = document.createElement("span");
    crest.className = "hero-avatar-crest";
    crest.textContent = person.crest;
    avatar.append(initials, crest);
  };

  if (person.imagePath) {
    const img = document.createElement("img");
    img.className = "hero-avatar-img";
    img.src = person.imagePath;
    img.alt = person.name;
    img.addEventListener("error", renderFallbackCrest, { once: true });
    avatar.appendChild(img);
  } else {
    renderFallbackCrest();
  }

  const identity = document.createElement("div");
  identity.className = "hero-identity";

  const name = document.createElement("h3");
  name.className = "hero-name";
  name.textContent = person.name;

  const profession = document.createElement("p");
  profession.className = "hero-profession";
  profession.textContent = person.profession;

  identity.append(name, profession);
  top.append(avatar, identity);

  // Greatest Achievement
  const achWrap = document.createElement("div");
  const achLabel = document.createElement("div");
  achLabel.className = "hero-block-label";
  achLabel.textContent = "Greatest Achievement";
  const achText = document.createElement("p");
  achText.className = "hero-achievement";
  achText.textContent = person.achievement;
  achWrap.append(achLabel, achText);

  // Mentor Insight
  const insightBox = document.createElement("div");
  insightBox.className = "hero-insight-box";
  const insightLabel = document.createElement("div");
  insightLabel.className = "hero-block-label";
  insightLabel.textContent = "Mentor Insight";
  const insightText = document.createElement("p");
  insightText.className = "hero-insight-text";
  insightText.textContent = person.mentorInsight;
  insightBox.append(insightLabel, insightText);

  // Source footer
  const sourceRow = document.createElement("div");
  sourceRow.className = "hero-source-row";
  const sourceSpan = document.createElement("span");
  sourceSpan.textContent = person.sourceLabel;
  const sourceLink = document.createElement("a");
  sourceLink.className = "hero-source-link";
  sourceLink.href = safeExternalUrl(person.sourceUrl);
  sourceLink.target = "_blank";
  sourceLink.rel = "noopener noreferrer";
  sourceLink.textContent = "Read bio →";
  sourceRow.append(sourceSpan, sourceLink);

  card.append(top, achWrap, insightBox, sourceRow);
  return card;
}

/**
 * Controller for the Workspace rotating Hero Spotlight (auto-rotates every 12 seconds).
 */
export function createSpotlightController({ mountEl, dotsEl, progressEl, prevBtn, nextBtn }) {
  const items = WORKSPACE_SPOTLIGHT_PERSONALITIES;
  let activeIndex = 0;
  let timerId = null;

  function restartProgressBar() {
    progressEl.classList.remove("is-running");
    // Force reflow so the 12s CSS animation cleanly restarts on manual Prev/Next.
    void progressEl.offsetWidth;
    progressEl.classList.add("is-running");
  }

  function renderDots() {
    dotsEl.replaceChildren();
    items.forEach((person, idx) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = `spotlight-dot${idx === activeIndex ? " is-active" : ""}`;
      dot.setAttribute("role", "tab");
      dot.setAttribute("aria-selected", idx === activeIndex ? "true" : "false");
      dot.setAttribute("aria-label", `Show ${person.name}`);
      dot.addEventListener("click", () => goTo(idx));
      dotsEl.appendChild(dot);
    });
  }

  function renderCurrent() {
    mountEl.replaceChildren(buildPersonalityHeroCard(items[activeIndex]));
    renderDots();
    restartProgressBar();
  }

  function stop() {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
    progressEl.classList.remove("is-running");
  }

  function start() {
    stop();
    renderCurrent();
    timerId = window.setInterval(() => {
      activeIndex = (activeIndex + 1) % items.length;
      renderCurrent();
    }, 12000);
  }

  function goTo(index) {
    activeIndex = (index + items.length) % items.length;
    start();
  }

  prevBtn.addEventListener("click", () => goTo(activeIndex - 1));
  nextBtn.addEventListener("click", () => goTo(activeIndex + 1));

  return { start, stop };
}

/** Build a user message bubble (initial doubt, clicked ROI question, or follow-up). */
export function buildUserMessageNode(message) {
  const row = document.createElement("div");
  row.className = "msg-row is-user";

  const bubble = document.createElement("div");
  bubble.className = `msg-bubble-user${message.kind === "roi_question" ? " is-roi" : ""}`;

  if (message.kind === "roi_question") {
    const tag = document.createElement("div");
    tag.className = "roi-origin-tag";
    tag.textContent = "High-ROI Question Clicked";
    bubble.appendChild(tag);
  }

  const text = document.createElement("div");
  text.textContent = message.content;
  bubble.appendChild(text);

  const meta = document.createElement("span");
  meta.className = "msg-meta";
  meta.textContent = `You • ${formatTimestamp(message.created_at)}`;

  row.append(bubble, meta);
  return row;
}

/**
 * Build the structured 4-block Initial Guidance Card with clickable High-ROI pills.
 * @param {object} message - assistant message with `structured_data`
 * @param {Set<string>} askedQuestions - questions already sent in this thread
 * @param {(question: string, chipBtn: HTMLButtonElement) => void} onRoiClick
 */
export function buildInitialGuidanceNode(message, askedQuestions, onRoiClick) {
  const row = document.createElement("div");
  row.className = "msg-row is-assistant";

  const data = message.structured_data;
  if (!data || !data.reality_check) {
    // Graceful fallback if plain text message is ever encountered.
    return buildFollowUpReplyNode(message, askedQuestions, onRoiClick);
  }

  const grid = document.createElement("div");
  grid.className = "guidance-grid";

  // 1. Reality Check
  const realityBlock = document.createElement("section");
  realityBlock.className = "guidance-block guidance-block-reality span-full";
  const realityTitle = document.createElement("h3");
  realityTitle.className = "guidance-heading";
  realityTitle.textContent = "1. Reality Check";
  const realityText = document.createElement("p");
  realityText.className = "guidance-body";
  realityText.textContent = data.reality_check;
  realityBlock.append(realityTitle, realityText);

  // 2. High-ROI Questions You Should Ask (interactive clickable chips)
  const roiBlock = document.createElement("section");
  roiBlock.className = "guidance-block guidance-block-roi span-full";
  const roiTitle = document.createElement("h3");
  roiTitle.className = "guidance-heading";
  roiTitle.textContent = "2. High-ROI Questions You Should Ask";
  const roiHint = document.createElement("p");
  roiHint.className = "roi-chips-hint";
  roiHint.textContent = "Click any question below to ask it immediately inside this thread:";

  const chipList = document.createElement("div");
  chipList.className = "roi-chip-list";
  (data.high_roi_questions || []).forEach((question) => {
    const isAsked = askedQuestions.has(question);
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = `roi-chip${isAsked ? " is-asked" : ""}`;
    chip.dataset.roiQuestion = question;

    const qText = document.createElement("span");
    qText.textContent = question;

    const action = document.createElement("span");
    action.className = "roi-chip-action";
    action.textContent = isAsked ? "Asked ✓" : "Ask →";

    chip.append(qText, action);
    chip.addEventListener("click", () => onRoiClick(question, chip));
    chipList.appendChild(chip);
  });
  roiBlock.append(roiTitle, roiHint, chipList);

  // 3. Immediate Action Plan
  const planBlock = document.createElement("section");
  planBlock.className = "guidance-block guidance-block-plan";
  const planTitle = document.createElement("h3");
  planTitle.className = "guidance-heading";
  planTitle.textContent = "3. Immediate Action Plan";
  const planList = document.createElement("ol");
  planList.className = "guidance-list";
  (data.immediate_action_plan || []).forEach((step) => {
    const li = document.createElement("li");
    li.textContent = step;
    planList.appendChild(li);
  });
  planBlock.append(planTitle, planList);

  // 4. Safe Backup Paths
  const backupBlock = document.createElement("section");
  backupBlock.className = "guidance-block guidance-block-backup";
  const backupTitle = document.createElement("h3");
  backupTitle.className = "guidance-heading";
  backupTitle.textContent = "4. Safe Backup Paths";
  const backupList = document.createElement("ul");
  backupList.className = "guidance-list";
  (data.safe_backup_paths || []).forEach((path) => {
    const li = document.createElement("li");
    li.textContent = path;
    backupList.appendChild(li);
  });
  backupBlock.append(backupTitle, backupList);

  grid.append(realityBlock, roiBlock, planBlock, backupBlock);

  const meta = document.createElement("span");
  meta.className = "msg-meta";
  meta.textContent = `Stage-Aware Mentor • ${formatTimestamp(message.created_at)}`;

  row.append(grid, meta);
  return row;
}

/** Build a follow-up sharp mentor answer card with optional next-question pills. */
export function buildFollowUpReplyNode(message, askedQuestions, onRoiClick) {
  const row = document.createElement("div");
  row.className = "msg-row is-assistant";

  const card = document.createElement("article");
  card.className = "reply-card";

  const structured = message.structured_data || {};
  const answer = document.createElement("p");
  answer.className = "reply-answer";
  answer.textContent = structured.answer || message.content;
  card.appendChild(answer);

  if (structured.sharp_takeaway) {
    const takeaway = document.createElement("p");
    takeaway.className = "reply-takeaway";
    takeaway.textContent = `Takeaway: ${structured.sharp_takeaway}`;
    card.appendChild(takeaway);
  }

  const nextQuestions = Array.isArray(structured.suggested_next_questions)
    ? structured.suggested_next_questions
    : [];
  if (nextQuestions.length > 0) {
    const pillWrap = document.createElement("div");
    pillWrap.className = "reply-followups";
    nextQuestions.forEach((question) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mini-roi-chip";
      btn.textContent = askedQuestions.has(question) ? `✓ ${question}` : `↳ ${question}`;
      btn.addEventListener("click", () => onRoiClick(question, btn));
      pillWrap.appendChild(btn);
    });
    card.appendChild(pillWrap);
  }

  const meta = document.createElement("span");
  meta.className = "msg-meta";
  meta.textContent = `Stage-Aware Mentor • ${formatTimestamp(message.created_at)}`;

  row.append(card, meta);
  return row;
}

/** Build a single session card for #historyView with inline confirm delete. */
export function buildHistoryCardNode(session, { onContinue, onDelete }) {
  const card = document.createElement("article");
  card.className = "history-card";

  const main = document.createElement("div");
  main.className = "history-card-main";

  const meta = document.createElement("div");
  meta.className = "history-card-meta";

  const badge = document.createElement("span");
  badge.className = "stage-badge";
  badge.textContent = session.stage;

  const time = document.createElement("span");
  time.textContent = formatTimestamp(session.updated_at);

  const count = document.createElement("span");
  count.textContent = `${session.message_count} messages`;

  meta.append(badge, time, count);

  const title = document.createElement("h3");
  title.className = "history-card-title";
  title.textContent = session.title;

  const preview = document.createElement("p");
  preview.className = "history-card-preview";
  preview.textContent = session.initial_doubt;

  main.append(meta, title, preview);

  const actions = document.createElement("div");
  actions.className = "history-card-actions";

  const continueBtn = document.createElement("button");
  continueBtn.type = "button";
  continueBtn.className = "btn btn-primary btn-sm";
  continueBtn.textContent = "Continue Chat →";
  continueBtn.addEventListener("click", () => onContinue(session.id));

  // Two-click inline delete confirmation avoids jarring native confirm() dialogs.
  let armed = false;
  let resetTimer = null;
  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "btn btn-danger-outline btn-sm";
  deleteBtn.textContent = "Delete";
  deleteBtn.addEventListener("click", async () => {
    if (!armed) {
      armed = true;
      deleteBtn.textContent = "Confirm?";
      deleteBtn.classList.remove("btn-danger-outline");
      deleteBtn.classList.add("btn-danger-solid");
      resetTimer = window.setTimeout(() => {
        armed = false;
        deleteBtn.textContent = "Delete";
        deleteBtn.classList.remove("btn-danger-solid");
        deleteBtn.classList.add("btn-danger-outline");
      }, 3500);
      return;
    }
    if (resetTimer) window.clearTimeout(resetTimer);
    await onDelete(session.id, deleteBtn);
  });

  actions.append(continueBtn, deleteBtn);
  card.append(main, actions);
  return card;
}
