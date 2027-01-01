/* Nestro Home — account.js
   Account pages for the customer and the designer:
   profile, orders, order details, report a delivery issue,
   addresses, reviews, delete account and its status pages.
   Needs: layout.js (header/footer + role) and common.js (window.Nestro).
   Data is mock data saved in localStorage until the Django API is connected.
   Django can send links in window.NESTRO_CONFIG.links (same as layout.js). */

(function () {
  "use strict";

  var CFG = window.NESTRO_CONFIG || {};
  var STATIC = CFG.staticUrl || "../";
  var LAYOUT = window.NestroLayout || {};
  var NESTRO = window.Nestro || {};
  var ROLE = LAYOUT.role || document.documentElement.getAttribute("data-role") || "visitor";
  var PAGE = document.body.getAttribute("data-page") || "";

  var LINKS = {
    home: "home.html",
    shop: "shop.html",
    login: "login.html",
    contact: "contact.html",
    becomeDesigner: "become-designer.html",
    consultations: "my-consultations.html",
    profile: "profile.html",
    orders: "orders.html",
    orderDetails: "order-details.html",
    reportIssue: "report-issue.html",
    addresses: "addresses.html",
    reviews: "my-reviews.html",
    deleteAccount: "delete-account.html",
    deletionStatus: "deletion-status.html",
    accountClosed: "account-closed.html",
    product: "product.html",
    consultation: "consultation.html",
    designers: "designers.html",
    consultationWorkspace: "consultation-workspace.html",
    waitingRoom: "consultation-waiting-room.html"
  };
  if (LAYOUT.LINKS) {
    ["shop", "login", "contact", "becomeDesigner", "consultations", "profile", "orders", "addresses", "consultation", "designers"].forEach(function (k) {
      if (LAYOUT.LINKS[k]) LINKS[k] = LAYOUT.LINKS[k];
    });
    if (LAYOUT.homeLink) LINKS.home = LAYOUT.homeLink(ROLE);
  }
  if (CFG.links) {
    Object.keys(CFG.links).forEach(function (k) {
      if (CFG.links[k] && typeof CFG.links[k] === "string") LINKS[k] = CFG.links[k];
    });
  }

  /* Account pages are for logged-in customers and designers only */
  if (ROLE !== "customer" && ROLE !== "designer" && PAGE !== "account-closed") {
    var here = window.NESTRO_CONFIG ? location.pathname : location.pathname.split("/").pop();
    location.replace(LINKS.login + "?next=" + encodeURIComponent(here + location.search));
    return;
  }

  var DAY = 86400000;
  var REPORT_DAYS = 7;
  var DELIVERY_COUNTRIES = CFG.deliveryCountries || ["Palestine"];
  var SUPPORT_EMAIL = NESTRO.SUPPORT_EMAIL || "NestroHome.Help@gmail.com";

  /*  Small helpers  */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function fmtDate(iso, pad) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    var day = d.getDate();
    return (pad && day < 10 ? "0" + day : day) + " " + MONTHS[d.getMonth()] + " " + d.getFullYear();
  }

  function money(n, decimals) {
    var v = Number(n) || 0;
    if (decimals) return "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return "$" + v.toLocaleString("en-US");
  }

  function daysAgo(n) {
    var d = new Date();
    d.setHours(10, 0, 0, 0);
    return new Date(d.getTime() - n * DAY).toISOString();
  }

  function param(name) { return new URLSearchParams(location.search).get(name); }

  function img(path) {
    path = String(path || "");
    return /^(https?:|\/|\.\.\/|data:)/.test(path) ? path : STATIC + "assets/images/" + path;
  }

  function productLink(id) {
    var p = LINKS.product;
    return p.indexOf("{id}") > -1 ? p.replace("{id}", encodeURIComponent(id)) : p + "?id=" + encodeURIComponent(id);
  }

  function withId(page, id) { return page + (page.indexOf("?") > -1 ? "&" : "?") + "id=" + encodeURIComponent(id); }

  function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /*  Icons  */
  var I = {
    profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="7.5" r="4"/><path d="M4.5 21c.8-4.2 3.8-6.5 7.5-6.5s6.7 2.3 7.5 6.5"/></svg>',
    orders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 2.5l9 4.5v10l-9 4.5-9-4.5V7z"/><path d="M3 7l9 4.5L21 7M12 11.5v10M7.5 4.8l9 4.5v3.7"/></svg>',
    addresses: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 18s-6-5.4-6-10a6 6 0 0 1 12 0c0 4.6-6 10-6 10z" stroke-linejoin="round"/><circle cx="12" cy="8" r="2.3"/><path d="M8 17.5c-2.4.4-4 1.2-4 2.1C4 21 7.6 22 12 22s8-1 8-2.4c0-.9-1.6-1.7-4-2.1" stroke-linecap="round"/></svg>',
    consultations: '<svg viewBox="0 0 26 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M2 2h14v10H7l-5 4z"/><path d="M19 7h5v11h-3v4l-4.5-4H9v-3"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z"/></svg>',
    become: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21L15.5 8.5l2 2L5 23z" transform="translate(0 -2)"/><path d="M15 3v3M13.5 4.5h3M20 8v2.5M18.8 9.2h2.5M9 4v2M8 5h2"/></svg>',
    logout: '<svg viewBox="0 0 29 29" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M17 7V4.5H4.5v20H17V22"/><path d="M11 14.5h14M21 10l4.5 4.5L21 19"/></svg>',
    wave: '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="#ffdbb4" d="M50.6 24.5c-1.6-1.2-3.8-.9-5 .7l-3.1 4.1 8.6-11.3c1.2-1.6.9-3.8-.7-5-1.6-1.2-3.8-.9-5 .7l-8.4 11 10.5-13.8c1.2-1.6.9-3.8-.7-5-1.6-1.2-3.8-.9-5 .7L31.3 20.4l8.2-10.8c1.2-1.6.9-3.8-.7-5-1.6-1.2-3.8-.9-5 .7L18.4 25.6l-.9-6.6c-.3-2.3-2.3-4-4.6-3.7-2 .3-3.4 2.1-3.2 4.1l1.8 15.4c.4 3.4 2.1 6.6 5 8.8l3.7 2.8c6.6 5 16 3.7 21-2.9l10.1-13.3c1.2-1.6.9-3.8-.7-5z"/><path fill="#75a6ce" d="M10.4 43.6c-2.1-2.4-3.6-5.4-4.3-8.6l1.5-.3c.6 3 2 5.8 4 8zM7.4 47.4C4 43.7 1.9 39 1.5 34l1.5-.1c.4 4.7 2.3 9.1 5.5 12.5zM48.3 7.8c2.5 1.6 4.5 4 5.7 6.7l-1.4.6c-1.1-2.5-2.9-4.6-5.1-6.1zM52.2 3.7c3.6 2.3 6.4 5.6 8 9.6l-1.4.6c-1.5-3.7-4.1-6.8-7.4-8.9z"/></svg>',
    userCircle: '<svg viewBox="0 0 30 30"><circle cx="15" cy="15" r="12.5" fill="currentColor"/><circle cx="15" cy="11.5" r="4.4" fill="#fff"/><path d="M7.4 23.2c1.6-3.4 4.4-5.1 7.6-5.1s6 1.7 7.6 5.1A11.2 11.2 0 0 1 15 26.3a11.2 11.2 0 0 1-7.6-3.1z" fill="#fff"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4.5" y="10.5" width="15" height="11" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle cx="12" cy="16" r="1.3" fill="currentColor" stroke="none"/></svg>',
    mail: '<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="2" y="4.5" width="18" height="13" rx="1.5"/><path d="M2.5 5.5L11 12l8.5-6.5"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 2.5h6l1 1.5h4.5v2.5h-17V4H8zM5 8h14l-1.2 13.2a1.6 1.6 0 0 1-1.6 1.3H7.8a1.6 1.6 0 0 1-1.6-1.3zm4.2 3v8h1.8v-8zm3.8 0v8h1.8v-8z"/></svg>',
    trashLine: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5h16M9 6.5V4h6v2.5M6 6.5l1 14h10l1-14"/><path d="M10 10.5v6M14 10.5v6"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H5a1.5 1.5 0 0 0-1.5 1.5v13A1.5 1.5 0 0 0 5 20h13a1.5 1.5 0 0 0 1.5-1.5V13"/><path d="M17.5 3.5l3 3L12 15l-4 1 1-4z"/></svg>',
    back: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 8H2.5M7 3L2 8l5 5"/></svg>',
    check: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3.2L13 4.8"/></svg>',
    pin: '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 25s-8.5-7.6-8.5-14.2a8.5 8.5 0 0 1 17 0C22.5 17.4 14 25 14 25z" stroke-linejoin="round"/><circle cx="14" cy="11" r="3.2"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M10.3 3.2a2 2 0 0 1 3.4 0l9 15.6a2 2 0 0 1-1.7 3H3a2 2 0 0 1-1.7-3z"/><rect x="11" y="8.5" width="2" height="6.5" rx="1" fill="#fff"/><circle cx="12" cy="17.8" r="1.2" fill="#fff"/></svg>',
    warnLine: '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"><path d="M17.4 5.5a3 3 0 0 1 5.2 0l14.2 24.6a3 3 0 0 1-2.6 4.5H5.8a3 3 0 0 1-2.6-4.5z"/><path d="M20 14v9" stroke-linecap="round"/><circle cx="20" cy="28" r="1.6" fill="currentColor" stroke="none"/></svg>',
    errorDot: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="7.5" fill="currentColor"/><rect x="7.1" y="3.6" width="1.8" height="5.6" rx=".9" fill="#fff"/><circle cx="8" cy="11.6" r="1.1" fill="#fff"/></svg>',
    clock: '<svg viewBox="0 0 52 52" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><circle cx="26" cy="26" r="23.5"/><path d="M26 12v14l9 9"/></svg>',
    clockBold: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"><circle cx="32" cy="32" r="27"/><path d="M32 17v15l9 9"/></svg>',
    info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="currentColor"/><rect x="10.7" y="10" width="2.6" height="7.5" rx="1.1" fill="#fff"/><circle cx="12" cy="7" r="1.5" fill="#fff"/></svg>',
    infoBig: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="currentColor"/><rect x="28" y="27" width="8" height="21" rx="1.5" fill="#fff"/><circle cx="32" cy="17.5" r="4.5" fill="#fff"/><rect x="24" y="44" width="16" height="4" rx="1" fill="#fff"/><rect x="24" y="27" width="8" height="4" rx="1" fill="#fff"/></svg>',
    okBig: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 33l13 13 27-28"/></svg>',
    successRound: '<svg viewBox="0 0 39 41"><circle cx="19.5" cy="20.5" r="19.5" fill="#c9f7c1"/><circle cx="19.5" cy="20.5" r="11.5" fill="none" stroke="#2e6025" stroke-width="1.8"/><path d="M14.8 20.8l3.3 3.3 6.3-6.6" fill="none" stroke="#2e6025" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    errorRound: '<svg viewBox="0 0 39 41"><circle cx="19.5" cy="20.5" r="19.5" fill="#fdd5d5"/><circle cx="19.5" cy="20.5" r="11.5" fill="none" stroke="#d0272f" stroke-width="1.8"/><path d="M15.8 16.8l7.4 7.4M23.2 16.8l-7.4 7.4" stroke="#d0272f" stroke-width="1.8" stroke-linecap="round"/></svg>',
    close: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 3l14 14M17 3L3 17"/></svg>',
    empty: '<svg viewBox="0 0 84 84" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round"><circle cx="42" cy="44" r="27"/><path d="M72 8 12 78"/></svg>',
    plus: '<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M11 3v16M3 11h16"/></svg>',
    arrowL: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7H2M6 3L2 7l4 4"/></svg>',
    arrowR: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 7h10M8 3l4 4-4 4"/></svg>',
    hammer: '<svg viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M17 4.5l9.5 9.5-4 4-9.5-9.5c2-2.5 1.5-3 4-4z"/><path d="M26.5 14l3-3 5 5-3 3zM22.5 18L6 34.5a2.8 2.8 0 0 0 4 4L26.5 22"/></svg>',
    missing: '<svg viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M21 4l15 6.5v14M21 4L6 10.5v17L21 34"/><path d="M6 10.5L21 17l15-6.5M21 17v8M13.5 7.3l15 6.6v5"/><circle cx="33" cy="32" r="7" fill="currentColor" stroke="none"/><path d="M30.3 29.3l5.4 5.4M35.7 29.3l-5.4 5.4" stroke="#fff4ef" stroke-width="1.8" stroke-linecap="round"/></svg>',
    swap: '<svg viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 20v-3a5 5 0 0 1 5-5h22M30 7l5 5-5 5M36 24v3a5 5 0 0 1-5 5H9M14 37l-5-5 5-5"/></svg>'
  };

  function starsHtml(n, size) {
    var out = "";
    for (var i = 1; i <= 5; i++) {
      var full = i <= n;
      out += '<svg viewBox="0 0 24 24"' + (size ? ' width="' + size + '" height="' + size + '"' : "") + ' aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z" fill="' +
        (full ? "#ffc64b" : "none") + '" stroke="' + (full ? "#e8a92a" : "#9a9a9a") + '" stroke-width="1.1" stroke-linejoin="round"/></svg>';
    }
    return '<span class="stars" role="img" aria-label="' + n + ' out of 5 stars">' + out + "</span>";
  }

  /*  Mock data (replace with the API later)  */
  var ACCOUNT_ID = LAYOUT.accountId || "";   /* email of a registered account, "" = demo account */
  var KEY = LAYOUT.accountKey || "nestro.account." + ROLE;

  var P = {
    sofa: { pid: 1, name: "Soft Summer Sofa", attrs: "Beige · Fabric · Armchair", img: "cart/sofa.jpg" },
    table: { pid: 2, name: "Soft Summer Table", attrs: "Dark Brown · Wood · Circle", img: "cart/table.jpg" },
    tv: { pid: 3, name: "Soft Summer TV Unit", attrs: "Dark Brown · Wood · Rounded", img: "cart/tv-unit.jpg" },
    lighting: { pid: 4, name: "Cozy Moment Lighting", attrs: "Brown · Metal · Circle", img: "cart/lighting.jpg" },
    bed: { pid: 5, name: "Soft Dreams Bed", attrs: "Grey · Fabric · King", img: "home/soft-dreams-bed.jpg" },
    lights: { pid: 6, name: "Shining Living Lights", attrs: "Gold · Glass · Pendant", img: "home/shining-living-lights.jpg" },
    luxury: { pid: 7, name: "Luxury Life Sofa", attrs: "Cream · Fabric · 3 Seats", img: "shop/luxury-life-sofa.jpg" },
    sectional: { pid: 8, name: "Elegant Living Sectional", attrs: "Beige · Fabric · L-Shape", img: "shop/elegant-living-sectional.jpg" },
    pillows: { pid: 9, name: "Cozy Knit Pillows", attrs: "Cream · Wool · Square", img: "shop/type-pillows.jpg" },
    lounge: { pid: 10, name: "Calm Lounge Chair", attrs: "Blue · Velvet · Armchair", img: "shop/type-lounge-chairs.jpg" },
    chandelier: { pid: 11, name: "Globe Chandelier", attrs: "Gold · Metal · Round", img: "shop/type-lighting.jpg" },
    rug: { pid: 12, name: "Timeless Rug", attrs: "Beige · Wool · Rectangle", img: "home/timeless-rug.jpg" },
    dining: { pid: 13, name: "Family Dining Set", attrs: "Oak · Wood · 6 Seats", img: "home/General catalog kitchen & dining.jpeg" },
    mirror: { pid: 14, name: "Arch Wall Mirror", attrs: "Gold · Metal · Arch", img: "shop/type-mirrors.jpg" },
    planter: { pid: 15, name: "Green Corner Planter", attrs: "White · Ceramic · Round", img: "shop/type-planters.jpg" },
    outdoor: { pid: 16, name: "Relaxation Outdoor Chair", attrs: "Natural · Rattan · Armchair", img: "home/relaxation-outdoor-chair.jpg" },
    shelves: { pid: 17, name: "Open Wall Shelves", attrs: "Walnut · Wood · 3 Levels", img: "shop/type-shelves.jpg" },
    bench: { pid: 18, name: "Soft Entry Bench", attrs: "Beige · Fabric · Long", img: "shop/type-benches.jpg" }
  };

  function item(key, qty, price) {
    var p = P[key];
    return { pid: p.pid, name: p.name, attrs: p.attrs, img: p.img, qty: qty, price: price };
  }

  var CITY_HOME = { label: "City Home", street: "Rafidia St, Building 12, Apt 4", city: "Nablus", province: "Nablus Governorate", country: "Palestine", postal: "" };

  function seed() {
    var designer = ROLE === "designer";
    return {
      user: designer
        ? { fullName: "Ahmed Nadeen", email: "Designer123Ahmed@gmail.com", phone: "" }
        : { fullName: "Sarah Ahmed Ali Jaber", displayName: "Sarah Jaber", email: "Sarah345@gmail.com", phone: "" },
      orders: [
        { id: "NH-10482", placedAt: "2026-11-14T10:00:00", status: "processing", payment: "paid", shipping: 25,
          address: CITY_HOME, items: [item("sofa", 1, 700), item("table", 1, 260), item("tv", 1, 320), item("lighting", 2, 70)] },
        { id: "NH-26893", placedAt: "2026-11-02T10:00:00", status: "shipping", payment: "paid", shipping: 25,
          address: CITY_HOME, items: [item("bed", 1, 1200), item("lights", 1, 180), item("luxury", 1, 1187), item("sectional", 1, 1150), item("pillows", 1, 55), item("lounge", 1, 120), item("rug", 1, 115)] },
        { id: "NH-14940", placedAt: daysAgo(6), deliveredAt: daysAgo(2), status: "delivered", payment: "paid", shipping: 25,
          address: CITY_HOME, items: [item("pillows", 1, 185), item("lounge", 1, 520), item("chandelier", 1, 300)] },
        { id: "NH-39104", placedAt: "2026-02-10T10:00:00", status: "cancelled", payment: "failed", shipping: 25,
          address: CITY_HOME, items: [item("dining", 1, 1400), item("rug", 1, 350), item("mirror", 1, 250), item("planter", 1, 80)] },
        { id: "NH-51207", placedAt: daysAgo(1), status: "pending", payment: "unpaid", shipping: 25,
          address: CITY_HOME, items: [item("outdoor", 1, 480)] },
        { id: "NH-08815", placedAt: "2026-10-12T10:00:00", deliveredAt: "2026-10-20T10:00:00", status: "delivered", payment: "paid", shipping: 25,
          address: CITY_HOME, items: [item("shelves", 1, 210), item("bench", 1, 160)] },
        { id: "NH-07731", placedAt: daysAgo(4), deliveredAt: daysAgo(1), status: "delivered", payment: "paid", shipping: 25,
          address: CITY_HOME, items: [item("sofa", 1, 700)] },
        { id: "NH-06120", placedAt: "2026-09-03T10:00:00", deliveredAt: "2026-09-10T10:00:00", status: "completed", payment: "paid", shipping: 25,
          address: CITY_HOME, items: [item("lighting", 2, 70), item("mirror", 1, 250)] },
        { id: "NH-04402", placedAt: "2026-07-21T10:00:00", status: "cancelled", payment: "refunded", shipping: 25,
          address: CITY_HOME, items: [item("luxury", 1, 1187)] }
      ],
      addresses: [
        { id: "a1", label: "City Home", street: "Rafidia St, Building 12, Apt 4", city: "Nablus", province: "Nablus Governorate", country: "Palestine", postal: "", isDefault: true },
        { id: "a2", label: "Beach Home", street: "Al-Rimal, Al-Wehda St,  Building 7, Apt 3,", city: "Gaza City", province: "Gaza Governorate", country: "Palestine", postal: "", isDefault: false },
        { id: "a3", label: "Family Home", street: "Istiklal Ave, Building 22", city: "Istanbul", province: "Istanbul Province", country: "Turkey", postal: "", isDefault: false }
      ],
      reviews: [
        { id: "r1", pid: 1, name: "Soft Summer Sofa", img: "cart/sofa.jpg", rating: 4, date: "2026-11-02T10:00:00", status: "published",
          text: "Comfortable and the fabric feels great. The cushions needed a week to settle in." },
        { id: "r2", pid: 12, name: "Timeless Rug", img: "home/timeless-rug.jpg", rating: 5, date: "2026-10-04T10:00:00", status: "published",
          text: "Soft, easy to clean, and the color matches our living room perfectly." },
        { id: "r3", pid: 16, name: "Relaxation Outdoor Chair", img: "home/relaxation-outdoor-chair.jpg", rating: 1, date: "2025-12-25T10:00:00", status: "hidden",
          reason: "Offensive language.", text: "Sample review text that was hidden by the moderation team." }
      ],
      consultations: seedConsultations(),
      consVersion: CONS_DATA_VERSION,
      deletion: null
    };
  }

  /* My Consultations mock data. unread = something new from the designer
     (request accepted / declined, terms proposed) → red dots */
  var CONS_DATA_VERSION = 4;
  function seedConsultations() {
    /* only the 5 designers that have photos, each one once */
    var D = [
      { designer: "Mera Deep", img: "consultations/designer-1.jpg" },
      { designer: "Omer Ahmed", img: "consultations/designer-2.jpg" },
      { designer: "Sami Yasser", img: "consultations/designer-5.jpg" },
      { designer: "Ameer Ghaben", img: "consultations/designer-3.jpg" },
      { designer: "Lana Kareem", img: "consultations/designer-4.jpg" }
    ];
    function c(id, d, room, service, status, payment, unread) {
      return { id: id, designer: D[d].designer, img: D[d].img, room: room, service: service, status: status, payment: payment, unread: !!unread };
    }
    return [
      c("CONS-2026-031", 0, "Living room", "New Interior Design", "terms", "unpaid", true),
      c("CONS-2026-087", 1, "Bedroom", "Interior Redesign", "accepted", "unpaid", true),
      c("CONS-2026-090", 2, "Bedroom", "Interior Redesign", "rejected", "unpaid", true),
      c("CONS-2026-084", 3, "Dining room", "Furniture Selection", "request", "unpaid"),
      c("CONS-2026-029", 4, "Outdoor", "Space Planning", "completed", "paid")
    ];
  }

  /* A registered account starts empty: only what this user does is shown.
     The sample data (seed) is for the demo accounts only. */
  function emptyAccount() {
    var s = (NESTRO.MockAuth && NESTRO.MockAuth.getSession()) || {};
    return {
      user: { fullName: s.name || "", email: s.email || ACCOUNT_ID, phone: "" },
      orders: [], addresses: [], reviews: [], consultations: [],
      consVersion: CONS_DATA_VERSION,
      deletion: null
    };
  }
  function initialData() { return ACCOUNT_ID ? emptyAccount() : seed(); }

  /* Django: the user's data from the database (partials/account_data.html). null = plain HTML files */
  var SERVER = window.NESTRO_ACCOUNT || null;

  function addPlacedOrders(data) {
    /* the payment pages are still a demo: their orders are kept in this browser only */
    try {
      (JSON.parse(localStorage.getItem("nestroPlacedOrders")) || []).forEach(function (p) {
        if (p.account === ACCOUNT_ID && !data.orders.some(function (o) { return o.id === p.order.id; })) {
          p.order.local = true;
          data.orders.unshift(p.order);
        }
      });
    } catch (e) { /* ignore */ }
    return data;
  }

  var store = {
    data: null,
    load: function () {
      if (SERVER) { this.data = addPlacedOrders(SERVER); return this.data; }
      try { this.data = JSON.parse(localStorage.getItem(KEY)); } catch (e) { this.data = null; }
      if (!this.data || !this.data.user) { this.data = initialData(); this.save(); }
      try {
        var placed = JSON.parse(localStorage.getItem("nestroPlacedOrders")) || [];
        var isMine = function (p) { return p.role === ROLE && (p.account || "") === ACCOUNT_ID; };
        var mine = placed.filter(isMine);
        if (mine.length) {
          var data = this.data;
          mine.forEach(function (p) {
            if (!data.orders.some(function (o) { return o.id === p.order.id; })) data.orders.unshift(p.order);
          });
          localStorage.setItem("nestroPlacedOrders", JSON.stringify(placed.filter(function (p) { return !isMine(p); })));
          this.save();
        }
      } catch (e) { }
      /* ?demo=empty shows the empty pages, ?demo=reset brings the mock data back */
      var demo = param("demo");
      if (demo === "reset") { this.data = initialData(); this.save(); }
      /* CONS_DATA_VERSION: bump it when the mock consultations change so saved browser data is refreshed */
      if (!ACCOUNT_ID && (!Array.isArray(this.data.consultations) || this.data.consVersion !== CONS_DATA_VERSION)) {
        this.data.consultations = seedConsultations(); this.data.consVersion = CONS_DATA_VERSION; this.save();
      }
      if (demo === "empty") { this.data.orders = []; this.data.addresses = []; this.data.reviews = []; this.data.consultations = []; }
      return this.data;
    },
    save: function () {
      if (SERVER) return;
      try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* storage blocked */ }
    }
  };
  var DB = store.load();
  var lastSaved = JSON.stringify(DB);

  /* Save a change that is already in DB. Django: send it, then use what the database has now.
     If it can't be saved, DB goes back to what it was and the message is shown. */
  function commit(action, payload) {
    if (!SERVER) { store.save(); return Promise.resolve({}); }
    return fetch(CFG.api.account.replace("/action/", "/" + action + "/"), {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRFToken": CFG.csrfToken || "" },
      body: JSON.stringify(payload || {})
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (answer) {
        if (!res.ok || !answer.account) throw new Error(answer.message || "");
        Object.assign(DB, addPlacedOrders(answer.account));
        lastSaved = JSON.stringify(DB);
        return answer;
      });
    }).catch(function (error) {
      Object.assign(DB, JSON.parse(lastSaved));
      notify("error", error.name === "Error" && error.message || "Something went wrong. Please try again.");
      return null;
    });
  }

  /* A delivered order becomes "completed" 7 days after delivery */
  function orderStatus(o) {
    if (o.status === "delivered" && o.deliveredAt && Date.now() - new Date(o.deliveredAt).getTime() > REPORT_DAYS * DAY) return "completed";
    return o.status;
  }

  function orderTotals(o) {
    var sub = o.items.reduce(function (n, it) { return n + it.qty * it.price; }, 0);
    return { subtotal: sub, shipping: o.shipping || 0, total: SERVER && o.total != null ? o.total : sub + (o.shipping || 0), count: o.items.length };
  }

  function findOrder(id) {
    return DB.orders.filter(function (o) { return o.id === id; })[0] || null;
  }

  function canCancel(o) { var s = orderStatus(o); return !o.cancelRequested && (s === "pending" || s === "processing"); }
  function canReport(o) { return orderStatus(o) === "delivered" && !o.issueReported; }

  /*  Notices  */
  function noticeArea() {
    var area = $(".acc-notice-area");
    if (!area) {
      area = document.createElement("div");
      area.className = "acc-notice-area";
      area.setAttribute("aria-live", "polite");
      document.body.appendChild(area);
    }
    return area;
  }

  function notify(type, text, ms) {
    var area = noticeArea();
    $all(".acc-notice", area).forEach(function (n) { n.remove(); });
    var el = document.createElement("div");
    el.setAttribute("role", type === "error" ? "alert" : "status");
    if (type === "info") {
      el.className = "acc-notice acc-notice--info";
      el.innerHTML = I.info + "<span>" + esc(text) + "</span>";
    } else {
      el.className = "acc-notice acc-notice--success" + (type === "error" ? " acc-notice--error" : "");
      el.innerHTML = '<span class="acc-notice__icon">' + (type === "error" ? I.errorRound : I.successRound) + "</span><span>" + esc(text) +
        '</span><button class="acc-notice__close" type="button" aria-label="Close">' + I.close + "</button>";
      el.querySelector(".acc-notice__close").addEventListener("click", function () { el.remove(); });
    }
    area.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.remove(); }, ms || 4000);
  }

  /* message for the next page (after a redirect) */
  function flash(type, text) {
    try { sessionStorage.setItem("nestro.flash", JSON.stringify({ type: type, text: text })); } catch (e) { /* ignore */ }
  }
  function showFlash() {
    try {
      var f = JSON.parse(sessionStorage.getItem("nestro.flash"));
      sessionStorage.removeItem("nestro.flash");
      if (f && f.text) notify(f.type, f.text);
    } catch (e) { /* ignore */ }
  }

  /*  Modals  */
  var lastFocus = null;

  function openModal(html, opts) {
    opts = opts || {};
    lastFocus = document.activeElement;
    var wrap = document.createElement("div");
    wrap.className = "acc-modal";
    wrap.innerHTML = '<div class="acc-modal__box ' + (opts.cls || "") + '" role="dialog" aria-modal="true" aria-labelledby="acc-modal-title">' +
      '<button class="acc-modal__close" type="button" data-close aria-label="Close">' + I.close + "</button>" + html + "</div>";
    document.body.appendChild(wrap);
    document.body.classList.add("acc-modal-open");

    function close() {
      wrap.remove();
      document.removeEventListener("keydown", onKey);
      if (!$(".acc-modal")) document.body.classList.remove("acc-modal-open");
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    function onKey(e) {
      if (e.key === "Escape") close();
      if (e.key === "Tab") {
        var f = $all("button, a[href], input, select, textarea", wrap).filter(function (x) { return !x.disabled && x.offsetParent !== null; });
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    }
    wrap.addEventListener("click", function (e) {
      if (e.target === wrap || e.target.closest("[data-close]")) close();
    });
    document.addEventListener("keydown", onKey);
    var first = wrap.querySelector(opts.focus || "[data-confirm], input, textarea, button");
    if (first) first.focus();
    return { el: wrap, close: close };
  }

  /* confirm box: title, text, optional quote, red confirm button */
  function confirmBox(o) {
    return new Promise(function (resolve) {
      var m = openModal(
        '<h2 class="acc-modal__title" id="acc-modal-title">' + esc(o.title) + "</h2>" +
        (o.text ? '<p class="acc-modal__text">' + esc(o.text) + "</p>" : "") +
        (o.quote ? '<div class="acc-modal__quote"><strong>' + esc(o.quote.title) + "</strong><span>" + esc(o.quote.text) + "</span></div>" : "") +
        '<div class="acc-modal__actions">' +
          '<button class="acc-btn ' + (o.outlineRed ? "acc-btn--outline-red" : "acc-btn--outline-brown") + '" type="button" data-close>' + esc(o.cancel || "Cancel") + "</button>" +
          '<button class="acc-btn acc-btn--red" type="button" data-confirm>' + esc(o.confirm || "Delete") + "</button>" +
        "</div>", { focus: "[data-confirm]" });
      var done = false;
      m.el.querySelector("[data-confirm]").addEventListener("click", function () { done = true; m.close(); resolve(true); });
      new MutationObserver(function (_, obs) {
        if (!document.body.contains(m.el)) { obs.disconnect(); if (!done) resolve(false); }
      }).observe(document.body, { childList: true });
    });
  }

  /*  Sidebar  */
  function initials(name) {
    return String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join("");
  }

  function shortName(u) {
    if (u.displayName) return u.displayName;
    var parts = String(u.fullName || "").trim().split(/\s+/);
    return parts.length > 2 ? parts[0] + " " + parts[parts.length - 1] : u.fullName;
  }

  function renderSidebar() {
    var box = $("[data-account-sidebar]");
    if (!box) return;
    var active = box.getAttribute("data-active");
    var u = DB.user;
    var items = [
      ["profile", "My Profile", LINKS.profile, I.profile],
      ["orders", "My Orders", LINKS.orders, I.orders],
      ["addresses", "My Addresses", LINKS.addresses, I.addresses],
      ["consultations", "My Consultations", LINKS.consultations, I.consultations],
      ["reviews", "My Reviews", LINKS.reviews, I.star]
    ];
    if (ROLE === "customer") items.push(["become", "Become a designer", LINKS.becomeDesigner, I.become, true]);

    box.setAttribute("aria-label", "My account");
    box.innerHTML =
      '<div class="acc-user">' +
        '<span class="acc-user__avatar" aria-hidden="true">' + esc(initials(shortName(u))) + "</span>" +
        '<div><p class="acc-user__name">' + esc(shortName(u)) + '</p><span class="acc-user__email' + (String(u.email).length > 22 ? " acc-user__email--long" : "") + '">' + esc(u.email) + "</span></div>" +
      "</div>" +
      '<nav class="acc-nav">' +
        items.map(function (it) {
          var on = it[0] === active;
          return '<a class="acc-nav__link' + (on ? " is-active" : "") + (it[4] ? " acc-nav__link--small" : "") + '" href="' + it[2] + '"' +
            (on ? ' aria-current="page"' : "") + ">" + it[3] + "<span>" + it[1] + "</span></a>";
        }).join("") +
      "</nav>" +
      (CFG.csrfToken
        ? '<form method="post" action="' + esc(LAYOUT.LINKS ? LAYOUT.LINKS.logout : LINKS.home) + '" style="margin:0">' +
            '<input type="hidden" name="csrfmiddlewaretoken" value="' + esc(CFG.csrfToken) + '">' +
            '<button class="acc-logout" type="submit" data-logout>' + I.logout + "<span>Log out</span></button></form>"
        : '<a class="acc-logout" href="' + (LAYOUT.LINKS ? LAYOUT.LINKS.logout : LINKS.home) + '" data-logout>' + I.logout + "<span>Log out</span></a>");

    box.querySelector("[data-logout]").addEventListener("click", function () {
      if (NESTRO.MockAuth) NESTRO.MockAuth.logout();
    });
  }

  function initPanel() {
    var frame = $(".acc-panel__frame");
    var pic = $(".acc-panel__img");
    if (!frame || !pic) return;
    var ticking = false;
    function update() {
      ticking = false;
      var top = Math.max(frame.getBoundingClientRect().top, 0);
      pic.style.height = Math.max(window.innerHeight - top, 200) + "px";
    }
    function request() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request);
    update();
  }

  /*  Header alert (red dot on the account icon) 
     layout.js shows the dot when "nestroConsultationAlerts" > 0 (Django: NESTRO_CONFIG.consultationAlerts) */
  function syncAlerts() {
    var n = (DB.consultations || []).filter(function (c) { return c.unread; }).length;
    try { localStorage.setItem("nestroConsultationAlerts", String(n)); } catch (e) { /* ignore */ }
    document.dispatchEvent(new CustomEvent("nestro:alerts-updated", { detail: { consultations: n } }));
  }

  /*  My Consultations  */
  var CONS_STATUS = {
    request: { label: "Request sent", next: "Waiting for the designer to respond", btn: "Waiting room", to: "waitingRoom" },
    accepted: { label: "Accepted", next: "Start your consultation", btn: "Open Workspace", to: "consultationWorkspace" },
    terms: { label: "Terms Proposed", next: "Review proposed terms", btn: "Open Workspace", to: "consultationWorkspace" },
    rejected: { label: "Rejected", next: "See the reason of rejection", btn: "Rejection reason", to: "waitingRoom" },
    cancelled: { label: "Cancelled", next: "Consultation cancelled", btn: "Open Workspace", to: "consultationWorkspace" },
    completed: { label: "Completed", next: "Consultation completed", btn: "Open Workspace", to: "consultationWorkspace" }
  };
  var CONS_PER_PAGE = 5;
  var CONS_SHOWN_PAGES = 6;
  var VERIFIED = '<svg viewBox="0 0 17 17" aria-label="Verified designer" role="img"><path d="M8.5 0l2 1.6 2.6-.2.8 2.4 2.2 1.4-.8 2.4.8 2.4-2.2 1.4-.8 2.4-2.6-.2-2 1.6-2-1.6-2.6.2-.8-2.4L.9 12l.8-2.4L.9 7.2l2.2-1.4.8-2.4 2.6.2z" fill="#4caf50"/><path d="M5.3 8.6l2.2 2.2 4.2-4.4" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function pageNumbers(total, current) {
    if (total <= 5) { var all = []; for (var i = 1; i <= total; i++) all.push(i); return all; }
    var keep = {}; [1, 2, 3, total - 1, total, current - 1, current, current + 1].forEach(function (n) { if (n >= 1 && n <= total) keep[n] = true; });
    var out = [], last = 0;
    Object.keys(keep).map(Number).sort(function (a, b) { return a - b; }).forEach(function (n) {
      if (n - last > 1) out.push("...");
      out.push(n); last = n;
    });
    return out;
  }

  function pageConsultations() {
    var list = $("#consList");
    var pager = $("#consPager");
    var empty = $("#consEmpty");
    var page = 1;
    var active = 1; /* the highlighted number; can be a page without data */
    $("#getConsultation").href = LINKS.consultation;

    function render() {
      var rows = DB.consultations || [];
      empty.hidden = rows.length > 0;
      list.hidden = rows.length === 0;
      if (!rows.length) { pager.hidden = true; return; }
      var pages = Math.ceil(rows.length / CONS_PER_PAGE);
      if (page > pages) page = pages;
      var slice = rows.slice((page - 1) * CONS_PER_PAGE, page * CONS_PER_PAGE);

      list.innerHTML = slice.map(function (c) {
        var st = CONS_STATUS[c.status] || CONS_STATUS.request;
        var href = withId(LINKS[st.to], c.id);
        return '<article class="cons-card" data-id="' + esc(c.id) + '">' +
          '<div class="cons-card__photo">' +
            (c.img ? '<img src="' + esc(img(c.img)) + '" alt="' + esc(c.designer) + '" loading="lazy">' : '<span class="cons-card__initials">' + esc(initials(c.designer)) + "</span>") +
            (c.unread ? '<span class="cons-dot" title="New update" aria-label="New update"></span>' : "") +
          "</div>" +
          '<div class="cons-card__body">' +
            '<div class="cons-card__top"><p class="cons-card__id">#' + esc(c.ref || c.id) + "</p>" +
              '<div class="cons-card__pills"><span class="cons-pill cons-pill--' + c.status + '">' + st.label + "</span>" +
              '<span class="cons-pill cons-pill--' + c.payment + '">' + capital(c.payment) + "</span></div></div>" +
            '<h2 class="cons-card__name">' + esc(c.designer) + VERIFIED + "</h2>" +
            '<ul class="cons-card__tags"><li>' + esc(c.room) + "</li><li>" + esc(c.service) + "</li></ul>" +
            '<p class="cons-card__next">Next step : ' + st.next + "</p>" +
          "</div>" +
          '<a class="acc-btn acc-btn--green cons-card__btn" href="' + href + '" data-open>' + st.btn + "</a>" +
        "</article>";
      }).join("");

      /* the pager shows CONS_SHOWN_PAGES numbers like the design; pages without data do nothing */
      var shown = SERVER ? pages : Math.max(pages, CONS_SHOWN_PAGES);
      pager.hidden = shown < 2;
      pager.innerHTML =
        '<button type="button" data-page="' + (active - 1) + '"' + (active === 1 ? " disabled" : "") + ">" + I.arrowL + "<span>Previous</span></button>" +
        pageNumbers(shown, active).map(function (n) {
          return n === "..." ? '<span class="pager__dots" aria-hidden="true">...</span>'
            : '<button class="pager__num' + (n === active ? " is-active" : "") + '" type="button" data-page="' + n + '"' + (n === active ? ' aria-current="page"' : "") + ">" + n + "</button>";
        }).join("") +
        '<button type="button" data-page="' + (active + 1) + '"' + (active === shown ? " disabled" : "") + "><span>Next</span>" + I.arrowR + "</button>";
    }

    /* opening a consultation marks its update as read */
    list.addEventListener("click", function (e) {
      var a = e.target.closest("[data-open]");
      if (!a) return;
      var c = DB.consultations.filter(function (x) { return x.id === a.closest(".cons-card").getAttribute("data-id"); })[0];
      if (c && c.unread) {
        c.unread = false;
        store.save();
        if (SERVER) {
          fetch(CFG.api.account.replace("/action/", "/consultation-read/"), {
            method: "POST", credentials: "same-origin", keepalive: true,
            headers: { "Content-Type": "application/json", "X-CSRFToken": CFG.csrfToken || "" },
            body: JSON.stringify({ id: c.id })
          }).catch(function () { /* stays unread */ });
        }
        syncAlerts();
        var dot = a.closest(".cons-card").querySelector(".cons-dot");
        if (dot) dot.remove();
      }
    });

    pager.addEventListener("click", function (e) {
      var b = e.target.closest("[data-page]");
      if (!b || b.disabled) return;
      var target = Number(b.getAttribute("data-page"));
      var before = page;
      active = target;
      if (target <= Math.ceil((DB.consultations || []).length / CONS_PER_PAGE)) page = target;
      render();
      if (page !== before) $(".acc-title").scrollIntoView({ behavior: "smooth", block: "start" });
    });

    render();
  }

  /*  Profile */
  function pageProfile() {
    var u = DB.user;
    var first = String(u.fullName || "").split(/\s+/)[0];
    $("[data-welcome]").innerHTML = "Welcome Back " + esc(first) + " " + I.wave;

    var form = $("#profileForm");
    var name = $("#username");
    var email = $("#email");
    var phone = $("#phone");

    function fill() {
      name.value = u.fullName || "";
      email.value = u.email || "";
      phone.value = u.phone || "";
      clearErrors(form);
    }
    fill();

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      clearErrors(form);
      var ok = true;
      var n = name.value.trim().replace(/\s+/g, " ");
      if (!n) { setError(name, "Please enter your username."); ok = false; }
      else if (n.length < 3) { setError(name, "Your username must be at least 3 characters."); ok = false; }
      else if (!/^[\p{L}\s'.-]+$/u.test(n)) { setError(name, "Use letters and spaces only."); ok = false; }

      var p = phone.value.trim();
      if (p && !/^\+?[0-9][0-9\s-]{6,16}$/.test(p)) { setError(phone, "Enter a valid phone number, for example +970 59 123 4567."); ok = false; }
      if (!ok) return;

      u.fullName = n;
      if (u.displayName) {
        var parts = n.split(" ");
        u.displayName = parts.length > 1 ? parts[0] + " " + parts[parts.length - 1] : n;
      }
      u.phone = p;
      commit("profile", { fullName: n, phone: p }).then(function (saved) {
        u = DB.user;
        if (!saved) return;
        renderSidebar();
        $("[data-welcome]").innerHTML = "Welcome Back " + esc(n.split(" ")[0]) + " " + I.wave;
        name.value = n;
        notify("success", "Your changes saved successfully");
      });
    });

    $("#profileCancel").addEventListener("click", fill);

    var support = $("#emailSupport");
    support.href = NESTRO.supportMailto ? NESTRO.supportMailto("Password change request") : "mailto:" + SUPPORT_EMAIL;
    $all("[data-support-email]").forEach(function (el) { el.textContent = SUPPORT_EMAIL; });

    /* with a request already sent, show its status instead of the form */
    var del = $("#deleteAccountLink");
    del.href = DB.deletion ? LINKS.deletionStatus : LINKS.deleteAccount;
  }

  function setError(input, msg) {
    var field = input.closest(".acc-field");
    if (!field) return;
    field.classList.add("is-invalid");
    input.setAttribute("aria-invalid", "true");
    var p = document.createElement("p");
    p.className = "acc-error";
    p.id = (input.id || input.name) + "-error";
    p.textContent = msg;
    field.appendChild(p);
    input.setAttribute("aria-describedby", p.id);
  }

  function clearErrors(root) {
    $all(".is-invalid", root).forEach(function (f) { f.classList.remove("is-invalid"); });
    $all(".acc-error", root).forEach(function (p) { p.remove(); });
    $all("[aria-invalid]", root).forEach(function (i) { i.removeAttribute("aria-invalid"); i.removeAttribute("aria-describedby"); });
  }

  /*  My Orders */
  var PER_PAGE = 4;

  function pageOrders() {
    var list = $("#orderList");
    var pager = $("#pager");
    var filters = $("#orderFilters");
    var empty = $("#ordersEmpty");
    var state = { filter: param("status") || "all", page: 1 };

    $("#goShop").href = LINKS.shop;
    var emptyText = empty.querySelector("p");

    function render() {
      $all(".order-filter", filters).forEach(function (b) {
        var on = b.getAttribute("data-filter") === state.filter;
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-pressed", String(on));
      });

      var rows = DB.orders.filter(function (o) { return state.filter === "all" || orderStatus(o) === state.filter; });
      var pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
      if (state.page > pages) state.page = pages;
      var slice = rows.slice((state.page - 1) * PER_PAGE, state.page * PER_PAGE);

      empty.hidden = rows.length > 0;
      list.hidden = rows.length === 0;
      if (!rows.length) {
        emptyText.textContent = state.filter === "all" ? "There are no orders yet" : "There are no " + state.filter + " orders yet";
        list.innerHTML = "";
        pager.hidden = true;
        return;
      }

      list.innerHTML = slice.map(orderCard).join("");

      pager.hidden = pages < 2;
      var nums = "";
      for (var i = 1; i <= pages; i++) {
        nums += '<button class="pager__num' + (i === state.page ? " is-active" : "") + '" type="button" data-page="' + i + '"' +
          (i === state.page ? ' aria-current="page"' : "") + ">" + i + "</button>";
      }
      pager.innerHTML =
        '<button type="button" data-page="' + (state.page - 1) + '"' + (state.page === 1 ? " disabled" : "") + ">" + I.arrowL + "<span>Previous</span></button>" +
        nums +
        '<button type="button" data-page="' + (state.page + 1) + '"' + (state.page === pages ? " disabled" : "") + "><span>Next</span>" + I.arrowR + "</button>";
    }

    filters.addEventListener("click", function (e) {
      var b = e.target.closest(".order-filter");
      if (!b) return;
      state.filter = b.getAttribute("data-filter");
      state.page = 1;
      render();
    });

    pager.addEventListener("click", function (e) {
      var b = e.target.closest("[data-page]");
      if (!b || b.disabled) return;
      state.page = Number(b.getAttribute("data-page"));
      render();
      $(".acc-title").scrollIntoView({ behavior: "smooth", block: "start" });
    });

    render();
  }

  function orderCard(o) {
    var t = orderTotals(o);
    var st = orderStatus(o);
    var shown = o.items.slice(0, 4);
    var more = o.items.length - 4;
    return '<article class="order-card">' +
      '<div class="order-card__head">' +
        '<div><h2 class="order-card__no">Order #' + esc(o.id) + '</h2><p class="order-card__date">Placed on ' + fmtDate(o.placedAt, true) + "</p></div>" +
        '<dl class="order-meta">' +
          '<dt>Order :</dt><dd><span class="pill pill--' + st + '">' + capital(st) + "</span></dd>" +
          '<dt>Payment :</dt><dd><span class="pill pill--' + o.payment + '">' + capital(o.payment.replace(/_/g, " ")) + "</span></dd>" +
        "</dl>" +
      "</div>" +
      '<div class="order-thumbs">' +
        shown.map(function (it, i) {
          return '<div class="order-thumb"><img src="' + esc(img(it.img)) + '" alt="' + esc(it.name) + '" loading="lazy">' +
            (i === 3 && more > 0 ? '<span class="order-thumb__more">+' + more + "</span>" : "") + "</div>";
        }).join("") +
        '<span class="order-thumbs__count">' + t.count + " Items</span>" +
      "</div>" +
      (o.issueReported ? '<span class="order-flag">' + I.warn + "Issue reported</span>" : "") +
      '<div class="order-card__foot">' +
        '<div class="order-card__total"><span>Total</span><strong>$' + t.total.toFixed(2) + " USD</strong></div>" +
        '<a class="acc-btn acc-btn--green" href="' + withId(LINKS.orderDetails, o.id) + '">View details</a>' +
      "</div>" +
    "</article>";
  }

  /*  Order details  */
  var STEPS = ["pending", "processing", "shipping", "delivered", "completed"];
  var STATUS_TEXT = {
    pending: "Order received. Waiting for payment confirmation.",
    processing: "Payment confirmed. Your order is being prepared.",
    shipping: "Your order is on its way to you.",
    delivered: "Your order was delivered. You can report a problem within 7 days.",
    completed: "Your order is completed. Thank you for shopping with Nestro Home.",
    cancelled: "This order was cancelled."
  };

  function pageOrderDetails() {
    var o = findOrder(param("id"));
    var root = $("#orderDetails");
    if (!o) {
      root.innerHTML = '<p class="empty-note">We couldn’t find this order. <a class="acc-back" style="margin:0" href="' + LINKS.orders + '">Back to my orders</a></p>';
      return;
    }
    document.title = "Order #" + o.id + " | Nestro Home";
    renderDetails(o);
  }

  function renderDetails(o) {
    var st = orderStatus(o);
    var t = orderTotals(o);
    var idx = STEPS.indexOf(st);
    var reportOk = canReport(o);
    var reportBtn = $("#reportBtn");

    reportBtn.className = "acc-btn acc-btn--green report-btn";
    reportBtn.setAttribute("aria-disabled", String(!reportOk));
    reportBtn.href = reportOk ? withId(LINKS.reportIssue, o.id) : "#";

    var a = o.address;
    $("#orderDetails").innerHTML =
      '<section class="acc-card track-card' + (st === "cancelled" ? " track-card--cancelled" : "") + '" aria-labelledby="orderNo">' +
        '<div class="track-card__head">' +
          '<div><h1 class="order-card__no" id="orderNo">Order #' + esc(o.id) + '</h1><p class="order-card__date">Placed on ' + fmtDate(o.placedAt, true) + "</p></div>" +
          '<dl class="order-meta">' +
            '<dt>Order :</dt><dd><span class="pill pill--' + st + '">' + capital(st) + "</span></dd>" +
            '<dt>Payment :</dt><dd><span class="pill pill--' + o.payment + '">' + capital(o.payment.replace(/_/g, " ")) + "</span></dd>" +
          "</dl>" +
        "</div>" +
        '<ol class="stepper" aria-label="Order progress">' +
          STEPS.map(function (s, i) {
            var cls = st === "cancelled" ? "" : i < idx || (s === "completed" && st === "completed") ? "is-done" : i === idx ? "is-current" : "";
            if (st === "completed") cls = "is-done";
            return '<li class="step ' + cls + '"' + (i === idx ? ' aria-current="step"' : "") + '><span class="step__dot">' +
              (cls === "is-done" ? I.check : i + 1) + "</span>" + capital(s) + "</li>";
          }).join("") +
        "</ol>" +
        '<p class="track-card__msg">' + esc(STATUS_TEXT[st]) + "</p>" +
      "</section>" +

      '<section class="acc-card items-card" aria-labelledby="itemsTitle">' +
        '<h2 id="itemsTitle">Order items</h2>' +
        o.items.map(function (it) {
          var href = productLink(it.pid);
          return '<div class="item-row">' +
            '<a href="' + href + '" tabindex="-1" aria-hidden="true"><img src="' + esc(img(it.img)) + '" alt="" loading="lazy"></a>' +
            '<div><p class="item-row__name"><a href="' + href + '">' + esc(it.name) + '</a></p><p class="item-row__attr">' + esc(it.attrs) +
              '</p><p class="item-row__qty">Quantity : ' + it.qty + "</p></div>" +
            '<p class="item-row__price">' + money(it.qty * it.price) + "</p>" +
          "</div>";
        }).join("") +
      "</section>" +

      '<section class="acc-card address-card" aria-labelledby="addrTitle">' +
        '<h2 class="acc-card__title" id="addrTitle">' + I.pin + "Delivery address</h2>" +
        '<p class="address-card__label">' + esc(a.label) + "</p>" +
        '<p class="address-card__lines">' + esc(a.street) + "<br>" + esc(a.city) + ", " + esc(a.province) + ", " + esc(a.country) + "</p>" +
        '<p class="address-card__note">Address as it was when you placed this order</p>' +
      "</section>" +

      '<section class="acc-card summary-card" aria-labelledby="sumTitle">' +
        '<h2 class="acc-card__title" id="sumTitle">Price summary</h2>' +
        '<div class="summary-row"><span>Subtotal</span><span>' + money(t.subtotal, true) + "</span></div>" +
        '<div class="summary-row"><span>Shipping fee</span><span>' + money(t.shipping, true) + "</span></div>" +
        '<div class="summary-row summary-row--total"><span>Total</span><span>' + money(t.total, true) + "</span></div>" +
      "</section>" +

      (st === "pending" || st === "processing" || st === "shipping"
        ? '<section class="acc-card cancel-card">' +
            "<div><p>You can cancel this order until it ships</p>" +
              '<button class="acc-btn acc-btn--outline-red" type="button" id="cancelOrder"' + (canCancel(o) ? "" : " disabled") + ">Cancel order</button>" +
              (canCancel(o) ? "" : '<p class="cancel-card__note">' + (o.cancelRequested ? "Your cancellation request is being reviewed by our team." : "Your order has shipped, so it can’t be cancelled now.") + "</p>") +
            "</div>" +
            '<a class="cancel-card__help" href="' + LINKS.contact + '">Need help ? Contact support</a>' +
          "</section>"
        : "");

    var cancel = $("#cancelOrder");
    if (cancel) {
      cancel.addEventListener("click", function () {
        if (!canCancel(o)) return;
        confirmBox({
          title: "Cancel this order?",
          text: "Order #" + o.id + " will be cancelled. If you already paid, the amount will be refunded to your payment method.",
          cancel: "Keep order",
          confirm: "Cancel order",
          outlineRed: false
        }).then(function (yes) {
          if (!yes) return;
          if (SERVER && !o.local) {
            /* the team cancels it: the database keeps a cancellation request */
            commit("order-cancel", { id: o.id }).then(function (saved) {
              o = findOrder(o.id) || o;
              renderDetails(o);
              if (saved) notify("success", "Your cancellation request was sent. Our team will review it.");
            });
            return;
          }
          o.status = "cancelled";
          if (o.payment === "paid") o.payment = "refunded";
          store.save();
          renderDetails(o);
          notify("success", "Your order was cancelled successfully");
        });
      });
    }
  }

  function initReportButton() {
    var btn = $("#reportBtn");
    if (!btn) return;
    btn.addEventListener("click", function (e) {
      if (btn.getAttribute("aria-disabled") !== "true") return;
      e.preventDefault();
      var o = findOrder(param("id"));
      notify("info", o && o.issueReported
        ? "You already reported an issue for this order. Our team will contact you soon."
        : "You can only report a delivery issue after receiving your order, within 7 days");
    });
  }

  /*  Report a delivery issue  */
  function pageReport() {
    var o = findOrder(param("id"));
    if (!o) { location.replace(LINKS.orders); return; }
    $("#backToOrder").href = withId(LINKS.orderDetails, o.id);
    if (!canReport(o)) {
      flash("info", o.issueReported
        ? "You already reported an issue for this order. Our team will contact you soon."
        : "You can only report a delivery issue after receiving your order, within 7 days");
      location.replace(withId(LINKS.orderDetails, o.id));
      return;
    }

    var t = orderTotals(o);
    var st = orderStatus(o);
    var ends = new Date(new Date(o.deliveredAt).getTime() + REPORT_DAYS * DAY);
    $("#reportOrder").innerHTML =
      "<div>" +
        '<p class="report-order__no">Order #' + esc(o.id) + "</p>" +
        '<p class="report-order__date">Placed on ' + fmtDate(o.placedAt) + "</p>" +
        '<p class="report-order__count">' + t.count + " Items</p>" +
        '<p class="report-order__total">' + money(t.total, true) + " USD</p>" +
      "</div>" +
      '<div class="report-order__side"><span class="pill pill--' + st + '">' + capital(st) + "</span>" +
        '<div class="report-order__thumbs">' + o.items.slice(0, 3).map(function (it) {
          return '<img src="' + esc(img(it.img)) + '" alt="' + esc(it.name) + '">';
        }).join("") + "</div></div>";
    $("#reportEnds").textContent = fmtDate(ends.toISOString(), true);

    var form = $("#reportForm");
    var desc = $("#issueDesc");
    var typeBox = $("#issueTypes");

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      $all(".acc-error", form).forEach(function (p) { p.remove(); });
      $all(".is-invalid", form).forEach(function (f) { f.classList.remove("is-invalid"); });
      var type = form.querySelector('input[name="issueType"]:checked');
      var ok = true;
      if (!type) {
        var p = document.createElement("p");
        p.className = "acc-error";
        p.textContent = "Please choose the issue type.";
        typeBox.after(p);
        ok = false;
      }
      var text = desc.value.trim();
      if (text.length < 10) {
        setError(desc, text ? "Please describe the issue in at least 10 characters." : "Please describe the issue.");
        ok = false;
      }
      if (!ok) return;

      o.issueReported = true;
      o.issue = { type: type.value, text: text, at: new Date().toISOString() };
      var controls = $all("input, textarea, button", form);
      controls.forEach(function (x) { x.disabled = true; });
      commit("order-report", { id: o.id, type: type.value, text: text }).then(function (saved) {
        if (!saved) { controls.forEach(function (x) { x.disabled = false; }); return; }
        notify("success", "Your report Submitted Successfully", 2600);
        setTimeout(function () { location.href = withId(LINKS.orderDetails, o.id); }, 2600);
      });
    });

    $("#reportCancel").addEventListener("click", function () { location.href = withId(LINKS.orderDetails, o.id); });
  }

  /*  My Addresses*/
  var PROVINCES = CFG.provinces || {
    Palestine: ["Bethlehem Governorate", "Deir al-Balah Governorate", "Gaza Governorate", "Hebron Governorate", "Jenin Governorate", "Jericho Governorate",
      "Jerusalem Governorate", "Khan Yunis Governorate", "Nablus Governorate", "North Gaza Governorate", "Qalqilya Governorate",
      "Rafah Governorate", "Ramallah and al-Bireh Governorate", "Salfit Governorate", "Tubas Governorate", "Tulkarm Governorate"],
    Jordan: ["Amman Governorate", "Irbid Governorate", "Zarqa Governorate", "Aqaba Governorate"],
    Egypt: ["Cairo Governorate", "Giza Governorate", "Alexandria Governorate"],
    Turkey: ["Istanbul Province", "Ankara Province", "Izmir Province"]
  };

  function fillCountries(sel, value) {
    sel.innerHTML = '<option value="" disabled' + (value ? "" : " selected") + ">Select Country</option>" +
      Object.keys(PROVINCES).concat(value && !PROVINCES[value] ? [value] : []).map(function (c) { return '<option' + (c === value ? " selected" : "") + ">" + esc(c) + "</option>"; }).join("");
  }

  function fillProvinces(sel, country, value) {
    var list = (PROVINCES[country] || []).slice();
    if (value && list.indexOf(value) < 0) list.unshift(value);   /* saved before, not in our list */
    sel.innerHTML = '<option value="" disabled' + (value ? "" : " selected") + ">Select Province</option>" +
      list.map(function (p) { return '<option' + (p === value ? " selected" : "") + ">" + esc(p) + "</option>"; }).join("");
    sel.disabled = !country;
  }

  function addressFormHtml(prefix, a) {
    a = a || {};
    return '<div class="acc-field"><label class="acc-label" for="' + prefix + 'Label">Address Label <span class="req">*</span></label>' +
        '<input class="acc-input" id="' + prefix + 'Label" name="label" maxlength="40" placeholder="e.g. Main Home, West Home" value="' + esc(a.label || "") + '"></div>' +
      '<div class="acc-row">' +
        '<div class="acc-field"><label class="acc-label" for="' + prefix + 'Country">Country <span class="req">*</span></label>' +
          '<select class="acc-select" id="' + prefix + 'Country" name="country"></select></div>' +
        '<div class="acc-field"><label class="acc-label" for="' + prefix + 'Province">Province / Governorate <span class="req">*</span></label>' +
          '<select class="acc-select" id="' + prefix + 'Province" name="province"></select></div>' +
      "</div>" +
      '<div class="acc-row">' +
        '<div class="acc-field"><label class="acc-label" for="' + prefix + 'City">City <span class="req">*</span></label>' +
          '<input class="acc-input" id="' + prefix + 'City" name="city" maxlength="60" placeholder="Enter City" value="' + esc(a.city || "") + '"></div>' +
        '<div class="acc-field"><label class="acc-label" for="' + prefix + 'Postal">Postal code &nbsp;(Optional)</label>' +
          '<input class="acc-input" id="' + prefix + 'Postal" name="postal" maxlength="12" placeholder="Enter Postal Code" value="' + esc(a.postal || "") + '"></div>' +
      "</div>" +
      '<div class="acc-field"><label class="acc-label" for="' + prefix + 'Street">Street Address <span class="req">*</span></label>' +
        '<input class="acc-input" id="' + prefix + 'Street" name="street" maxlength="120" placeholder="Street, building, apartment" value="' + esc(a.street || "") + '"></div>' +
      '<label class="acc-check"><input type="checkbox" name="isDefault"' + (a.isDefault ? " checked" : "") + "><span>Set as default address</span></label>";
  }

  function wireAddressForm(form, a) {
    var country = form.querySelector('[name="country"]');
    var province = form.querySelector('[name="province"]');
    fillCountries(country, a && a.country);
    fillProvinces(province, a && a.country, a && a.province);
    country.addEventListener("change", function () { fillProvinces(province, country.value, ""); });
  }

  function readAddressForm(form, ownId) {
    clearErrors(form);
    var v = {};
    ["label", "country", "province", "city", "postal", "street"].forEach(function (k) {
      v[k] = (form.querySelector('[name="' + k + '"]').value || "").trim().replace(/\s+/g, " ");
    });
    v.isDefault = form.querySelector('[name="isDefault"]').checked;
    var ok = true;
    function need(k, msg) { if (!v[k]) { setError(form.querySelector('[name="' + k + '"]'), msg); ok = false; } }
    need("label", "Please enter an address label.");
    need("country", "Please select a country.");
    need("province", "Please select a province / governorate.");
    need("city", "Please enter the city.");
    need("street", "Please enter the street address.");
    if (v.label && DB.addresses.some(function (x) { return x.id !== ownId && x.label.toLowerCase() === v.label.toLowerCase(); })) {
      setError(form.querySelector('[name="label"]'), "You already have an address with this label.");
      ok = false;
    }
    if (v.postal && !/^[A-Za-z0-9 -]{3,12}$/.test(v.postal)) {
      setError(form.querySelector('[name="postal"]'), "Enter a valid postal code.");
      ok = false;
    }
    if (ok && v.isDefault && DELIVERY_COUNTRIES.indexOf(v.country) === -1) {
      setError(form.querySelector('[name="country"]'), "We don't deliver here yet, so this address can't be your default.");
      ok = false;
    }
    return ok ? v : null;
  }

  function setDefault(id) {
    DB.addresses.forEach(function (x) { x.isDefault = x.id === id; });
  }

  function pageAddresses() {
    var list = $("#addressList");
    var empty = $("#addressEmpty");
    var formCard = $("#addAddressCard");
    var form = $("#addAddressForm");

    form.insertAdjacentHTML("afterbegin", addressFormHtml("add"));
    wireAddressForm(form);

    function render() {
      var has = DB.addresses.length > 0;
      empty.hidden = has;
      list.hidden = !has;
      if (!has) formCard.hidden = false;
      DB.addresses.sort(function (a, b) { return (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0); });
      list.innerHTML = DB.addresses.map(function (a) {
        var supported = DELIVERY_COUNTRIES.indexOf(a.country) > -1;
        return '<article class="addr" data-id="' + a.id + '">' +
          "<div>" +
            '<h2 class="addr__label">' + esc(a.label) + (a.isDefault ? '<span class="addr__default">Default</span>' : "") + "</h2>" +
            '<p class="addr__lines">' + esc(a.street) + "<br>" + esc(a.city) + ",<br>" + esc(a.province) + ",<br>" + esc(a.country) +
              (a.postal ? "<br>" + esc(a.postal) : "") + "</p>" +
          "</div>" +
          '<div class="addr__side">' +
            '<button class="addr__default-btn" type="button" data-act="default"' + (a.isDefault ? ' disabled aria-pressed="true"' : "") + ">" +
              starsIcon(a.isDefault) + "<span>Set as default</span></button>" +
            '<div class="addr__btns">' +
              '<button class="addr__btn" type="button" data-act="edit">' + I.edit + "<span>Edit</span></button>" +
              '<button class="addr__btn addr__btn--red" type="button" data-act="delete">' + I.trashLine + "<span>Delete</span></button>" +
            "</div>" +
          "</div>" +
          (supported ? "" : '<p class="addr__warn">' + I.errorDot + "We don’t deliver here yet. It can’t be used at checkout.</p>") +
        "</article>";
      }).join("");
    }

    function starsIcon(filled) {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z" fill="' +
        (filled ? "#604025" : "none") + '" stroke="#604025" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    }

    $("#addAddressBtn").addEventListener("click", function () {
      formCard.hidden = false;
      formCard.scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(function () { $("#addLabel").focus({ preventScroll: true }); }, 400);
    });

    $("#addCancel").addEventListener("click", function () {
      form.reset();
      clearErrors(form);
      fillProvinces(form.querySelector('[name="province"]'), "", "");
      if (DB.addresses.length) formCard.hidden = true;
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = readAddressForm(form);
      if (!v) { var bad = form.querySelector('[aria-invalid="true"]'); if (bad) bad.focus(); return; }
      v.id = "a" + Date.now();
      if (!DB.addresses.length && DELIVERY_COUNTRIES.indexOf(v.country) > -1) v.isDefault = true;
      if (v.isDefault) setDefault(null);
      DB.addresses.push(v);
      commit("address", Object.assign({}, v, { id: "" })).then(function (saved) {
        render();
        if (!saved) return;              /* the form keeps what was typed */
        form.reset();
        fillProvinces(form.querySelector('[name="province"]'), "", "");
        formCard.hidden = true;
        notify("success", "Your address added Successfully");
        list.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    list.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]");
      if (!b) return;
      var id = b.closest(".addr").getAttribute("data-id");
      var a = DB.addresses.filter(function (x) { return x.id === id; })[0];
      if (!a) return;
      var act = b.getAttribute("data-act");

      if (act === "default") {
        if (DELIVERY_COUNTRIES.indexOf(a.country) === -1) {
          notify("error", "We don’t deliver to " + a.country + " yet, so it can’t be your default address.");
          return;
        }
        setDefault(a.id);
        commit("address", a).then(function (saved) {
          render();
          if (saved) notify("success", a.label + " is now your default address");
        });
      }

      if (act === "delete") {
        confirmBox({
          title: "Delete this address?",
          text: "Your past orders keep their own copy of the delivery address.",
          quote: { title: a.label, text: [a.street, a.city, a.province, a.country].join(", ") }
        }).then(function (yes) {
          if (!yes) return;
          var wasDefault = a.isDefault;
          DB.addresses = DB.addresses.filter(function (x) { return x.id !== a.id; });
          if (wasDefault) {
            var next = DB.addresses.filter(function (x) { return DELIVERY_COUNTRIES.indexOf(x.country) > -1; })[0];
            if (next) next.isDefault = true;
          }
          commit("address-delete", { id: a.id }).then(function (saved) {
            render();
            if (saved) notify("success", "Your address deleted Successfully");
          });
        });
      }

      if (act === "edit") {
        var m = openModal(
          '<h2 class="acc-modal__title" id="acc-modal-title">Edit delivery address</h2>' +
          '<form class="acc-form acc-form--brown" id="editAddressForm" novalidate>' + addressFormHtml("edit", a) +
            '<div class="acc-modal__actions">' +
              '<button class="acc-btn acc-btn--outline-brown" type="button" data-close>Cancel</button>' +
              '<button class="acc-btn acc-btn--green acc-btn--sq" type="submit">Save this address</button>' +
            "</div></form>", { cls: "acc-modal__box--form", focus: "#editLabel" });
        var ef = m.el.querySelector("form");
        wireAddressForm(ef, a);
        ef.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var v = readAddressForm(ef, a.id);
          if (!v) return;
          if (v.isDefault) setDefault(a.id);
          else if (a.isDefault) {
            v.isDefault = false;
            var other = DB.addresses.filter(function (x) { return x.id !== a.id && DELIVERY_COUNTRIES.indexOf(x.country) > -1; })[0];
            if (other) other.isDefault = true; else v.isDefault = DELIVERY_COUNTRIES.indexOf(v.country) > -1;
          }
          Object.keys(v).forEach(function (k) { a[k] = v[k]; });
          commit("address", a).then(function (saved) {
            m.close();
            render();
            if (saved) notify("success", "Your address updated Successfully");
          });
        });
      }
    });

    render();
    if (DB.addresses.length) formCard.hidden = param("add") !== "1";
  }

  /*  My Reviews  */
  var REVIEW_STATUS = { published: "Published", hidden: "Hidden by moderators", review: "Under review" };

  function pageReviews() {
    var list = $("#reviewList");

    function render() {
      if (!DB.reviews.length) {
        list.innerHTML = '<p class="empty-note">You haven’t written any reviews yet.</p>';
        return;
      }
      list.innerHTML = DB.reviews.map(function (r) {
        var href = productLink(r.pid);
        return '<article class="review-card" data-id="' + r.id + '">' +
          '<a class="review-card__img" href="' + href + '" aria-label="' + esc(r.name) + ' details"><img src="' + esc(img(r.img)) + '" alt="" loading="lazy"></a>' +
          "<div>" +
            '<div class="review-card__top"><a class="review-card__name" href="' + href + '">' + esc(r.name) + "</a>" +
              '<span class="pill pill--' + r.status + '">' + REVIEW_STATUS[r.status] + "</span></div>" +
            '<div class="review-card__rating">' + starsHtml(r.rating) + "<span>" + fmtDate(r.date, true) + "</span></div>" +
            '<p class="review-card__text">' + esc(r.text) + "</p>" +
            (r.status === "hidden" && r.reason ? '<p class="review-card__reason">Reason: ' + esc(r.reason) + "</p>" : "") +
            '<div class="review-card__actions">' +
              '<button class="link-btn" type="button" data-act="edit">' + I.edit + "<span>Edit</span></button>" +
              '<button class="link-btn link-btn--red" type="button" data-act="delete">' + I.trashLine + "<span>Delete</span></button>" +
            "</div>" +
          "</div>" +
        "</article>";
      }).join("");
    }

    list.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]");
      if (!b) return;
      var id = b.closest(".review-card").getAttribute("data-id");
      var r = DB.reviews.filter(function (x) { return x.id === id; })[0];
      if (!r) return;

      if (b.getAttribute("data-act") === "delete") {
        confirmBox({ title: "Delete this Review?", text: "It will no longer count toward the product rating." }).then(function (yes) {
          if (!yes) return;
          DB.reviews = DB.reviews.filter(function (x) { return x.id !== r.id; });
          commit("review-delete", { id: r.id }).then(function (saved) {
            render();
            if (saved) notify("success", "Your review deleted Successfully");
          });
        });
        return;
      }

      var rating = r.rating;
      var m = openModal(
        '<div class="review-modal__head"><img src="' + esc(img(r.img)) + '" alt="">' +
          '<div><h2 id="acc-modal-title">Update this Review</h2><p>Share your experience and help others make the right choice.</p></div></div>' +
        '<form id="reviewForm" novalidate>' +
          '<span class="review-modal__label" id="rateLabel">Your Rating <span class="req">*</span></span>' +
          '<div class="rate-input" role="radiogroup" aria-labelledby="rateLabel"></div>' +
          '<div class="acc-field"><label class="review-modal__label" for="reviewText">Your Review <span class="req">*</span></label>' +
            '<textarea class="acc-textarea" id="reviewText" maxlength="1000">' + esc(r.text) + "</textarea></div>" +
          '<div class="acc-modal__actions">' +
            '<button class="acc-btn acc-btn--outline-brown" type="button" data-close>Cancel</button>' +
            '<button class="acc-btn acc-btn--brown" type="submit">Update review</button>' +
          "</div>" +
        "</form>", { cls: "acc-modal__box--review", focus: "#reviewText" });

      var rate = m.el.querySelector(".rate-input");
      function drawRate() {
        var s = "";
        for (var i = 1; i <= 5; i++) {
          s += '<button type="button" role="radio" aria-checked="' + (i === rating) + '" aria-label="' + i + ' star' + (i > 1 ? "s" : "") + '" data-v="' + i + '">' +
            '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z" fill="' +
            (i <= rating ? "#604025" : "none") + '" stroke="#604025" stroke-width="1" stroke-linejoin="round"/></svg></button>';
        }
        rate.innerHTML = s + '<span class="rate-input__value">' + rating.toFixed(1) + " out of 5.0</span>";
      }
      drawRate();
      rate.addEventListener("click", function (ev) {
        var s = ev.target.closest("[data-v]");
        if (!s) return;
        rating = Number(s.getAttribute("data-v"));
        drawRate();
        rate.querySelector('[data-v="' + rating + '"]').focus();
      });

      m.el.querySelector("form").addEventListener("submit", function (ev) {
        ev.preventDefault();
        var ta = m.el.querySelector("#reviewText");
        clearErrors(m.el);
        var text = ta.value.trim();
        if (text.length < 10) { setError(ta, text ? "Your review must be at least 10 characters." : "Please write your review."); return; }
        r.rating = rating;
        r.text = text;
        r.date = new Date().toISOString();
        if (r.status === "hidden") { r.status = "review"; delete r.reason; }
        commit("review", { id: r.id, rating: rating, text: text }).then(function (saved) {
          m.close();
          render();
          if (saved) notify("success", "Your review updated Successfully");
        });
      });
    });

    render();
  }

  /*  Delete account (request)  */
  function pageDeleteAccount() {
    if (DB.deletion && DB.deletion.status === "pending") { location.replace(LINKS.deletionStatus); return; }
    var form = $("#deleteForm");
    var agree = $("#deleteAgree");
    var submit = $("#deleteSubmit");

    function sync() { submit.disabled = !agree.checked; }
    agree.addEventListener("change", sync);
    sync();

    $("#deleteCancel").addEventListener("click", function () { location.href = LINKS.profile; });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!agree.checked) return;
      confirmBox({
        title: "Submit deletion request?",
        text: "Our team will review your request. Your account stays active until a decision is made.",
        confirm: "Submit deletion request",
        outlineRed: true
      }).then(function (yes) {
        if (!yes) return;
        DB.deletion = { status: "pending", submittedAt: new Date().toISOString(), reason: $("#deleteReason").value.trim() };
        commit("deletion", { reason: DB.deletion.reason }).then(function (saved) {
          if (saved) location.href = LINKS.deletionStatus;
        });
      });
    });
  }

  /*  Deletion request status */
  function pageDeletionStatus() {
    var req = DB.deletion;
    var forced = SERVER ? "" : param("status");
    if (!req && !forced) { location.replace(LINKS.profile); return; }
    req = req || { submittedAt: new Date().toISOString() };
    var status = forced || req.status || "pending";
    if (status === "approved") { location.replace(LINKS.accountClosed); return; }
    var rejected = status === "rejected";
    var reason = req.rejectReason || (SERVER ? "Please contact our support team for more details." : "You have an active order that has not been delivered yet.");

    $("#statusBox").innerHTML =
      '<div class="status-box__icon' + (rejected ? " status-box__icon--red" : "") + '">' + (rejected ? I.infoBig : I.clockBold) + "</div>" +
      "<h1>" + (rejected ? "Your deletion request wasn’t approved." : "Your deletion request is pending review.") + "</h1>" +
      '<p class="status-box__text">' + (rejected ? "Your account stays active." : "Our team is reviewing your request. Your account stays active in the meantime.") + "</p>" +
      '<div class="status-rows">' +
        '<div class="status-row"><span>Submitted</span><span>' + fmtDate(req.submittedAt, true) + "</span></div>" +
        '<div class="status-row"><span>Status</span><span class="pill pill--' + (rejected ? "rejected" : "review") + '">' + (rejected ? "Rejected" : "Pending review") + "</span></div>" +
        (rejected ? '<div class="status-row status-row--plain"><span>Reason</span><span class="status-row__reason">' + esc(reason) + "</span></div>" : "") +
      "</div>" +
      '<a class="acc-btn acc-btn--brown" href="' + LINKS.home + '">Back to Home</a>';
  }

  /*  Account closed  */
  function pageAccountClosed() {
    var logo = $(".plain-header__logo");
    if (logo) {
      logo.href = LINKS.home;
      if (LAYOUT.ICONS) logo.insertAdjacentHTML("afterbegin", LAYOUT.ICONS.sofa);
    }
    $("#newAccount").href = (CFG.links && CFG.links.register) || (LAYOUT.LINKS && LAYOUT.LINKS.register) || "register.html";
    try {
      localStorage.removeItem(KEY);
      if (NESTRO.MockAuth) NESTRO.MockAuth.logout();
      else localStorage.removeItem("nestroRole");
    } catch (e) { /* ignore */ }
  }

  /*  Start  */
  function start() {
    renderSidebar();
    initPanel();
    initReportButton();
    var pages = {
      profile: pageProfile,
      orders: pageOrders,
      "order-details": pageOrderDetails,
      "report-issue": pageReport,
      addresses: pageAddresses,
      reviews: pageReviews,
      consultations: pageConsultations,
      "delete-account": pageDeleteAccount,
      "deletion-status": pageDeletionStatus,
      "account-closed": pageAccountClosed
    };
    if (pages[PAGE]) pages[PAGE]();
    syncAlerts();
    showFlash();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  window.NestroAccount = { notify: notify, confirm: confirmBox, data: DB, save: function () { store.save(); } };
})();
