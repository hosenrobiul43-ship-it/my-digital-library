/* Study Materials — a section inside My Digital Library by Robiul Hosen.
   One main nav item ("Study Materials"); everything lives under #/study.
   Seed content: data/study-seed.json (Robiul's own materials).
   Admin-published content: Firestore study_materials (merged at runtime,
   Firestore wins on id clash). Visitor submissions: study_submissions
   (pending until admin approval). View/download counters:
   study_counters. All Firestore access degrades gracefully — if the
   collections/rules are not configured yet, the section runs seed-only. */
(function () {
  "use strict";

  var ADMIN_EMAIL = "hosenrobiul43@gmail.com";
  var view = null;
  var seed = null;          /* {categories, collections, items} */
  var remoteItems = null;   /* Firestore study_materials docs, or null */
  var counters = {};        /* id -> {views, downloads} */
  var loadPromise = null;
  var lastRenderKey = "";
  var quizTimer = null;

  /* ---------------- i18n (follows the site language toggle) ---------------- */
  function lang() {
    try { return localStorage.getItem("mdl-lang") === "en" ? "en" : "bn"; }
    catch (e) { return "bn"; }
  }
  var STR = {
    heroTitle: { bn: "Study <em>Materials</em>", en: "Study <em>Materials</em>" },
    heroSub: { bn: "পিডিএফ, নোট, প্রশ্ন, MCQ ও লেখা — শ্রেণি অনুযায়ী সাজানো পড়াশোনার উপকরণ, এক জায়গায়।",
               en: "PDFs, notes, questions, MCQs and writings — study materials organised by class, in one place." },
    searchPh: { bn: "উপকরণ খুঁজুন… (যেমন: Class 7 ICT, প্যারাগ্রাফ)", en: "Search materials… (e.g. Class 7 ICT, paragraph)" },
    search: { bn: "খুঁজুন", en: "Search" },
    categories: { bn: "ক্যাটাগরি", en: "Categories" },
    featured: { bn: "ফিচার্ড", en: "Featured" },
    collections: { bn: "কালেকশন", en: "Curated Collections" },
    latest: { bn: "সর্বশেষ আপলোড", en: "Latest Uploads" },
    trending: { bn: "ট্রেন্ডিং", en: "Trending" },
    recommended: { bn: "আপনার জন্য প্রস্তাবিত", en: "Recommended for You" },
    bookmarks: { bn: "আমার বুকমার্ক", en: "My Bookmarks" },
    history: { bn: "সম্প্রতি পড়া", en: "Recently Read" },
    submit: { bn: "উপকরণ জমা দিন", en: "Submit Material" },
    admin: { bn: "অ্যাডমিন", en: "Admin" },
    materials: { bn: "টি উপকরণ", en: "materials" },
    views: { bn: "বার দেখা", en: "views" },
    downloads: { bn: "ডাউনলোড", en: "downloads" },
    loading: { bn: "লোড হচ্ছে…", en: "Loading…" },
    loadFail: { bn: "Study Materials লোড করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।",
                en: "Study Materials could not be loaded. Check your connection and try again." },
    empty: { bn: "এখানে এখনো কোনো উপকরণ নেই।", en: "No materials here yet." },
    emptySearch: { bn: "কিছু পাওয়া যায়নি। অন্য শব্দ দিয়ে খুঁজুন।", en: "Nothing found. Try different words." },
    all: { bn: "সব", en: "All" },
    sortLatest: { bn: "সাজান: সর্বশেষ", en: "Sort: Latest" },
    sortPopular: { bn: "সাজান: জনপ্রিয়", en: "Sort: Popular" },
    sortTitle: { bn: "সাজান: নাম (ক–হ)", en: "Sort: Title (A–Z)" },
    back: { bn: "← Study Materials", en: "← Study Materials" },
    writtenBy: { bn: "লিখেছেন ও সম্পাদনা করেছেন রবিউল হোসেন", en: "Written & Edited by Robiul Hosen" },
    copyright: { bn: "© 2026 My Digital Library by Robiul Hosen. All rights reserved.",
                 en: "© 2026 My Digital Library by Robiul Hosen. All rights reserved." },
    bookmark: { bn: "☆ বুকমার্ক", en: "☆ Bookmark" },
    bookmarked: { bn: "★ বুকমার্ক করা", en: "★ Bookmarked" },
    share: { bn: "শেয়ার", en: "Share" },
    print: { bn: "প্রিন্ট", en: "Print" },
    downloadPdf: { bn: "PDF ডাউনলোড", en: "Download PDF" },
    pdfHint: { bn: "PDF \u09a1\u09be\u0989\u09a8\u09b2\u09cb\u09a1 \u099a\u09be\u09aa\u09b2\u09c7 \u09aa\u09cd\u09b0\u09bf\u09a8\u09cd\u099f \u09aa\u09cd\u09b0\u09bf\u09ad\u09bf\u0989 \u0996\u09c1\u09b2\u09ac\u09c7 \u2014 \u09b8\u09c7\u0996\u09be\u09a8 \u09a5\u09c7\u0995\u09c7 \u201cSave as PDF\u201d \u09ac\u09c7\u099b\u09c7 \u09a8\u09bf\u09b2\u09c7\u0987 \u098f\u0987 \u09b2\u09c7\u0996\u09be\u099f\u09bf\u09b0 PDF \u09b8\u09c7\u09ad \u09b9\u09ac\u09c7\u0964",
               en: "Tap Download PDF to open the print preview, then choose \u201cSave as PDF\u201d to save this topic as its own PDF." },
    pdfSoon: { bn: "PDF ফাইলটি শীঘ্রই আপলোড করা হবে। ততক্ষণে নিচের বিবরণ পড়ুন।",
               en: "The PDF file will be uploaded soon. Please read the description below meanwhile." },
    related: { bn: "আরও পড়ুন", en: "Related Materials" },
    startQuiz: { bn: "MCQ অনুশীলন শুরু করুন", en: "Start MCQ Practice" },
    questions: { bn: "টি প্রশ্ন", en: "questions" },
    minutes: { bn: "মিনিট", en: "minutes" },
    question: { bn: "প্রশ্ন", en: "Question" },
    of: { bn: "/", en: "of" },
    correct: { bn: "সঠিক উত্তর!", en: "Correct!" },
    wrong: { bn: "ভুল হয়েছে। সঠিক উত্তর:", en: "Wrong. Correct answer:" },
    next: { bn: "পরের প্রশ্ন", en: "Next Question" },
    seeResult: { bn: "ফলাফল দেখুন", en: "See Result" },
    yourScore: { bn: "আপনার স্কোর", en: "Your Score" },
    tryAgain: { bn: "আবার চেষ্টা করুন", en: "Try Again" },
    timeUp: { bn: "সময় শেষ!", en: "Time is up!" },
    notFound: { bn: "এই উপকরণটি পাওয়া যায়নি।", en: "This material was not found." },
    typePdf: { bn: "PDF", en: "PDF" },
    typeArticle: { bn: "লেখা", en: "Article" },
    typeMcq: { bn: "MCQ", en: "MCQ" },
    academicBooks: { bn: "\u098f\u0995\u09be\u09a1\u09c7\u09ae\u09bf\u0995 \u09ac\u0987", en: "Academic Books" },
    academicCore: { bn: "\u098f\u0995\u09be\u09a1\u09c7\u09ae\u09bf\u0995 \u09ac\u09bf\u09ad\u09be\u0997", en: "Academic Categories" },
    academicSubjects: { bn: "\u09ac\u09bf\u09b7\u09af\u09bc\u09ad\u09bf\u09a4\u09cd\u09a4\u09bf\u0995 \u09ac\u0987", en: "Subject Books" },
    academicSub: { bn: "\u09b2\u09be\u0987\u09ac\u09cd\u09b0\u09c7\u09b0\u09bf\u09b0 \u098f\u0995\u09be\u09a1\u09c7\u09ae\u09bf\u0995 \u09ac\u0987 \u2014 \u09ac\u09bf\u09ad\u09be\u0997 \u0985\u09a8\u09c1\u09af\u09bc\u09be\u09af\u09bc\u09c0 \u09b8\u09be\u099c\u09be\u09a8\u09cb\u0964", en: "Academic books from the library, organised by category." },
    booksWord: { bn: "\u099f\u09bf \u09ac\u0987", en: "books" },
    comingSoon: { bn: "\u09b6\u09c0\u0998\u09cd\u09b0\u0987 \u0986\u09b8\u099b\u09c7", en: "Coming soon" },
    comingSoonClass: { bn: "\u098f\u0987 \u09b6\u09cd\u09b0\u09c7\u09a3\u09bf\u09b0 Written Part \u09b6\u09c0\u0998\u09cd\u09b0\u0987 \u09af\u09cb\u0997 \u0995\u09b0\u09be \u09b9\u09ac\u09c7\u0964",
               en: "Written Part materials for this class will be added soon." },
    typeNotes: { bn: "নোট", en: "Notes" }
  };
  function t(k) { var e = STR[k]; return e ? (e[lang()] || e.bn) : k; }
  function fmt(n) {
    try { return Number(n || 0).toLocaleString(lang() === "en" ? "en-US" : "bn-BD"); }
    catch (e) { return String(n || 0); }
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  /* Strip anything executable from stored HTML before rendering.
     Seed/admin content is trusted, visitor submissions are not —
     this runs on every bodyHtml render regardless. */
  function sanitize(htmlStr) {
    var doc = new DOMParser().parseFromString(String(htmlStr || ""), "text/html");
    doc.querySelectorAll("script,iframe,object,embed,form,link,meta,base").forEach(function (el) { el.remove(); });
    doc.querySelectorAll("*").forEach(function (el) {
      Array.prototype.slice.call(el.attributes).forEach(function (a) {
        var name = a.name.toLowerCase(), val = String(a.value || "");
        if (name.indexOf("on") === 0) el.removeAttribute(a.name);
        else if ((name === "href" || name === "src") && /^\s*javascript:/i.test(val)) el.removeAttribute(a.name);
      });
    });
    return doc.body.innerHTML;
  }

  /* ---------------- Firebase (optional, graceful) ---------------- */
  function fsdb() {
    if (typeof firebase === "undefined" || !firebase.firestore) return null;
    try { return firebase.firestore(); } catch (e) { return null; }
  }
  function fsa() {
    if (typeof firebase === "undefined" || !firebase.auth) return null;
    try { return firebase.auth(); } catch (e) { return null; }
  }

  /* ---------------- data ---------------- */
  function load() {
    if (loadPromise) return loadPromise;
    loadPromise = fetch("data/study-seed.json").then(function (r) {
      if (!r.ok) throw new Error("seed");
      return r.json();
    }).then(function (data) {
      seed = data;
      var db = fsdb();
      if (!db) return;
      var jobs = [
        /* Public query: published only, so Firestore rules can keep
           drafts/scheduled items private. Admin loads everything
           separately in ensureAdminData(). */
        db.collection("study_materials").where("status", "==", "published").get()
          .then(function (snap) {
            remoteItems = [];
            snap.forEach(function (d) { var v = d.data(); v.id = d.id; remoteItems.push(v); });
          }).catch(function () { remoteItems = null; }),
        db.collection("study_counters").get().then(function (snap) {
          snap.forEach(function (d) { counters[d.id] = d.data() || {}; });
        }).catch(function () {})
      ];
      return Promise.all(jobs);
    });
    return loadPromise;
  }
  function allItems() {
    var map = {}, order = [];
    (seed.items || []).forEach(function (it) { map[it.id] = it; order.push(it.id); });
    (remoteItems || []).forEach(function (it) {
      if (!map[it.id]) order.push(it.id);
      map[it.id] = it; /* Firestore wins on id clash */
    });
    return order.map(function (id) { return normalizeItem(map[id]); });
  }
  function todayStr() { return new Date().toISOString().slice(0, 10); }
  function isPublic(it) {
    if (!it || it.deleted) return false;
    if ((it.status || "published") !== "published") return false;
    if (it.publishAt && it.publishAt > todayStr()) return false;
    return true;
  }
  function publicItems() { return allItems().filter(isPublic); }
  function byId(id) {
    var found = null;
    allItems().forEach(function (it) { if (it.id === id) found = it; });
    return found;
  }
  function catBySlug(slug) {
    var found = null;
    (seed.categories || []).forEach(function (c) { if (c.slug === slug) found = c; });
    return found;
  }
  function catName(slug) {
    var c = catBySlug(slug);
    return c ? (lang() === "en" ? c.en : c.bn) : slug;
  }

  /* Writing types (Written Part) — the filter chips inside each
     class category page. [slug, bn label, en label] */
  var WTYPES = [
    ["paragraph", "Paragraph", "Paragraph"],
    ["composition", "Composition", "Composition"],
    ["letter", "Letter", "Letter"],
    ["application", "Application", "Application"],
    ["email", "Email", "Email"],
    ["dialogue", "Dialogue", "Dialogue"],
    ["completing-story", "Completing Story", "Completing Story"],
    ["story", "Story", "Story"],
    ["rochona", "\u09b0\u099a\u09a8\u09be", "Rochona"],
    ["chithi", "\u099a\u09bf\u09a0\u09bf", "Chithi"],
    ["abedonpotro", "\u0986\u09ac\u09c7\u09a6\u09a8\u09aa\u09a4\u09cd\u09b0", "Abedonpotro"]
  ];
  /* Shown greyed on empty class pages so students see what is coming. */
  var STANDARD_WTYPES = ["paragraph", "composition", "letter",
    "application", "email", "dialogue", "completing-story"];
  function wtypeLabel(w) {
    var found = "";
    WTYPES.forEach(function (x) {
      if (x[0] === w) found = lang() === "en" ? x[2] : x[1];
    });
    return found;
  }
  function wtypeLabels(w) {
    var found = "";
    WTYPES.forEach(function (x) { if (x[0] === w) found = x[1] + " " + x[2]; });
    return found;
  }
  function wtypeOf(it) {
    if (it.wtype) return it.wtype;
    var map = { paragraph: "paragraph", composition: "composition",
      letter: "letter", application: "application", email: "email",
      "e-mail": "email", dialogue: "dialogue", story: "story",
      "completing story": "completing-story",
      "\u09b0\u099a\u09a8\u09be": "rochona",
      "\u099a\u09bf\u09a0\u09bf": "chithi",
      "\u0986\u09ac\u09c7\u09a6\u09a8\u09aa\u09a4\u09cd\u09b0": "abedonpotro" };
    var found = "";
    (it.tags || []).forEach(function (tg) {
      var k = String(tg).toLowerCase();
      if (!found && map[k]) found = map[k];
    });
    return found;
  }
  /* Generic categories used before 2026-12-09 -> nearest new
     category, so old links and Firestore items saved with old
     slugs keep working instead of landing on a blank page. */
  var LEGACY_CAT = { pdf: "all", articles: "all", "class-notes": "all",
    assignments: "all", "prev-questions": "question-bank",
    "exam-suggestions": "all", "question-banks": "question-bank",
    academic: "all", "ssc-hsc": "class-10", "honours-degree": "all",
    admission: "all", "job-bcs": "all", "english-learning": "all",
    other: "all" };
  function classSlugOf(it) {
    var m = /^Class (\d+)$/.exec(it.level || "");
    if (!m) return null;
    var n = parseInt(m[1], 10);
    return n >= 5 && n <= 10 ? "class-" + n : null;
  }
  function normalizeItem(it) {
    var cats = (it.categories || []).map(function (s) {
      return LEGACY_CAT[s] || s;
    }).filter(function (s, i, arr) {
      return s !== "all" && arr.indexOf(s) === i;
    });
    if (!cats.length) {
      var cs = classSlugOf(it);
      if (cs) cats = [cs];
    }
    it.categories = cats;
    if (!it.wtype) it.wtype = wtypeOf(it);
    return it;
  }
  function viewsOf(it) { return (counters[it.id] && counters[it.id].views) || 0; }
  function downloadsOf(it) { return (counters[it.id] && counters[it.id].downloads) || 0; }
  function bumpCounter(id, field) {
    var db = fsdb();
    if (!db || !id) return;
    var inc = {};
    inc[field] = firebase.firestore.FieldValue.increment(1);
    db.collection("study_counters").doc(id).set(inc, { merge: true }).catch(function () {});
    counters[id] = counters[id] || {};
    counters[id][field] = (counters[id][field] || 0) + 1;
  }
  function bumpViewOnce(id) {
    try {
      var k = "mdl-study-viewed-" + id;
      if (sessionStorage.getItem(k)) return;
      sessionStorage.setItem(k, "1");
    } catch (e) {}
    bumpCounter(id, "views");
  }

  /* ---------------- bookmarks + history (localStorage) ---------------- */
  function lsGet(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key) || "null"); return v == null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function lsSet(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
  function getBookmarks() { return lsGet("mdl-study-bookmarks", []); }
  function isBookmarked(id) { return getBookmarks().indexOf(id) !== -1; }
  function toggleBookmark(id) {
    var list = getBookmarks(), i = list.indexOf(id);
    if (i === -1) list.unshift(id); else list.splice(i, 1);
    lsSet("mdl-study-bookmarks", list);
    return i === -1;
  }
  function pushHistory(id) {
    var h = lsGet("mdl-study-history", []).filter(function (x) { return x.id !== id; });
    h.unshift({ id: id, ts: Date.now() });
    lsSet("mdl-study-history", h.slice(0, 30));
  }

  /* ---------------- shared rendering ---------------- */
  function badgeLabel(it) {
    return wtypeLabel(wtypeOf(it)) || typeLabel(it.type);
  }
  function typeLabel(type) {
    return t(type === "pdf" ? "typePdf" : type === "mcq" ? "typeMcq"
           : type === "notes" ? "typeNotes" : "typeArticle");
  }
  function itemHref(it) {
    return it.type === "mcq" ? "#/study/quiz/" + encodeURIComponent(it.id)
                             : "#/study/item/" + encodeURIComponent(it.id);
  }
  function cardHtml(it) {
    var v = viewsOf(it), dl = downloadsOf(it);
    var meta = '<span class="sm-badge">' + esc(it.level || "") + "</span>" +
      '<span class="sm-badge sm-badge-type">' + esc(badgeLabel(it)) + "</span>" +
      (it.subject ? "<span>" + esc(it.subject) + "</span>" : "") +
      (v > 0 ? "<span>👁 " + fmt(v) + "</span>" : "") +
      (dl > 0 ? "<span>⬇ " + fmt(dl) + "</span>" : "");
    return '<a class="sm-card" href="' + itemHref(it) + '"><h3>' + esc(it.title) + "</h3>" +
      (it.excerpt ? '<p class="sm-excerpt">' + esc(it.excerpt) + "</p>" : "") +
      '<div class="sm-meta">' + meta + "</div></a>";
  }
  function gridHtml(items) {
    if (!items.length) return '<p class="sm-empty">' + t("empty") + "</p>";
    return '<div class="sm-grid">' + items.map(cardHtml).join("") + "</div>";
  }
  function secHead(bnEn, sub, moreHref) {
    return '<div class="sm-sec-head"><h2>' + bnEn + "</h2>" +
      (sub ? '<span class="sm-sec-sub">' + sub + "</span>" : "") +
      (moreHref ? '<a href="' + moreHref + '">' + (lang() === "en" ? "See all →" : "সব দেখুন →") + "</a>" : "") +
      "</div>";
  }
  function searchHaystack(it) {
    var cats = (it.categories || []).map(function (s) {
      var c = catBySlug(s); return c ? c.bn + " " + c.en : s;
    }).join(" ");
    return (it.title + " " + (it.tags || []).join(" ") + " " + (it.level || "") + " " +
            wtypeLabels(wtypeOf(it)) + " " +
            (it.subject || "") + " " + cats + " " + (it.excerpt || "")).toLowerCase();
  }
  function searchItems(q) {
    var tokens = String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
    if (!tokens.length) return publicItems();
    return publicItems().filter(function (it) {
      var hay = searchHaystack(it);
      return tokens.every(function (tok) { return hay.indexOf(tok) !== -1; });
    });
  }
  function byLatest(a, b) {
    return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  }

  /* ---------------- homepage ---------------- */
  function renderHome() {
    var items = publicItems();
    var counts = {};
    items.forEach(function (it) {
      (it.categories || []).forEach(function (s) { counts[s] = (counts[s] || 0) + 1; });
    });
    counts.all = items.length;
    var cats = (seed.categories || []).map(function (c) {
      return '<a class="sm-cat-card' + (c.slug === "all" ? " sm-cat-all" : "") +
        '" href="#/study/cat/' + c.slug + '"><span class="sm-cat-icon" aria-hidden="true">' +
        c.icon + '</span><span>' + esc(lang() === "en" ? c.en : c.bn) +
        '<span class="sm-cat-count">' +
        ((counts[c.slug] || 0) > 0
          ? fmt(counts[c.slug]) + " " + t("materials")
          : t("comingSoon")) +
        "</span></span></a>";
    }).join("");

    var featured = items.filter(function (it) { return it.featured; }).slice(0, 6);
    var latest = items.slice().sort(byLatest).slice(0, 6);
    var trending = items.filter(function (it) { return viewsOf(it) > 0; })
      .sort(function (a, b) { return viewsOf(b) - viewsOf(a); }).slice(0, 6);
    var hist = lsGet("mdl-study-history", []);
    var histItems = hist.map(function (h) { return byId(h.id); })
      .filter(function (it) { return it && isPublic(it); }).slice(0, 6);
    var rec = [];
    if (histItems.length) {
      var levels = {}, subjects = {};
      histItems.forEach(function (it) { levels[it.level] = 1; subjects[it.subject] = 1; });
      rec = items.filter(function (it) {
        return (levels[it.level] || subjects[it.subject]) &&
               histItems.indexOf(it) === -1;
      }).slice(0, 6);
    }
    if (!rec.length) {
      rec = featured.concat(latest).filter(function (it, i, arr) {
        return arr.indexOf(it) === i;
      }).slice(0, 6);
    }
    var cols = (seed.collections || []).map(function (col) {
      var n = (col.itemIds || []).filter(function (id) {
        var it = byId(id); return it && isPublic(it);
      }).length;
      return '<a class="sm-card" href="#/study/collection/' + encodeURIComponent(col.id) +
        '"><h3>' + esc(lang() === "en" ? col.titleEn : col.titleBn) + "</h3>" +
        '<p class="sm-excerpt">' + esc(lang() === "en" ? col.descEn : col.descBn) + "</p>" +
        '<div class="sm-meta"><span class="sm-badge sm-badge-type">' + fmt(n) + " " +
        t("materials") + "</span></div></a>";
    }).join("");

    view.innerHTML = '<div class="sm-wrap">' +
      '<section class="sm-hero"><div class="sm-eyebrow">MY DIGITAL LIBRARY</div>' +
      "<h1>" + t("heroTitle") + "</h1><p>" + t("heroSub") + "</p>" +
      '<form class="sm-search" id="smHomeSearch" role="search">' +
      '<input type="search" id="smHomeQ" placeholder="' + esc(t("searchPh")) +
      '" aria-label="' + esc(t("search")) + '">' +
      '<button class="btn btn-primary" type="submit">' + t("search") + "</button></form>" +
      '<div class="sm-hero-links">' +
      '<a href="#/study/bookmarks">★ ' + t("bookmarks") + "</a>" +
      '<a href="#/study/submit">＋ ' + t("submit") + "</a>" +
      '<a href="#/study/admin">⚙ ' + t("admin") + "</a></div></section>" +
      '<a class="sa-home-banner" href="#/study/assistant">' +
      "<b>Study <em>Assistant</em></b>" +
      "<span>Your Knowledge &amp; Research Companion \u2014 " +
      "\u09ac\u09bf\u09b7\u09df \u09b2\u09bf\u0996\u09c1\u09a8, \u09b2\u09be\u0987\u09ac\u09cd\u09b0\u09c7\u09b0\u09bf\u09b0 \u0986\u09b8\u09b2 \u09ac\u0987 \u0993 \u09b0\u09c7\u09ab\u09be\u09b0\u09c7\u09a8\u09cd\u09b8 \u09aa\u09be\u09a8\u0964 Read. Learn. Explore. Research.</span></a>" +
      secHead(t("categories"), "") + '<div class="sm-cat-grid">' + cats +
      '<a class="sm-cat-card" href="#/study/academic">' +
      '<span class="sm-cat-icon" aria-hidden="true">🎓</span><span>' +
      t("academicBooks") +
      '<span class="sm-cat-count" data-academic-count></span></span></a></div>' +
      (featured.length ? secHead(t("featured"), "") + gridHtml(featured) : "") +
      (cols ? secHead(t("collections"), "") + '<div class="sm-grid">' + cols + "</div>" : "") +
      (trending.length ? secHead(t("trending"), "") + gridHtml(trending) : "") +
      secHead(t("latest"), "", "#/study/cat/all") + gridHtml(latest) +
      (histItems.length ? secHead(t("history"), "") + gridHtml(histItems) : "") +
      (rec.length ? secHead(t("recommended"), "") + gridHtml(rec) : "") +
      "</div>";
    loadHomeCats().then(function (hcats) {
      var el = view.querySelector("[data-academic-count]");
      var total = academicTotal(hcats);
      if (el && total > 0) el.textContent = fmt(total) + " " + t("booksWord");
    }).catch(function () {});
    var form = document.getElementById("smHomeSearch");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var q = document.getElementById("smHomeQ").value.trim();
      location.hash = "#/study/cat/all" + (q ? "?q=" + encodeURIComponent(q) : "");
    });
  }

  /* ---------------- category / browse / search ---------------- */
  function renderBrowse(slug, query) {
    var preset = "all";
    if (LEGACY_CAT[slug]) {
      if (slug === "pdf") preset = "pdf";
      slug = LEGACY_CAT[slug];
    }
    var cat = catBySlug(slug) || catBySlug("all");
    var typeFilter = preset, sort = "latest";
    var q = (query && query.get("q")) || "";
    function inCat(it) {
      return cat.slug === "all" ||
        (it.categories || []).indexOf(cat.slug) !== -1;
    }
    /* An item's chip: its writing type, else its format (PDF/MCQ). */
    function chipKey(it) { return wtypeOf(it) || it.type || "article"; }
    function chipLabel(key) {
      return wtypeLabel(key) || typeLabel(key);
    }
    function current() {
      var list = searchItems(q).filter(function (it) {
        if (!inCat(it)) return false;
        if (typeFilter !== "all" && chipKey(it) !== typeFilter) return false;
        return true;
      });
      if (sort === "popular") list.sort(function (a, b) { return viewsOf(b) - viewsOf(a); });
      else if (sort === "title") list.sort(function (a, b) { return a.title.localeCompare(b.title); });
      else list.sort(byLatest);
      return list;
    }
    function chipsHtml(base) {
      if (!base.length) {
        /* Empty class: standard Written Part types, greyed out. */
        return STANDARD_WTYPES.map(function (w) {
          return '<button type="button" class="sm-chip sm-chip-soon" disabled>' +
            esc(wtypeLabel(w)) + "</button>";
        }).join("");
      }
      var counts = {};
      base.forEach(function (it) {
        var k = chipKey(it);
        counts[k] = (counts[k] || 0) + 1;
      });
      var order = WTYPES.map(function (x) { return x[0]; })
        .concat(["pdf", "mcq", "notes", "article"])
        .filter(function (k) { return counts[k] > 0; });
      var chips = [['all', t("all"), base.length]].concat(
        order.map(function (k) { return [k, chipLabel(k), counts[k]]; }));
      return chips.map(function (c) {
        return '<button type="button" class="sm-chip' +
          (typeFilter === c[0] ? " on" : "") + '" data-sm-type="' + c[0] + '">' +
          esc(c[1]) + ' <span class="sm-chip-n">(' + fmt(c[2]) + ")</span></button>";
      }).join("");
    }
    function draw() {
      var base = publicItems().filter(inCat);
      var head = '<div class="sm-wrap">' +
        '<p class="sm-crumb"><a href="#/study">' + t("back") + "</a></p>" +
        '<h1 class="sm-page-title">' + esc(lang() === "en" ? cat.en : cat.bn) + "</h1>";
      if (!base.length) {
        view.innerHTML = head +
          '<div class="sm-chips" role="group" aria-label="Type filter">' +
          chipsHtml(base) + "</div>" +
          '<div class="sm-soon"><p class="sm-soon-big">' + t("comingSoon") +
          '</p><p class="muted">' + t("comingSoonClass") + "</p></div></div>";
        return;
      }
      var list = current();
      view.innerHTML = head +
        '<div class="sm-toolbar"><form class="sm-search" id="smBrowseSearch" role="search">' +
        '<input type="search" id="smBrowseQ" value="' + esc(q) + '" placeholder="' +
        esc(t("searchPh")) + '" aria-label="' + esc(t("search")) + '">' +
        '<button class="btn btn-primary" type="submit">' + t("search") + "</button></form>" +
        '<select class="sm-select" id="smSort" aria-label="Sort">' +
        '<option value="latest"' + (sort === "latest" ? " selected" : "") + ">" + t("sortLatest") + "</option>" +
        '<option value="popular"' + (sort === "popular" ? " selected" : "") + ">" + t("sortPopular") + "</option>" +
        '<option value="title"' + (sort === "title" ? " selected" : "") + ">" + t("sortTitle") + "</option>" +
        "</select></div>" +
        '<div class="sm-chips" role="group" aria-label="Type filter">' +
        chipsHtml(base) + "</div>" +
        '<p class="muted">' + fmt(list.length) + " " + t("materials") + "</p>" +
        (list.length ? gridHtml(list) : '<p class="sm-empty">' + t("emptySearch") + "</p>") +
        "</div>";
      document.getElementById("smBrowseSearch").addEventListener("submit", function (e) {
        e.preventDefault();
        q = document.getElementById("smBrowseQ").value.trim();
        draw();
      });
      document.getElementById("smSort").addEventListener("change", function (e) {
        sort = e.target.value; draw();
      });
      view.querySelectorAll("[data-sm-type]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          typeFilter = btn.getAttribute("data-sm-type"); draw();
        });
      });
    }
    draw();
  }


  /* Academic Books: existing library categories (textbooks, Honours,
     job preparation, subjects). Counts come from data/home.json;
     each card links to the normal #/category/<name> book page.
     No book data is duplicated into the study seed. */
  var ACADEMIC_CORE = ["Academic Textbooks", "\u0985\u09a8\u09be\u09b0\u09cd\u09b8 \u09e7\u09ae \u09ac\u09b0\u09cd\u09b7", "\u099a\u09be\u0995\u09b0\u09bf\u09b0 \u09aa\u09cd\u09b0\u09b8\u09cd\u09a4\u09c1\u09a4\u09bf"];
  var ACADEMIC_SUBJECTS = ["Education", "Science", "Mathematics", "Political Science", "Economics", "Sociology", "Psychology", "Law", "Business & Management", "Geography", "Environment", "Agriculture", "Reference Books", "Research Papers"];
  function academicTotal(cats) {
    var total = 0;
    (cats || []).forEach(function (c) {
      if (ACADEMIC_CORE.indexOf(c.name) !== -1 ||
          ACADEMIC_SUBJECTS.indexOf(c.name) !== -1) total += c.n || 0;
    });
    return total;
  }
  function loadHomeCats() {
    return fetch("data/home.json").then(function (r) {
      if (!r.ok) throw new Error("home");
      return r.json();
    }).then(function (d) { return d.cats || []; });
  }
  function renderAcademic() {
    view.innerHTML = '<div class="sm-wrap">' +
      '<p class="sm-crumb"><a href="#/study">' + t("back") + "</a></p>" +
      '<h1 class="sm-page-title">' + t("academicBooks") + "</h1>" +
      '<p class="muted">' + t("academicSub") + "</p>" +
      '<p class="sm-empty">' + t("loading") + "</p></div>";
    loadHomeCats().then(function (cats) {
      if ((location.hash || "").indexOf("#/study/academic") !== 0) return;
      var byName = {};
      cats.forEach(function (c) { byName[c.name] = c.n || 0; });
      function cards(names) {
        return names.filter(function (n) { return byName[n] > 0; })
          .map(function (n) {
            return '<a class="sm-cat-card" href="#/category/' +
              encodeURIComponent(n) + '"><span class="sm-cat-icon" aria-hidden="true">' +
              "🎓" + '</span><span>' + esc(n) +
              '<span class="sm-cat-count">' + fmt(byName[n]) + " " +
              t("booksWord") + "</span></span></a>";
          }).join("");
      }
      var core = cards(ACADEMIC_CORE), subjects = cards(ACADEMIC_SUBJECTS);
      view.innerHTML = '<div class="sm-wrap">' +
        '<p class="sm-crumb"><a href="#/study">' + t("back") + "</a></p>" +
        '<h1 class="sm-page-title">' + t("academicBooks") + "</h1>" +
        '<p class="muted">' + t("academicSub") + "</p>" +
        (core ? secHead(t("academicCore"), "") +
          '<div class="sm-cat-grid">' + core + "</div>" : "") +
        (subjects ? secHead(t("academicSubjects"), "") +
          '<div class="sm-cat-grid">' + subjects + "</div>" : "") +
        (!core && !subjects
          ? '<p class="sm-empty">' + t("empty") + "</p>" : "") +
        "</div>";
    }).catch(function () {
      if ((location.hash || "").indexOf("#/study/academic") !== 0) return;
      view.innerHTML = '<div class="sm-wrap">' +
        '<p class="sm-crumb"><a href="#/study">' + t("back") + "</a></p>" +
        '<h1 class="sm-page-title">' + t("academicBooks") + "</h1>" +
        '<p class="sm-empty">' + t("loadFail") + "</p></div>";
    });
  }

  function renderCollection(id) {
    var col = null;
    (seed.collections || []).forEach(function (c) { if (c.id === id) col = c; });
    if (!col) { view.innerHTML = '<div class="sm-wrap"><p class="sm-empty">' + t("notFound") + "</p></div>"; return; }
    var list = (col.itemIds || []).map(byId).filter(function (it) { return it && isPublic(it); });
    view.innerHTML = '<div class="sm-wrap">' +
      '<p class="sm-crumb"><a href="#/study">' + t("back") + "</a></p>" +
      '<h1 class="sm-page-title">' + esc(lang() === "en" ? col.titleEn : col.titleBn) + "</h1>" +
      '<p class="muted">' + esc(lang() === "en" ? col.descEn : col.descBn) + "</p>" +
      gridHtml(list) + "</div>";
  }

  function renderBookmarks() {
    var list = getBookmarks().map(byId).filter(function (it) { return it && isPublic(it); });
    view.innerHTML = '<div class="sm-wrap">' +
      '<p class="sm-crumb"><a href="#/study">' + t("back") + "</a></p>" +
      '<h1 class="sm-page-title">★ ' + t("bookmarks") + "</h1>" +
      (list.length ? gridHtml(list) : '<p class="sm-empty">' + t("empty") + "</p>") +
      "</div>";
  }

  /* ---------------- article / PDF item page ---------------- */
  function maybeKaTeX() {
    if (!/\$\$|\\\(/.test(view.innerHTML)) return;
    if (window.renderMathInElement) { runKaTeX(); return; }
    var css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css";
    document.head.appendChild(css);
    var s1 = document.createElement("script");
    s1.src = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js";
    s1.onload = function () {
      var s2 = document.createElement("script");
      s2.src = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js";
      s2.onload = runKaTeX;
      document.head.appendChild(s2);
    };
    document.head.appendChild(s1);
  }
  function runKaTeX() {
    try {
      window.renderMathInElement(view, {
        delimiters: [{ left: "$$", right: "$$", display: true },
                     { left: "\\(", right: "\\)", display: false }]
      });
    } catch (e) {}
  }
  /* Per-topic PDF: the button opens the browser print preview with a
     print stylesheet that shows only this topic (title, class/type,
     full answer, branding footer) — students choose "Save as PDF".
     Works for every item, including future admin-added ones, with no
     binary PDF files to upload. */
  function printFooterHtml() {
    return '<div class="sm-print-footer"><b>Written &amp; Edited by ' +
      'Robiul Hosen</b><br>My Digital Library by Robiul Hosen<br>' +
      'https://hosenrobiul43-ship-it.github.io/my-digital-library/</div>';
  }
  function printItem(it) {
    var oldTitle = document.title;
    document.title = it.title;
    function restore() {
      document.title = oldTitle;
      window.removeEventListener("afterprint", restore);
    }
    window.addEventListener("afterprint", restore);
    setTimeout(restore, 60000);
    if (it.type !== "pdf") bumpCounter(it.id, "downloads");
    window.print();
  }
  function actionsHtml(it) {
    var pdfBtn = '<button type="button" class="btn btn-primary" id="smPrintBtn">' +
      (it.type === "pdf" ? t("print") : t("downloadPdf")) + "</button>";
    return '<div class="sm-actions">' + pdfBtn +
      '<button type="button" class="btn btn-ghost" id="smBookmarkBtn">' +
      (isBookmarked(it.id) ? t("bookmarked") : t("bookmark")) + "</button>" +
      '<button type="button" class="btn btn-ghost" id="smShareBtn">' + t("share") + "</button></div>" +
      (it.type === "pdf" ? "" :
        '<p class="sm-pdf-hint">' + t("pdfHint") + "</p>");
  }
  function wireActions(it) {
    var bb = document.getElementById("smBookmarkBtn");
    if (bb) bb.addEventListener("click", function () {
      bb.textContent = toggleBookmark(it.id) ? t("bookmarked") : t("bookmark");
    });
    var sb = document.getElementById("smShareBtn");
    if (sb) sb.addEventListener("click", function () {
      var url = location.origin + location.pathname + itemHref(it);
      if (navigator.share) navigator.share({ title: it.title, url: url }).catch(function () {});
      else if (navigator.clipboard) {
        navigator.clipboard.writeText(url).then(function () {
          sb.textContent = lang() === "en" ? "Link copied" : "লিংক কপি হয়েছে";
        }).catch(function () {});
      }
    });
    var pb = document.getElementById("smPrintBtn");
    if (pb) pb.addEventListener("click", function () { printItem(it); });
  }
  function relatedHtml(it) {
    var rel = publicItems().filter(function (x) {
      return x.id !== it.id &&
        (x.level === it.level || x.subject === it.subject ||
         (x.categories || []).some(function (s) {
           return (it.categories || []).indexOf(s) !== -1;
         }));
    }).slice(0, 3);
    if (!rel.length) return "";
    return '<div class="sm-related">' + secHead(t("related"), "") +
      gridHtml(rel) + "</div>";
  }
  function renderItem(id) {
    var it = byId(id);
    if (!it || !isPublic(it)) {
      view.innerHTML = '<div class="sm-wrap"><p class="sm-empty">' + t("notFound") +
        '</p><p style="text-align:center"><a href="#/study">' + t("back") + "</a></p></div>";
      return;
    }
    if (it.type === "mcq") { renderQuiz(it); return; }
    bumpViewOnce(it.id);
    pushHistory(it.id);
    var v = viewsOf(it), dl = downloadsOf(it);
    var head = '<p class="sm-crumb"><a href="#/study">' + t("back") + "</a></p>" +
      '<div class="sm-meta"><span class="sm-badge">' + esc(it.level || "") + "</span>" +
      '<span class="sm-badge sm-badge-type">' + esc(badgeLabel(it)) + "</span>" +
      (it.subject ? "<span>" + esc(it.subject) + "</span>" : "") +
      (v > 0 ? "<span>👁 " + fmt(v) + " " + t("views") + "</span>" : "") +
      (dl > 0 ? "<span>⬇ " + fmt(dl) + " " + t("downloads") + "</span>" : "") + "</div>" +
      "<h1>" + esc(it.title) + "</h1>" +
      '<p class="sm-byline">' + t("writtenBy") + "</p><hr class=\"sm-rule\">";
    var credit = '<div class="sm-credit"><b>' + t("writtenBy") + "</b><br>" +
      esc(t("copyright")) + "</div>";
    if (it.type === "pdf" && it.pdfUrl) {
      view.innerHTML = '<div class="sm-article">' + head +
        '<div id="smPdfBox"><p class="muted">' + t("loading") + "</p></div>" +
        '<div class="sm-body">' + sanitize(it.bodyHtml) + "</div>" +
        actionsHtml(it) + credit + printFooterHtml() + relatedHtml(it) + "</div>";
      wireActions(it);
      fetch(it.pdfUrl, { method: "HEAD" }).then(function (r) {
        var box = document.getElementById("smPdfBox");
        if (!box) return;
        if (r.ok) {
          box.innerHTML = '<iframe class="sm-pdf-frame" title="' + esc(it.title) +
            '" src="' + esc(it.pdfUrl) + '"></iframe>' +
            '<div class="sm-actions"><a class="btn btn-primary" id="smDlBtn" href="' +
            esc(it.pdfUrl) + '" download>' + t("downloadPdf") + "</a></div>";
          var dlBtn = document.getElementById("smDlBtn");
          dlBtn.addEventListener("click", function () { bumpCounter(it.id, "downloads"); });
        } else {
          box.innerHTML = '<div class="sm-notice">' + t("pdfSoon") + "</div>";
        }
      }).catch(function () {
        var box = document.getElementById("smPdfBox");
        if (box) box.innerHTML = '<div class="sm-notice">' + t("pdfSoon") + "</div>";
      });
    } else {
      view.innerHTML = '<div class="sm-article">' + head +
        '<div class="sm-body">' + sanitize(it.bodyHtml) + "</div>" +
        actionsHtml(it) + credit + printFooterHtml() + relatedHtml(it) + "</div>";
      wireActions(it);
    }
    maybeKaTeX();
    window.scrollTo(0, 0);
  }

  /* ---------------- MCQ quiz ---------------- */
  function renderQuiz(it) {
    bumpViewOnce(it.id);
    pushHistory(it.id);
    var questions = (it.quiz && it.quiz.questions) || [];
    var limit = (it.quiz && it.quiz.timeLimitSec) || 0;
    var idx = 0, score = 0, answered = false, remaining = limit;
    var keysBn = ["ক", "খ", "গ", "ঘ", "ঙ", "চ"];
    function mmss(s) {
      var m = Math.floor(s / 60), r = s % 60;
      return (lang() === "en" ? m : fmt(m)) + ":" + (r < 10 ? "0" : "") +
             (lang() === "en" ? r : fmt(r));
    }
    function stopTimer() { if (quizTimer) { clearInterval(quizTimer); quizTimer = null; } }
    function startScreen() {
      stopTimer();
      view.innerHTML = '<div class="sm-quiz">' +
        '<p class="sm-crumb"><a href="#/study">' + t("back") + "</a></p>" +
        '<div class="sm-meta"><span class="sm-badge">' + esc(it.level || "") + "</span>" +
        '<span class="sm-badge sm-badge-type">' + t("typeMcq") + "</span>" +
        (it.subject ? "<span>" + esc(it.subject) + "</span>" : "") + "</div>" +
        '<h1 class="sm-page-title">' + esc(it.title) + "</h1>" +
        '<div class="sm-body">' + sanitize(it.bodyHtml) + "</div>" +
        '<p class="muted">' + fmt(questions.length) + " " + t("questions") +
        (limit ? " • " + fmt(Math.round(limit / 60)) + " " + t("minutes") : "") + "</p>" +
        '<div class="sm-actions"><button type="button" class="btn btn-primary" id="smQuizStart">' +
        t("startQuiz") + "</button>" +
        '<button type="button" class="btn btn-ghost" id="smQuizPdf">' +
        t("downloadPdf") + "</button></div>" +
        '<p class="sm-pdf-hint">' + t("pdfHint") + "</p>" +
        '<div class="sm-print-only"><ol>' +
        questions.map(function (q) {
          return "<li><p><b>" + esc(q.q) + "</b></p><p>" +
            q.options.map(function (opt, i) {
              return "ABCD"[i] + ". " + esc(opt);
            }).join("<br>") + "</p></li>";
        }).join("") + "</ol></div>" +
        printFooterHtml() + relatedHtml(it) + "</div>";
      document.getElementById("smQuizPdf").addEventListener("click", function () {
        printItem(it);
      });
      document.getElementById("smQuizStart").addEventListener("click", function () {
        idx = 0; score = 0; remaining = limit;
        if (limit > 0) {
          stopTimer();
          quizTimer = setInterval(function () {
            remaining--;
            var el = document.getElementById("smTimer");
            if (el) el.textContent = mmss(Math.max(remaining, 0));
            if (remaining <= 0) { stopTimer(); result(true); }
          }, 1000);
        }
        question();
      });
    }
    function question() {
      answered = false;
      var q = questions[idx];
      var opts = q.options.map(function (opt, i) {
        return '<button type="button" class="sm-opt" data-sm-opt="' + i + '">' +
          '<span class="sm-opt-key">' + (lang() === "en" ? "ABCD"[i] : keysBn[i]) + "</span>" +
          "<span>" + esc(opt) + "</span></button>";
      }).join("");
      view.innerHTML = '<div class="sm-quiz">' +
        '<div class="sm-quiz-top"><b>' + t("question") + " " + fmt(idx + 1) + " " +
        t("of") + " " + fmt(questions.length) + "</b>" +
        (limit ? '<span class="sm-timer" id="smTimer">' + mmss(remaining) + "</span>" : "") +
        '</div><div class="sm-progress"><div style="width:' +
        Math.round((idx / questions.length) * 100) + '%"></div></div>' +
        '<div class="sm-q-card"><p class="sm-q-text">' + esc(q.q) + "</p></div>" +
        opts + '<div id="smQuizFeedback"></div></div>';
      view.querySelectorAll("[data-sm-opt]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (answered) return;
          answered = true;
          var pick = parseInt(btn.getAttribute("data-sm-opt"), 10);
          var right = pick === q.answer;
          if (right) score++;
          view.querySelectorAll("[data-sm-opt]").forEach(function (b) {
            var i = parseInt(b.getAttribute("data-sm-opt"), 10);
            b.disabled = true;
            if (i === q.answer) b.classList.add("correct");
            else if (i === pick) b.classList.add("wrong");
          });
          var fb = document.getElementById("smQuizFeedback");
          fb.innerHTML = '<p class="sm-explain"><b>' +
            (right ? t("correct")
                   : t("wrong") + " " + esc(q.options[q.answer])) + "</b>" +
            (q.explain ? "<br>" + esc(q.explain) : "") + "</p>" +
            '<div class="sm-actions"><button type="button" class="btn btn-primary" id="smQuizNext">' +
            (idx + 1 < questions.length ? t("next") : t("seeResult")) + "</button></div>";
          document.getElementById("smQuizNext").addEventListener("click", function () {
            idx++;
            if (idx < questions.length) question(); else result(false);
          });
        });
      });
      window.scrollTo(0, 0);
    }
    function result(timeUp) {
      stopTimer();
      var pct = questions.length ? Math.round((score / questions.length) * 100) : 0;
      view.innerHTML = '<div class="sm-quiz"><div class="sm-q-card sm-score">' +
        (timeUp ? "<p><b>" + t("timeUp") + "</b></p>" : "") +
        "<p>" + t("yourScore") + '</p><div class="sm-score-big">' + fmt(score) +
        " / " + fmt(questions.length) + "</div><p class=\"muted\">" + fmt(pct) + "%</p>" +
        '<div class="sm-actions" style="justify-content:center">' +
        '<button type="button" class="btn btn-primary" id="smQuizAgain">' + t("tryAgain") + "</button>" +
        '<a class="btn btn-ghost" href="#/study">' + t("back") + "</a></div></div>" +
        relatedHtml(it) + "</div>";
      document.getElementById("smQuizAgain").addEventListener("click", startScreen);
      window.scrollTo(0, 0);
    }
    startScreen();
  }

  /* ---------------- visitor submission ---------------- */
  function renderSubmit() {
    var catOpts = (seed.categories || []).filter(function (c) { return c.slug !== "all"; })
      .map(function (c) {
        return '<option value="' + c.slug + '">' + esc(lang() === "en" ? c.en : c.bn) + "</option>";
      }).join("");
    var bn = lang() !== "en";
    view.innerHTML = '<div class="sm-form">' +
      '<p class="sm-crumb"><a href="#/study">' + t("back") + "</a></p>" +
      '<h1 class="sm-page-title">' + t("submit") + "</h1>" +
      '<p class="muted">' + (bn
        ? "আপনার তৈরি পড়াশোনার উপকরণ জমা দিন। অ্যাডমিন যাচাই করে অনুমোদন দিলে তা Study Materials-এ প্রকাশিত হবে। অন্যের কপি করা বই/গাইড জমা দেবেন না।"
        : "Submit study material you created. It will be published in Study Materials after admin review and approval. Do not submit copied books or guidebooks.") + "</p>" +
      '<form id="smSubmitForm">' +
      '<div class="sm-field"><label for="smSubTitle">' + (bn ? "শিরোনাম" : "Title") + ' *</label>' +
      '<input type="text" id="smSubTitle" maxlength="160" required></div>' +
      '<div class="sm-field"><label for="smSubCat">' + t("categories") + '</label>' +
      '<select id="smSubCat">' + catOpts + "</select></div>" +
      '<div class="sm-field"><label for="smSubType">' + (bn ? "ধরন" : "Type") + '</label>' +
      '<select id="smSubType"><option value="article">' + t("typeArticle") + "</option>" +
      '<option value="notes">' + t("typeNotes") + "</option>" +
      '<option value="pdf">' + t("typePdf") + "</option>" +
      '<option value="mcq">' + t("typeMcq") + "</option></select></div>" +
      '<div class="sm-field"><label for="smSubWtype">' +
      (bn ? "''' + esc(LEKHAR_DHORON) + '''" : "Writing Type") + '</label>' +
      '<select id="smSubWtype"><option value="">\u2014</option>' +
      WTYPES.map(function (x) {
        return '<option value="' + x[0] + '">' + esc(bn ? x[1] : x[2]) + "</option>";
      }).join("") + "</select></div>" +
      '<div class="sm-field"><label for="smSubLevel">' + (bn ? "শ্রেণি / স্তর" : "Class / Level") + '</label>' +
      '<input type="text" id="smSubLevel" maxlength="40" placeholder="Class 7 / SSC / HSC"></div>' +
      '<div class="sm-field"><label for="smSubBody">' + (bn ? "লেখা" : "Content") + '</label>' +
      '<textarea id="smSubBody" maxlength="20000"></textarea></div>' +
      '<div class="sm-field"><label for="smSubPdf">PDF ' + (bn ? "লিংক (যদি থাকে)" : "link (if any)") + '</label>' +
      '<input type="url" id="smSubPdf" placeholder="https://"></div>' +
      '<div class="sm-field"><label for="smSubName">' + (bn ? "আপনার নাম" : "Your name") + ' *</label>' +
      '<input type="text" id="smSubName" maxlength="60" required></div>' +
      '<button type="submit" class="btn btn-primary">' + t("submit") + "</button>" +
      '<p class="sm-msg" id="smSubMsg" role="status"></p></form></div>';
    document.getElementById("smSubmitForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var msg = document.getElementById("smSubMsg");
      var db = fsdb();
      if (!db) {
        msg.className = "sm-msg err";
        msg.textContent = bn ? "জমা দেওয়ার ব্যবস্থা এখনো চালু হয়নি। পরে আবার চেষ্টা করুন।"
                             : "Submissions are not enabled yet. Please try again later.";
        return;
      }
      var data = {
        title: document.getElementById("smSubTitle").value.trim(),
        category: document.getElementById("smSubCat").value,
        wtype: document.getElementById("smSubWtype").value,
        type: document.getElementById("smSubType").value,
        level: document.getElementById("smSubLevel").value.trim(),
        body: document.getElementById("smSubBody").value.trim(),
        pdfUrl: document.getElementById("smSubPdf").value.trim(),
        submitterName: document.getElementById("smSubName").value.trim(),
        status: "pending",
        createdAt: new Date().toISOString()
      };
      msg.className = "sm-msg";
      msg.textContent = t("loading");
      db.collection("study_submissions").add(data).then(function () {
        msg.className = "sm-msg ok";
        msg.textContent = bn ? "ধন্যবাদ! আপনার উপকরণ জমা হয়েছে। অনুমোদনের পর প্রকাশিত হবে।"
                             : "Thank you! Your material has been submitted and will be published after approval.";
        document.getElementById("smSubmitForm").reset();
      }).catch(function () {
        msg.className = "sm-msg err";
        msg.textContent = bn ? "জমা দেওয়া যায়নি। পরে আবার চেষ্টা করুন।"
                             : "Submission failed. Please try again later.";
      });
    });
  }

  /* ---------------- admin ---------------- */
  function slugify(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "").slice(0, 60) || ("item-" + Date.now());
  }
  var adminLoaded = false;
  function ensureAdminData() {
    var db = fsdb();
    if (adminLoaded || !db) return Promise.resolve();
    return db.collection("study_materials").get().then(function (snap) {
      var map = {};
      (remoteItems || []).forEach(function (it) { map[it.id] = it; });
      snap.forEach(function (d) { var v = d.data(); v.id = d.id; map[d.id] = v; });
      remoteItems = Object.keys(map).map(function (k) { return map[k]; });
      adminLoaded = true;
    }).catch(function () {});
  }
  function adminGate(cb) {
    var auth = fsa();
    var bn = lang() !== "en";
    if (!auth) {
      view.innerHTML = '<div class="sm-wrap"><p class="sm-empty">' +
        (bn ? "লগইন ব্যবস্থা পাওয়া যাচ্ছে না।" : "Sign-in is unavailable.") + "</p></div>";
      return;
    }
    view.innerHTML = '<div class="sm-wrap"><p class="sm-empty">' + t("loading") + "</p></div>";
    var unsub = auth.onAuthStateChanged(function (user) {
      unsub();
      if (!user) {
        view.innerHTML = '<div class="sm-form"><p class="sm-crumb"><a href="#/study">' +
          t("back") + '</a></p><h1 class="sm-page-title">' + t("admin") + "</h1>" +
          '<p class="muted">' + (bn ? "অ্যাডমিন প্যানেলের জন্য Google দিয়ে লগইন করুন।"
                                    : "Sign in with Google to open the admin panel.") + "</p>" +
          '<button type="button" class="btn btn-primary" id="smAdminLogin">' +
          (bn ? "Google দিয়ে লগইন" : "Sign in with Google") + "</button>" +
          '<p class="sm-msg err" id="smAdminMsg"></p></div>';
        document.getElementById("smAdminLogin").addEventListener("click", function () {
          var provider = new firebase.auth.GoogleAuthProvider();
          auth.signInWithPopup(provider).then(function () { adminGate(cb); })
            .catch(function () {
              document.getElementById("smAdminMsg").textContent =
                bn ? "লগইন করা যায়নি। আবার চেষ্টা করুন।" : "Sign-in failed. Please try again.";
            });
        });
        return;
      }
      if ((user.email || "").toLowerCase() !== ADMIN_EMAIL) {
        view.innerHTML = '<div class="sm-form"><p class="sm-crumb"><a href="#/study">' +
          t("back") + '</a></p><h1 class="sm-page-title">' + t("admin") + "</h1>" +
          '<p class="sm-notice">' + (bn
            ? "এই অ্যাকাউন্টের অ্যাডমিন অনুমতি নেই। শুধু সাইটের মালিক অ্যাডমিন প্যানেল ব্যবহার করতে পারবেন।"
            : "This account does not have admin access. Only the site owner can use the admin panel.") +
          "</p></div>";
        return;
      }
      ensureAdminData().then(function () { cb(user); });
    });
  }
  function rulesHint() {
    return lang() !== "en"
      ? "Firestore-এ লেখা যায়নি — সম্ভবত study_materials / study_submissions / study_counters collection-এর rules এখনো সেট করা হয়নি। Firebase Console থেকে rules সেট করে আবার চেষ্টা করুন।"
      : "Could not write to Firestore — the rules for study_materials / study_submissions / study_counters are probably not configured yet. Set them in the Firebase Console and try again.";
  }
  function renderAdmin() {
    adminGate(function () {
      var bn = lang() !== "en";
      var db = fsdb();
      var items = allItems().filter(function (it) { return !it.deleted; });
      var totalViews = 0, totalDl = 0;
      Object.keys(counters).forEach(function (id) {
        totalViews += counters[id].views || 0;
        totalDl += counters[id].downloads || 0;
      });
      function draw(pending) {
        var rows = items.slice().sort(byLatest).map(function (it) {
          var status = it.status || "published";
          var sched = it.publishAt && it.publishAt > todayStr();
          return "<tr><td><b>" + esc(it.title) + "</b><br><span class=\"muted\">" +
            esc(it.level || "") + " • " + esc(typeLabel(it.type)) +
            (it.source === "seed" && !(remoteItems || []).some(function (r) { return r.id === it.id; })
              ? " • seed" : "") + "</span></td>" +
            '<td><span class="sm-status ' + esc(status) + '">' + esc(status) +
            (sched ? " (" + esc(it.publishAt) + ")" : "") + "</span><br>" +
            '<span class="muted">👁 ' + fmt(viewsOf(it)) + " ⬇ " + fmt(downloadsOf(it)) +
            "</span></td>" +
            '<td class="sm-row-actions"><a href="#/study/admin/edit/' +
            encodeURIComponent(it.id) + '">' + (bn ? "সম্পাদনা" : "Edit") + "</a>" +
            '<button type="button" data-sm-del="' + esc(it.id) + '">' +
            (bn ? "মুছুন" : "Delete") + "</button></td></tr>";
        }).join("");
        var subRows = (pending || []).map(function (s) {
          return "<tr><td><b>" + esc(s.title) + '</b><br><span class="muted">' +
            esc(s.submitterName || "") + " • " + esc(catName(s.category)) + " • " +
            esc(s.level || "") + "</span>" +
            (s.body ? '<br><span class="muted">' + esc(String(s.body).slice(0, 160)) + "…</span>" : "") +
            (s.pdfUrl ? '<br><a href="' + esc(s.pdfUrl) + '" target="_blank" rel="noopener">PDF</a>' : "") +
            '</td><td class="sm-row-actions">' +
            '<button type="button" data-sm-approve="' + esc(s.id) + '">' + (bn ? "অনুমোদন" : "Approve") + "</button>" +
            '<button type="button" data-sm-reject="' + esc(s.id) + '">' + (bn ? "বাতিল" : "Reject") +
            "</button></td></tr>";
        }).join("");
        view.innerHTML = '<div class="sm-wrap">' +
          '<p class="sm-crumb"><a href="#/study">' + t("back") + "</a></p>" +
          '<h1 class="sm-page-title">' + t("admin") + " — Study Materials</h1>" +
          '<div class="sm-stats">' +
          '<div class="sm-stat"><b>' + fmt(items.length) + "</b><span>" + t("materials") + "</span></div>" +
          '<div class="sm-stat"><b>' + fmt(totalViews) + "</b><span>" + t("views") + "</span></div>" +
          '<div class="sm-stat"><b>' + fmt(totalDl) + "</b><span>" + t("downloads") + "</span></div>" +
          '<div class="sm-stat"><b>' + fmt((pending || []).length) + "</b><span>" +
          (bn ? "অনুমোদনের অপেক্ষায়" : "Pending approval") + "</span></div></div>" +
          '<div class="sm-actions"><a class="btn btn-primary" href="#/study/admin/edit/new">＋ ' +
          (bn ? "নতুন উপকরণ" : "New Material") + "</a></div>" +
          '<p class="sm-msg" id="smAdminMsg" role="status"></p>' +
          secHead(bn ? "সব উপকরণ" : "All Materials", "") +
          '<table class="sm-table"><thead><tr><th>' + (bn ? "শিরোনাম" : "Title") +
          "</th><th>" + (bn ? "অবস্থা" : "Status") + "</th><th></th></tr></thead><tbody>" +
          rows + "</tbody></table>" +
          secHead(bn ? "জমা দেওয়া উপকরণ" : "Visitor Submissions", "") +
          (pending && pending.length
            ? '<table class="sm-table"><tbody>' + subRows + "</tbody></table>"
            : '<p class="sm-empty">' + (bn ? "অনুমোদনের অপেক্ষায় কিছু নেই।" : "Nothing waiting for approval.") + "</p>") +
          "</div>";
        wireAdminActions(pending);
      }
      function wireAdminActions(pending) {
        var msg = document.getElementById("smAdminMsg");
        view.querySelectorAll("[data-sm-del]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var id = btn.getAttribute("data-sm-del");
            if (!confirm(bn ? "এই উপকরণটি মুছে ফেলবেন?" : "Delete this material?")) return;
            if (!db) { msg.className = "sm-msg err"; msg.textContent = rulesHint(); return; }
            db.collection("study_materials").doc(id)
              /* Tombstone stays status=published so the public query
                 returns it and isPublic() hides the seed original. */
              .set({ id: id, deleted: true, status: "published" }, { merge: true })
              .then(function () { loadPromise = null; remoteItems = null; adminLoaded = false; return load(); })
              .then(function () { renderAdmin(); })
              .catch(function () { msg.className = "sm-msg err"; msg.textContent = rulesHint(); });
          });
        });
        view.querySelectorAll("[data-sm-approve]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var sid = btn.getAttribute("data-sm-approve");
            var sub = (pending || []).filter(function (s) { return s.id === sid; })[0];
            if (!sub || !db) return;
            var bodyHtml = String(sub.body || "").split(/\n{2,}/).map(function (p) {
              return "<p>" + esc(p.trim()).replace(/\n/g, "<br>") + "</p>";
            }).join("");
            var doc = {
              title: sub.title, type: sub.type || "article",
              categories: [LEGACY_CAT[sub.category] && LEGACY_CAT[sub.category] !== "all"
                ? LEGACY_CAT[sub.category]
                : (sub.category && sub.category !== "all" && !LEGACY_CAT[sub.category]
                    ? sub.category
                    : (classSlugOf(sub) || "class-6"))],
              wtype: sub.wtype || "", level: sub.level || "",
              subject: "", tags: [], excerpt: String(sub.body || "").slice(0, 140),
              bodyHtml: sanitize(bodyHtml), pdfUrl: sub.pdfUrl || null, quiz: null,
              featured: false, author: sub.submitterName || "Robiul Hosen",
              status: "published", publishAt: null,
              createdAt: todayStr(), source: "submission", revisions: []
            };
            var newId = slugify(sub.title) + "-" + sid.slice(0, 6);
            db.collection("study_materials").doc(newId).set(doc)
              .then(function () {
                return db.collection("study_submissions").doc(sid)
                  .update({ status: "approved" });
              })
              .then(function () { loadPromise = null; remoteItems = null; adminLoaded = false; return load(); })
              .then(function () { renderAdmin(); })
              .catch(function () { msg.className = "sm-msg err"; msg.textContent = rulesHint(); });
          });
        });
        view.querySelectorAll("[data-sm-reject]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var sid = btn.getAttribute("data-sm-reject");
            if (!db) return;
            db.collection("study_submissions").doc(sid).update({ status: "rejected" })
              .then(function () { renderAdmin(); })
              .catch(function () { msg.className = "sm-msg err"; msg.textContent = rulesHint(); });
          });
        });
      }
      if (db) {
        db.collection("study_submissions").where("status", "==", "pending").get()
          .then(function (snap) {
            var pending = [];
            snap.forEach(function (d) { var v = d.data(); v.id = d.id; pending.push(v); });
            draw(pending);
          })
          .catch(function () { draw([]); });
      } else draw([]);
    });
  }

  function renderAdminEdit(id) {
    adminGate(function () {
      var bn = lang() !== "en";
      var isNew = id === "new";
      var it = isNew ? { id: "", title: "", type: "article", categories: ["class-6"],
                         level: "", subject: "", tags: [], excerpt: "", bodyHtml: "",
                         pdfUrl: "", quiz: null, featured: false, status: "draft",
                         publishAt: "", revisions: [] }
                     : byId(id);
      if (!it) {
        view.innerHTML = '<div class="sm-wrap"><p class="sm-empty">' + t("notFound") + "</p></div>";
        return;
      }
      var catChecks = (seed.categories || []).filter(function (c) { return c.slug !== "all"; })
        .map(function (c) {
          var on = (it.categories || []).indexOf(c.slug) !== -1;
          return '<label><input type="checkbox" data-sm-cat="' + c.slug + '"' +
            (on ? " checked" : "") + "> " + esc(bn ? c.bn : c.en) + "</label>";
        }).join("");
      var revs = (it.revisions || []).slice().reverse().map(function (r, i) {
        return '<div class="sm-field"><span class="muted">' + esc(r.ts || "") + " — " +
          esc(r.title || "") + '</span> <button type="button" class="sm-chip" data-sm-rev="' +
          i + '">' + (bn ? "এই সংস্করণ ফেরান" : "Restore this version") + "</button></div>";
      }).join("");
      view.innerHTML = '<div class="sm-form">' +
        '<p class="sm-crumb"><a href="#/study/admin">← ' + t("admin") + "</a></p>" +
        '<h1 class="sm-page-title">' + (isNew ? (bn ? "নতুন উপকরণ" : "New Material")
                                             : (bn ? "সম্পাদনা" : "Edit Material")) + "</h1>" +
        '<form id="smEditForm">' +
        '<div class="sm-field"><label for="smEdTitle">' + (bn ? "শিরোনাম" : "Title") + ' *</label>' +
        '<input type="text" id="smEdTitle" maxlength="180" required value="' + esc(it.title) + '"></div>' +
        '<div class="sm-field"><label for="smEdType">' + (bn ? "ধরন" : "Type") + '</label>' +
        '<select id="smEdType">' +
        ["article", "notes", "pdf", "mcq"].map(function (ty) {
          return '<option value="' + ty + '"' + (it.type === ty ? " selected" : "") + ">" +
            typeLabel(ty) + "</option>";
        }).join("") + "</select></div>" +
        '<div class="sm-field"><label for="smEdWtype">' +
        (bn ? "''' + esc(LEKHAR_DHORON) + '''" : "Writing Type") + '</label>' +
        '<select id="smEdWtype"><option value="">\u2014</option>' +
        WTYPES.map(function (x) {
          return '<option value="' + x[0] + '"' +
            (wtypeOf(it) === x[0] ? " selected" : "") + ">" +
            esc(bn ? x[1] : x[2]) + "</option>";
        }).join("") + "</select></div>" +
        '<div class="sm-field"><label>' + t("categories") + '</label>' +
        '<div class="sm-checks">' + catChecks + "</div></div>" +
        '<div class="sm-field"><label for="smEdLevel">' + (bn ? "শ্রেণি / স্তর" : "Class / Level") + '</label>' +
        '<input type="text" id="smEdLevel" maxlength="40" value="' + esc(it.level || "") +
        '" placeholder="Class 7 / SSC / HSC / Honours"></div>' +
        '<div class="sm-field"><label for="smEdSubject">' + (bn ? "বিষয়" : "Subject") + '</label>' +
        '<input type="text" id="smEdSubject" maxlength="40" value="' + esc(it.subject || "") + '"></div>' +
        '<div class="sm-field"><label for="smEdTags">Tags (comma)</label>' +
        '<input type="text" id="smEdTags" value="' + esc((it.tags || []).join(", ")) + '"></div>' +
        '<div class="sm-field"><label for="smEdExcerpt">' + (bn ? "সংক্ষিপ্ত বিবরণ" : "Excerpt") + '</label>' +
        '<textarea id="smEdExcerpt" maxlength="300" style="min-height:70px">' +
        esc(it.excerpt || "") + "</textarea></div>" +
        '<div class="sm-field"><label>' + (bn ? "লেখা" : "Content") + '</label>' +
        '<div class="sm-editor-tools" role="toolbar">' +
        '<button type="button" data-sm-cmd="bold"><b>B</b></button>' +
        '<button type="button" data-sm-cmd="italic"><i>I</i></button>' +
        '<button type="button" data-sm-cmd="underline"><u>U</u></button>' +
        '<button type="button" data-sm-block="h2">H2</button>' +
        '<button type="button" data-sm-block="h3">H3</button>' +
        '<button type="button" data-sm-cmd="insertUnorderedList">• List</button>' +
        '<button type="button" data-sm-cmd="insertOrderedList">1. List</button>' +
        '<button type="button" id="smEdTable">Table</button>' +
        '<button type="button" id="smEdImage">Image</button>' +
        '<button type="button" id="smEdFormula">Formula</button></div>' +
        '<div class="sm-editor" id="smEdBody" contenteditable="true" role="textbox" aria-multiline="true">' +
        sanitize(it.bodyHtml || "") + "</div></div>" +
        '<div class="sm-field"><label for="smEdPdf">PDF URL</label>' +
        '<input type="url" id="smEdPdf" value="' + esc(it.pdfUrl || "") +
        '" placeholder="study-files/... or https://"></div>' +
        '<div class="sm-field" id="smEdQuizWrap"><label for="smEdQuiz">Quiz JSON ' +
        (bn ? "(MCQ ধরনের জন্য)" : "(for MCQ type)") + '</label>' +
        '<textarea id="smEdQuiz" placeholder=\'{"timeLimitSec":900,"questions":[{"q":"...","options":["...","..."],"answer":0}]}\'>' +
        esc(it.quiz ? JSON.stringify(it.quiz, null, 1) : "") + "</textarea></div>" +
        '<div class="sm-field"><label for="smEdStatus">' + (bn ? "অবস্থা" : "Status") + '</label>' +
        '<select id="smEdStatus">' +
        '<option value="draft"' + (it.status === "draft" ? " selected" : "") + ">" +
        (bn ? "খসড়া (Draft)" : "Draft") + "</option>" +
        '<option value="published"' + (it.status !== "draft" ? " selected" : "") + ">" +
        (bn ? "প্রকাশিত (Published)" : "Published") + "</option></select></div>" +
        '<div class="sm-field"><label for="smEdPublishAt">' +
        (bn ? "প্রকাশের তারিখ (খালি রাখলে এখনই)" : "Publish date (empty = now)") + '</label>' +
        '<input type="date" id="smEdPublishAt" value="' + esc(it.publishAt || "") + '"></div>' +
        '<div class="sm-field"><label><input type="checkbox" id="smEdFeatured"' +
        (it.featured ? " checked" : "") + "> " + (bn ? "ফিচার্ড" : "Featured") + "</label></div>" +
        '<button type="submit" class="btn btn-primary">' + (bn ? "সংরক্ষণ করুন" : "Save") + "</button>" +
        '<p class="sm-msg" id="smEdMsg" role="status"></p></form>' +
        (revs ? secHead(bn ? "আগের সংস্করণ" : "Revision History", "") + revs : "") +
        "</div>";

      var editor = document.getElementById("smEdBody");
      view.querySelectorAll("[data-sm-cmd]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          editor.focus();
          document.execCommand(btn.getAttribute("data-sm-cmd"), false, null);
        });
      });
      view.querySelectorAll("[data-sm-block]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          editor.focus();
          document.execCommand("formatBlock", false, btn.getAttribute("data-sm-block"));
        });
      });
      document.getElementById("smEdTable").addEventListener("click", function () {
        editor.focus();
        document.execCommand("insertHTML", false,
          "<table><tr><th>শিরোনাম</th><th>শিরোনাম</th></tr>" +
          "<tr><td>তথ্য</td><td>তথ্য</td></tr></table><p></p>");
      });
      document.getElementById("smEdImage").addEventListener("click", function () {
        var url = prompt(bn ? "ছবির URL দিন:" : "Image URL:");
        if (url) { editor.focus(); document.execCommand("insertImage", false, url); }
      });
      document.getElementById("smEdFormula").addEventListener("click", function () {
        editor.focus();
        document.execCommand("insertText", false, "$$x^2 + y^2 = z^2$$");
      });
      view.querySelectorAll("[data-sm-rev]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var rev = (it.revisions || []).slice().reverse()[
            parseInt(btn.getAttribute("data-sm-rev"), 10)];
          if (!rev) return;
          document.getElementById("smEdTitle").value = rev.title || "";
          editor.innerHTML = sanitize(rev.bodyHtml || "");
        });
      });

      document.getElementById("smEditForm").addEventListener("submit", function (e) {
        e.preventDefault();
        var msg = document.getElementById("smEdMsg");
        var db = fsdb();
        if (!db) { msg.className = "sm-msg err"; msg.textContent = rulesHint(); return; }
        var title = document.getElementById("smEdTitle").value.trim();
        var type = document.getElementById("smEdType").value;
        var quiz = null;
        if (type === "mcq") {
          try { quiz = JSON.parse(document.getElementById("smEdQuiz").value || "null"); }
          catch (err) {
            msg.className = "sm-msg err";
            msg.textContent = bn ? "Quiz JSON ঠিক নেই।" : "Quiz JSON is invalid.";
            return;
          }
        }
        var cats = [];
        view.querySelectorAll("[data-sm-cat]").forEach(function (c) {
          if (c.checked) cats.push(c.getAttribute("data-sm-cat"));
        });
        var bodyHtml = sanitize(editor.innerHTML);
        var revisions = (it.revisions || []).slice(-9);
        if (!isNew && (it.title !== title || (it.bodyHtml || "") !== bodyHtml)) {
          revisions.push({ ts: new Date().toISOString(), title: it.title,
                           bodyHtml: it.bodyHtml || "" });
        }
        var doc = {
          title: title, type: type, categories: cats.length ? cats : ["class-6"],
          wtype: document.getElementById("smEdWtype").value,
          level: document.getElementById("smEdLevel").value.trim(),
          subject: document.getElementById("smEdSubject").value.trim(),
          tags: document.getElementById("smEdTags").value.split(",")
            .map(function (s) { return s.trim(); }).filter(Boolean),
          excerpt: document.getElementById("smEdExcerpt").value.trim(),
          bodyHtml: bodyHtml,
          pdfUrl: document.getElementById("smEdPdf").value.trim() || null,
          quiz: quiz,
          featured: document.getElementById("smEdFeatured").checked,
          author: it.author || "Robiul Hosen",
          status: document.getElementById("smEdStatus").value,
          publishAt: document.getElementById("smEdPublishAt").value || null,
          createdAt: it.createdAt || todayStr(),
          source: it.source || "admin",
          revisions: revisions, deleted: false
        };
        var docId = isNew ? slugify(title) + "-" + Date.now().toString(36) : it.id;
        msg.className = "sm-msg";
        msg.textContent = t("loading");
        db.collection("study_materials").doc(docId).set(doc).then(function () {
          loadPromise = null; remoteItems = null; adminLoaded = false;
          return load();
        }).then(function () {
          location.hash = "#/study/admin";
        }).catch(function () {
          msg.className = "sm-msg err"; msg.textContent = rulesHint();
        });
      });
    });
  }

  /* Study Assistant (study-assistant.js, lazy-loaded). Lives under
     #/study/assistant so it inherits the same admin-only gate in
     app.js until Study Materials opens publicly. */
  var assistantLoading = null;
  function renderAssistant() {
    if (window.StudyAssistant) { window.StudyAssistant.render(view); return; }
    view.innerHTML = '<div class="sm-wrap"><p class="sm-empty">' + t("loading") + "</p></div>";
    if (!assistantLoading) {
      assistantLoading = new Promise(function (resolve, reject) {
        var sc = document.createElement("script");
        sc.src = "study-assistant.js";
        sc.onload = resolve; sc.onerror = reject;
        document.head.appendChild(sc);
      });
    }
    assistantLoading.then(function () {
      if ((location.hash || "").indexOf("#/study/assistant") === 0 && window.StudyAssistant) {
        window.StudyAssistant.render(view);
      }
    }).catch(function () {
      assistantLoading = null;
      view.innerHTML = '<div class="sm-wrap"><p class="sm-empty">' + t("loadFail") + "</p></div>";
    });
  }

  /* ---------------- router ---------------- */
  function route(viewEl, parts) {
    view = viewEl;
    var hash = location.hash || "#/study";
    var key = hash + "|" + lang();
    /* loadIndex() in app.js re-routes when the book index arrives;
       do not re-render (and reset a running quiz) if nothing changed. */
    if (key === lastRenderKey && view.querySelector(".sm-wrap, .sm-article, .sm-quiz, .sm-form")) return;
    lastRenderKey = key;
    if (quizTimer) { clearInterval(quizTimer); quizTimer = null; }
    view.innerHTML = '<div class="sm-wrap"><p class="sm-empty">' + t("loading") + "</p></div>";
    load().then(function () {
      if ((location.hash || "") !== hash) return; /* user moved on */
      var sub = parts[1] || "";
      var arg = decodeURIComponent(parts[2] || "");
      var query = new URLSearchParams(hash.split("?")[1] || "");
      if (sub === "") renderHome();
      else if (sub === "cat") renderBrowse(arg || "all", query);
      else if (sub === "item" || sub === "quiz") renderItem(arg);
      else if (sub === "assistant") renderAssistant();
      else if (sub === "academic") renderAcademic();
      else if (sub === "collection") renderCollection(arg);
      else if (sub === "bookmarks") renderBookmarks();
      else if (sub === "submit") renderSubmit();
      else if (sub === "admin" && parts[2] === "edit") renderAdminEdit(decodeURIComponent(parts[3] || "new"));
      else if (sub === "admin") renderAdmin();
      else renderHome();
    }).catch(function () {
      view.innerHTML = '<div class="sm-wrap"><p class="sm-empty">' + t("loadFail") + "</p></div>";
    });
  }

  window.StudyMaterials = { route: route };
})();
