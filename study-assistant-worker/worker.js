// Study Assistant backend — My Digital Library by Robiul Hosen.
// Library-first research: finds real books from the library catalog,
// reads accessible full text (archive.org *_djvu.txt) excerpts, then
// asks the language model to write a human, teacher-like answer using
// ONLY those excerpts for library claims. Primary model: Cloudflare
// Workers AI binding (env.AI, free tier, no key to paste). Fallback:
// Gemini, only if the Worker secret GEMINI_API_KEY is present. No key
// ever lives in site code or chat.
// Deploy as a SEPARATE Worker named: study-assistant
// Expected URL: https://study-assistant.hosenrobiul43.workers.dev

const SITE_ORIGIN = "https://hosenrobiul43-ship-it.github.io";
const SITE_BASE = SITE_ORIGIN + "/my-digital-library";
const MODEL_DEFAULT = "gemini-2.5-flash";
const WORKERS_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const MAX_QUESTION = 2000;
/* Question words that occur in almost every book ("কাকে বলে" etc.)
   must not drive catalog/excerpt search, or irrelevant books
   outrank the books actually about the topic. */
const STOPWORDS = new Set(("কাকে বলে কি কী কেন কখন কোথায় কীভাবে কিভাবে " +
  "সম্পর্কে আলোচনা কর করুন লিখ লিখুন বল বলুন হয় হলে এবং এর এই সেই জন্য " +
  "থেকে দিয়ে নিয়ে আছে ছিল করা করে what is the of about explain discuss " +
  "define describe write please tell how why when where which who").split(" "));
function contentTokens(text, minLen) {
  const toks = String(text || "").toLowerCase()
    .split(/[\s,;:.!?()\[\]"']+/)
    .filter((w) => w.length > (minLen || 1) && !STOPWORDS.has(w));
  return toks.length ? toks : [String(text || "").toLowerCase().trim()];
}
const rate = new Map(); // ip -> [timestamps], best-effort per isolate

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const allowed = origin === SITE_ORIGIN ? origin : SITE_ORIGIN;
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}
function json(request, obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, corsHeaders(request))
  });
}
function rateLimited(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Date.now();
  const arr = (rate.get(ip) || []).filter((t) => now - t < 3600000);
  if (arr.length >= 30) return true;
  arr.push(now); rate.set(ip, arr);
  return false;
}

async function fetchJson(url, opts) {
  const r = await fetch(url, Object.assign({ cf: { cacheTtl: 3600, cacheEverything: true } }, opts || {}));
  if (!r.ok) throw new Error("fetch " + r.status + " " + url);
  return r.json();
}

/* Worker-side catalog search (fallback when the page sends no books).
   The page normally searches data/index.json itself and sends the
   matching books, which keeps this Worker fast. */
async function searchCatalog(question) {
  const idx = await fetchJson(SITE_BASE + "/data/index.json");
  const books = Array.isArray(idx) ? idx : (idx.books || []);
  const q = question.toLowerCase().trim();
  const tokens = contentTokens(q, 1);
  const scored = [];
  for (const b of books) {
    const title = String(b.title || "").toLowerCase();
    const author = String(b.author || "").toLowerCase();
    const hay = title + " " + author + " " + String(b.category || "").toLowerCase() +
      " " + String(b.rt || "") + " " + String(b.ra || "");
    let score = 0, hit = 0;
    for (const tk of tokens) {
      if (title.includes(tk)) { score += 6; hit++; }
      else if (author.includes(tk)) { score += 4; hit++; }
      else if (hay.includes(tk)) { score += 2; hit++; }
    }
    if (hit) { if (title.includes(q)) score += 10; scored.push({ b, score, hit }); }
  }
  scored.sort((a, b2) => (b2.hit - a.hit) || (b2.score - a.score));
  return scored.slice(0, 8).map((s) => s.b);
}

/* Read real excerpts from a book's accessible full text on archive.org.
   Returns {excerpt, excerptUsed} — never invents text or page numbers. */
async function bookExcerpt(book, question) {
  const id = String(book.id || "");
  if (!id.startsWith("ia-")) return { excerpt: "", excerptUsed: false };
  const sourceId = id.slice(3);
  try {
    const meta = await fetchJson("https://archive.org/metadata/" + encodeURIComponent(sourceId));
    const files = (meta.files || []).map((f) => f.name);
    const txt = files.find((n) => n.endsWith("_djvu.txt")) ||
                files.find((n) => n.endsWith(".txt") && !n.includes("_files"));
    if (!txt) return { excerpt: "", excerptUsed: false };
    const url = "https://archive.org/download/" + encodeURIComponent(sourceId) +
      "/" + txt.split("/").map(encodeURIComponent).join("/");
    const r = await fetch(url, { headers: { Range: "bytes=0-2500000" } });
    if (!r.ok && r.status !== 206) return { excerpt: "", excerptUsed: false };
    const text = (await r.text()).replace(/\s+/g, " ");
    if (text.length < 200) return { excerpt: "", excerptUsed: false };
    const tokens = contentTokens(question, 2);
    const lower = text.toLowerCase();
    const windows = [];
    for (const tk of tokens) {
      let from = 0;
      while (windows.length < 3) {
        const at = lower.indexOf(tk, from);
        if (at === -1) break;
        windows.push(text.slice(Math.max(0, at - 500), at + 1100));
        from = at + 1600;
      }
      if (windows.length >= 3) break;
    }
    if (!windows.length) {
      // No keyword hit in the fetched portion: use a later slice
      // (skips cover/front matter) and let the model judge relevance.
      windows.push(text.slice(4000, 8000));
    }
    return { excerpt: windows.join("\n---\n").slice(0, 5200), excerptUsed: true };
  } catch (e) {
    return { excerpt: "", excerptUsed: false };
  }
}

function lengthGuide(length) {
  const map = {
    short: "Keep it short and clear (about 150-250 words).",
    detailed: "Write a detailed, well-organised answer.",
    "5": "Write like a 5-mark exam answer (about 200-300 words).",
    "10": "Write like a 10-mark exam answer (about 450-600 words).",
    "15": "Write like a 15-mark exam answer (about 700-900 words).",
    "20": "Write like a 20-mark exam answer (about 1000-1300 words).",
    "250": "About 250 words.", "500": "About 500 words.", "1000": "About 1000 words.",
    "1500": "About 1500 words.", "2000": "About 2000 words."
  };
  return map[String(length || "detailed")] || map.detailed;
}
function toolGuide(tool) {
  const map = {
    notes: "Organise as clear study notes with headings and key points.",
    explain: "Explain in very simple language with everyday examples, like a teacher to a student.",
    summary: "Give a faithful summary of the material.",
    translate: "Translate the given text faithfully (Bangla to English or English to Bangla), keeping meaning natural.",
    qa: "Answer the question directly and completely.",
    research: "Write a structured research-style discussion: introduction, main discussion, critical analysis, conclusion.",
    important: "List likely important exam questions on this topic, each with a brief hint of the answer.",
    mcq: "Create multiple-choice questions with 4 options each, mark the correct answer, and explain briefly.",
    chapter: "Analyse the chapter/topic in a structured way: main ideas, explanation, significance.",
    compare: "Compare the two sides fairly: similarities, differences, and a balanced conclusion."
  };
  return map[tool] || map.qa;
}

async function generateWorkersAI(env, prompt) {
  const r = await env.AI.run(env.WORKERS_AI_MODEL || WORKERS_AI_MODEL, {
    messages: [{ role: "user", content: prompt }],
    temperature: 0.7,
    max_tokens: 4096
  });
  const text = (r && (r.response || r.result || r.text)) || "";
  return String(text).trim();
}

async function generateGemini(env, prompt) {
  const model = env.GEMINI_MODEL || MODEL_DEFAULT;
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) + ":generateContent";
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.7, maxOutputTokens: 4096 }
    })
  });
  if (!r.ok) throw new Error("model " + r.status);
  const d = await r.json();
  const parts = (((d.candidates || [])[0] || {}).content || {}).parts || [];
  return parts.map((p) => p.text || "").join("").trim();
}

/* Workers AI binding first (no pasted key needed); Gemini secret only
   as fallback when present. Same prompt/rules either way. */
async function generate(env, prompt) {
  if (env.AI) {
    try {
      const text = await generateWorkersAI(env, prompt);
      if (text) return text;
      if (!env.GEMINI_API_KEY) return text;
    } catch (e) {
      if (!env.GEMINI_API_KEY) throw e;
    }
  }
  if (env.GEMINI_API_KEY) return generateGemini(env, prompt);
  throw new Error("not_configured");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }
    if (request.method === "GET") {
      return json(request, {
        ok: true, service: "Study Assistant",
        configured: Boolean(env.AI || env.GEMINI_API_KEY)
      });
    }
    if (request.method !== "POST") return json(request, { error: "method" }, 405);
    if (rateLimited(request)) {
      return json(request, { error: "rate_limited",
        message: "অনেকগুলো প্রশ্ন করা হয়েছে। একটু পরে আবার চেষ্টা করুন।" }, 429);
    }
    let body;
    try { body = await request.json(); } catch (e) {
      return json(request, { error: "bad_json" }, 400);
    }
    const question = String(body.question || "").trim().slice(0, MAX_QUESTION);
    if (!question) return json(request, { error: "no_question" }, 400);
    const mode = ["smart", "library", "online"].includes(body.source) ? body.source : "smart";
    const language = body.language === "en" ? "en" : "bn";

    if (!env.AI && !env.GEMINI_API_KEY) {
      return json(request, {
        error: "not_configured",
        message: "এই মুহূর্তে লিখিত উত্তর দেওয়া যাচ্ছে না। নিচে লাইব্রেরির আসল বই দেওয়া হলো — সেগুলো পড়লেই বিষয়টা পরিষ্কার হয়ে যাবে।"
      }, 503);
    }

    // 1) Real library books first.
    let books = Array.isArray(body.books) ? body.books.slice(0, 8) : [];
    if (mode !== "online" && !books.length) {
      try { books = await searchCatalog(question); } catch (e) { books = []; }
    }
    if (mode === "online") books = [];

    // 2) Real excerpts from the top books' full text.
    const sources = [];
    for (const b of books.slice(0, 3)) {
      const ex = await bookExcerpt(b, question);
      sources.push({ book: b, excerpt: ex.excerpt, excerptUsed: ex.excerptUsed });
    }
    const withText = sources.filter((s) => s.excerptUsed && s.excerpt);

    if (mode === "library" && !withText.length) {
      return json(request, {
        error: "no_library_text",
        message: "এই বিষয়ে লাইব্রেরির বই থেকে সরাসরি লেখা পাওয়া যায়নি, তাই বানিয়ে উত্তর দেওয়া হলো না। নিচের বইগুলো খুলে পড়ে দেখুন, অথবা Smart Research বেছে নিন।",
        references: books.slice(0, 5).map(refOf)
      }, 200);
    }

    // 3) Prompt: human teacher voice, library claims only from excerpts.
    const history = Array.isArray(body.history) ? body.history.slice(-4) : [];
    const sourceBlock = withText.map((s, i) =>
      "[Library source " + (i + 1) + "] Title: " + (s.book.title || "") +
      " | Author: " + (s.book.author || "তথ্য নেই") +
      (s.book.year ? " | Year: " + s.book.year : "") +
      "\nExcerpt from the book itself (OCR text, may contain small errors):\n" + s.excerpt
    ).join("\n\n");
    const metaOnly = sources.filter((s) => !s.excerptUsed).map((s) =>
      "- " + (s.book.title || "") + " — " + (s.book.author || "")).join("\n");

    const prompt = [
      "You are the Study Assistant of My Digital Library by Robiul Hosen, helping students learn.",
      "Write like a caring human teacher: natural, warm, clear, simple words, real-life examples where helpful. Never sound robotic or repetitive.",
      language === "bn"
        ? "Answer in Bangla (Bangla script), keeping necessary English terms. If the question is in English, you may answer in English."
        : "Answer in English. If the question is in Bangla, answer in Bangla script.",
      toolGuide(body.tool),
      lengthGuide(body.length),
      "Use clear headings and short paragraphs where suitable (introduction, definition, main discussion, examples, conclusion) — adapt to the question, do not force one fixed format.",
      "STRICT SOURCE RULES:",
      "- Details about the topic must come from the library book excerpts below whenever they cover the topic. Base your explanation on them and mention the book title naturally in the text (for example: এই বিষয়ে ‘বইয়ের নাম’ বইয়ে বলা হয়েছে…).",
      "- Never invent book titles, authors, publishers, years, quotations, page numbers, chapter names, or URLs. Page numbers are NOT provided, so never state a page number.",
      "- Name a book in the answer ONLY if it is one of the library sources listed below. Never mention any other book by name, even from memory.",
      "- Short quotations only if the exact words appear in an excerpt; otherwise paraphrase.",
      mode === "library"
        ? "- Library Only mode: use ONLY the excerpts below. If they do not cover part of the question, say so honestly instead of filling gaps from memory."
        : "- If the excerpts do not cover everything, you may add general academic knowledge, but clearly separate it under a heading like ‘লাইব্রেরির বাইরের তথ্য’ and never present it as coming from the books. Do not invent online references or URLs.",
      "- Never mention being a model, provider names, or any technical system details. Never use the phrases: AI Powered, AI Assistant, AI Generated, Artificial Intelligence.",
      "- End with a short ‘Library References’ list naming only the books actually used (title — author, year if given). If no book excerpt was usable, say that honestly.",
      history.length ? "Earlier questions in this session (for follow-up context): " + history.join(" | ") : "",
      "",
      "Student's question/topic: " + question,
      "",
      withText.length ? "LIBRARY BOOK EXCERPTS:\n" + sourceBlock
        : "LIBRARY BOOK EXCERPTS: none could be read for this question.",
      metaOnly ? "\nOther matching library books (metadata only, no text read — do not claim their contents):\n" + metaOnly : ""
    ].filter(Boolean).join("\n");

    let answer;
    try {
      answer = await generate(env, prompt);
    } catch (e) {
      return json(request, { error: "service_unavailable",
        message: "এই মুহূর্তে উত্তর দেওয়া যাচ্ছে না। একটু পরে আবার চেষ্টা করুন। নিচে লাইব্রেরির আসল বই দেওয়া হলো।",
        references: books.slice(0, 5).map(refOf) }, 502);
    }
    if (!answer) {
      return json(request, { error: "empty_answer",
        message: "এই মুহূর্তে উত্তর দেওয়া যাচ্ছে না। একটু পরে আবার চেষ্টা করুন।" }, 502);
    }
    return json(request, {
      answer: answer,
      mode: mode,
      references: sources.map((s) => Object.assign(refOf(s.book), { excerptUsed: s.excerptUsed }))
    });
  }
};

function refOf(b) {
  return {
    id: b.id || null, title: b.title || "", author: b.author || "",
    year: b.year || null, category: b.category || "",
    url: b.id ? SITE_BASE + "/#/book/" + encodeURIComponent(b.id) : SITE_BASE,
    page: null, pageNote: "পৃষ্ঠা নম্বর যাচাই করা হয়নি, তাই দেওয়া হলো না।"
  };
}
