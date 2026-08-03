/* ==========================================================================
   SauceCode — api.js
   Frontend-only API service layer.

   This file is the ONE place that knows how to talk to an AI provider.
   Swap providers by changing PROVIDER below and filling in the matching
   endpoint/headers/body builder. Everything else in the app just calls
   SauceAPI.sendMessage(messages) and does not care which provider is used.

   IMPORTANT — frontend-only limitation:
   Calling Claude or OpenAI directly from a browser will usually be blocked
   by CORS, and shipping a real API key in client-side JS is not safe for a
   public deployment. For a production app, put this call behind a tiny
   serverless function (Netlify/Vercel function) that holds the key server
   side. This file is written so that swap is a one-line change: just point
   ENDPOINT at your own serverless proxy instead of the provider directly.
   ========================================================================== */

const SauceAPI = (() => {
  // ---- Configuration -------------------------------------------------
  // These are placeholders. Real values are read from Settings
  // (localStorage) at request time — see getConfig().
  const DEFAULTS = {
    provider: "claude",              // "openai" | "claude"
    apiKey: "YOUR_API_KEY",
    model: "claude-opus-4-8",
  };

  const ENDPOINTS = {
    openai: "https://api.openai.com/v1/chat/completions",
    claude: "https://api.anthropic.com/v1/messages",
  };

  const MODEL_OPTIONS = {
    openai: ["gpt-4o", "gpt-4o-mini", "gpt-4-turbo"],
    // NOTE: "claude-opus-5" is included below because it was requested, but
    // it doesn't match any published Anthropic model string as of this
    // build (the known Opus-tier id is "claude-opus-4-8"). If a call with
    // "claude-opus-5" gets rejected by the API, double-check the exact
    // model string in your Anthropic account/docs and update it here.
    claude: ["claude-opus-4-8", "claude-opus-5", "claude-sonnet-5", "claude-haiku-4-5-20251001"],
  };

  function getConfig() {
    return {
      provider: localStorage.getItem("saucecode_provider") || DEFAULTS.provider,
      apiKey: localStorage.getItem("saucecode_apikey") || DEFAULTS.apiKey,
      model: localStorage.getItem("saucecode_model") || DEFAULTS.model,
    };
  }

  // ---- Request builders -------------------------------------------------

  function buildOpenAIRequest(messages, cfg) {
    return {
      url: ENDPOINTS.openai,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        max_tokens: 1500,
      }),
      parse: (data) => data?.choices?.[0]?.message?.content || "",
    };
  }

  function buildClaudeRequest(messages, cfg) {
    // Claude's Messages API wants the system prompt separated out.
    const systemMsgs = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const convo = messages.filter((m) => m.role !== "system");
    return {
      url: ENDPOINTS.claude,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": cfg.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: cfg.model,
        system: systemMsgs || undefined,
        max_tokens: 1500,
        messages: convo.map((m) => ({ role: m.role, content: m.content })),
      }),
      parse: (data) => (data?.content || []).map((b) => b.text || "").join("\n"),
    };
  }

  // ---- Offline fallback -------------------------------------------------
  // If no real key is configured, or the network call fails (e.g. CORS
  // blocked in a static deploy), SauceCode still feels alive by producing
  // a clearly-labeled local placeholder reply instead of a dead button.

  function offlineReply(messages) {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const text = lastUser ? lastUser.content : "";
    return (
      "⚠️ Offline demo response (no live API connected yet).\n\n" +
      "Add a real key and model in Settings to get live answers. Here is a placeholder " +
      "so you can preview the interface:\n\n" +
      "```\nYou asked:\n" +
      text.slice(0, 400) +
      "\n```\n\n" +
      "Once connected, SauceCode will send your message plus any saved Project Memory " +
      "notes to your chosen model and stream back a real answer here."
    );
  }

  // ---- Same-origin proxy (recommended path) -------------------------------
  // /api/chat is served by api/chat.js on Vercel, or by
  // netlify/functions/chat.js via the redirect in netlify.toml on Netlify.
  // Calling it avoids the CORS block you'd hit calling Anthropic/OpenAI
  // straight from the browser. It doesn't exist under plain Live Server —
  // that 404s fast and we fall back to a direct call below.

  const PROXY_ENDPOINT = "/api/chat";

  async function sendViaProxy(messages, cfg) {
    const res = await fetch(PROXY_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: cfg.provider,
        model: cfg.model,
        apiKey: cfg.apiKey,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Proxy responded with ${res.status}`);
    return data.content || "";
  }

  // ---- Direct call (fallback; works only where the provider allows CORS,
  // which neither Anthropic nor OpenAI do for browser requests today) ------

  async function sendDirect(messages, cfg) {
    const builder = cfg.provider === "claude" ? buildClaudeRequest : buildOpenAIRequest;
    const req = builder(messages, cfg);
    const res = await fetch(req.url, { method: "POST", headers: req.headers, body: req.body });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`API responded with ${res.status}: ${errText.slice(0, 200)}`);
    }
    const data = await res.json();
    return req.parse(data);
  }

  // ---- Public: sendMessage -------------------------------------------------

  async function sendMessage(messages) {
    const cfg = getConfig();
    const hasKey = cfg.apiKey && cfg.apiKey !== "YOUR_API_KEY" && cfg.apiKey.trim() !== "";

    if (!hasKey) {
      await wait(600);
      return offlineReply(messages);
    }

    try {
      const parsed = await sendViaProxy(messages, cfg);
      return parsed || "The model returned an empty response.";
    } catch (proxyErr) {
      // No /api/chat here (e.g. plain Live Server) — try a direct call.
      try {
        const parsed = await sendDirect(messages, cfg);
        return parsed || "The model returned an empty response.";
      } catch (directErr) {
        console.error("SauceAPI proxy error:", proxyErr);
        console.error("SauceAPI direct error:", directErr);
        return (
          "⚠️ Could not reach the AI provider.\n\n" +
          "No /api/chat proxy was found (expected if you're on plain Live Server " +
          "or a static host with no serverless function deployed), and a direct " +
          "browser call was also blocked (expected — Anthropic/OpenAI don't allow " +
          "cross-origin requests from a browser).\n\n" +
          "Deploy the included api/chat.js (Vercel) or netlify/functions/chat.js " +
          "(Netlify) alongside this site to fix it.\n\n" +
          "Direct call error detail: " +
          directErr.message +
          "\n\n" +
          offlineReply(messages)
        );
      }
    }
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  return { sendMessage, getConfig, MODEL_OPTIONS, DEFAULTS };
})();