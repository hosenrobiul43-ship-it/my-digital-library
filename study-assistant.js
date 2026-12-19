/* Study Assistant — inside Study Materials, My Digital Library by Robiul Hosen.
   Your Knowledge & Research Companion. Read. Learn. Explore. Research.

   Real search over the existing library catalog (data/index.json)
   with real book results and real Library References. The written-
   answer service is live (verified end-to-end 2026-12-19) at the
   secure backend URL in ASSISTANT_ENDPOINT (a Cloudflare Worker;
   no key ever lives in the frontend).
   The endpoint receives POST JSON {question, source, tool, length,
   language, history, books:[{id,title,author,year,category}]} and
   should return {answer: "...", references: [...]}. Never put any
   API key in this file or anywhere in the frontend. */
(function () {
  "use strict";

  var ASSISTANT_ENDPOINT = "https://study-assistant.hosenrobiul43.workers.dev";

  var view = null;
  var catalog = null;        /* data/index.json records */
  var catalogPromise = null;
  var state = {
    source: "smart",         /* smart | library | online */
    tool: "qa",
    length: "detailed",
    history: [],             /* {q, at} this session */
    languageOverride: null   /* assignment form language, if chosen */
  };

  function lang() {
    try { return localStorage.getItem("mdl-lang") === "en" ? "en" : "bn"; }
    catch (e) { return "bn"; }
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>\"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmt(n) {
    try { return Number(n || 0).toLocaleString(lang() === "en" ? "en-US" : "bn-BD"); }
    catch (e) { return String(n || 0); }
  }

  var TOOLS = [
    ["notes", "📝", "Study Notes", "গোছানো নোট"],
    ["explain", "💡", "Topic Explanation", "সহজ ভাষায় ব্যাখ্যা"],
    ["summary", "📄", "Summarization", "সারসংক্ষেপ"],
    ["translate", "🌐", "Translation", "বাংলা ⇄ English"],
    ["qa", "❓", "Question & Answer", "প্রশ্নের উত্তর"],
    ["research", "🔎", "Research Assistant", "বিষয়ভিত্তিক গবেষণা"],
    ["important", "⭐", "Important Questions", "সম্ভাব্য পরীক্ষার প্রশ্ন"],
    ["mcq", "✅", "MCQ Generator", "MCQ অনুশীলন"],
    ["chapter", "📖", "Chapter Analysis", "অধ্যায় বিশ্লেষণ"],
    ["compare", "⚖️", "Comparison", "তুলনামূলক আলোচনা"]
  ];
  var LENGTHS = [
    ["short", "সংক্ষিপ্ত / Short"], ["detailed", "বিস্তারিত / Detailed"],
    ["5", "৫ নম্বর / 5 marks"], ["10", "১০ নম্বর / 10 marks"],
    ["15", "১৫ নম্বর / 15 marks"], ["20", "২০ নম্বর / 20 marks"],
    ["250", "২৫০ শব্দ"], ["500", "৫০০ শব্দ"], ["1000", "১০০০ শব্দ"]
  ];

  function loadCatalog() {
    if (catalog) return Promise.resolve(catalog);
    if (!catalogPromise) {
      catalogPromise = fetch("data/index.json").then(function (r) {
        if (!r.ok) throw new Error("index");
        return r.json();
      }).then(function (d) {
        catalog = Array.isArray(d) ? d : (d.books || []);
        return catalog;
      }).catch(function (e) { catalogPromise = null; throw e; });
    }
    return catalogPromise;
  }

  /* Question words that match almost every book ("কাকে বলে" etc.)
     must not drive the search, or irrelevant books outrank the
     books actually about the topic. */
  var STOPWORDS = {};
  ("কাকে বলে কি কী কেন কখন কোথায় কীভাবে কিভাবে সম্পর্কে আলোচনা কর করুন " +
   "লিখ লিখুন বল বলুন হয় হলে এবং এর এই সেই জন্য থেকে দিয়ে নিয়ে আছে ছিল " +
   "করা করে what is the of about explain discuss define describe write " +
   "please tell how why when where which who").split(" ").forEach(function (w) {
    STOPWORDS[w] = true;
  });

  /* Real catalog search: title / author / category / series + the
     romanised search fields (rt/ra) the site already ships. */
  function searchBooks(q, limit) {
    var query = String(q || "").toLowerCase().trim();
    if (!query || !catalog) return [];
    var tokens = query.split(/[\s,;:.!?()\[\]"']+/).filter(function (w) {
      return w.length > 1 && !STOPWORDS[w];
    });
    if (!tokens.length) tokens = [query];
    var scored = [];
    for (var i = 0; i < catalog.length; i++) {
      var b = catalog[i];
      var title = String(b.title || "").toLowerCase();
      var author = String(b.author || "").toLowerCase();
      var hay = title + " " + author + " " + String(b.category || "").toLowerCase() +
        " " + String(b.series || "").toLowerCase() + " " +
        String(b.rt || "") + " " + String(b.ra || "");
      var score = 0, hit = 0;
      for (var j = 0; j < tokens.length; j++) {
        var tk = tokens[j];
        if (title.indexOf(tk) !== -1) { score += 6; hit++; }
        else if (author.indexOf(tk) !== -1) { score += 4; hit++; }
        else if (hay.indexOf(tk) !== -1) { score += 2; hit++; }
      }
      if (hit) {
        if (title.indexOf(query) !== -1) score += 10;
        if (b.topRank) score += Math.max(0, 6 - b.topRank);
        scored.push({ b: b, score: score, hit: hit });
      }
    }
    scored.sort(function (a, b2) {
      return (b2.hit - a.hit) || (b2.score - a.score);
    });
    return scored.slice(0, limit || 12).map(function (s) { return s.b; });
  }

  function bookCard(b) {
    var meta = [];
    if (b.author) meta.push(esc(b.author));
    if (b.year) meta.push(fmt(b.year));
    if (b.category) meta.push(esc(b.category));
    if (b.language) meta.push(esc(b.language));
    return '<a class="sa-book" href="#/book/' + encodeURIComponent(b.id) + '">' +
      "<b>" + esc(b.title || "") + "</b>" +
      (meta.length ? '<span class="sa-book-meta">' + meta.join(" · ") + "</span>" : "") +
      '<span class="sa-book-open">বইটি খুলুন →</span></a>';
  }

  function referencesHtml(books) {
    if (!books.length) return "";
    var rows = books.slice(0, 5).map(function (b) {
      var bits = ["<b>" + esc(b.title || "") + "</b>"];
      if (b.author) bits.push(esc(b.author));
      if (b.year) bits.push(fmt(b.year));
      if (b.category) bits.push(esc(b.category));
      return "<li>" + bits.join(" — ") +
        '<br><span class="sa-ref-note">পৃষ্ঠা নম্বর: এই বইয়ের ক্ষেত্রে এখনো যাচাই করা হয়নি, তাই দেওয়া হলো না।</span> ' +
        '<a href="#/book/' + encodeURIComponent(b.id) + '">লাইব্রেরিতে বইটি দেখুন</a></li>';
    }).join("");
    return '<section class="sa-card"><h3>📚 Library References</h3>' +
      '<p class="sa-note">নিচের বইগুলো এই লাইব্রেরিতেই আছে। তথ্য যেমন আছে তেমনই দেওয়া হলো — কোনো পৃষ্ঠা নম্বর বানানো হয়নি।</p>' +
      '<ol class="sa-refs">' + rows + "</ol></section>";
  }

  function onlineLinksHtml(q) {
    var enc = encodeURIComponent(q);
    var links = [
      ["Google Scholar", "https://scholar.google.com/scholar?q=" + enc],
      ["Internet Archive", "https://archive.org/search?query=" + enc],
      ["Project Gutenberg", "https://www.gutenberg.org/ebooks/search/?query=" + enc],
      ["DOAJ", "https://doaj.org/search/articles?source=%7B%22query%22%3A%7B%22query_string%22%3A%7B%22query%22%3A%22" + enc + "%22%7D%7D%7D"]
    ];
    return '<section class="sa-card"><h3>🌐 Online References</h3>' +
      '<p class="sa-note">আরও পড়তে চাইলে এই বিশ্বস্ত জায়গাগুলোতেও নিজে খুঁজে দেখতে পারেন:</p>' +
      '<div class="sa-online-links">' + links.map(function (l) {
        return '<a href="' + l[1] + '" target="_blank" rel="noopener noreferrer">' +
          esc(l[0]) + " ↗</a>";
      }).join("") + "</div></section>";
  }

  function answerHtml(q, books) {
    if (!ASSISTANT_ENDPOINT) {
      return '<section class="sa-card sa-setup"><h3>✍️ লিখিত উত্তর</h3>' +
        "<p>এই মুহূর্তে লিখিত উত্তর দেওয়া যাচ্ছে না। " +
        "তবে আপনার বিষয়ের সঙ্গে মিলে এমন আসল বই লাইব্রেরি থেকে খুঁজে নিচে দেওয়া হলো — সেগুলো পড়লেই বিষয়টা পরিষ্কার হয়ে যাবে।</p>" +
        '<p class="sa-note">একটু পরে আবার চেষ্টা করলে এখানেই শিক্ষকের মতো সহজ, স্বাভাবিক ভাষায় গোছানো উত্তর পাবেন, বইয়ের রেফারেন্সসহ।</p></section>';
    }
    return '<section class="sa-card" id="saAnswer"><h3>✍️ উত্তর</h3>' +
      '<p class="sa-note">উত্তর তৈরি হচ্ছে… একটু অপেক্ষা করুন।</p></section>';
  }

  function askBackend(q, books) {
    if (!ASSISTANT_ENDPOINT) return;
    fetch(ASSISTANT_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: q, source: state.source, tool: state.tool,
        length: state.length, language: state.languageOverride || lang(),
        style: "Write like a caring human teacher: natural, warm, clear " +
          "Bangla/English, simple words, real examples, no robotic tone. " +
          "Never invent book titles, authors, years, quotations or page numbers.",
        history: state.history.map(function (h) { return h.q; }),
        books: books.slice(0, 5).map(function (b) {
          return { id: b.id, title: b.title, author: b.author,
                   year: b.year, category: b.category, ci: b.ci };
        })
      })
    }).then(function (r) { return r.json(); }).then(function (d) {
      var el = document.getElementById("saAnswer");
      if (!el) return;
      if (d && d.answer) {
        el.innerHTML = "<h3>✍️ উত্তর</h3>" +
          String(d.answer).split(/\n{2,}/).map(function (p) {
            return "<p>" + esc(p).replace(/\n/g, "<br>") + "</p>";
          }).join("");
      } else {
        el.innerHTML = "<h3>✍️ উত্তর</h3><p>" +
          esc((d && d.message) || "এই মুহূর্তে উত্তর দেওয়া যাচ্ছে না। একটু পরে আবার চেষ্টা করুন।") + "</p>";
      }
    }).catch(function () {
      var el = document.getElementById("saAnswer");
      if (el) el.innerHTML = "<h3>✍️ উত্তর</h3><p>সংযোগে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।</p>";
    });
  }

  function runSearch(q) {
    var out = document.getElementById("saResults");
    if (!out) return;
    q = String(q || "").trim();
    if (!q) { out.innerHTML = ""; return; }
    state.history.push({ q: q, at: Date.now() });
    out.innerHTML = '<p class="sm-empty">লাইব্রেরির বই খোঁজা হচ্ছে…</p>';
    loadCatalog().then(function () {
      var books = state.source === "online" ? [] : searchBooks(q, 12);
      var html = '<h2 class="sa-q-title">' + esc(q) + "</h2>";
      html += answerHtml(q, books);
      if (state.source !== "online") {
        html += '<section class="sa-card"><h3>📖 লাইব্রেরিতে পাওয়া বই' +
          (books.length ? " (" + fmt(books.length) + "টি)" : "") + "</h3>" +
          (books.length
            ? '<div class="sa-books">' + books.map(bookCard).join("") + "</div>"
            : '<p class="sa-note">এই বিষয়ে লাইব্রেরিতে সরাসরি মিলে এমন বই পাওয়া যায়নি। অন্য শব্দ দিয়ে খুঁজে দেখুন — যেমন বিষয়ের মূল শব্দটি শুধু লিখুন।</p>') +
          "</section>";
        html += referencesHtml(books);
      }
      if (state.source !== "library") html += onlineLinksHtml(q);
      html += '<div class="sa-actions">' +
        '<button type="button" class="btn btn-ghost btn-sm" id="saCopy">📋 ফলাফল কপি করুন</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="saShare">শেয়ার করুন</button></div>' +
        '<form class="sa-follow" id="saFollowForm">' +
        '<input type="text" id="saFollowQ" placeholder="আরও জানতে চান? পরের প্রশ্নটি লিখুন…" aria-label="Follow-up question">' +
        '<button class="btn btn-navy btn-sm" type="submit">জিজ্ঞেস করুন</button></form>';
      out.innerHTML = html;
      askBackend(q, books);
      var copyBtn = document.getElementById("saCopy");
      if (copyBtn) copyBtn.addEventListener("click", function () {
        var text = q + "\n\n" + books.slice(0, 5).map(function (b) {
          return "- " + (b.title || "") + (b.author ? " — " + b.author : "") +
            (b.year ? " (" + b.year + ")" : "");
        }).join("\n") + "\n\nMy Digital Library by Robiul Hosen — Study Assistant";
        function done() { copyBtn.textContent = "✓ কপি হয়েছে"; }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, done);
        } else done();
      });
      var shareBtn = document.getElementById("saShare");
      if (shareBtn) shareBtn.addEventListener("click", function () {
        var url = location.href;
        if (navigator.share) {
          navigator.share({ title: "Study Assistant", text: q, url: url }).catch(function () {});
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(function () {
            shareBtn.textContent = "✓ লিংক কপি হয়েছে";
          }, function () {});
        }
      });
      var follow = document.getElementById("saFollowForm");
      if (follow) follow.addEventListener("submit", function (e) {
        e.preventDefault();
        var fq = document.getElementById("saFollowQ").value.trim();
        if (!fq) return;
        var main = document.getElementById("saQ");
        if (main) main.value = fq;
        runSearch(fq);
        window.scrollTo(0, 0);
      });
    }).catch(function () {
      out.innerHTML = '<p class="sm-empty">বইয়ের তালিকা লোড করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।</p>';
    });
  }

  function render(viewEl) {
    view = viewEl;
    var tools = TOOLS.map(function (tl) {
      return '<button type="button" class="sa-tool' +
        (state.tool === tl[0] ? " active" : "") + '" data-sa-tool="' + tl[0] + '">' +
        '<span aria-hidden="true">' + tl[1] + "</span><b>" + esc(tl[2]) + "</b>" +
        "<small>" + esc(tl[3]) + "</small></button>";
    }).join("");
    var lengths = LENGTHS.map(function (l) {
      return '<option value="' + l[0] + '"' +
        (state.length === l[0] ? " selected" : "") + ">" + esc(l[1]) + "</option>";
    }).join("");

    view.innerHTML = '<div class="sm-wrap sa-wrap">' +
      '<p class="sm-crumb"><a href="#/study">← Study Materials</a></p>' +
      '<section class="sa-hero">' +
      '<div class="sm-eyebrow">MY DIGITAL LIBRARY</div>' +
      "<h1>Study <em>Assistant</em></h1>" +
      '<p class="sa-tagline">Your Knowledge &amp; Research Companion</p>' +
      '<p class="sa-motto">Read. Learn. Explore. Research.</p>' +
      '<form class="sa-search" id="saForm" role="search">' +
      '<input type="search" id="saQ" autocomplete="off" ' +
      'placeholder="Search any topic, ask a question, or enter your assignment title..." ' +
      'aria-label="Study Assistant search">' +
      '<button class="btn btn-primary" type="submit">Search &amp; Explore</button></form>' +
      '<div class="sa-sources" role="group" aria-label="Research source">' +
      '<button type="button" data-sa-source="smart" class="' +
        (state.source === "smart" ? "active" : "") + '">Smart Research<small>আগে লাইব্রেরির বই, দরকার হলে অনলাইন</small></button>' +
      '<button type="button" data-sa-source="library" class="' +
        (state.source === "library" ? "active" : "") + '">Library Only<small>শুধু এই লাইব্রেরির বই থেকে</small></button>' +
      '<button type="button" data-sa-source="online" class="' +
        (state.source === "online" ? "active" : "") + '">Online Research<small>বিশ্বস্ত অনলাইন সূত্রে খোঁজ</small></button>' +
      "</div>" +
      '<label class="sa-length">উত্তরের আকার ' +
      '<select id="saLength" class="sm-select">' + lengths + "</select></label>" +
      "</section>" +

      '<div id="saResults" aria-live="polite"></div>' +

      '<h2 class="sa-sec">Study Tools</h2>' +
      '<div class="sa-tools">' + tools + "</div>" +
      '<p class="sa-note">যেকোনো টুল বেছে নিয়ে উপরে বিষয় বা প্রশ্ন লিখুন — লাইব্রেরির আসল বইয়ের রেফারেন্সসহ গোছানো লিখিত উত্তর এখানেই পাবেন।</p>' +

      '<h2 class="sa-sec">Assignment তৈরি</h2>' +
      '<form class="sa-card sa-assign" id="saAssignForm">' +
      '<label>Assignment-এর শিরোনাম<input type="text" id="saAssignTitle" required placeholder="যেমন: বাংলাদেশের রাজনৈতিক অর্থনীতি"></label>' +
      '<div class="sa-assign-grid">' +
      '<label>ভাষা<select id="saAssignLang" class="sm-select"><option value="bn">বাংলা</option><option value="en">English</option></select></label>' +
      '<label>শব্দ সংখ্যা<select id="saAssignWords" class="sm-select"><option>৫০০</option><option selected>১০০০</option><option>১৫০০</option><option>২০০০</option></select></label>' +
      '<label>স্তর<select id="saAssignLevel" class="sm-select"><option>মাধ্যমিক</option><option>উচ্চমাধ্যমিক</option><option selected>অনার্স</option><option>মাস্টার্স</option></select></label>' +
      '<label>রেফারেন্স স্টাইল<select id="saAssignRef" class="sm-select"><option>APA</option><option>MLA</option><option>Chicago</option><option>Harvard</option></select></label>' +
      "</div>" +
      '<button class="btn btn-primary" type="submit">Assignment তৈরি করুন</button>' +
      '<p class="sa-note">শিরোনাম দিলে লাইব্রেরির আসল বই ও রেফারেন্সসহ গোছানো লেখা তৈরি করে দেওয়া হবে। কোনো ভুয়া রেফারেন্স দেওয়া হবে না — পৃষ্ঠা নম্বর যাচাই করা না থাকলে তা দেওয়া হয় না।</p>' +
      "</form>" +

      '<div class="sa-actions">' +
      '<button type="button" class="btn btn-ghost btn-sm" id="saNew">↺ নতুন গবেষণা শুরু করুন</button></div>' +
      '<p class="sa-credit">Study Assistant — My Digital Library by Robiul Hosen<br>' +
      "Read. Learn. Explore. Research.</p>" +
      "</div>";

    document.getElementById("saForm").addEventListener("submit", function (e) {
      e.preventDefault();
      state.languageOverride = null;
      runSearch(document.getElementById("saQ").value);
    });
    view.querySelectorAll("[data-sa-source]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.source = btn.getAttribute("data-sa-source");
        view.querySelectorAll("[data-sa-source]").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        var q = document.getElementById("saQ").value.trim();
        if (q) runSearch(q);
      });
    });
    view.querySelectorAll("[data-sa-tool]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.tool = btn.getAttribute("data-sa-tool");
        view.querySelectorAll("[data-sa-tool]").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        var input = document.getElementById("saQ");
        if (input) input.focus();
      });
    });
    document.getElementById("saLength").addEventListener("change", function (e) {
      state.length = e.target.value;
    });
    document.getElementById("saAssignForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var title = document.getElementById("saAssignTitle").value.trim();
      if (!title) return;
      state.tool = "research";
      state.languageOverride = document.getElementById("saAssignLang").value;
      var words = { "৫০০": "500", "১০০০": "1000", "১৫০০": "1500", "২০০০": "2000" };
      state.length = words[document.getElementById("saAssignWords").value] || "1000";
      var lenSel = document.getElementById("saLength");
      if (lenSel && (state.length === "500" || state.length === "1000")) {
        lenSel.value = state.length;
      }
      document.getElementById("saQ").value = title;
      runSearch(title);
      window.scrollTo(0, 0);
    });
    document.getElementById("saNew").addEventListener("click", function () {
      state.history = [];
      document.getElementById("saQ").value = "";
      document.getElementById("saResults").innerHTML = "";
      window.scrollTo(0, 0);
    });
    /* Warm the catalog in the background so the first search is fast. */
    loadCatalog().catch(function () {});
    window.scrollTo(0, 0);
  }

  window.StudyAssistant = { render: render };
})();
