// Vercel serverless function.
// Lives at /api/chat (Vercel auto-routes any file in /api/).
// Runs server-side, so it can call Anthropic/OpenAI without hitting CORS,
// and it never persists the API key — it just relays it for one request.

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const { provider, model, apiKey, messages } = req.body || {};

  if (!apiKey || apiKey === "YOUR_API_KEY") {
    res.status(400).json({ error: "Missing API key" });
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

    // Default: OpenAI
    const upstream = await fetch("https://api.openai.com/v1/chat/completions", {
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