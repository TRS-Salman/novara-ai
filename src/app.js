import { createMemory, generateResponse, MODE_LABELS } from "./agent.js";

const SUGGESTIONS = {
  chat: [
    "My name is Alex and I am learning JavaScript",
    "What can you do?",
    "What is 15 percent of 240?",
    "Convert 10 km to miles",
    "Days between 2026-01-01 and 2026-12-31",
  ],
  summarise: [
    "Summarise: Regular exercise improves heart health. Studies show that people who walk briskly for thirty minutes a day have lower blood pressure. Exercise also improves mood and sleep quality. Doctors recommend at least 150 minutes of moderate activity each week. Even small amounts of movement are better than none, and consistency matters more than intensity for most beginners.",
    "Summarise: The city library will extend its opening hours from next month. The change follows a survey in which residents asked for later evening access. Staffing will increase on weekdays, and a new study room will open on the second floor. Library managers said the extra hours should help students and people who work during the day.",
  ],
  plan: [
    "Make a plan to learn Python in 8 weeks",
    "Plan a trip to Edinburgh on a budget",
    "Create a plan to build a portfolio website",
    "Make a plan to run a 5k",
  ],
  code: [
    "Explain this code: function greet(name) { if (!name) { return 'Hello, guest'; } return 'Hello, ' + name; } console.log(greet('Alex'));",
    "Explain: const doubled = [1, 2, 3].map(n => n * 2); console.log(doubled);",
    "Explain: async function load() { const res = await fetch('/api/items'); const data = await res.json(); return data; }",
  ],
  brainstorm: [
    "Brainstorm ideas for a final-year project",
    "Give me ideas for a small business",
    "Brainstorm ideas for a birthday gift",
    "Ideas for improving my portfolio",
  ],
};

const MODE_SUBTITLES = {
  chat: "Ask, or tell me your name and what you are learning.",
  summarise: "Paste a paragraph or article and get its key sentences.",
  plan: "Describe a goal and get a five-step structured plan.",
  code: "Paste a code snippet for a plain-English walkthrough.",
  brainstorm: "Name a topic and get eight structured idea angles.",
};

const state = {
  mode: "chat",
  memory: createMemory(),
  history: [], // { role: "user" | "assistant", content: string, at: Date }
  busy: false,
  // Settings live in memory for this tab only — never written to storage.
  settings: { endpoint: "", model: "", apiKey: "", useBackend: false },
};

const els = {
  chat: document.querySelector("#chat"),
  emptyState: document.querySelector("#empty-state"),
  composer: document.querySelector("#composer"),
  input: document.querySelector("#composer-input"),
  sendBtn: document.querySelector("#send-btn"),
  charCount: document.querySelector("#char-count"),
  chipRow: document.querySelector("#chip-row"),
  modeTitle: document.querySelector("#mode-title"),
  modeSubtitle: document.querySelector("#mode-subtitle"),
  toolButtons: [...document.querySelectorAll(".tool-btn")],
  memoryName: document.querySelector("#memory-name"),
  memoryTopic: document.querySelector("#memory-topic"),
  memoryTurns: document.querySelector("#memory-turns"),
  sidebar: document.querySelector("#sidebar"),
  scrim: document.querySelector("#scrim"),
  menuBtn: document.querySelector("#menu-btn"),
  sidebarClose: document.querySelector("#sidebar-close"),
  exportBtn: document.querySelector("#export-btn"),
  clearBtn: document.querySelector("#clear-btn"),
  settingsOpen: document.querySelector("#settings-open"),
  settingsBackdrop: document.querySelector("#settings-backdrop"),
  settingsClose: document.querySelector("#settings-close"),
  settingsForm: document.querySelector("#settings-form"),
  settingsClear: document.querySelector("#settings-clear"),
  settingsStatus: document.querySelector("#settings-status"),
  settingEndpoint: document.querySelector("#setting-endpoint"),
  settingModel: document.querySelector("#setting-model"),
  settingKey: document.querySelector("#setting-key"),
  settingUseBackend: document.querySelector("#setting-use-backend"),
};

/* ------------------------- tiny safe markdown ------------------------- */
// Supports **bold**, `code`, "- " bullets and "1. " lists. Everything is
// HTML-escaped first, so user text can never inject markup.
export function renderMarkdown(text) {
  const escape = (s) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const inline = (s) =>
    escape(s)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");

  const lines = String(text).split("\n");
  const html = [];
  let listType = null;
  const closeList = () => {
    if (listType) html.push(`</${listType}>`);
    listType = null;
  };
  for (const line of lines) {
    const bullet = line.match(/^\s*-\s+(.*)$/);
    const numbered = line.match(/^\s*\d+\.\s+(.*)$/);
    if (bullet || numbered) {
      const type = bullet ? "ul" : "ol";
      if (listType !== type) {
        closeList();
        html.push(`<${type}>`);
        listType = type;
      }
      html.push(`<li>${inline((bullet || numbered)[1])}</li>`);
    } else if (line.trim() === "") {
      closeList();
    } else {
      closeList();
      html.push(`<p>${inline(line)}</p>`);
    }
  }
  closeList();
  return html.join("");
}

/* ------------------------------ rendering ----------------------------- */

function scrollToBottom() {
  els.chat.scrollTop = els.chat.scrollHeight;
}

function addMessage(role, content, { streaming = false } = {}) {
  els.emptyState?.remove();
  const wrapper = document.createElement("article");
  wrapper.className = `msg ${role}`;
  wrapper.setAttribute("aria-label", role === "user" ? "Your message" : "Novara reply");

  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = role === "user" ? "You" : "N";
  if (role === "user") avatar.style.fontSize = "0.72rem";

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  const body = document.createElement("div");
  body.className = "bubble-body";
  if (streaming) {
    body.innerHTML = '<span class="typing" aria-label="Novara is typing"><span></span><span></span><span></span></span>';
  } else if (role === "assistant") {
    body.innerHTML = renderMarkdown(content);
  } else {
    body.textContent = content;
    body.style.whiteSpace = "pre-wrap";
  }
  const meta = document.createElement("div");
  meta.className = "msg-meta";
  const time = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  meta.textContent =
    role === "user" ? `You · ${time}` : `Novara · local demo engine · ${time}`;
  bubble.append(body, meta);
  wrapper.append(avatar, bubble);
  els.chat.append(wrapper);
  scrollToBottom();
  return { wrapper, body };
}

/** Reveal a reply word-by-word for a streaming feel (honest: it is local). */
function streamInto(bodyEl, fullText) {
  return new Promise((resolve) => {
    const words = fullText.split(/(\s+)/);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || words.length < 8) {
      bodyEl.innerHTML = renderMarkdown(fullText);
      scrollToBottom();
      resolve();
      return;
    }
    let index = 0;
    let shown = "";
    const step = () => {
      // A few words per tick keeps long replies snappy.
      for (let n = 0; n < 4 && index < words.length; n += 1) {
        shown += words[index];
        index += 1;
      }
      bodyEl.innerHTML = renderMarkdown(shown);
      scrollToBottom();
      if (index < words.length) {
        window.setTimeout(step, 24);
      } else {
        resolve();
      }
    };
    window.setTimeout(step, 320); // brief "thinking" pause with typing dots
  });
}

function renderMemory() {
  els.memoryName.textContent = state.memory.name || "Not shared yet";
  els.memoryTopic.textContent = state.memory.topic || "Not shared yet";
  els.memoryTurns.textContent = String(state.memory.turnCount || 0);
}

function renderSuggestions() {
  els.chipRow.replaceChildren();
  for (const prompt of SUGGESTIONS[state.mode]) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = prompt.length > 72 ? `${prompt.slice(0, 72)}…` : prompt;
    chip.title = prompt;
    chip.setAttribute("aria-label", `Use suggested prompt: ${prompt}`);
    chip.addEventListener("click", () => {
      els.input.value = prompt;
      updateCharCount();
      els.input.focus();
      sendMessage(prompt);
    });
    els.chipRow.append(chip);
  }
}

function setMode(mode) {
  if (!MODE_LABELS[mode]) return;
  state.mode = mode;
  for (const btn of els.toolButtons) {
    const active = btn.dataset.mode === mode;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  }
  els.modeTitle.textContent = MODE_LABELS[mode];
  els.modeSubtitle.textContent = MODE_SUBTITLES[mode];
  renderSuggestions();
  closeSidebarOnMobile();
}

/* --------------------------- backend (optional) ------------------------ */

async function askBackend(userText) {
  const { endpoint, model, apiKey } = state.settings;
  const messages = [
    ...state.history.slice(-12).map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: userText },
  ];
  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({ model: model || undefined, messages }),
  });
  if (!response.ok) throw new Error(`Backend returned HTTP ${response.status}.`);
  const data = await response.json();
  const reply =
    data.reply ||
    data.choices?.[0]?.message?.content ||
    data.message?.content ||
    "";
  if (!reply) throw new Error("Backend response did not contain a reply.");
  return String(reply);
}

/* ------------------------------ sending ------------------------------- */

async function sendMessage(rawText) {
  const text = String(rawText ?? els.input.value).trim();
  if (!text || state.busy) return;
  state.busy = true;
  els.sendBtn.disabled = true;
  els.sendBtn.textContent = "Thinking…";

  addMessage("user", text);
  const { body } = addMessage("assistant", "", { streaming: true });

  let replyText;
  let usedBackend = false;
  if (state.settings.useBackend && state.settings.endpoint) {
    try {
      replyText = await askBackend(text);
      usedBackend = true;
      // Still update local memory so the panel stays useful.
      const local = generateResponse(text, { mode: state.mode, memory: state.memory, history: state.history });
      state.memory = local.memory;
    } catch (error) {
      const local = generateResponse(text, { mode: state.mode, memory: state.memory, history: state.history });
      state.memory = local.memory;
      replyText = `${local.text}\n\n_(Backend unavailable: ${error.message} Answered with the local demo engine instead.)_`;
    }
  } else {
    const result = generateResponse(text, {
      mode: state.mode,
      memory: state.memory,
      history: state.history,
    });
    state.memory = result.memory;
    replyText = result.text;
  }

  await streamInto(body, replyText);
  state.history.push(
    { role: "user", content: text, at: new Date() },
    { role: "assistant", content: replyText, at: new Date(), backend: usedBackend }
  );
  renderMemory();

  els.input.value = "";
  updateCharCount();
  state.busy = false;
  els.sendBtn.disabled = false;
  els.sendBtn.textContent = "Send";
  els.input.focus();
}

/* --------------------------- export / clear ---------------------------- */

function exportTranscript() {
  if (state.history.length === 0) {
    window.alert("There is nothing to export yet. Send a message first.");
    return;
  }
  const lines = [
    "Novara AI — chat transcript",
    "Local demo engine (not a real LLM) unless a backend was connected.",
    `Exported: ${new Date().toLocaleString("en-GB")}`,
    "",
  ];
  for (const message of state.history) {
    const who = message.role === "user" ? "You" : "Novara";
    const when = message.at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    lines.push(`[${when}] ${who}:`, message.content, "");
  }
  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `novara-chat-${new Date().toISOString().slice(0, 10)}.txt`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function clearChat() {
  state.history = [];
  state.memory = createMemory();
  els.chat.replaceChildren();
  const empty = document.createElement("div");
  empty.className = "empty-state";
  empty.id = "empty-state";
  empty.innerHTML =
    '<div class="empty-mark" aria-hidden="true">N</div>' +
    "<h2>Fresh start.</h2>" +
    "<p>Chat and session memory cleared. I am still a <strong>local demo engine — not a real LLM</strong>. " +
    "Pick a tool, try a suggested prompt, or type <strong>help</strong>.</p>";
  els.chat.append(empty);
  els.emptyState = empty;
  renderMemory();
  els.input.focus();
}

/* ------------------------------ settings ------------------------------- */

let lastFocused = null;
function openSettings() {
  lastFocused = document.activeElement;
  els.settingEndpoint.value = state.settings.endpoint;
  els.settingModel.value = state.settings.model;
  els.settingKey.value = state.settings.apiKey;
  els.settingUseBackend.checked = state.settings.useBackend;
  els.settingsStatus.textContent = "";
  els.settingsBackdrop.hidden = false;
  els.settingEndpoint.focus();
}
function closeSettings() {
  els.settingsBackdrop.hidden = true;
  lastFocused?.focus?.();
}

/* ------------------------------- sidebar ------------------------------- */

function openSidebar() {
  els.sidebar.classList.add("open");
  els.scrim.hidden = false;
  els.menuBtn.setAttribute("aria-expanded", "true");
}
function closeSidebar() {
  els.sidebar.classList.remove("open");
  els.scrim.hidden = true;
  els.menuBtn.setAttribute("aria-expanded", "false");
}
function closeSidebarOnMobile() {
  if (window.innerWidth <= 860) closeSidebar();
}

/* ------------------------------ composer ------------------------------- */

function updateCharCount() {
  const length = els.input.value.length;
  const max = Number(els.input.maxLength) || 4000;
  els.charCount.textContent = `${length} / ${max}`;
  els.charCount.classList.toggle("near-limit", length > max * 0.9);
  els.input.style.height = "auto";
  els.input.style.height = `${Math.min(els.input.scrollHeight, 180)}px`;
}

/* -------------------------------- wiring ------------------------------- */

els.composer.addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage();
});
els.input.addEventListener("input", updateCharCount);
els.input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});
for (const btn of els.toolButtons) {
  btn.addEventListener("click", () => setMode(btn.dataset.mode));
}
els.exportBtn.addEventListener("click", exportTranscript);
els.clearBtn.addEventListener("click", clearChat);
els.menuBtn.addEventListener("click", openSidebar);
els.sidebarClose.addEventListener("click", closeSidebar);
els.scrim.addEventListener("click", closeSidebar);
els.settingsOpen.addEventListener("click", openSettings);
els.settingsClose.addEventListener("click", closeSettings);
els.settingsBackdrop.addEventListener("click", (event) => {
  if (event.target === els.settingsBackdrop) closeSettings();
});
els.settingsClear.addEventListener("click", () => {
  state.settings = { endpoint: "", model: "", apiKey: "", useBackend: false };
  els.settingEndpoint.value = "";
  els.settingModel.value = "";
  els.settingKey.value = "";
  els.settingUseBackend.checked = false;
  els.settingsStatus.textContent = "Settings cleared from memory. Replies will use the local demo engine.";
});
els.settingsForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const endpoint = els.settingEndpoint.value.trim();
  if (els.settingUseBackend.checked && !endpoint) {
    els.settingsStatus.textContent = "Add a backend endpoint URL first, or untick “Use backend”.";
    els.settingEndpoint.focus();
    return;
  }
  // In-memory only: deliberately no localStorage/sessionStorage writes.
  state.settings = {
    endpoint,
    model: els.settingModel.value.trim(),
    apiKey: els.settingKey.value,
    useBackend: els.settingUseBackend.checked,
  };
  els.settingsStatus.textContent = state.settings.useBackend
    ? "Saved for this tab only. Replies will go to your backend, with local fallback."
    : "Saved for this tab only. Replies still use the local demo engine.";
});

document.addEventListener("keydown", (event) => {
  const mod = event.ctrlKey || event.metaKey;
  if (mod && event.key.toLowerCase() === "k") {
    event.preventDefault();
    els.input.focus();
  } else if (mod && event.shiftKey && event.key.toLowerCase() === "l") {
    event.preventDefault();
    clearChat();
  } else if (event.altKey && ["1", "2", "3", "4", "5"].includes(event.key)) {
    event.preventDefault();
    setMode(["chat", "summarise", "plan", "code", "brainstorm"][Number(event.key) - 1]);
    els.input.focus();
  } else if (event.key === "Escape") {
    if (!els.settingsBackdrop.hidden) closeSettings();
    else closeSidebar();
  }
});

setMode("chat");
renderMemory();
updateCharCount();
