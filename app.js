/* ==========================================================================
   SauceCode — app.js
   Shared client logic for every page: sidebar/theme, toasts, localStorage
   helpers (project memory + saved responses), the chat page, and the
   Code Assistant tabs (review / error / generate). Guard-checks let this
   single file run safely on any page even if a given element isn't present.
   ========================================================================== */

/* ---------------------------------------------------------------------- */
/* Storage keys                                                           */
/* ---------------------------------------------------------------------- */

const KEYS = {
  theme: "saucecode_theme",
  memory: "saucecode_memory",
  saved: "saucecode_saved",
  chat: "saucecode_chat",
  apikey: "saucecode_apikey",
  provider: "saucecode_provider",
  model: "saucecode_model",
};

/* ---------------------------------------------------------------------- */
/* Small storage helpers                                                  */
/* ---------------------------------------------------------------------- */

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function getMemoryNotes() {
  return readJSON(KEYS.memory, []);
}

function getSavedResponses() {
  return readJSON(KEYS.saved, []);
}

/* ---------------------------------------------------------------------- */
/* Theme                                                                  */
/* ---------------------------------------------------------------------- */

function applyStoredTheme() {
  const theme = localStorage.getItem(KEYS.theme) || "dark";
  document.documentElement.setAttribute("data-theme", theme);
  return theme;
}

function toggleTheme(isLight) {
  const theme = isLight ? "light" : "dark";
  localStorage.setItem(KEYS.theme, theme);
  document.documentElement.setAttribute("data-theme", theme);
}

/* ---------------------------------------------------------------------- */
/* Toast                                                                  */
/* ---------------------------------------------------------------------- */

let toastTimer = null;
function showToast(msg) {
  let el = document.querySelector(".toast");
  if (!el) {
    el = document.createElement("div");
    el.className = "toast";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
}

/* ---------------------------------------------------------------------- */
/* Sidebar (mobile) + nav highlighting                                    */
/* ---------------------------------------------------------------------- */

function initShell() {
  applyStoredTheme();

  const sidebar = document.querySelector(".sidebar");
  const toggle = document.querySelector(".mobile-toggle");
  const overlay = document.querySelector(".overlay");

  if (toggle && sidebar && overlay) {
    toggle.addEventListener("click", () => {
      sidebar.classList.toggle("open");
      overlay.classList.toggle("show");
    });
    overlay.addEventListener("click", () => {
      sidebar.classList.remove("open");
      overlay.classList.remove("show");
    });
  }

  // Highlight active nav link based on current file name
  const current = location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll(".nav-link").forEach((link) => {
    const href = link.getAttribute("href");
    if (href === current) link.classList.add("active");
  });
}

/* ---------------------------------------------------------------------- */
/* Markdown-ish rendering (lightweight, no external libs)                 */
/* Handles ```code fences``` and inline `code`, escapes HTML elsewhere.   */
/* ---------------------------------------------------------------------- */

function escapeHTML(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderMarkdownish(text) {
  const escaped = escapeHTML(text);
  const withBlocks = escaped.replace(/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    return `<pre><code>${code.trim()}</code></pre>`;
  });
  const withInline = withBlocks.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  const withParagraphs = withInline
    .split(/\n{2,}/)
    .map((chunk) => (chunk.startsWith("<pre>") ? chunk : `<p>${chunk.replace(/\n/g, "<br>")}</p>`))
    .join("");
  return withParagraphs;
}

/* ---------------------------------------------------------------------- */
/* Save-to-localStorage / export actions shared by chat + assistant pages */
/* ---------------------------------------------------------------------- */

function saveResponse(title, content) {
  const saved = getSavedResponses();
  saved.unshift({
    id: Date.now().toString(36),
    title: title || "Untitled response",
    content,
    date: new Date().toISOString(),
  });
  writeJSON(KEYS.saved, saved);
  showToast("Response saved");
}

function deleteSavedResponse(id) {
  const saved = getSavedResponses().filter((r) => r.id !== id);
  writeJSON(KEYS.saved, saved);
}

/* ---------------------------------------------------------------------- */
/* Chat page (index.html)                                                 */
/* ---------------------------------------------------------------------- */

function initChatPage() {
  const scrollEl = document.getElementById("chatScroll");
  const form = document.getElementById("composerForm");
  const input = document.getElementById("chatInput");
  const clearBtn = document.getElementById("clearChatBtn");
  if (!scrollEl || !form || !input) return; // not on this page

  let history = readJSON(KEYS.chat, []);

  function renderAll() {
    scrollEl.innerHTML = "";
    if (history.length === 0) {
      scrollEl.innerHTML = `
        <div class="empty-state">
          <div class="drip-mark"></div>
          <h3>What are we building today?</h3>
          <p>Ask a coding question, paste an error, or describe a feature. SauceCode
          keeps your project notes in mind for every reply.</p>
        </div>`;
      return;
    }
    history.forEach((msg, idx) => appendMessageEl(msg, idx));
    scrollToBottom();
  }

  function scrollToBottom() {
    scrollEl.scrollTop = scrollEl.scrollHeight;
  }

  function appendMessageEl(msg, idx) {
    const wrap = document.createElement("div");
    wrap.className = `msg ${msg.role === "user" ? "user" : "assistant"}`;
    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.textContent = msg.role === "user" ? "YOU" : "SC";

    const col = document.createElement("div");
    col.style.display = "flex";
    col.style.flexDirection = "column";
    col.style.alignItems = msg.role === "user" ? "flex-end" : "flex-start";

    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.innerHTML = renderMarkdownish(msg.content);
    col.appendChild(bubble);

    if (msg.role === "assistant") {
      const actions = document.createElement("div");
      actions.className = "msg-actions";
      actions.innerHTML = `
        <button class="btn btn-sm" data-action="save" data-idx="${idx}">Save Response</button>
        <button class="btn btn-sm" data-action="pdf" data-idx="${idx}">Export as PDF</button>`;
      col.appendChild(actions);
    }

    wrap.appendChild(avatar);
    wrap.appendChild(col);
    scrollEl.appendChild(wrap);
  }

  scrollEl.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const idx = Number(btn.dataset.idx);
    const msg = history[idx];
    if (!msg) return;
    if (btn.dataset.action === "save") {
      saveResponse(`Chat reply — ${new Date().toLocaleDateString()}`, msg.content);
    } else if (btn.dataset.action === "pdf") {
      SaucePDF.exportText("SauceCode chat reply", msg.content);
    }
  });

  function buildSystemPrompt() {
    const notes = getMemoryNotes();
    let sys = "You are SauceCode, a concise, expert AI coding assistant. Prefer runnable code and clear explanations.";
    if (notes.length) {
      sys += "\n\nProject memory (context the developer saved about their project):\n";
      sys += notes.map((n) => `- ${n.text}`).join("\n");
    }
    return sys;
  }

  async function sendUserMessage(text) {
    history.push({ role: "user", content: text });
    writeJSON(KEYS.chat, history);
    renderAll();

    const typingWrap = document.createElement("div");
    typingWrap.className = "msg assistant";
    typingWrap.innerHTML = `
      <div class="avatar">SC</div>
      <div class="bubble"><div class="typing"><span></span><span></span><span></span></div></div>`;
    scrollEl.appendChild(typingWrap);
    scrollToBottom();

    const messages = [
      { role: "system", content: buildSystemPrompt() },
      ...history.map((m) => ({ role: m.role, content: m.content })),
    ];

    const reply = await SauceAPI.sendMessage(messages);
    typingWrap.remove();
    history.push({ role: "assistant", content: reply });
    writeJSON(KEYS.chat, history);
    renderAll();
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    input.style.height = "auto";
    sendUserMessage(text);
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 160) + "px";
  });

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      if (!confirm("Clear this conversation? This cannot be undone.")) return;
      history = [];
      writeJSON(KEYS.chat, history);
      renderAll();
      showToast("Chat cleared");
    });
  }

  renderAll();
}

/* ---------------------------------------------------------------------- */
/* Code Assistant page (assistant.html): tabs + review/error/generate     */
/* ---------------------------------------------------------------------- */

function initAssistantPage() {
  const tabButtons = document.querySelectorAll(".tab-btn");
  if (tabButtons.length === 0) return; // not on this page

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.tab).classList.add("active");
    });
  });

  function buildSystemPrompt() {
    const notes = getMemoryNotes();
    let sys = "You are SauceCode, a concise, expert AI coding assistant.";
    if (notes.length) {
      sys += " Consider this saved project context:\n" + notes.map((n) => `- ${n.text}`).join("\n");
    }
    return sys;
  }

  async function runPrompt(userPrompt, resultEl, titleForSave) {
    resultEl.innerHTML = `<div class="typing"><span></span><span></span><span></span></div>`;
    resultEl.closest(".result-panel").style.display = "block";
    const messages = [
      { role: "system", content: buildSystemPrompt() },
      { role: "user", content: userPrompt },
    ];
    const reply = await SauceAPI.sendMessage(messages);
    resultEl.innerHTML = renderMarkdownish(reply);
    resultEl.dataset.raw = reply;
    resultEl.dataset.title = titleForSave;
  }

  function wireResultActions(panelId) {
    const panel = document.getElementById(panelId);
    panel.querySelector('[data-action="save"]').addEventListener("click", () => {
      const el = panel.querySelector(".result-content");
      if (!el.dataset.raw) return showToast("Nothing to save yet");
      saveResponse(el.dataset.title, el.dataset.raw);
    });
    panel.querySelector('[data-action="pdf"]').addEventListener("click", () => {
      const el = panel.querySelector(".result-content");
      if (!el.dataset.raw) return showToast("Nothing to export yet");
      SaucePDF.exportText(el.dataset.title, el.dataset.raw);
    });
  }

  // --- Ask / Explain concepts (general help) ---
  const askForm = document.getElementById("askForm");
  if (askForm) {
    askForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const q = document.getElementById("askInput").value.trim();
      if (!q) return;
      runPrompt(q, document.querySelector("#askResult .result-content"), "Coding Q&A");
    });
    wireResultActions("askResult");
  }

  // --- Review This Code ---
  const reviewBtn = document.getElementById("reviewCodeBtn");
  if (reviewBtn) {
    reviewBtn.addEventListener("click", () => {
      const code = document.getElementById("reviewCodeInput").value.trim();
      if (!code) return showToast("Paste some code first");
      const prompt =
        "Review this code. Find bugs, suggest improvements, and explain your recommendations.\n\n```\n" +
        code +
        "\n```";
      runPrompt(prompt, document.querySelector("#reviewResult .result-content"), "Code Review");
    });
    wireResultActions("reviewResult");
  }

  // --- Explain This Error ---
  const errorBtn = document.getElementById("explainErrorBtn");
  if (errorBtn) {
    errorBtn.addEventListener("click", () => {
      const err = document.getElementById("errorInput").value.trim();
      if (!err) return showToast("Paste the terminal error first");
      const prompt =
        "Explain this error, why it happened, and provide the solution.\n\n```\n" + err + "\n```";
      runPrompt(prompt, document.querySelector("#errorResult .result-content"), "Error Explanation");
    });
    wireResultActions("errorResult");
  }

  // --- Generate Code ---
  const generateBtn = document.getElementById("generateCodeBtn");
  if (generateBtn) {
    generateBtn.addEventListener("click", () => {
      const desc = document.getElementById("generateInput").value.trim();
      if (!desc) return showToast("Describe what you want built first");
      const prompt = `Generate code and explanations for the following request:\n\n${desc}`;
      runPrompt(prompt, document.querySelector("#generateResult .result-content"), "Generated Code");
    });
    wireResultActions("generateResult");
  }
}

/* ---------------------------------------------------------------------- */
/* Project Memory (used on assistant.html and/or index.html sidebar)      */
/* ---------------------------------------------------------------------- */

function initMemoryWidget() {
  const list = document.getElementById("memoryList");
  const form = document.getElementById("memoryForm");
  const input = document.getElementById("memoryInput");
  if (!list || !form || !input) return;

  function render() {
    const notes = getMemoryNotes();
    list.innerHTML = "";
    if (notes.length === 0) {
      list.innerHTML = `<p class="hint" style="margin:0;">No notes yet. Add project context so the AI remembers what you're building.</p>`;
      return;
    }
    notes.forEach((n) => {
      const row = document.createElement("div");
      row.className = "switch-row";
      row.style.padding = "8px 0";
      row.innerHTML = `
        <div class="label-block" style="max-width: 85%;">
          <span style="color:var(--text); font-size:13px;">${escapeHTML(n.text)}</span>
        </div>
        <button class="btn btn-sm btn-danger" data-id="${n.id}">Remove</button>`;
      list.appendChild(row);
    });
  }

  list.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-id]");
    if (!btn) return;
    const notes = getMemoryNotes().filter((n) => n.id !== btn.dataset.id);
    writeJSON(KEYS.memory, notes);
    render();
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    const notes = getMemoryNotes();
    notes.push({ id: Date.now().toString(36), text });
    writeJSON(KEYS.memory, notes);
    input.value = "";
    render();
    showToast("Note saved to project memory");
  });

  render();
}

/* ---------------------------------------------------------------------- */
/* Saved Responses page (saved.html)                                      */
/* ---------------------------------------------------------------------- */

function initSavedPage() {
  const grid = document.getElementById("savedGrid");
  if (!grid) return;

  function render() {
    const saved = getSavedResponses();
    if (saved.length === 0) {
      grid.innerHTML = `<div class="empty-state" style="margin:60px auto;">
        <div class="drip-mark"></div>
        <h3>Nothing saved yet</h3>
        <p>Use "Save Response" on any chat or Code Assistant result to keep it here.</p>
      </div>`;
      return;
    }
    grid.innerHTML = saved
      .map(
        (r) => `
      <div class="saved-card" data-id="${r.id}">
        <div class="saved-card-head">
          <div>
            <span class="saved-tag">${escapeHTML(r.title)}</span>
            <div class="saved-date">${new Date(r.date).toLocaleString()}</div>
          </div>
        </div>
        <div class="saved-content">${escapeHTML(r.content)}</div>
        <div class="saved-actions">
          <button class="btn btn-sm" data-action="pdf">Export as PDF</button>
          <button class="btn btn-sm btn-danger" data-action="delete">Delete</button>
        </div>
      </div>`
      )
      .join("");
  }

  grid.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const card = btn.closest(".saved-card");
    const id = card.dataset.id;
    const saved = getSavedResponses();
    const item = saved.find((r) => r.id === id);
    if (btn.dataset.action === "pdf" && item) {
      SaucePDF.exportText(item.title, item.content);
    } else if (btn.dataset.action === "delete") {
      if (!confirm("Delete this saved response?")) return;
      deleteSavedResponse(id);
      render();
      showToast("Deleted");
    }
  });

  render();
}

/* ---------------------------------------------------------------------- */
/* Settings page (settings.html)                                          */
/* ---------------------------------------------------------------------- */

function initSettingsPage() {
  const themeSwitch = document.getElementById("themeSwitch");
  const providerSelect = document.getElementById("providerSelect");
  const modelSelect = document.getElementById("modelSelect");
  const apiKeyInput = document.getElementById("apiKeyInput");
  const saveBtn = document.getElementById("saveSettingsBtn");
  const clearMemoryBtn = document.getElementById("clearMemoryBtn");
  const clearSavedBtn = document.getElementById("clearSavedBtn");
  if (!saveBtn) return; // not on this page

  const theme = applyStoredTheme();
  themeSwitch.checked = theme === "light";
  themeSwitch.addEventListener("change", () => toggleTheme(themeSwitch.checked));

  function populateModels(provider) {
    const options = SauceAPI.MODEL_OPTIONS[provider] || [];
    modelSelect.innerHTML = options.map((m) => `<option value="${m}">${m}</option>`).join("");
  }

  const cfg = SauceAPI.getConfig();
  providerSelect.value = cfg.provider;
  populateModels(cfg.provider);
  modelSelect.value = cfg.model;
  apiKeyInput.value = cfg.apiKey === SauceAPI.DEFAULTS.apiKey ? "" : cfg.apiKey;

  providerSelect.addEventListener("change", () => populateModels(providerSelect.value));

  saveBtn.addEventListener("click", () => {
    localStorage.setItem(KEYS.provider, providerSelect.value);
    localStorage.setItem(KEYS.model, modelSelect.value);
    localStorage.setItem(KEYS.apikey, apiKeyInput.value.trim() || SauceAPI.DEFAULTS.apiKey);
    showToast("Settings saved");
  });

  if (clearMemoryBtn) {
    clearMemoryBtn.addEventListener("click", () => {
      if (!confirm("Clear all project memory notes?")) return;
      localStorage.removeItem(KEYS.memory);
      showToast("Project memory cleared");
    });
  }

  if (clearSavedBtn) {
    clearSavedBtn.addEventListener("click", () => {
      if (!confirm("Delete all saved responses?")) return;
      localStorage.removeItem(KEYS.saved);
      showToast("Saved responses cleared");
    });
  }
}

/* ---------------------------------------------------------------------- */
/* Boot                                                                    */
/* ---------------------------------------------------------------------- */

document.addEventListener("DOMContentLoaded", () => {
  initShell();
  initChatPage();
  initAssistantPage();
  initMemoryWidget();
  initSavedPage();
  initSettingsPage();
});