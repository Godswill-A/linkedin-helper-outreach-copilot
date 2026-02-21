// supabase/functions/generate-comment/index.ts
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function corsHeaders(origin: string | null) {
  const allowed = [
    "https://www.linkedin.com",
    "https://linkedin.com",
    "https://linkedinhelper.lovable.app",
    "http://localhost:3000",
    "http://localhost:5173",
  ];
  const o = origin && allowed.includes(origin) ? origin : "https://www.linkedin.com";
  return {
    "Access-Control-Allow-Origin": o,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function json(body: unknown, origin: string | null, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8" },
  });
}

function pickToneGuidance(tone: string) {
  switch ((tone || "").toLowerCase()) {
    case "insightful":
      return "Sound thoughtful and specific. Add a useful perspective or framework. Avoid fluff.";
    case "curious":
      return "Ask 1-2 genuinely curious questions. Keep it friendly and brief.";
    case "contrarian":
      return "Offer a respectful pushback or alternative angle. Avoid being rude or dismissive.";
    case "supportive":
    default:
      return "Be encouraging, warm, and positive. Keep it natural and not overly excited.";
  }
}

async function callOpenAI(postText: string, tone: string) {
  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set");

  const toneGuidance = pickToneGuidance(tone);

  const system = [
    "You write concise, high-quality LinkedIn comment suggestions.",
    "Return ONLY valid JSON.",
    "No markdown. No backticks.",
    "Output schema:",
    `{ "suggestions": [ { "text": "..." }, { "text": "..." }, { "text": "..." }, { "text": "..." }, { "text": "..." } ] }`,
    "Each suggestion should be 1-3 sentences.",
    "Avoid hashtags unless they appear in the post.",
    "Do not mention that you are AI.",
  ].join(" ");

  const user = `Tone: ${tone}\nTone guidance: ${toneGuidance}\nPost:\n${postText}`;

  const resp = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: "gpt-4.1-mini",
      temperature: 0.7,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });

  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error?.message || `OpenAI error (${resp.status})`);
  }

  const content = data?.choices?.[0]?.message?.content || "";
  let parsed: any;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("Model returned non-JSON output");
  }

  const suggestions = Array.isArray(parsed?.suggestions) ? parsed.suggestions : [];
  const cleaned = suggestions
    .map((s: any) => String(s?.text || "").trim())
    .filter((t: string) => t.length > 0)
    .slice(0, 5)
    .map((t: string) => ({ text: t }));

  if (!cleaned.length) throw new Error("No suggestions returned");
  return cleaned;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");

  // CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, origin, 405);
  }

  // Read bearer token
  const auth = req.headers.get("authorization") || "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return json({ error: "Missing Authorization Bearer token" }, origin, 401);

 // Validate token via Supabase auth.getUser(token)
const supabaseUrl = Deno.env.get("SUPABASE_URL");
const clientKey = req.headers.get("apikey") || ""; // <-- key from caller (sb_publishable...)
if (!supabaseUrl || !clientKey) {
  return json({ error: "Missing SUPABASE_URL or apikey header" }, origin, 500);
}

const supabaseUser = createClient(supabaseUrl, clientKey, {
  global: {
    headers: { Authorization: `Bearer ${token}` }, // <-- your user access_token
  },
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: { user }, error: userErr } = await supabaseUser.auth.getUser();

if (userErr || !user) {
  return json(
    { error: "Invalid JWT", details: String(userErr?.message || userErr || "") },
    origin,
    401
  );
}

// NOTE: No DB access needed yet. Add a service-role client later only if required.


  // Parse body
  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, origin, 400);
  }

  const postText = String(body?.postText || "").trim();
  const tone = String(body?.tone || "supportive").trim();

  if (!postText || postText.length < 10) {
    return json({ error: "postText is required (min 10 chars)" }, origin, 400);
  }

  try {
    const suggestions = await callOpenAI(postText, tone);
    return json({ suggestions }, origin, 200);
  } catch (e) {
    return json({ error: String(e?.message || e || "Unexpected error") }, origin, 502);
  }
});
