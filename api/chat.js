// Vercel serverless function.
// Lives at /api/chat (Vercel auto-routes any file in /api/).
// Runs server-side, so it can call Anthropic/OpenAI without hitting CORS.
//
// Key handling: this function prefers a server-side environment variable
// over anything the browser sends. Set these in Vercel → Project Settings
// → Environment Variables (then redeploy):
//   ANTHROPIC_API_KEY, OPENAI_API_KEY, AGENTROUTER_API_KEY
// That way the real key never has to live in a frontend file or in git
// history — only the provider/model choice comes from the browser.

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const { provider, model, apiKey: browserKey, messages } = req.body || {};

  const envKeyFor = (p) =>
    p === "claude" ? process.env.ANTHROPIC_API_KEY : p === "agentrouter" ? process.env.AGENTROUTER_API_KEY : process.env.OPENAI_API_KEY;

  const hasBrowserKey = browserKey && browserKey !== "YOUR_API_KEY";
  const apiKey = envKeyFor(provider) || (hasBrowserKey ? browserKey : null);

  if (!apiKey) {
    res.status(400).json({ error: "No API key available (set an environment variable on the server, or enter one in Settings)" });
    return;
  }

  try {
    if (provider === "claude") {
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const convo = messages.filter((m) => m.role !== "system");

      const upstream = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          system: system || undefined,
          max_tokens: 1500,
          messages: convo,
        }),
      });

      const data = await upstream.json();
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: data?.error?.message || "Upstream error" });
        return;
      }
      const content = (data.content || []).map((b) => b.text || "").join("\n");
      res.status(200).json({ content });
      return;
    }

    // AgentRouter (or OpenAI) — both speak the OpenAI-compatible wire format.
    const baseUrl =
      provider === "agentrouter" ? "https://agentrouter.org/v1/chat/completions" : "https://api.openai.com/v1/chat/completions";

    const upstream = await fetch(baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model, messages, max_tokens: 1500 }),
    });

    const data = await upstream.json();
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: data?.error?.message || "Upstream error" });
      return;
    }
    res.status(200).json({ content: data?.choices?.[0]?.message?.content || "" });
  } catch (err) {
    res.status(500).json({ error: err.message || "Proxy request failed" });
  }
}