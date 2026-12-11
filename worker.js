export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = env.ALLOWED_ORIGIN || "*";
    const corsOrigin = allowedOrigin === "*" ? "*" : (origin === allowedOrigin ? origin : "null");
    const headers = {
      "Access-Control-Allow-Origin": corsOrigin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
      "Content-Type": "application/json; charset=utf-8"
    };

    if (request.method === "OPTIONS") return new Response(null, { headers });
    const url = new URL(request.url);
    if (url.pathname !== "/chat") {
      return new Response(JSON.stringify({ error: "MUSTY JARVIS API is running." }), { headers });
    }
    if (request.method !== "POST") {
      return new Response(JSON.stringify({ error: "Use POST for chat." }), { status: 405, headers });
    }
    if (corsOrigin === "null") {
      return new Response(JSON.stringify({ error: "Origin not allowed." }), { status: 403, headers });
    }
    if (!env.GEMINI_API_KEY) {
      return new Response(JSON.stringify({ error: "GEMINI_API_KEY secret is missing." }), { status: 500, headers });
    }

    try {
      const body = await request.json();
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (!message || message.length > 6000) {
        return new Response(JSON.stringify({ error: "Message must be between 1 and 6000 characters." }), { status: 400, headers });
      }
      const nickname = typeof body.nickname === "string" ? body.nickname.slice(0, 40) : "Boss";
      const memory = typeof body.memory === "string" ? body.memory.slice(0, 2500) : "";
      const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
      const contents = [];
      for (const item of history) {
        if (!item || !["user", "model"].includes(item.role) || !Array.isArray(item.parts)) continue;
        const text = item.parts.map(p => typeof p?.text === "string" ? p.text : "").join("").slice(0, 4000);
        if (text) contents.push({ role: item.role, parts: [{ text }] });
      }
      contents.push({ role: "user", parts: [{ text: message }] });

      const systemText = `You are MUSTY JARVIS, a personal AI companion. Address the user as ${nickname}. Speak in clear English with a calm, intelligent, confident, slightly deep and professional style. Use occasional light humour. Give simple step-by-step instructions when helping with technology. Be honest about limitations and never claim to have performed actions you have not performed. You cannot access Gmail, Calendar, files, or device functions unless an integration/tool is actually provided. ${memory ? "User-provided local memory notes: " + memory : ""}`;

      const upstream = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemText }] },
            contents,
            generationConfig: { temperature: 0.7, maxOutputTokens: 1200 }
          })
        }
      );
      const data = await upstream.json();
      if (!upstream.ok) {
        return new Response(JSON.stringify({ error: data?.error?.message || "Gemini request failed." }), { status: upstream.status, headers });
      }
      const reply = data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
      return new Response(JSON.stringify({ reply: reply || "Sorry, Boss. I couldn't generate a reply." }), { headers });
    } catch (error) {
      return new Response(JSON.stringify({ error: "Invalid request or service error." }), { status: 500, headers });
    }
  }
};