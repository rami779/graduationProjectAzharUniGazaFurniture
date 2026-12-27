/* Nestro Home — consultation-workspace.js
   Customer / Designer Consultation Workspace.

   One page for both user types: the header comes from layout.js (customer or designer).
   The consultation goes through 5 states:
     discussion → proposed → agreed → confirmed → completed

   Which state is shown:
     1. Django: window.NESTRO_CONSULTATION = { id, state, ...data }  (written before this file)
     2. The address: consultation-workspace.html?id=CONS-2026-087&state=proposed#terms
     3. Saved progress in this browser (accept terms, pay ...)
     4. "My Consultations" data of account.js (accepted → discussion, terms → proposed, completed)

   Django can also answer the actions: define window.NestroWorkspaceAPI with any of
     cancel(data), refund(data), report(data), sendMessage(data), acceptTerms(), pay(card)
   Each one returns a Promise. Without it the page works with sample data. */

(function () {
  "use strict";

  var CFG = window.NESTRO_CONFIG || {};
  var LAYOUT = window.NestroLayout || {};
  var LINKS = LAYOUT.LINKS || {};
  var STATIC = CFG.staticUrl || "../";
  var SERVER = window.NESTRO_CONSULTATION || {};
  var API = window.NestroWorkspaceAPI || {};

  var STATES = ["discussion", "proposed", "agreed", "confirmed", "completed"];
  var TABS = ["overview", "messages", "files", "terms", "payment", "history"];
  var STEPS = ["Request Accepted", "Discussion", "Terms Agreed", "Paid and confirmed", "Completed"];

  /* ---------- helpers ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function read(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function write(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* storage blocked */ } }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function call(name, data, ms) {
    if (typeof API[name] === "function") return Promise.resolve(API[name](data));
    return wait(ms || 700).then(function () { return { ok: true }; });
  }
  /* always Palestine time, like the times that come from Django, whatever the clock zone of the device is */
  function clock(d) {
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Hebron" }).replace(/\s/g, " ").toLowerCase();
  }
  function dayLabel(d) {
    var part = function (o) { o.timeZone = "Asia/Hebron"; return d.toLocaleDateString("en-US", o); };
    return part({ weekday: "long" }) + ", " + part({ day: "numeric" }) + " " + part({ month: "short" });
  }
  function fileSize(bytes) {
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1).replace(/\.0$/, "") + " MB";
    return Math.max(1, Math.round(bytes / 1024)) + " KB";
  }
  function uid() { return "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ---------- icons ---------- */
  var ICON = {
    check: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    alert: '<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><circle cx="9" cy="9" r="9" fill="currentColor"/><rect x="8" y="4" width="2" height="6.4" rx="1" fill="#fff"/><circle cx="9" cy="13.2" r="1.2" fill="#fff"/></svg>',
    arrow: '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" aria-hidden="true"><path d="M3 10h14M11 4l6 6-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    back: '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" aria-hidden="true"><path d="M17 10H3M9 4l-6 6 6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    clip: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" aria-hidden="true"><path d="M20.5 11.3l-8.2 8.2a5.3 5.3 0 0 1-7.5-7.5l8.6-8.6a3.5 3.5 0 0 1 5 5l-8.6 8.6a1.8 1.8 0 0 1-2.5-2.5l7.9-7.9" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    shield: '<svg viewBox="0 0 22 26" width="22" height="26" aria-hidden="true"><path d="M11 1.5L2 5v7c0 6 3.9 10.6 9 12.4 5.1-1.8 9-6.4 9-12.4V5z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M11 1.5V24.4c-5.1-1.8-9-6.4-9-12.4V5z" fill="currentColor"/></svg>',
    send: '<svg viewBox="0 0 22 22" width="20" height="20" fill="none" aria-hidden="true"><path d="M20.5 1.5L1.5 9l7.6 3.4M20.5 1.5L13 20.5l-3.9-8.1M20.5 1.5L9.1 12.4" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
    dots: '<svg viewBox="0 0 6 22" width="6" height="22" fill="currentColor" aria-hidden="true"><circle cx="3" cy="3" r="2.6"/><circle cx="3" cy="11" r="2.6"/><circle cx="3" cy="19" r="2.6"/></svg>',
    trash: '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4 4l12 12M16 4L4 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    pen: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true"><path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 3L8 18.5z M14 6.5l3 3" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
    doc: '<svg viewBox="0 0 54 58" width="54" height="58" fill="none" aria-hidden="true"><path d="M8 6a4 4 0 0 1 4-4h17l13 13v34a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round"/><path d="M29 2v13h13" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round"/><path d="M15 28h2.5M15 35h2.5M15 42h2.5M22 28h12M22 35h12M22 42h12" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/><path d="M46 4l6 6M52 4l-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    cardX: '<svg viewBox="0 0 56 40" width="56" height="40" fill="none" aria-hidden="true"><rect x="2" y="7" width="40" height="30" rx="4" stroke="currentColor" stroke-width="3"/><path d="M2 16h40M28 28h6" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M47 2l7 7M54 2l-7 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    card: '<svg viewBox="0 0 30 22" width="30" height="22" fill="none" aria-hidden="true"><rect x="1.5" y="1.5" width="27" height="19" rx="3.5" stroke="currentColor" stroke-width="2"/><path d="M1.5 7.5h27M19 15h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    cardFill: '<svg viewBox="0 0 42 32" width="42" height="32" aria-hidden="true"><rect width="42" height="32" rx="6" fill="currentColor"/><rect y="7" width="42" height="4" fill="#fff"/><rect x="28" y="22" width="8" height="3" rx="1.5" fill="#fff"/></svg>',
    info: '<svg viewBox="0 0 18 18" width="18" height="18" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="7.6" stroke="#6b6b6b" stroke-width="1.4"/><path d="M9 8v4.6" stroke="#6b6b6b" stroke-width="1.6" stroke-linecap="round"/><circle cx="9" cy="5.6" r="1" fill="#6b6b6b"/></svg>',
    lock: '<svg viewBox="0 0 22 26" width="22" height="26" fill="currentColor" aria-hidden="true"><path d="M5 10V7a6 6 0 0 1 12 0v3h1.5A2.5 2.5 0 0 1 21 12.5v11a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 1 23.5v-11A2.5 2.5 0 0 1 3.5 10zm3 0h6V7a3 3 0 0 0-6 0z"/></svg>',
    secure: '<svg viewBox="0 0 26 30" width="26" height="30" aria-hidden="true"><path d="M13 1L2 5.5v8c0 7.3 4.7 13.2 11 15.5 6.3-2.3 11-8.2 11-15.5v-8z" fill="#8c8c8c"/><path d="M8 15l3.6 3.6L18.5 11" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    bigCheck: '<svg viewBox="0 0 48 48" width="48" height="48" fill="none" aria-hidden="true"><path d="M8 25l11 11L40 13" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    bigX: '<svg viewBox="0 0 44 44" width="44" height="44" fill="none" aria-hidden="true"><path d="M4 4l36 36M40 4L4 40" stroke="currentColor" stroke-width="4"/></svg>',
    errDot: '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="6" fill="currentColor"/><rect x="5.2" y="2.6" width="1.6" height="4.4" rx=".8" fill="#fff"/><circle cx="6" cy="8.9" r=".9" fill="#fff"/></svg>'
  };

  /* ---------- sample data. Django replaces it with NESTRO_CONSULTATION ---------- */
  var DATA = {
    id: "CONS-2026-087382",
    me: { name: "Sara", fullName: "Sara Jaber" },
    designer: {
      name: "Omar Ahmed",
      first: "Omar",
      role: "Furniture Selection Specialist",
      photo: STATIC + "assets/images/designers/omar.png"
    },
    project: [
      ["Project type", "Interior redesign"],
      ["Space type", "Bedroom"],
      ["Design preferences", "Classic, Minimalist"],
      ["Budget", "$200 - $500"],
      ["Project details", "I want to redesign my 30 m² bedroom with a classic and minimalist feel. I need help with the layout and lighting.", "long"],
      ["Preferred timing", "Within the next 3 weeks"]
    ],
    terms: {
      version: 1,
      proposedOn: "Thursday, 13 Nov • 11:02 am",
      fee: 320,
      currency: "USD",
      delivery: "2 Weeks",
      scope: "Complete 30 m² Classic & Minimalist Bedroom Layout incorporating your existing wardrobe and bed frame, a dedicated reading & small desk corner, warm ambient lighting plan, and bedside reading lighting recommendations.",
      deliverables: [
        "2D Space & Furniture Layout (with Desk & Reading Corner)",
        "Warm Ambient & Bedside Task Lighting Plan",
        "3D Visual Concept Renders & Furniture Shopping List"
      ]
    },
    /* stage = first state (index) in which the item is shown */
    messages: [
      { stage: 0, type: "day", text: "Thursday, 13 Nov" },
      { stage: 0, type: "event", tone: "green", text: "Omar accepted your request" },
      { stage: 0, id: "a1", from: "them", time: "10:24 am", text: "Hi Sara! Thanks for your request. A classic and minimalist bedroom sounds like a lovely mix. Could you tell me a bit about how you use the room?" },
      { stage: 0, id: "a2", from: "me", time: "10:26 am", text: "Hi Omar! Mostly for sleeping and reading. I'd also like a small corner for a desk, if there's space." },
      { stage: 0, id: "a3", from: "them", time: "10:28 am", text: "Good to know. Could you share a few photos of the room and the main measurements? A quick sketch with the door and window positions is fine too." },
      { stage: 0, id: "a4", from: "me", time: "10:35 am", text: "Sure! Here are the photos and a rough sketch. The room is about 30 m².",
        files: [{ name: "Bedroom-photos.jpg", size: "2.4 MB" }, { name: "Room-sketch.pdf", size: "380 KB" }] },
      { stage: 0, type: "event", text: "You uploaded 2 files" },
      { stage: 0, id: "a5", from: "them", time: "10:40 am", text: "Thanks, this helps a lot. The window on the long wall gives us nice natural light. Do you plan to keep any of your current furniture?" },
      { stage: 1, id: "b1", from: "me", time: "10:41 am", text: "Yes, I'd like to keep my wardrobe and the bed frame." },
      { stage: 1, id: "b2", from: "them", time: "10:42 am", text: "Perfect. For lighting, do you prefer warm soft light, or brighter light for reading?" },
      { stage: 1, id: "b3", from: "me", time: "10:43 am", text: "Warm and soft in general, but with a good reading light by the bed." },
      { stage: 1, id: "b4", from: "them", time: "10:43 am", text: "Great. One last question: you mentioned within 3 weeks. Is there a date you need the layout and recommendations by?" },
      { stage: 1, id: "b5", from: "me", time: "10:44 am", text: "Ideally by the end of the second week, so I can order the furniture before the third." },
      { stage: 1, id: "b6", from: "them", time: "10:45 am", text: "That works. I have everything I need to prepare the terms. I'll send them to you shortly so you can review them." },
      { stage: 1, id: "b7", from: "them", time: "10:50 am", text: "I have just sent the formal consultation terms ($320.00 USD, delivery by the end of Week 2). Please review them in the Terms tab whenever you are ready." },
      { stage: 1, type: "event", tone: "yellow", text: "Terms proposed by Omar" },
      { stage: 2, id: "c1", from: "me", time: "11:10 am", text: "Everything in the terms looks great! I am proceeding to payment now so we can get started." },
      { stage: 3, id: "d1", from: "them", time: "12:04 pm", text: "Hi Sara! Thank you for the payment. I'll start working on your bedroom design. I'll prepare the 2D layout, lighting plan, 3D renders, and furniture shopping list." },
      { stage: 3, id: "d2", from: "me", time: "12:13 pm", text: "Oh, you're welcome, Omar!" },
      { stage: 3, type: "day", text: "Monday, 17 Nov" },
      { stage: 3, id: "d3", from: "them", time: "2:16 pm", files: [
        { name: "2D-layout.pdf", size: "470 KB" }, { name: "lighting-plan.pdf", size: "240 KB" },
        { name: "3D-renders.zip", size: "11.6 MB" }, { name: "furniture-shopping-list.pdf", size: "210 KB" }] },
      { stage: 3, type: "event", text: "Omar uploaded 4 files" },
      { stage: 3, id: "d4", from: "them", time: "2:20 pm", text: "Hi Sara! Your complete bedroom design is ready. I've uploaded all the agreed deliverables to Files. The layout, lighting plan, 3D renders, and furniture shopping list are all included." },
      { stage: 3, id: "d5", from: "me", time: "4:44 pm", text: "Everything looks wonderful! The design matches exactly what I had in mind. Thank you, Omar!" }
    ],
    history: [
      { stage: 0, when: "Thursday, 13 Nov • 8:15 am", who: "Customer (Sara)", what: "Request sent" },
      { stage: 0, when: "Thursday, 13 Nov • 10:05 am", who: "Designer (Omar)", what: "Accepted - In discussion" },
      { stage: 0, when: "Thursday, 13 Nov • 10:35 am", who: "Customer (Sara)", what: "Files shared in discussion" },
      { stage: 1, when: "Thursday, 13 Nov • 11:02 am", who: "Designer (Omar)", what: "Terms proposed" },
      { stage: 2, when: "Thursday, 13 Nov • 11:10 am", who: "Customer (Sara)", what: "Terms agreed (awaiting payment)" },
      { stage: 3, when: "Thursday, 13 Nov • 11:40 am", who: "Customer (Sara)", what: "Paid & Confirmed" },
      { stage: 3, when: "Monday, 17 Nov • 2:16 pm", who: "Designer (Omar)", what: "Final deliverables uploaded" },
      { stage: 4, when: "Thursday, 20 Nov • 3:08 pm", who: "Designer (Omar)", what: "Consultation completed" }
    ]
  };

  Object.keys(SERVER).forEach(function (k) { if (k !== "state" && SERVER[k] !== undefined) DATA[k] = SERVER[k]; });

  if (!DATA.other) DATA.other = DATA.designer;
  var params = new URLSearchParams(location.search);
  var CONS_ID = SERVER.id || params.get("id") || DATA.id;
  var CONS_REF = DATA.ref || CONS_ID;
  var EMPTY_DEMO = params.get("empty") === "1";
  if (EMPTY_DEMO) {
    DATA.messages = DATA.messages.filter(function (m) { return m.type === "day" && m.stage === 0 || m.type === "event" && m.tone === "green"; });
  }

  /* ---------- saved progress (this browser) ---------- */
  var SAVE_KEY = "nestro.workspace." + CONS_ID;
  var saved = read(SAVE_KEY) || {};
  var S = {
    state: saved.state,
    sent: Object.assign({}, DATA.sent || {}, saved.sent || {}),   /* cancel / refund requests already sent */
    extra: saved.extra || [],        /* messages written on this page */
    edits: saved.edits || {},        /* edited sample messages: id → text */
    deleted: saved.deleted || {},    /* deleted messages: id → true */
    seen: saved.seen || {},          /* messages read in a state */
    log: saved.log || []             /* extra history lines */
  };

  function accountStatus() {
    try {
      var acc = read(LAYOUT.accountKey);
      var list = acc && acc.consultations || [];
      var short = String(CONS_ID).replace(/^#/, "");
      var c = list.filter(function (x) { return x.id === short || short.indexOf(x.id) === 0; })[0];
      if (!c) return "";
      return { accepted: "discussion", terms: "proposed", completed: "completed" }[c.status] || "";
    } catch (e) { return ""; }
  }

  function pickState() {
    var s = SERVER.state || params.get("state") || S.state || accountStatus() || "discussion";
    return STATES.indexOf(s) > -1 || s === "cancelled" ? s : "discussion";
  }
  S.state = pickState();

  function save() {
    write(SAVE_KEY, { state: S.state, sent: S.sent, extra: S.extra, edits: S.edits, deleted: S.deleted, seen: S.seen, log: S.log });
  }

  /* a cancelled consultation keeps what it reached: terms (1) or nothing (0) */
  function idx() { return S.state === "cancelled" ? (DATA.terms ? 1 : 0) : STATES.indexOf(S.state); }
  function isClosed() { return S.state === "completed" || S.state === "cancelled"; }

  function setState(next) {
    S.state = next;
    save();
    if (params.get("state")) {
      params.set("state", next);
      history.replaceState(null, "", location.pathname + "?" + params.toString() + location.hash);
    }
    renderAll();
  }

  /* "My Consultations": opening the workspace clears the red dot of this consultation */
  function clearAccountDot() {
    var key = LAYOUT.accountKey;
    if (!key || SERVER.state) return;
    var acc = read(key);
    if (!acc || !Array.isArray(acc.consultations)) return;
    var changed = false;
    acc.consultations.forEach(function (c) {
      if (c.unread && String(CONS_ID).indexOf(c.id) === 0) { c.unread = false; changed = true; }
    });
    if (!changed) return;
    write(key, acc);
    var n = acc.consultations.filter(function (c) { return c.unread; }).length;
    try { localStorage.setItem("nestroConsultationAlerts", String(n)); } catch (e) { /* ignore */ }
    document.dispatchEvent(new CustomEvent("nestro:alerts-updated", { detail: { consultations: n } }));
  }

  /* ---------- top: steps, banner, pills, tab badges ---------- */
  function renderSteps() {
    var i = idx();
    var done = S.state === "cancelled" ? 1 : [1, 1, 2, 4, 4][i];         /* how many steps are finished */
    var current = S.state === "cancelled" ? -1 : [1, 1, 2, -1, 4][i];
    $("#cwSteps").innerHTML = STEPS.map(function (label, n) {
      var cls = n < done ? "is-done" : n === current ? "is-current" + (n === 4 ? " is-final" : "") : "";
      var mark = n < done ? ICON.check : String(n + 1);
      var aria = n < done ? " (done)" : n === current ? " (current step)" : "";
      return '<li class="cw-step ' + cls + '"' + (n === current ? ' aria-current="step"' : "") + '>' +
        '<span class="cw-step__mark" aria-hidden="true">' + mark + "</span>" +
        "<span>" + label + '<span class="visually-hidden">' + aria + "</span></span></li>";
    }).join("");
  }

  function renderBanner() {
    var el = $("#cwAlert");
    var s = S.state;
    el.className = "cw-alert";
    if (s === "completed") { el.hidden = true; return; }
    el.hidden = false;
    if (s === "cancelled") {
      el.innerHTML = ICON.alert + "<span><strong>Cancelled ,</strong> This consultation was cancelled. The workspace is now read-only.</span>";
      return;
    }
    if (s === "confirmed") {
      el.classList.add("cw-alert--paid");
      el.innerHTML = ICON.alert + "<span>Confirmed &amp; Paid:&nbsp; Track deliverables in Files and collaborate in Messages.</span>";
    } else {
      el.innerHTML = ICON.alert + "<span><strong>Not confirmed yet ,</strong> Your consultation is not confirmed until both parties agree on terms and payment succeeds.</span>";
    }
  }

  var PILLS = {
    discussion: [["In discussion", "sand"], ["Payment not started", "grey"]],
    proposed: [["Terms Proposed", "yellow"], ["Payment not started", "grey"]],
    agreed: [["Terms Agreed", "green"], ["Payment not started", "grey"]],
    confirmed: [["Track deliverables", "green"], ["Paid & confirmed", "green"]],
    completed: [["Completed", "green"], ["Paid & confirmed", "green"]],
    cancelled: [["Cancelled", "grey"]]
  };
  function renderPills() {
    $("#cwPills").innerHTML = PILLS[S.state].map(function (p) {
      return '<span class="cw-pill cw-pill--' + p[1] + '">' + esc(p[0]) + "</span>";
    }).join("");
  }

  function unreadCount() {
    if (S.seen[S.state] || S.state === "agreed" || isClosed()) return 0;
    return visibleMessages().some(function (m) { return m.from === "them"; }) ? 1 : 0;
  }
  function renderBadges() {
    var n = unreadCount();
    var badge = $("[data-unread]");
    badge.textContent = n;
    badge.hidden = n === 0;
    $("[data-terms-dot]").hidden = S.state !== "proposed";
  }

  /* ---------- menu (3 dots): which actions are open ---------- */
  function menuRules() {
    var i = idx();
    return {
      cancel: S.sent.cancel ? "Cancellation requested" : S.state === "completed" ? "Not available for completed consultations" :
        S.state === "cancelled" ? "Already cancelled" : "",
      refund: S.sent.refund ? "Refund requested" : i < 3 ? "Available after payment" : "",
      report: ""
    };
  }
  function renderMenu() {
    var rules = menuRules();
    $$(".cw-menu__item").forEach(function (b) {
      var why = rules[b.dataset.action];
      if (why) b.setAttribute("aria-disabled", "true"); else b.removeAttribute("aria-disabled");
      var hint = b.querySelector("[data-hint]");
      if (hint) { hint.textContent = why; hint.hidden = !why; }
    });
  }

  /* ---------- Overview ---------- */
  var NEXT = {
    discussion: { title: "Discuss your project scope", text: "The designer accepted your request and opened the consultation thread. Clarify any details before terms are proposed.", btn: "Open messages", to: "messages" },
    proposed: { title: "Review the proposed terms", text: "The designer proposed terms for your consultation. Review them before you accept.", btn: "Review terms", to: "terms" },
    agreed: { title: "Pay to confirm your consultation", text: "Both parties agreed on the terms. Complete payment to confirm your consultation.", btn: "Pay to Confirm ( $" + (DATA.terms ? DATA.terms.fee : "") + " )", to: "payment" },
    confirmed: { title: "Your consultation is confirmed", text: "Track deliverables in Files and collaborate in Messages. Once your designer marks the work as delivered, you'll have 7 days to confirm or report a problem.", btn: "Track deliverables", to: "files" },
    completed: { title: "Consultation Completed", text: "This workspace is now read-only. Download your final deliverables anytime from the Files tab.", btn: "Open files", to: "files" },
    cancelled: { title: "Consultation cancelled", text: "This consultation was cancelled. You can still read the messages, files and history.", btn: "Open history", to: "history" }
  };

  function money(n) { return "$" + Number(n).toFixed(2) + " " + ((DATA.terms && DATA.terms.currency) || "USD"); }

  function termsMini() {
    var t = DATA.terms;
    return '<div class="cw-terms-mini">' +
      '<div class="cw-terms-mini__head"><h3 class="cw-terms-mini__title">Consultation terms</h3>' +
        '<span class="cw-terms-mini__date">Proposed on ' + esc(t.proposedOn) + "</span></div>" +
      '<p><b>Consultation fees :</b> <span class="cw-fee">' + money(t.fee) + "</span></p>" +
      "<p><b>Scope :</b> " + esc(t.scope) + "</p>" +
      "<p><b>Deliverables :</b> " + t.deliverables.map(esc).join(" · ") + "</p>" +
    "</div>";
  }

  function emptyTerms(extraCls) {
    return '<div class="cw-empty ' + (extraCls || "") + '">' + ICON.doc +
      '<p class="cw-empty__title">No terms proposed yet</p>' +
      '<p class="cw-empty__text">The designer will propose the consultation terms once you both agree on the project scope and details.</p></div>';
  }

  function renderOverview() {
    var d = DATA.other;
    var next = NEXT[S.state];
    var hasTerms = !!DATA.terms && idx() >= 1;
    $("#panel-overview").innerHTML =
      '<div class="cw-ov">' +
        '<div class="cw-ov__left">' +
          '<article class="cw-card cw-person">' +
            '<img class="cw-person__img" src="' + esc(d.photo) + '" width="116" height="119" alt="">' +
            "<div>" +
              '<p class="cw-person__id">#' + esc(CONS_REF) + "</p>" +
              '<h2 class="cw-person__name">' + esc(d.name) + "</h2>" +
              '<p class="cw-person__role">' + esc(d.role) + "</p>" +
            "</div>" +
          "</article>" +
          '<section class="cw-next" aria-labelledby="nextTitle">' +
            '<p class="cw-next__label">Next step</p>' +
            '<h2 class="cw-next__title" id="nextTitle">' + esc(next.title) + "</h2>" +
            '<p class="cw-next__text">' + esc(next.text) + "</p>" +
            '<button class="cw-btn cw-btn--brown" type="button" data-go="' + next.to + '">' + esc(next.btn) + " " + ICON.arrow + "</button>" +
          "</section>" +
        "</div>" +
        '<section class="cw-card cw-details" aria-labelledby="detailsTitle">' +
          '<h2 class="cw-details__title" id="detailsTitle">Project details</h2>' +
          "<dl>" + DATA.project.map(function (r) {
            return '<div class="cw-details__row' + (r[2] === "long" ? " cw-details__row--long" : "") + '"><dt>' + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd></div>";
          }).join("") + "</dl>" +
        "</section>" +
      "</div>" +
      '<section class="cw-card cw-summary" aria-labelledby="summaryTitle">' +
        '<div class="cw-summary__head">' +
          '<h2 class="cw-summary__title" id="summaryTitle">Terms summary</h2>' +
          '<button class="cw-link" type="button" data-go="terms">Open terms tab ' + ICON.arrow + "</button>" +
        "</div>" +
        '<p class="cw-summary__sub">Proposed scope, deliverables, and consultation fee</p>' +
        (hasTerms ? termsMini() : emptyTerms()) +
      "</section>";
  }

  /* ---------- Messages ---------- */
  function visibleMessages() {
    var i = idx();
    var list = DATA.messages.filter(function (m) { return (m.stage || 0) <= i && !(m.id && S.deleted[m.id]); });
    var extra = S.extra.filter(function (m) { return !S.deleted[m.id]; });
    var last = list.filter(function (m) { return m.type === "day"; }).pop();
    last = last && last.text;
    extra.forEach(function (m) {
      var label = m.at && dayLabel(new Date(m.at));
      if (label && label !== last) { list.push({ type: "day", text: label }); last = label; }
      list.push(m.at && m.time ? Object.assign({}, m, { time: clock(new Date(m.at)) }) : m);
    });
    return list;
  }

  function fileChip(f, cls) {
    return '<button class="cw-file ' + (cls || "") + '" type="button" data-file="' + esc(f.name) + '" title="Download ' + esc(f.name) + '">' +
      ICON.clip + "<span><b>" + esc(f.name) + "</b><small>" + esc(f.size) + "</small></span></button>";
  }

  function messageHTML(m, readOnly) {
    if (m.type === "day") return '<p class="cw-day">' + esc(m.text) + "</p>";
    if (m.type === "event") return '<p class="cw-event' + (m.tone ? " cw-event--" + m.tone : "") + '">' + esc(m.text) + "</p>";

    var text = m.id && S.edits[m.id] != null ? S.edits[m.id] : m.text;
    var edited = m.id && S.edits[m.id] != null ? '<span class="cw-msg__edited">(edited)</span>' : "";
    var files = m.files && m.files.length
      ? '<div class="cw-files">' + m.files.map(function (f) { return fileChip(f); }).join("") + "</div>" : "";

    if (m.from === "them") {
      var d = DATA.other;
      return '<div class="cw-msg cw-msg--in">' +
        '<img class="cw-msg__avatar" src="' + esc(d.photo) + '" alt="">' +
        '<p class="cw-msg__meta">' + esc(d.name) + " " + esc(m.time) + "</p>" +
        '<div class="cw-msg__bubble' + (text ? "" : " cw-msg__bubble--files") + '">' + (text ? esc(text) : "") + files + "</div>" +
      "</div>";
    }
    var menu = readOnly ? "" :
      '<div class="cw-msg__menu">' +
        '<button class="cw-msg__dots" type="button" aria-label="Message options" aria-expanded="false" data-msg-menu="' + esc(m.id) + '">' + ICON.dots + "</button>" +
        '<ul class="cw-msg__actions" hidden>' +
          '<li><button type="button" class="is-danger" data-msg-delete="' + esc(m.id) + '">' + ICON.trash + " Delete message</button></li>" +
          (text ? '<li><button type="button" data-msg-edit="' + esc(m.id) + '">' + ICON.pen + " Edit message</button></li>" : "") +
        "</ul></div>";
    return '<div class="cw-msg cw-msg--out">' +
      '<p class="cw-msg__meta">You ' + esc(m.time) + "</p>" +
      '<div class="cw-msg__row">' + menu +
        '<div class="cw-msg__bubble">' + (text ? esc(text) + edited : "") + files + "</div>" +
      "</div></div>";
  }

  var editing = null;   /* id of the message being edited */

  function renderMessages(keepScroll) {
    var panel = $("#panel-messages");
    var readOnly = isClosed();
    var list = visibleMessages();
    var real = list.filter(function (m) { return m.from; });
    var oldList = $(".cw-chat__list", panel);
    var oldTop = oldList ? oldList.scrollTop : 0;

    panel.innerHTML =
      '<div class="cw-card cw-box cw-chat">' +
        '<h2 class="cw-box__title">Messages</h2>' +
        '<p class="cw-safety">' + ICON.shield + "For your safety, please don't share phone numbers, emails, or external contact links in messages.</p>" +
        '<div class="cw-chat__list' + (real.length ? "" : " is-empty") + '" id="chatList" tabindex="0" aria-label="Conversation" aria-live="polite">' +
          list.map(function (m) { return messageHTML(m, readOnly); }).join("") +
          (real.length ? "" : '<p class="cw-chat__empty">No messages yet. Introduce yourself and describe your project.</p>') +
        "</div>" +
        (readOnly
          ? '<p class="cw-readonly"><span>This consultation is ' + (S.state === "cancelled" ? "cancelled" : "completed") + '. Messaging is archived in read-only mode.</span></p>'
          : '<form class="cw-composer" id="chatForm" novalidate>' +
              '<label class="cw-attach" title="Attach files">' + ICON.clip +
                '<span class="visually-hidden">Attach files</span>' +
                '<input class="visually-hidden" type="file" id="chatFiles" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,.zip,.doc,.docx,.dwg">' +
              "</label>" +
              '<div class="cw-composer__field">' +
                '<label class="visually-hidden" for="chatInput">Write a new message</label>' +
                '<input class="cw-composer__input" id="chatInput" type="text" placeholder="Write a new message" autocomplete="off" maxlength="2000">' +
              "</div>" +
              '<button class="cw-btn cw-btn--green" type="submit" id="chatSend">' + (editing ? "Save" : "Send") + " " + ICON.send + "</button>" +
            "</form>" +
            '<p class="cw-composer__note" id="chatNote" hidden></p>') +
      "</div>";

    var box = $("#chatList");
    if (box) box.scrollTop = keepScroll ? oldTop : box.scrollHeight;
    if (editing) startEdit(editing);
  }

  var CONTACT = /([^\s@]+@[^\s@]+\.[^\s@]{2,})|(https?:\/\/|www\.)\S+|(\+?\d[\d\s().-]{7,}\d)/i;

  function chatNote(html, isError) {
    var n = $("#chatNote");
    if (!n) return;
    n.className = "cw-composer__note" + (isError ? " cw-composer__note--error" : "");
    n.innerHTML = html;
    n.hidden = !html;
  }

  function startEdit(id) {
    var m = findMessage(id);
    if (!m) return;
    editing = id;
    var input = $("#chatInput");
    input.value = S.edits[id] != null ? S.edits[id] : m.text;
    $("#chatSend").firstChild.nodeValue = "Save ";
    chatNote('Editing your message · <button type="button" data-cancel-edit>Cancel</button>');
    input.focus();
  }
  function stopEdit() {
    editing = null;
    var send = $("#chatSend");
    if (send) send.firstChild.nodeValue = "Send ";
    var input = $("#chatInput");
    if (input) input.value = "";
    chatNote("");
  }
  function findMessage(id) {
    return DATA.messages.concat(S.extra).filter(function (m) { return m.id === id; })[0];
  }

  function sendMessage(e) {
    e.preventDefault();
    var input = $("#chatInput");
    var text = input.value.trim();
    if (!text) { chatNote(ICON.errDot.replace("<svg", '<svg width="12" height="12"') + " Please write a message first.", true); input.focus(); return; }
    if (CONTACT.test(text)) {
      chatNote(ICON.errDot.replace("<svg", '<svg width="12" height="12"') + " For your safety, remove phone numbers, emails or links before sending.", true);
      input.focus();
      return;
    }
    var btn = $("#chatSend");
    btn.disabled = true;
    if (editing) {
      var id = editing;
      call("sendMessage", { id: id, text: text, edit: true }, 200).then(function () {
        var extra = S.extra.filter(function (m) { return m.id === id; })[0];
        if (extra) extra.text = text; else S.edits[id] = text;
        save();
        stopEdit();
        renderMessages(true);
      });
      return;
    }
    var msg = { id: uid(), from: "me", at: Date.now(), time: clock(new Date()), text: text };
    call("sendMessage", { text: text }, 200).then(function () {
      S.extra.push(msg);
      save();
      renderMessages();
      renderFiles();
      $("#chatInput").focus();
    });
  }

  var MAX_FILE = 20 * 1048576;
  function attachFiles(input) {
    var files = Array.prototype.slice.call(input.files || []);
    input.value = "";
    if (!files.length) return;
    var big = files.filter(function (f) { return f.size > MAX_FILE; });
    if (big.length) {
      chatNote(ICON.errDot.replace("<svg", '<svg width="12" height="12"') + " " + esc(big[0].name) + " is larger than 20 MB.", true);
      return;
    }
    var msg = { id: uid(), from: "me", at: Date.now(), time: clock(new Date()), text: "",
      files: files.map(function (f) { return { name: f.name, size: fileSize(f.size) }; }) };
    call("sendMessage", { files: files }, 300).then(function () {
      S.extra.push(msg, { type: "event", id: uid(), text: "You uploaded " + files.length + " file" + (files.length > 1 ? "s" : "") });
      save();
      renderMessages();
      renderFiles();
    });
  }

  /* ---------- Files ---------- */
  function renderFiles() {
    var mine = [], theirs = [];
    var serverFiles = Array.isArray(DATA.files);
    var source = serverFiles ? S.extra.filter(function (m) { return !S.deleted[m.id]; }) : visibleMessages();
    if (serverFiles) {
      DATA.files.forEach(function (f) { (f.mine ? mine : theirs).push({ f: f, who: f.who, time: f.time }); });
    }
    source.forEach(function (m) {
      (m.files || []).forEach(function (f) {
        (m.from === "me" ? mine : theirs).push({ f: f, who: m.from === "me" ? "You" : DATA.other.first, time: m.time });
      });
    });
    function grid(list, cls) {
      if (!list.length) return "";
      return '<div class="cw-filegrid">' + list.map(function (x) {
        return '<div class="cw-filecell">' + fileChip(x.f, cls) + "<small>" + esc(x.who) + " " + esc(x.time) + "</small></div>";
      }).join("") + "</div>";
    }
    $("#panel-files").innerHTML =
      '<div class="cw-card cw-box cw-filebox">' +
        '<h2 class="cw-box__title">Shared files</h2>' +
        (mine.length || theirs.length
          ? grid(mine, "cw-file--mine") + grid(theirs, "cw-file--theirs")
          : '<p class="cw-empty cw-empty--small">No Files to show yet</p>') +
      "</div>";
  }

  /* ---------- Terms ---------- */
  function renderTerms() {
    var panel = $("#panel-terms");
    var t = DATA.terms;
    if (idx() < 1 || !t) {
      panel.innerHTML = '<div class="cw-card cw-box cw-terms"><h2 class="cw-box__title">Project Terms</h2>' + emptyTerms() + "</div>";
      return;
    }
    var action = "";
    if (S.state === "proposed") action = '<button class="cw-btn cw-btn--green" type="button" id="acceptTerms">Accept terms &amp; proceed to payment</button>';
    if (S.state === "agreed") action = '<button class="cw-btn cw-btn--green" type="button" data-go="payment">Proceed to payment ( $' + t.fee + " )</button>";
    panel.innerHTML =
      '<div class="cw-card cw-box cw-terms">' +
        '<div class="cw-terms__head"><h2 class="cw-box__title">Project Terms</h2><span class="cw-terms__version">Version ' + esc(t.version) + "</span></div>" +
        '<p class="cw-terms__by">Proposed by ' + esc(t.proposedBy || DATA.designer.name) + " on " + esc(t.proposedOn) + "</p>" +
        '<div class="cw-terms__body">' +
          '<dl class="cw-terms__facts">' +
            '<div class="cw-fact"><dt>Consultation fee</dt><dd>' + money(t.fee) + "</dd></div>" +
            '<div class="cw-fact"><dt>Estimated Delivery</dt><dd>' + esc(t.delivery) + "</dd></div>" +
          "</dl>" +
          '<h3 class="cw-terms__h">Scope of work</h3>' +
          '<p class="cw-terms__text">' + esc(t.scope) + "</p>" +
          '<h3 class="cw-terms__h">Included Deliverables</h3>' +
          '<ul class="cw-terms__list">' + t.deliverables.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>" +
          (action ? '<div class="cw-terms__actions">' + action + "</div>" : "") +
        "</div>" +
      "</div>";
  }

  function acceptTerms(btn) {
    btn.disabled = true;
    btn.textContent = "Accepting…";
    call("acceptTerms", { id: CONS_ID }, 600).then(function () {
      setState("agreed");
      showTab("payment");
      toTabs();
      toast("You accepted the terms. Complete the payment to confirm your consultation.");
    }).catch(function () {
      btn.disabled = false;
      btn.textContent = "Accept terms & proceed to payment";
    });
  }

  /* ---------- Payment ---------- */
  /* same test cards as payment.js */
  var TEST_CARDS = {
    "4000000000000002": "declined",
    "4000000000009995": "insufficient",
    "4000000000009987": "not-permitted",
    "4000000000000119": "unavailable"
  };
  var PROBLEMS = {
    declined: { title: "Payment Failed", text: "Your card was <b>declined by your bank</b>, and the payment could not be completed.", help: "Please contact your bank for more information or try another payment method." },
    insufficient: { title: "Payment Failed", text: "Your payment could not be completed because <b>your card has insufficient funds</b>.", help: "Try another payment method or contact your bank for assistance." },
    "not-permitted": { title: "Payment Failed", text: "Your bank <b>does not allow this transaction</b> with your current card.", help: "Please contact your bank for more information or try another payment method." },
    unavailable: { title: "Payment Unavailable", text: "Our payment provider is currently unavailable. Please try again later or use another payment method.", help: "Try again in a few minutes. If the issue persists, contact our support team.", support: true }
  };

  var payView = "form";   /* form | processing | failed */
  var payProblem = "";
  var payName = "";

  function renderPayment() {
    var panel = $("#panel-payment");
    var i = idx();
    if (i < 2) {
      panel.innerHTML = '<div class="cw-card cw-box cw-terms"><h2 class="cw-box__title">Payment</h2>' +
        '<div class="cw-empty">' + ICON.cardX +
          '<p class="cw-empty__title">No Payment Due Yet</p>' +
          '<p class="cw-empty__text">Payment is only unlocked after the designer responds and both of you agree on the consultation terms.</p>' +
        "</div></div>";
      return;
    }
    if (i > 2) {
      panel.innerHTML = '<div class="cw-card cw-result" role="status">' +
        '<div class="cw-result__icon">' + ICON.bigCheck + "</div>" +
        '<h2 class="cw-result__title">Payment Successful !</h2>' +
        '<p class="cw-result__text">Your payment has been processed successfully</p></div>';
      return;
    }
    if (payView === "processing") {
      panel.innerHTML = '<div class="cw-card cw-result" role="status" aria-live="polite">' +
        '<div class="cw-spinner" aria-hidden="true"></div>' +
        '<h2 class="cw-result__title">Processing Payment</h2>' +
        '<p class="cw-result__text">Please wait while we securely process your payment. Do not close or refresh this page</p></div>';
      return;
    }
    if (payView === "failed") {
      var p = PROBLEMS[payProblem] || PROBLEMS.declined;
      panel.innerHTML = '<div class="cw-card cw-result" role="alert">' +
        '<div class="cw-result__icon cw-result__icon--fail">' + ICON.bigX + "</div>" +
        '<h2 class="cw-result__title">' + p.title + "</h2>" +
        '<p class="cw-result__text">' + p.text + "</p>" +
        '<div class="cw-result__help"><h3>What can you do?</h3><p>' + esc(p.help) + "</p></div>" +
        '<div class="cw-result__actions">' +
          '<button class="cw-btn cw-btn--brown" type="button" id="payRetry">Try Again</button>' +
          (p.support ? '<a class="cw-btn cw-btn--outline" href="' + esc(LINKS.contact || "contact.html") + '">Contact support</a>' : "") +
        "</div></div>";
      return;
    }
    var fee = Number(DATA.terms.fee).toFixed(2);
    panel.innerHTML =
      '<div class="cw-card cw-pay">' +
        '<div class="cw-pay__head">' + ICON.cardFill + '<div><h2>Payment Details</h2><p>Pay securely with your credit or debit card</p></div></div>' +
        '<p class="cw-pay__method">' + ICON.card + "Credit or debit card</p>" +
        '<form class="cw-pay__form" id="payForm" novalidate>' +
          '<div class="cw-field"><label class="cw-label" for="payName">Cardholder name <i>*</i></label>' +
            '<input class="cw-input" id="payName" name="name" autocomplete="cc-name" value="' + esc(payName) + '"></div>' +
          '<div class="cw-field"><label class="cw-label" for="payNumber">Card number <i>*</i></label>' +
            '<input class="cw-input cw-input--icon" id="payNumber" name="number" inputmode="numeric" autocomplete="cc-number" maxlength="23" placeholder="1234 5678 9012 3456">' +
            '<span class="cw-field__icon">' + ICON.card + "</span></div>" +
          '<div class="cw-pay__row">' +
            '<div class="cw-field"><label class="cw-label" for="payExpiry">Expiry date <i>*</i></label>' +
              '<input class="cw-input" id="payExpiry" name="expiry" inputmode="numeric" autocomplete="cc-exp" maxlength="7" placeholder="MM / YY"></div>' +
            '<div class="cw-field"><label class="cw-label" for="payCvc">CVC <i>*</i></label>' +
              '<input class="cw-input cw-input--icon" id="payCvc" name="cvc" inputmode="numeric" autocomplete="cc-csc" maxlength="4" placeholder="123">' +
              '<span class="cw-field__icon" title="3 or 4 digits on the back of your card">' + ICON.info + "</span></div>" +
          "</div>" +
          '<p class="cw-pay__secure">' + ICON.secure + "Your card details are securely processed by our payment provider</p>" +
          '<button class="cw-btn cw-btn--green cw-pay__btn" type="submit">' + ICON.lock + "<span>Pay $" + fee + " " + esc(DATA.terms.currency || "USD") + "</span></button>" +
        "</form>" +
        '<button class="cw-pay__back" type="button" data-go="terms">' + ICON.back + "Back to Terms</button>" +
      "</div>";
  }

  function setError(input, msg) {
    var field = input.closest(".cw-field");
    field.classList.add("is-invalid");
    input.setAttribute("aria-invalid", "true");
    var p = document.createElement("p");
    p.className = "cw-error";
    p.id = (input.id || input.name) + "Error";
    p.innerHTML = ICON.errDot + "<span>" + esc(msg) + "</span>";
    field.appendChild(p);
    input.setAttribute("aria-describedby", p.id);
  }
  function clearError(input) {
    var field = input.closest(".cw-field");
    if (!field) return;
    field.classList.remove("is-invalid");
    input.removeAttribute("aria-invalid");
    input.removeAttribute("aria-describedby");
    var p = field.querySelector(".cw-error");
    if (p) p.remove();
  }

  function luhn(num) {
    var sum = 0, alt = false;
    for (var i = num.length - 1; i >= 0; i--) {
      var n = Number(num.charAt(i));
      if (alt) { n *= 2; if (n > 9) n -= 9; }
      sum += n;
      alt = !alt;
    }
    return sum % 10 === 0;
  }

  function validateCard(f) {
    [f.name, f.number, f.expiry, f.cvc].forEach(clearError);
    var errors = 0;
    var name = f.name.value.trim().replace(/\s+/g, " ");
    if (!name) { setError(f.name, "Please enter cardholder name"); errors++; }
    else if (!/^[\p{L}][\p{L}\s'.-]*$/u.test(name) || name.replace(/[^\p{L}]/gu, "").length < 3) { setError(f.name, "Please enter a valid cardholder name"); errors++; }

    var num = f.number.value.replace(/\D/g, "");
    if (!num) { setError(f.number, "Please enter card number"); errors++; }
    else if (num.length < 13 || num.length > 19 || !luhn(num)) { setError(f.number, "Please enter valid card number"); errors++; }

    var exp = f.expiry.value.replace(/\D/g, "");
    if (!exp) { setError(f.expiry, "Please enter the expiry date"); errors++; }
    else {
      var mm = Number(exp.slice(0, 2)), yy = Number(exp.slice(2, 4));
      if (exp.length !== 4 || mm < 1 || mm > 12) { setError(f.expiry, "Please enter a valid expiry date"); errors++; }
      else if (new Date(2000 + yy, mm, 1) <= new Date()) { setError(f.expiry, "Card has expired"); errors++; }
    }

    var cvc = f.cvc.value.replace(/\D/g, "");
    if (!cvc) { setError(f.cvc, "Please enter the security code"); errors++; }
    else if (cvc.length < 3) { setError(f.cvc, "Please enter a valid security code"); errors++; }
    return errors;
  }

  function submitPayment(form) {
    var f = { name: form.elements.name, number: form.elements.number, expiry: form.elements.expiry, cvc: form.elements.cvc };
    var errors = validateCard(f);
    if (errors) {
      var first = form.querySelector('[aria-invalid="true"]');
      if (first) first.focus();
      return;
    }
    payName = f.name.value.trim();
    var num = f.number.value.replace(/\D/g, "");
    payView = "processing";
    renderPayment();
    var req = typeof API.pay === "function"
      ? Promise.resolve(API.pay({ id: CONS_ID, amount: DATA.terms.fee, card: { name: payName, number: num } }))
      : wait(1800).then(function () { return { result: TEST_CARDS[num] || "success" }; });
    req.then(function (res) {
      var result = res && res.result || (res && res.ok ? "success" : "declined");
      if (result === "success") {
        payView = "form";
        setState("confirmed");
        showTab("payment");
        toTabs();
        toast("Payment successful. Your consultation is now confirmed.");
      } else {
        payProblem = result;
        payView = "failed";
        renderPayment();
      }
    }).catch(function () {
      payProblem = "unavailable";
      payView = "failed";
      renderPayment();
    });
  }

  /* input masks */
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (t.id === "payNumber") t.value = t.value.replace(/\D/g, "").slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 ");
    if (t.id === "payExpiry") {
      var v = t.value.replace(/\D/g, "").slice(0, 4);
      t.value = v.length > 2 ? v.slice(0, 2) + " / " + v.slice(2) : v;
    }
    if (t.id === "payCvc") t.value = t.value.replace(/\D/g, "").slice(0, 4);
    if (t.closest && t.closest(".cw-field.is-invalid")) clearError(t);
    if (t.id === "chatInput" && !editing) chatNote("");
  });

  /* ---------- History ---------- */
  function renderHistory() {
    var i = idx();
    var rows = DATA.history.filter(function (h) { return (h.stage || 0) <= i; }).concat(S.log);
    $("#panel-history").innerHTML =
      '<div class="cw-card cw-box cw-history">' +
        '<h2 class="cw-box__title">Audit Trail &amp; Status History</h2>' +
        '<ol class="cw-timeline">' + rows.map(function (h) {
          return "<li><p class=\"cw-who\"><time>" + esc(h.when) + "</time> • <b>" + esc(h.who) + "</b></p><strong>" + esc(h.what) + "</strong></li>";
        }).join("") + "</ol>" +
      "</div>";
  }

  function logEvent(what) {
    var now = new Date();
    S.log.push({ when: dayLabel(now) + " • " + clock(now), who: "Customer (" + DATA.me.name + ")", what: what });
    save();
    renderHistory();
  }

  /* ---------- tabs ---------- */
  var current = "overview";

  function toTabs() {
    var bar = $(".cw-tabsbar");
    if (bar.getBoundingClientRect().top < 0) window.scrollTo({ top: Math.max(0, bar.getBoundingClientRect().top + window.pageYOffset - 140), behavior: "smooth" });
  }

  function showTab(name, focus) {
    if (TABS.indexOf(name) < 0) name = "overview";
    current = name;
    $$(".cw-tab").forEach(function (t) {
      var on = t.dataset.tab === name;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
    });
    $$(".cw-panel").forEach(function (p) { p.hidden = p.id !== "panel-" + name; });
    if (name === "messages") {
      if (!S.seen[S.state]) { S.seen[S.state] = true; save(); renderBadges(); }
      var box = $("#chatList");
      if (box) box.scrollTop = box.scrollHeight;
    }
    history.replaceState(null, "", location.pathname + location.search + "#" + name);
    if (focus) $("#panel-" + name).focus({ preventScroll: true });
  }

  $(".cw-tabs").addEventListener("click", function (e) {
    var t = e.target.closest(".cw-tab");
    if (t) showTab(t.dataset.tab);
  });
  $(".cw-tabs").addEventListener("keydown", function (e) {
    var keys = { ArrowRight: 1, ArrowLeft: -1, Home: "first", End: "last" };
    if (!(e.key in keys)) return;
    e.preventDefault();
    var n = TABS.indexOf(current);
    n = keys[e.key] === "first" ? 0 : keys[e.key] === "last" ? TABS.length - 1 : (n + keys[e.key] + TABS.length) % TABS.length;
    showTab(TABS[n]);
    $("#tab-" + TABS[n]).focus();
  });

  function renderAll() {
    renderSteps();
    renderBanner();
    renderPills();
    renderMenu();
    renderOverview();
    renderMessages();
    renderFiles();
    renderTerms();
    renderPayment();
    renderHistory();
    renderBadges();
  }

  /* ---------- clicks inside the panels ---------- */
  document.addEventListener("click", function (e) {
    var t = e.target;
    var go = t.closest("[data-go]");
    if (go) { showTab(go.dataset.go, true); toTabs(); return; }

    if (t.closest("#acceptTerms")) { acceptTerms(t.closest("#acceptTerms")); return; }
    if (t.closest("#payRetry")) { payView = "form"; renderPayment(); var n = $("#payNumber"); if (n) n.focus(); return; }

    var file = t.closest("[data-file]");
    if (file) { toast("Downloading " + file.dataset.file + "…"); return; }

    var dots = t.closest("[data-msg-menu]");
    $$(".cw-msg__actions").forEach(function (m) {
      if (!dots || m !== dots.nextElementSibling) { m.hidden = true; if (m.previousElementSibling) m.previousElementSibling.setAttribute("aria-expanded", "false"); }
    });
    if (dots) {
      var menu = dots.nextElementSibling;
      menu.hidden = !menu.hidden;
      dots.setAttribute("aria-expanded", String(!menu.hidden));
      return;
    }
    var del = t.closest("[data-msg-delete]");
    if (del) {
      var id = del.dataset.msgDelete;
      call("sendMessage", { id: id, remove: true }, 150).then(function () {
        S.deleted[id] = true;
        if (editing === id) stopEdit();
        save();
        renderMessages(true);
        renderFiles();
        toast("Message deleted.");
      });
      return;
    }
    var edit = t.closest("[data-msg-edit]");
    if (edit) { startEdit(edit.dataset.msgEdit); return; }
    if (t.closest("[data-cancel-edit]")) { stopEdit(); return; }
  });

  document.addEventListener("submit", function (e) {
    if (e.target.id === "chatForm") sendMessage(e);
    if (e.target.id === "payForm") { e.preventDefault(); submitPayment(e.target); }
  });
  document.addEventListener("change", function (e) {
    if (e.target.id === "chatFiles") attachFiles(e.target);
  });

  /* ---------- 3 dots menu ---------- */
  var menuBtn = $("#cwMenuToggle");
  var menuList = $("#cwMenu");
  function closeMenu(focusBack) {
    menuList.hidden = true;
    menuBtn.setAttribute("aria-expanded", "false");
    if (focusBack) menuBtn.focus();
  }
  menuBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    var open = menuList.hidden;
    menuList.hidden = !open;
    menuBtn.setAttribute("aria-expanded", String(open));
    if (open) { var first = $(".cw-menu__item", menuList); if (first) first.focus(); }
  });
  document.addEventListener("click", function (e) {
    if (!menuList.hidden && !e.target.closest(".cw-menu")) closeMenu();
  });
  menuList.addEventListener("keydown", function (e) {
    var items = $$(".cw-menu__item", menuList);
    var n = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[(n + 1) % items.length].focus(); }
    if (e.key === "ArrowUp") { e.preventDefault(); items[(n - 1 + items.length) % items.length].focus(); }
  });
  menuList.addEventListener("click", function (e) {
    var item = e.target.closest(".cw-menu__item");
    if (!item || item.getAttribute("aria-disabled") === "true") return;
    closeMenu();
    openModal(item.dataset.action + "Modal");
  });

  /* ---------- modals ---------- */
  var openId = null, lastFocus = null;

  function openModal(id) {
    var modal = document.getElementById(id);
    if (!modal) return;
    $("#cwToast").hidden = true;
    resetForm(modal.querySelector("form"));
    lastFocus = document.activeElement;
    modal.hidden = false;
    openId = id;
    document.body.classList.add("cw-modal-open");
    var first = modal.querySelector("textarea, select, input");
    if (first) first.focus();
  }
  function closeModal() {
    if (!openId) return;
    document.getElementById(openId).hidden = true;
    openId = null;
    document.body.classList.remove("cw-modal-open");
    if (lastFocus && lastFocus.focus) lastFocus.focus(); else menuBtn.focus();
  }
  function resetForm(form) {
    if (!form) return;
    form.reset();
    $$(".cw-error, .cw-form-alert", form).forEach(function (el) { el.remove(); });
    $$(".is-invalid", form).forEach(function (el) { el.classList.remove("is-invalid"); });
    $$("[aria-invalid]", form).forEach(function (el) { el.removeAttribute("aria-invalid"); el.removeAttribute("aria-describedby"); });
    var sel = form.querySelector("select");
    if (sel) sel.classList.add("is-placeholder");
    var btn = form.querySelector('[type="submit"]');
    if (btn) { btn.disabled = false; if (btn.dataset.label) btn.textContent = btn.dataset.label; }
  }

  $$(".cw-modal").forEach(function (modal) {
    modal.addEventListener("click", function (e) {
      if (e.target === modal || e.target.closest("[data-close]")) closeModal();
    });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (openId) closeModal();
      else if (!menuList.hidden) closeMenu(true);
      else if (editing) stopEdit();
    }
    if (e.key === "Tab" && openId) {   /* keep focus inside the open window */
      var box = document.getElementById(openId);
      var items = $$("button, select, textarea, input, a[href]", box).filter(function (el) { return !el.disabled && el.offsetParent !== null; });
      if (!items.length) return;
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  /* warning at the top of a form: data is missing → nothing is sent */
  function formAlert(form, msg) {
    var old = form.querySelector(".cw-form-alert");
    if (old) old.remove();
    var p = document.createElement("p");
    p.className = "cw-form-alert";
    p.setAttribute("role", "alert");
    p.innerHTML = ICON.alert.replace('fill="currentColor"', 'fill="#ec221f"') + "<span>" + esc(msg) + "</span>";
    form.insertBefore(p, form.firstChild);
  }

  function sending(form, label) {
    var btn = form.querySelector('[type="submit"]');
    btn.dataset.label = btn.textContent;
    btn.disabled = true;
    btn.textContent = label || "Sending…";
    return btn;
  }
  function failed(form, btn) {
    btn.disabled = false;
    btn.textContent = btn.dataset.label;
    formAlert(form, "Something went wrong. Please try again.");
  }

  /* Request cancellation: the reason is required */
  $("#cancelForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var form = e.target;
    var reason = form.elements.reason;
    clearError(reason);
    var old = form.querySelector(".cw-form-alert");
    if (old) old.remove();
    if (!reason.value.trim()) {
      setError(reason, "Please enter the reason for cancellation");
      formAlert(form, "Please write the reason for cancellation first. Your request was not sent.");
      reason.focus();
      return;
    }
    var btn = sending(form);
    call("cancel", { id: CONS_ID, reason: reason.value.trim() }).then(function () {
      S.sent.cancel = true;
      save();
      closeModal();
      renderMenu();
      logEvent("Cancellation requested");
      toast("Your cancellation request has been sent successfully.");
    }).catch(function () { failed(form, btn); });
  });

  /* Request refund: reason + description are required */
  $("#refundForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var form = e.target;
    var reason = form.elements.reason;
    var desc = form.elements.description;
    [reason, desc].forEach(clearError);
    var old = form.querySelector(".cw-form-alert");
    if (old) old.remove();
    var missing = [];
    if (!reason.value) { setError(reason, "Please choose a reason"); missing.push(reason); }
    if (!desc.value.trim()) { setError(desc, "Please describe what happened"); missing.push(desc); }
    if (missing.length) {
      formAlert(form, "Please fill in all the required fields before submitting.");
      missing[0].focus();
      return;
    }
    var btn = sending(form);
    call("refund", { id: CONS_ID, reason: reason.value, description: desc.value.trim() }).then(function () {
      S.sent.refund = true;
      save();
      closeModal();
      renderMenu();
      logEvent("Refund requested");
      toast("Your refund request has been sent successfully.");
    }).catch(function () { failed(form, btn); });
  });
  $("#refundReason").addEventListener("change", function () {
    this.classList.toggle("is-placeholder", !this.value);
    clearError(this);
  });

  /* Report a problem: a reason must be chosen, more details are optional */
  $("#reportForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var form = e.target;
    var group = $("#reportReasons");
    var chosen = form.querySelector('input[name="reason"]:checked');
    var old = form.querySelector(".cw-form-alert");
    if (old) old.remove();
    group.classList.remove("is-invalid");
    var oldErr = group.querySelector(".cw-error");
    if (oldErr) oldErr.remove();
    if (!chosen) {
      group.classList.add("is-invalid");
      var p = document.createElement("p");
      p.className = "cw-error";
      p.innerHTML = ICON.errDot + "<span>Please choose the reason of the problem</span>";
      group.appendChild(p);
      formAlert(form, "Please choose a reason before submitting your report.");
      form.querySelector('input[name="reason"]').focus();
      return;
    }
    var btn = sending(form);
    call("report", { id: CONS_ID, reason: chosen.value, details: form.elements.details.value.trim() }).then(function () {
      closeModal();
      logEvent("Problem reported");
      toast("Your report has been sent successfully. Our support team will review it soon.");
    }).catch(function () { failed(form, btn); });
  });
  $("#reportReasons").addEventListener("change", function () {
    this.classList.remove("is-invalid");
    var err = this.querySelector(".cw-error");
    if (err) err.remove();
  });

  /* ---------- success message ---------- */
  var toastTimer = null;
  function toast(msg) {
    var el = $("#cwToast");
    $("#cwToastText").textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 5000);
  }
  $(".cw-toast__close").addEventListener("click", function () { $("#cwToast").hidden = true; });

  window.addEventListener("hashchange", function () {
    var h = location.hash.replace("#", "");
    if (TABS.indexOf(h) > -1 && h !== current) showTab(h);
  });

  /* ---------- start ---------- */
  clearAccountDot();
  renderAll();
  showTab((location.hash || "").replace("#", "") || "overview");

  /* for testing in the browser console: NestroWorkspace.setState("confirmed") */
  window.NestroWorkspace = {
    states: STATES.slice(),
    setState: function (s) { if (STATES.indexOf(s) > -1 || s === "cancelled") setState(s); },
    reset: function () { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } location.reload(); }
  };
})();
