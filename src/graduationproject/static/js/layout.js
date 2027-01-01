/*Nestro Home — layout.js (one file)

   Works in two ways:
   1. Now (plain HTML files): uses the .html links below.
   2. In Django: base.html writes window.NESTRO_CONFIG before this file,
      and the links / user role / cart number / static folder come from it.
      Nothing in this file needs to change. */

(function () {
  "use strict";

  /* Info from Django (empty when the pages are plain HTML files) */
  var CFG = window.NESTRO_CONFIG || {};
  var STATIC = CFG.staticUrl || "../";   

  var LINKS = {
    home: {                       
      visitor: "home.html",
      customer: "home.html",
      designer: "home.html"
    },
    shop: "shop.html",
    consultation: "consultation.html",
    designers: "designers.html",
    styles: "styles.html",
    login: "login.html",
    register: "register.html",
    cart: "cart.html",
    checkout: "checkout.html",
    contact: "contact.html",
    about: "about.html",
    becomeDesigner: "become-designer.html",
    profile: "profile.html",
    orders: "orders.html",
    consultations: "my-consultations.html",
    addresses: "addresses.html",
    messages: "messages.html",
    workspace: "design-workspace.html",
    earnings: "earnings.html",
    logout: "home.html"
  };

  /* Django links replace the .html links (only the ones it sends) */
  if (CFG.links) {
    Object.keys(CFG.links).forEach(function (key) {
      if (!CFG.links[key]) return;
      if (key === "home") LINKS.home = { visitor: CFG.links.home, customer: CFG.links.home, designer: CFG.links.home };
      else LINKS[key] = CFG.links[key];
    });
  }

  /* Badge numbers
     cart: counted from the cart saved by shop.js ("nestroCart")
     messages: from Django (NESTRO_CONFIG.messagesCount); 0 = no badge */
  var CART_KEY = "nestroCart";
  var serverCart = typeof CFG.cartCount === "number" ? CFG.cartCount : null; /* from Django */
  function cartCount() {
    if (serverCart !== null) return serverCart;
    try {
      var cart = JSON.parse(localStorage.getItem(CART_KEY)) || [];
      return cart.reduce(function (n, item) { return n + (Number(item.qty) || 1); }, 0);
    } catch (e) { return 0; }
  }
  var COUNTS = {
    cart: cartCount(),
    messages: typeof CFG.messagesCount === "number" ? CFG.messagesCount :0
  };

  /*  2. ICONS (inline SVG, white on the dark header)  */
  var ICONS = {
    sofa:
      '<svg viewBox="0 0 31 26" width="31" height="26" fill="none" aria-hidden="true">' +
        '<path d="M5 11V4.5A3.5 3.5 0 0 1 8.5 1h14A3.5 3.5 0 0 1 26 4.5V11" stroke="currentColor" stroke-width="2.4"/>' +
        '<path d="M2.5 11h4.5v5h17v-5h4.5v9.5h-26z" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/>' +
        '<path d="M5 20.5V25M26 20.5V25" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' +
      "</svg>",
    search:
      '<svg viewBox="0 0 36 36" width="36" height="36" fill="none" aria-hidden="true">' +
        '<circle cx="15" cy="15" r="12" stroke="currentColor" stroke-width="2.2"/>' +
        '<path d="M24 24l10 10" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>' +
      "</svg>",
    cart:
      '<svg viewBox="0 0 34 30" width="34" height="30" fill="currentColor" aria-hidden="true">' +
        '<path d="M0 2.2C0 1 .9 0 2 0h3.2c1 0 1.8.7 2 1.6L7.7 4H32c1.3 0 2.2 1.2 1.9 2.4l-2.6 10.4c-.2.9-1 1.6-2 1.6H10.6l.6 2.6H29c1.1 0 2 .9 2 2s-.9 2-2 2H9.6c-1 0-1.8-.7-2-1.6L3.6 4.4H2c-1.1 0-2-.9-2-2.2z"/>' +
        '<circle cx="12" cy="27" r="3"/><circle cx="27" cy="27" r="3"/>' +
      "</svg>",
    user:
      '<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">' +
        '<circle cx="20" cy="20" r="20" fill="currentColor"/>' +
        '<circle cx="20" cy="15" r="6.5" fill="var(--icon-cut, #4a3b2e)"/>' +
        '<path d="M8 32.5c2.4-5.2 7-7.5 12-7.5s9.6 2.3 12 7.5A16.9 16.9 0 0 1 20 37a16.9 16.9 0 0 1-12-4.5z" fill="var(--icon-cut, #4a3b2e)"/>' +
      "</svg>",
       messages:
      '<svg viewBox="0 0 24 26" width="26" height="28" fill="currentColor" aria-hidden="true">' +
        '<path d="M12 0a1.6 1.6 0 0 0-1.6 1.6v.9A8 8 0 0 0 4 10.4v5.4L1.6 19.4A1.2 1.2 0 0 0 2.6 21h18.8a1.2 1.2 0 0 0 1-1.6L20 15.8v-5.4a8 8 0 0 0-6.4-7.9v-.9A1.6 1.6 0 0 0 12 0z"/>' +
        '<path d="M8.6 22.4h6.8a3.4 3.4 0 0 1-6.8 0z"/>' +
      "</svg>",
    arrowRight:
      '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" aria-hidden="true">' +
        '<path d="M3 10h14M11 4l6 6-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
      "</svg>"
  };

  /* Account-menu icons (profile dropdow) */
  var MENU_ICONS = {
    profile:
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">' +
        '<circle cx="12" cy="7.5" r="4"/><path d="M4 21c.8-4.2 4-6.5 8-6.5s7.2 2.3 8 6.5" stroke-linecap="round"/></svg>',
    orders:
      '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2"><path stroke-linecap="round" d="M11.029 2.54a2 2 0 0 1 1.942 0l7.515 4.174a1 1 0 0 1 .514.874v8.235a2 2 0 0 1-1.029 1.749l-7 3.888a2 2 0 0 1-1.942 0l-7-3.889A2 2 0 0 1 3 15.824V7.588a1 1 0 0 1 .514-.874z"/><path stroke-linecap="round" d="m7.5 4.5l9 5V13M6 12.328L9 14"/><path d="m3 7l9 5m0 0l9-5m-9 5v9.5"/></g></svg>',
    consultations:
      '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" aria-hidden="true"><path fill="currentColor" d="M20 8h-3V4c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v8c0 1.1.9 2 2 2h1v2c0 .38.21.72.55.89c.14.07.29.11.45.11c.21 0 .42-.07.6-.2L9 15v2c0 1.1.9 2 2 2h3.67l3.73 2.8c.18.13.39.2.6.2c.15 0 .31-.04.45-.11A1 1 0 0 0 20 21v-2c1.1 0 2-.9 2-2v-7c0-1.1-.9-2-2-2M6 12H4V4h11v8h-5c-.12 0-.24.03-.35.07c-.04.02-.07.04-.11.06c-.05.02-.09.04-.14.07L7 14v-1c0-.55-.45-1-1-1m14 5h-1c-.55 0-1 .45-1 1v1l-2.4-1.8a1 1 0 0 0-.6-.2h-4v-3h4c1.1 0 2-.9 2-2v-2h3z"/></svg>',
    addresses:
      '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" aria-hidden="true"><path fill="currentColor" d="M6 8.44c-.02 5.1 5.17 9.18 5.39 9.35c.18.14.4.21.61.21s.43-.07.61-.21c.22-.17 5.41-4.25 5.39-9.35C18 4.89 15.31 2 12 2S6 4.89 6 8.44m10 0c.01 3.19-2.74 6.08-4 7.24c-1.26-1.15-4.01-4.04-4-7.24C8 5.99 9.79 4 12 4s4 1.99 4 4.44"/><path fill="currentColor" d="M12 6a2 2 0 1 0 0 4a2 2 0 1 0 0-4m6.02 8.73c-.4.64-.84 1.23-1.27 1.76C18.88 16.97 20 17.68 20 18c0 .51-2.75 2-8 2s-8-1.49-8-2c0-.32 1.12-1.03 3.25-1.51c-.43-.53-.86-1.12-1.27-1.76C3.66 15.37 2 16.44 2 18c0 2.75 5.18 4 10 4s10-1.25 10-4c0-1.56-1.67-2.63-3.98-3.27"/></svg>',
    become:
      '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2"><path d="M21.0237 7.6904L9.8567 18.8573L2 22L5.1427 14.1433L16.3096 2.9763C16.9348 2.3512 17.7826 2 18.6667 2C19.5507 2 20.3986 2.3512 21.0237 2.9763C21.6488 3.6014 22 4.4493 22 5.3333C22 6.2174 21.6488 7.0652 21.0237 7.6904ZM15.0638 4.2222L19.7778 8.9362"/><path fill="currentColor" d="M5.5492 1.3739L6.4196 3.5804L8.6261 4.4508C8.8518 4.5397 9 4.7576 9 5C9 5.2424 8.8518 5.4603 8.6261 5.5492L6.4196 6.4196L5.5492 8.6261C5.4603 8.8518 5.2424 9 5 9C4.7576 9 4.5397 8.8518 4.4508 8.6261L3.5804 6.4196L1.3739 5.5492C1.1482 5.4603 1 5.2424 1 5C1 4.7576 1.1482 4.5397 1.3739 4.4508L3.5804 3.5804L4.4508 1.3739C4.5397 1.1482 4.7576 1 5 1C5.2424 1 5.4603 1.1482 5.5492 1.3739ZM19.8433 17.2337L20.3873 18.6127L21.7663 19.1567C21.9074 19.2123 22 19.3485 22 19.5C22 19.6515 21.9074 19.7877 21.7663 19.8433L20.3873 20.3873L19.8433 21.7663C19.7877 21.9074 19.6515 22 19.5 22C19.3485 22 19.2123 21.9074 19.1567 21.7663L18.6127 20.3873L17.2337 19.8433C17.0926 19.7877 17 19.6515 17 19.5C17 19.3485 17.0926 19.2123 17.2337 19.1567L18.6127 18.6127L19.1567 17.2337C19.2123 17.0926 19.3485 17 19.5 17C19.6515 17 19.7877 17.0926 19.8433 17.2337Z" stroke="none"/></g></svg>',
    logout:
      '<svg viewBox="0 0 20 20" width="26" height="26" fill="none" aria-hidden="true"><g fill="currentColor" fill-rule="evenodd" clip-rule="evenodd"><path d="M15.027 7.232a1 1 0 0 1 1.408.128l2.083 2.5a1 1 0 0 1-1.536 1.28l-2.083-2.5a1 1 0 0 1 .128-1.408"/><path d="M15.027 13.768a1 1 0 0 1-.129-1.408l2.084-2.5a1 1 0 1 1 1.536 1.28l-2.083 2.5a1 1 0 0 1-1.408.128"/><path d="M17.5 10.5a1 1 0 0 1-1 1H10a1 1 0 1 1 0-2h6.5a1 1 0 0 1 1 1M3 3.5a1 1 0 0 1 1-1h9a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1m0 14a1 1 0 0 1 1-1h9a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1"/><path d="M13 2.5a1 1 0 0 1 1 1v4a1 1 0 1 1-2 0v-4a1 1 0 0 1 1-1m0 10a1 1 0 0 1 1 1v4a1 1 0 1 1-2 0v-4a1 1 0 0 1 1-1m-9-10a1 1 0 0 1 1 1v14a1 1 0 1 1-2 0v-14a1 1 0 0 1 1-1"/></g></svg>'
  };

  /*  SOCIAL (footer)  */
  var SOCIAL = [
    { label: "Facebook", href: "#",
      icon: '<svg viewBox="0 0 32 32" width="32" height="32" fill="none" aria-hidden="true"><rect x="1" y="1" width="30" height="30" rx="2" stroke="currentColor" stroke-width="1.6"/><path d="M20.5 31V19h3.6l.5-4h-4.1v-2.6c0-1.2.4-2 2.1-2h2.2V6.9c-.4 0-1.7-.2-3.2-.2-3.2 0-5.4 1.9-5.4 5.5V15H13v4h3.2v12" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>' },
    { label: "Instagram", href: "#",
      icon: '<svg viewBox="0 0 32 32" width="31" height="31" fill="none" aria-hidden="true"><rect x="2" y="2" width="28" height="28" rx="8" stroke="currentColor" stroke-width="2.6"/><circle cx="16" cy="16" r="6.5" stroke="currentColor" stroke-width="2.6"/><circle cx="24" cy="8" r="1.8" fill="currentColor"/></svg>' },
    { label: "X", href: "#",
      icon: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true"><path d="M2 2h6.2l13.8 20h-6.2zM3.5 22l7.8-8.8M20.5 2l-7.3 8.2" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>' },
    { label: "WhatsApp", href: "#",
      icon: '<svg viewBox="0 0 28 28" width="27" height="27" fill="none" aria-hidden="true"><path d="M14 2.2A11.8 11.8 0 0 0 3.9 20l-1.6 5.8 6-1.6A11.8 11.8 0 1 0 14 2.2z" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/><path d="M10.2 8.3c-.4 0-.9.1-1.2.6-.4.5-1.2 1.4-1.2 3.3s1.3 3.8 1.5 4c.2.3 2.6 4.1 6.4 5.6 3.2 1.2 3.8 1 4.5.9.7-.1 2.2-.9 2.5-1.8.3-.9.3-1.6.2-1.8-.1-.2-.3-.3-.7-.5l-2.4-1.2c-.3-.1-.6-.2-.8.2l-1.1 1.4c-.2.2-.4.3-.8.1-.4-.2-1.5-.6-2.9-1.8-1.1-1-1.8-2.1-2-2.5-.2-.4 0-.6.2-.8l.6-.7c.2-.2.3-.4.4-.7.1-.3 0-.5 0-.7l-1.1-2.6c-.3-.7-.6-.7-.8-.7z" fill="currentColor"/></svg>' },
    { label: "LinkedIn", href: "#",
      icon: '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><rect x="1" y="8" width="4.6" height="14"/><circle cx="3.3" cy="3.6" r="2.6"/><path d="M8.6 8h4.4v2c.7-1.3 2.4-2.4 4.7-2.4 4.6 0 5.3 3 5.3 6.8V22h-4.6v-6.8c0-1.7 0-3.8-2.3-3.8s-2.7 1.8-2.7 3.7V22H8.6z"/></svg>' }
  ];

  /* - Small helpers */
  function homeLink(type) {
    return LINKS.home[type] || LINKS.home.visitor;
  }

  function navLink(key, label, active, type) {
    var href = key === "home" ? homeLink(type) : LINKS[key];
    var isActive = key === active;
    return '<a class="site-nav__link' + (isActive ? " is-active" : "") + '" href="' + href + '"' +
      (isActive ? ' aria-current="page"' : "") + ">" + label + "</a>";
  }

  function badge(n, mod) {
    return n ? '<span class="icon-badge' + (mod ? " icon-badge--" + mod : "") + '">' + n + "</span>" : "";
  }

  function logo(type, cls) {
    return '<a class="' + cls + '" href="' + homeLink(type) + '" aria-label="Nestro Home — home page">' +
      ICONS.sofa + '<span class="brand">Nestro Home</span></a>';
  }

  /*  Header parts  */
  function searchBlock() {
    return '<div class="header-search">' +
      '<button class="icon-btn header-search__toggle" type="button" aria-label="Search" aria-expanded="false" aria-controls="header-search-bar">' +
        ICONS.search +
      "</button>" +
      '<form class="header-search__bar" id="header-search-bar" role="search" action="' + LINKS.shop + '" hidden>' +
        '<label class="visually-hidden" for="header-search-input">Search products</label>' +
        '<input class="header-search__input" id="header-search-input" name="search" type="search" placeholder="Search furniture, rooms, designers…" autocomplete="off">' +
        '<button class="header-search__submit" type="submit">Search</button>' +
      "</form>" +
    "</div>";
  }

  function cartLink() {
    var n = cartCount();
    return '<a class="icon-btn header-cart" href="' + LINKS.cart + '" aria-label="Cart, ' + n + ' items">' +
      ICONS.cart +
      '<span class="icon-badge" data-cart-count' + (n ? "" : " hidden") + ">" + (n > 99 ? "99+" : n) + "</span>" +
    "</a>";
  }

  /* Logged in with Django: every cart change is also saved in the database (NESTRO_CONFIG.api.cartSave) */
  var CART_DIRTY = "nestro.cartDirty";
  var cartSending = false;
  var cartSent = null;
  try { if (!localStorage.getItem(CART_DIRTY)) cartSent = localStorage.getItem(CART_KEY) || "[]"; } catch (e) { /* ignore */ }

  function syncCart() {
    var url = CFG.api && CFG.api.cartSave;
    if (!url || cartSending) return;
    var raw;
    try {
      raw = localStorage.getItem(CART_KEY) || "[]";
      if (raw === cartSent) return;
      localStorage.setItem(CART_DIRTY, "1");
    } catch (e) { return; }
    cartSending = true;
    fetch(url, {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      headers: { "Content-Type": "application/json", "X-CSRFToken": CFG.csrfToken || "" },
      body: '{"items":' + raw + "}"
    }).then(function (r) {
      cartSending = false;
      if (!r.ok) return;                 /* tried again on the next page */
      cartSent = raw;
      if ((localStorage.getItem(CART_KEY) || "[]") === raw) localStorage.removeItem(CART_DIRTY);
      else syncCart();
    }).catch(function () { cartSending = false; });
  }

  /* Update the cart number on the page (after Add to Cart, or from another tab) */
  function refreshCart(count) {
    if (typeof count !== "number") count = cartCount();
    else if (serverCart !== null) serverCart = count;
    COUNTS.cart = count;
    syncCart();
    document.querySelectorAll("[data-cart-count]").forEach(function (el) {
      el.textContent = count > 99 ? "99+" : count;
      el.hidden = count === 0;
      var link = el.closest(".header-cart");
      if (link) link.setAttribute("aria-label", "Cart, " + count + " items");
    });
  }
  document.addEventListener("nestro:cart-updated", function (e) {
    refreshCart(e.detail && typeof e.detail.count === "number" ? e.detail.count : undefined);
  });
  window.addEventListener("storage", function (e) { if (e.key === CART_KEY) refreshCart(); });
  window.addEventListener("pageshow", function () { refreshCart(); }); // back button

  function messagesLink() {
    return '<a class="icon-btn header-messages" href="' + LINKS.messages + '" aria-label="Notifications, ' + COUNTS.messages + ' unread">' +
      ICONS.messages + badge(COUNTS.messages, "red") + "</a>";
  }

  /* Account menu  */
  function accountMenu(type) {
    var items = [
      { key: "profile", label: "My Profile", href: LINKS.profile, icon: MENU_ICONS.profile },
      { key: "orders", label: "My Orders", href: LINKS.orders, icon: MENU_ICONS.orders },
      { key: "consultations", label: "My Consultations", href: LINKS.consultations, icon: MENU_ICONS.consultations },
      { key: "addresses", label: "My Addresses", href: LINKS.addresses, icon: MENU_ICONS.addresses }
    ];
    if (type === "customer") {
      items.push({ key: "become", label: "Become a designer", href: LINKS.becomeDesigner, icon: MENU_ICONS.become, small: true });
    }
    items.push({ key: "logout", label: "Log out", href: LINKS.logout, icon: MENU_ICONS.logout, danger: true });

    return '<div class="account">' +
      '<button class="icon-btn account__toggle" type="button" aria-label="My account" aria-haspopup="true" aria-expanded="false" aria-controls="account-menu">' +
        ICONS.user + '<span class="account__dot" data-account-dot hidden></span>' +
      "</button>" +
      '<ul class="account__menu" id="account-menu" hidden>' +
        items.map(function (it) {
          /* Django: log out must be a POST form with the CSRF token */
          if (it.key === "logout" && CFG.csrfToken) {
            return '<li><form method="post" action="' + it.href + '" style="margin:0">' +
              '<input type="hidden" name="csrfmiddlewaretoken" value="' + CFG.csrfToken + '">' +
              '<button type="submit" class="account__item account__item--danger" data-logout ' +
                'style="width:100%;background:none;border:0;font:inherit;text-align:left;cursor:pointer">' +
                it.icon + "<span>" + it.label + "</span></button></form></li>";
          }
          return '<li><a class="account__item' + (it.danger ? " account__item--danger" : "") +
            (it.small ? " account__item--small" : "") + '" href="' + it.href + '"' +
            (it.key === "logout" ? ' data-logout' : "") + ">" +
            (it.key === "consultations" ? '<span class="account__item-dot" data-consultations-dot hidden></span>' : "") +
            (it.key === "become" ? '<span class="account__item-dot" data-application-dot hidden></span>' : "") +
            it.icon + "<span>" + it.label + "</span></a></li>";
        }).join("") +
      "</ul>" +
    "</div>";
  }

  /*  Header */
  function headerActions(type, opts) {
    var search = opts.search ? searchBlock() : "";

    if (type === "customer") {
      return search + accountMenu("customer") + cartLink();
    }
    if (type === "designer") {
      return messagesLink() +
        '<a class="pill-btn pill-btn--workspace" href="' + LINKS.workspace + '">Design Workspace</a>' +
        search + accountMenu("designer") + cartLink();
    }
    /* visitor */
    return search +
      '<a class="pill-btn pill-btn--login" href="' + LINKS.login + '">Login</a>' +
      '<a class="pill-btn pill-btn--signup" href="' + LINKS.register + '">Sign up</a>' +
      cartLink();
  }

  function renderHeader(type, opts) {
    return '<header class="site-header site-header--' + type + (opts.overlay ? " site-header--overlay" : "") + '">' +
      '<div class="site-header__inner">' +
        '<div class="site-header__brand">' + logo(type, "site-header__logo") + "</div>" +
        '<nav class="site-nav" aria-label="Main">' +
          navLink("home", "Home", opts.active, type) +
          navLink("shop", "Shop", opts.active, type) +
          navLink("consultation", "Get Consultation", opts.active, type) +
          navLink("designers", "Designers", opts.active, type) +
          navLink("styles", "Styles", opts.active, type) +
        "</nav>" +
        '<div class="site-header__actions">' + headerActions(type, opts) + "</div>" +
      "</div>" +
    "</header>";
  }

  /*  Footer: same design, the link lists change per user  */
  var FOOTER_LINKS = {
    visitor: [
     [["Home", "home"], ["Shop", LINKS.shop], ["Get Consultation", LINKS.consultation], ["Designers", LINKS.designers], ["Become a Designer", LINKS.login + "?next=" + LINKS.becomeDesigner]],
      [["Register/Login", LINKS.login], ["My Cart", LINKS.cart], ["Contact Us", LINKS.contact], ["About Us", LINKS.about]]
    ],
    customer: [
      [["Home", "home"], ["Shop", LINKS.shop], ["Get Consultation", LINKS.consultation], ["Designers", LINKS.designers], ["Become a Designer", LINKS.becomeDesigner]],
      [["My Orders", LINKS.orders], ["My Cart", LINKS.cart], ["Contact Us", LINKS.contact], ["About Us", LINKS.about]]
    ],
    designer: [
      [["Home", "home"], ["Shop", LINKS.shop], ["Get Consultation", LINKS.consultation], ["Designers", LINKS.designers], ["Earnings and Payouts", LINKS.earnings]],
      [["My Cart", LINKS.cart], ["My Orders", LINKS.orders], ["Design Workspace", LINKS.workspace], ["Contact Us", LINKS.contact], ["About Us", LINKS.about]]
    ]
  };

  function renderFooter(type) {
    var cols = FOOTER_LINKS[type] || FOOTER_LINKS.visitor;
    return '<footer class="site-footer">' +
      '<div class="site-footer__inner">' +
        logo(type, "site-footer__logo") +
        '<nav class="site-footer__links" aria-label="Footer">' +
          cols.map(function (col) {
            return '<ul class="site-footer__col">' +
              col.map(function (l) {
                var href = l[1] === "home" ? homeLink(type) : l[1];
                return '<li><a href="' + href + '">' + l[0] + "</a></li>";
              }).join("") +
            "</ul>";
          }).join("") +
        "</nav>" +
        '<p class="site-footer__copy">Copyright © 2026 Nestro.com. All rights reserved.</p>' +
        '<div class="site-footer__social">' +
          '<p class="site-footer__social-title">Follow Our Social Media Pages</p>' +
          '<ul class="site-footer__icons">' +
            SOCIAL.map(function (s) {
              return '<li><a href="' + s.href + '" aria-label="' + s.label + '">' + s.icon + "</a></li>";
            }).join("") +
          "</ul>" +
          '<img class="site-footer__img" src="' + STATIC + 'assets/images/home/footer-chairs.jpg" width="384" height="288" alt="">' +
        "</div>" +
      "</div>" +
    "</footer>";
  }

  
  function setupAccountMenu(root) {
    var toggle = root.querySelector(".account__toggle");
    var menu = root.querySelector(".account__menu");
    if (!toggle || !menu) return;

    function open() {
      menu.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
    }
    function close() {
      menu.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
    }

    toggle.addEventListener("click", function (e) {
      e.stopPropagation();
      if (menu.hidden) open(); else close();
    });
    document.addEventListener("click", function (e) {
      if (!menu.hidden && !root.querySelector(".account").contains(e.target)) close();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !menu.hidden) {
        close();
        toggle.focus();
      }
    });
  }

  function setupSearch(root) {
    var toggle = root.querySelector(".header-search__toggle");
    var bar = root.querySelector(".header-search__bar");
    if (!toggle || !bar) return;
    var input = bar.querySelector("input");

    toggle.addEventListener("click", function (e) {
      e.stopPropagation();
      var willOpen = bar.hidden;
      bar.hidden = !willOpen;
      toggle.setAttribute("aria-expanded", String(willOpen));
      if (willOpen) input.focus();
    });
    document.addEventListener("click", function (e) {
      if (!bar.hidden && !root.querySelector(".header-search").contains(e.target)) {
        bar.hidden = true;
        toggle.setAttribute("aria-expanded", "false");
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !bar.hidden) {
        bar.hidden = true;
        toggle.setAttribute("aria-expanded", "false");
        toggle.focus();
      }
    });
  }

  var ROLES = ["visitor", "customer", "designer"];
  var STORAGE_KEY = "nestroRole";

  function cleanRole(r) {
    r = String(r || "").toLowerCase();
    return ROLES.indexOf(r) > -1 ? r : "";
  }

  function saveRole(r) {
    try {
      if (r === "visitor") localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, r);
    } catch (e) { /* storage blocked: role lasts for this page only */ }
  }

  function getRole() {
    /* Django tells who is logged in */
    if (cleanRole(CFG.role)) return cleanRole(CFG.role);
    var fromUrl = cleanRole(new URLSearchParams(location.search).get("role"));
    if (fromUrl) {
      saveRole(fromUrl);
      return fromUrl;
    }
    try {
      return cleanRole(localStorage.getItem(STORAGE_KEY)) || "visitor";
    } catch (e) {
      return "visitor";
    }
  }

  var ROLE = getRole();
  document.documentElement.setAttribute("data-role", ROLE);

  /* Which account is logged in (until the login API is connected): every registered account
     keeps its own orders, consultations, addresses and reviews, saved under its email.
     "" = demo account (sample data) or visitor. */
  var DEMO_EMAILS = ["sarah345@gmail.com", "designer@nestro.com"];
  function getAccountId() {
    if (ROLE === "visitor") return "";
    if (CFG.userId) return "user-" + CFG.userId;   /* logged in with Django */
    try {
      var s = JSON.parse(localStorage.getItem("nestro.mockSession"));
      return s && s.email && s.role === ROLE && DEMO_EMAILS.indexOf(s.email) < 0 ? s.email : "";
    } catch (e) { return ""; }
  }
  var ACCOUNT_ID = getAccountId();
  var ACCOUNT_KEY = "nestro.account." + (ACCOUNT_ID || ROLE);

   function applyRoleVisibility() {
    document.querySelectorAll("[data-hide-for]").forEach(function (el) {
      el.hidden = el.getAttribute("data-hide-for").split(/\s+/).indexOf(ROLE) > -1;
    });
    document.querySelectorAll("[data-only-for]").forEach(function (el) {
      el.hidden = el.getAttribute("data-only-for").split(/\s+/).indexOf(ROLE) === -1;
    });

    document.querySelectorAll("a[data-needs-login]").forEach(function (a) {
      if (!a.dataset.target) a.dataset.target = a.getAttribute("href");
      a.setAttribute("href", ROLE === "visitor"
        ? LINKS.login + "?next=" + encodeURIComponent(a.dataset.target)
        : a.dataset.target);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyRoleVisibility);
  } else {
    applyRoleVisibility();
  }

  /* Log out → back to visitor (also ends the login session of common.js) */
  document.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest("[data-logout]")) {
      saveRole("visitor");
      try { localStorage.removeItem("nestro.mockSession"); } catch (err) { /* ignore */ }
    }
  });

  /* "Become a designer" application of the current user:
     { id, status: "pending" | "rejected" | "approved", sentAt, reason } or null.
     Django: NESTRO_CONFIG.application (nestro_config.html). Until NESTRO_CONFIG.designerApplicationUrl
     exists, a sent application is kept in this browser only.
     Try the screens: add ?application=pending | rejected | approved | none to a page link. */
  var USER_KEY = CFG.userId || ACCOUNT_ID || ROLE;
  var APPLICATION_KEY = "nestro.designerApplication." + USER_KEY;
  var APPLICATION_SEEN_KEY = "nestro.applicationSeen." + USER_KEY;

  function getApplication() {
    if (ROLE === "visitor") return null;
    if (!CFG.designerApplicationUrl) {
      try {
        var saved = JSON.parse(localStorage.getItem(APPLICATION_KEY));
        /* the database wins, unless a newer application was sent from this browser */
        if (saved && saved.status && !(CFG.application && new Date(CFG.application.sentAt) >= new Date(saved.sentAt))) return saved;
      } catch (e) { /* ignore */ }
    }
    return CFG.application || null;
  }
  function saveApplication(data) {
    if (CFG.designerApplicationUrl) return;
    try {
      if (data) localStorage.setItem(APPLICATION_KEY, JSON.stringify(data));
      else localStorage.removeItem(APPLICATION_KEY);
    } catch (e) { /* ignore */ }
  }
  function applicationMark(a) { return a.status + ":" + (a.id || a.sentAt || ""); }
  function isApplicationSeen() {
    var a = getApplication();
    try { return !a || localStorage.getItem(APPLICATION_SEEN_KEY) === applicationMark(a); } catch (e) { return false; }
  }
  /* the red dot is gone from the next page on */
  function setApplicationSeen() {
    var a = getApplication();
    try { if (a) localStorage.setItem(APPLICATION_SEEN_KEY, applicationMark(a)); } catch (e) { /* ignore */ }
  }
  function hasApplicationAlert() {
    var a = getApplication();
    return ROLE === "customer" && !!a && a.status === "rejected" && !isApplicationSeen();
  }

  (function () {
    var status = new URLSearchParams(location.search).get("application");
    /* a user who is really logged in (Django) always sees the status from the database */
    if (!status || ROLE === "visitor" || (CFG.userId && status !== "none")) return;
    if (status === "none") saveApplication(null);
    if (["pending", "rejected", "approved"].indexOf(status) < 0) return;
    var now = new Date().toISOString();
    saveApplication({ status: status, sentAt: now, reason: status === "rejected"
      ? "The uploaded Professional Registration document is expired (2024). Please upload a valid 2026 Syndicate membership certificate and resubmit." : "" });
  })();

  /* Red dot on the account icon and on "My Consultations":
     a consultation was accepted / declined or the designer sent terms.
     Django: NESTRO_CONFIG.consultationAlerts; static pages: localStorage (account.js) */
  function alertCount() {
    if (typeof CFG.consultationAlerts === "number") return CFG.consultationAlerts;
    try {
      var saved = localStorage.getItem("nestroConsultationAlerts");
      if (saved !== null) return Number(saved) || 0;
      /* no count saved yet: read the account data directly (account.js) */
      var data = JSON.parse(localStorage.getItem(ACCOUNT_KEY));
      return data && Array.isArray(data.consultations)
        ? data.consultations.filter(function (c) { return c.unread; }).length : 0;
    } catch (e) { return 0; }
  }
  function refreshAlerts(n) {
    if (typeof n !== "number") n = alertCount();
    if (ROLE === "visitor") n = 0;
    var application = hasApplicationAlert();
    document.querySelectorAll("[data-account-dot]").forEach(function (el) { el.hidden = n === 0 && !application; });
    document.querySelectorAll("[data-consultations-dot]").forEach(function (el) { el.hidden = n === 0; });
    document.querySelectorAll("[data-application-dot]").forEach(function (el) { el.hidden = !application; });
    document.querySelectorAll(".account__toggle").forEach(function (b) {
      b.setAttribute("aria-label", "My account" + (n ? ", " + n + " new consultation update" + (n > 1 ? "s" : "") : "") +
        (application ? ", new designer application update" : ""));
    });
  }
  document.addEventListener("nestro:alerts-updated", function (e) {
    refreshAlerts(e.detail && typeof e.detail.consultations === "number" ? e.detail.consultations : undefined);
  });
  window.addEventListener("storage", function (e) { if (e.key === "nestroConsultationAlerts") refreshAlerts(); });

  /* type="visitor|customer|designer" forces a type; no type = current user */
  function typeOf(el) {
    return cleanRole(el.getAttribute("type")) || ROLE;
  }

  if (!customElements.get("site-header")) {
    customElements.define("site-header", class extends HTMLElement {
      connectedCallback() {
        if (this._done) return;
        this._done = true;
        /* <site-header minimal>: logo only (error and status pages) */
        if (this.hasAttribute("minimal")) {
          this.innerHTML = '<header class="site-header site-header--minimal"><div class="site-header__inner">' +
            logo(typeOf(this), "site-header__logo") + "</div></header>";
          return;
        }
        this.innerHTML = renderHeader(typeOf(this), {
          active: this.getAttribute("active") || "",
          overlay: this.hasAttribute("overlay"),
          search: this.hasAttribute("search")
        });
        setupAccountMenu(this);
        setupSearch(this);
        refreshAlerts();
      }
    });
  }

  if (!customElements.get("site-footer")) {
    customElements.define("site-footer", class extends HTMLElement {
      connectedCallback() {
        if (this._done) return;
        this._done = true;
        this.innerHTML = renderFooter(typeOf(this));
      }
    });
  }

  /* Other scripts can use the same arrow icon / links */
  window.NestroLayout = {
    LINKS: LINKS,
    ICONS: ICONS,
    homeLink: homeLink,
    role: ROLE,
    accountId: ACCOUNT_ID,
    accountKey: ACCOUNT_KEY,
    /* "Become a designer" application: get(), save(data), isSeen(), setSeen() */
    application: { get: getApplication, save: saveApplication, isSeen: isApplicationSeen, setSeen: setApplicationSeen },
    /* NestroLayout.refreshCart() → re-reads the cart and updates the number */
    refreshCart: refreshCart,
    cartCount: cartCount,
    /* call after a successful login, e.g. NestroLayout.setRole("designer") */
    setRole: function (r) {
      r = cleanRole(r);
      if (r) saveRole(r);
    }
  };
})();

(function () {
  "use strict";

  var MAX_RESULTS = 6;
  var DELAY = 250;
  var CFG = window.NESTRO_CONFIG || {};
  var LINKS = CFG.links || {};
  var SHOP = LINKS.shop || "shop.html";
  var PRODUCT = LINKS.product || "product.html";

  /*  styles for the results list  */
  var css =
    ".header-search__bar{width:440px}" +
    ".header-search__results{max-height:420px;margin:8px 0 0;padding:0;list-style:none;overflow-y:auto;flex-basis:100%}" +
    ".header-search__bar{flex-wrap:wrap}" +
    ".header-search__result{display:flex;align-items:center;gap:12px;padding:8px;border-radius:8px;color:#000;text-decoration:none}" +
    ".header-search__result img{flex:none;width:48px;height:48px;border-radius:6px;object-fit:cover}" +
    ".header-search__results .is-active .header-search__result,.header-search__result:hover{background:#f4e6db}" +
    ".header-search__text{display:flex;flex-direction:column;min-width:0}" +
    ".header-search__title{color:#604025;font:500 15px/22px Poppins,sans-serif}" +
    ".header-search__title mark{background:none;color:inherit;font-weight:700}" +
    ".header-search__sub{color:#5e5e5e;font:13px/19px Poppins,sans-serif}" +
    ".header-search__empty{padding:14px 8px;color:#5e5e5e;font:14px Poppins,sans-serif}" +
    ".header-search__all a{display:block;margin-top:4px;padding:10px 8px 4px;border-top:1px solid #eee;color:#604025;font:500 14px Poppins,sans-serif}" +
    ".header-search__all a:hover{text-decoration:underline}";
  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  /*  helpers */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* lower case + Arabic letter forms unified */
  function norm(s) {
    return (" " + String(s || "").toLowerCase() + " ")
      .replace(/[\u064B-\u0652\u0640]/g, "")
      .replace(/[\u0623\u0625\u0622]/g, "\u0627").replace(/\u0629/g, "\u0647").replace(/\u0649/g, "\u064A")
      .replace(/\s\u0627\u0644/g, " ")
      .replace(/&/g, "and").replace(/\s+/g, " ").trim();
  }

  function highlight(text, q) {
    var safe = esc(text);
    var w = esc(String(q).trim().split(/\s+/)[0].toLowerCase());
    var i = w ? safe.toLowerCase().indexOf(w) : -1;
    if (i < 0) return safe;
    return safe.slice(0, i) + "<mark>" + safe.slice(i, i + w.length) + "</mark>" + safe.slice(i + w.length);
  }

  /* Product page: in Django it exists only when nestro_config.html sends links.product.
     Until then a product result opens the Shop search for that product. */
  var HAS_PRODUCT_PAGE = !!LINKS.product || !window.NESTRO_CONFIG;

  function resultLink(r) {
    if (r.kind === "product" && !HAS_PRODUCT_PAGE) return SHOP + "?q=" + encodeURIComponent(r.title);
    if (r.href) return r.href;
    if (r.type === "category") return SHOP + "?room=" + encodeURIComponent(r.slug || r.id);
    return productLink(r.id);
  }

  /* "product.html?id=5" now, or Django "/product/{id}/" → "/product/5/" */
  function productLink(id) {
    return PRODUCT.indexOf("{id}") > -1
      ? PRODUCT.replace("{id}", encodeURIComponent(id))
      : PRODUCT + "?id=" + encodeURIComponent(id);
  }

  /* Without api.js: search the cards that are on the page */
  var ARABIC = {
    chair: "كرسي كراسي", bed: "سرير تخت نوم", sofa: "كنب كنبه", light: "اضاءه اناره ثريا",
    rug: "سجاد سجاده", outdoor: "حديقه خارجي", living: "معيشه صالون", dining: "سفره طعام",
    kitchen: "مطبخ", office: "مكتب", bedroom: "غرفه نوم"
  };

  function arabicWords(text) {
    var t = norm(text), extra = "";
    Object.keys(ARABIC).forEach(function (k) { if (t.indexOf(k) > -1) extra += " " + ARABIC[k]; });
    return extra;
  }

  function pageItems() {
    var items = [];
    document.querySelectorAll(".product-card").forEach(function (card) {
      var title = (card.querySelector(".product-card__title") || {}).textContent || "";
      var cat = (card.querySelector(".product-card__category") || {}).textContent || "";
      var price = (card.querySelector(".product-card__price ins") || {}).textContent || "";
      var img = card.querySelector("img");
      var btn = card.querySelector(".product-card__btn");
      items.push({ kind: "product", title: title, subtitle: cat + (price ? " · " + price : ""),
                   image: img ? img.getAttribute("src") : "", href: btn ? btn.getAttribute("href") : "",
                   words: title + " " + cat + arabicWords(title + " " + cat) });
    });
    document.querySelectorAll(".room-card").forEach(function (card) {
      var name = (card.querySelector(".room-card__name") || {}).textContent || "";
      var img = card.querySelector("img");
      items.push({ title: name, subtitle: "Room category", image: img ? img.getAttribute("src") : "",
                   href: card.getAttribute("href"), words: name + " room غرفه" + arabicWords(name) });
    });
    return items;
  }

  function searchPage(q) {
    var words = norm(q).split(" ").filter(Boolean);
    var found = pageItems().filter(function (it) {
      var hay = norm(it.words + " " + it.subtitle);
      return words.every(function (w) { return hay.indexOf(w) > -1; });
    });
    found.sort(function (a, b) {
      var ia = norm(a.title).indexOf(words[0]), ib = norm(b.title).indexOf(words[0]);
      return (ia === 0 ? 0 : ia > 0 ? 1 : 2) - (ib === 0 ? 0 : ib > 0 ? 1 : 2);
    });
    return Promise.resolve(found.slice(0, MAX_RESULTS));
  }

  function doSearch(q, signal) {
    if (window.NestroAPI && NestroAPI.search) return NestroAPI.search(q, MAX_RESULTS, signal);
    return searchPage(q);
  }

  /*  attach to the header search box  */
  function setup(bar) {
    if (bar.dataset.liveSearch) return;           /* only once */
    bar.dataset.liveSearch = "1";

    var input = bar.querySelector("input");
    if (!input) return;

    var list = document.createElement("ul");
    list.className = "header-search__results";
    list.id = "header-search-results";
    list.setAttribute("role", "listbox");
    list.hidden = true;
    bar.appendChild(list);

    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", list.id);

    var matches = [], active = -1, timer = null, controller = null, last = "";

    function hide() {
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      active = -1;
    }

    function show(q, results) {
      matches = results;
      active = -1;
      if (!results.length) {
        list.innerHTML = '<li class="header-search__empty">No results for “' + esc(q) + "”</li>";
      } else {
        list.innerHTML = results.map(function (r, i) {
          return '<li role="option" id="search-opt-' + i + '" aria-selected="false">' +
            '<a class="header-search__result" href="' + esc(resultLink(r)) + '" tabindex="-1">' +
              (r.image ? '<img src="' + esc(r.image) + '" alt="">' : "") +
              '<span class="header-search__text">' +
                '<span class="header-search__title">' + highlight(r.title, q) + "</span>" +
                (r.subtitle ? '<span class="header-search__sub">' + esc(r.subtitle) + "</span>" : "") +
              "</span></a></li>";
        }).join("") +
        '<li class="header-search__all"><a href="' + SHOP + "?q=" + encodeURIComponent(q) +
          '" tabindex="-1">See all results for “' + esc(q) + "”</a></li>";
      }
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
    }

    function run(q) {
      if (controller) controller.abort();
      controller = window.AbortController ? new AbortController() : null;
      last = q;
      doSearch(q, controller && controller.signal).then(function (res) {
        if (q === last) show(q, Array.isArray(res) ? res : []);
      }).catch(function (err) {
        if (err && err.name === "AbortError") return;
        if (q === last) show(q, []);
      });
    }

    function move(step) {
      if (!matches.length) return;
      active = (active + step + matches.length) % matches.length;
      list.querySelectorAll('[role="option"]').forEach(function (li, i) {
        li.setAttribute("aria-selected", String(i === active));
        li.classList.toggle("is-active", i === active);
      });
      input.setAttribute("aria-activedescendant", "search-opt-" + active);
    }

    input.addEventListener("input", function () {
      var q = input.value.trim();
      clearTimeout(timer);
      if (!q) { hide(); return; }
      timer = setTimeout(function () { run(q); }, DELAY);
    });

    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
      else if (e.key === "Enter" && active > -1 && matches[active]) {
        e.preventDefault();
        location.href = resultLink(matches[active]);
      }
    });

  
    bar.addEventListener("submit", function (e) {
      e.preventDefault();
      var q = input.value.trim();
      if (!q) return;
      clearTimeout(timer);
      location.href = SHOP + "?q=" + encodeURIComponent(q);
    }, true);
  }

  /* the header is drawn by layout.js → wait until it is there */
  function init() {
    document.querySelectorAll(".header-search__bar").forEach(setup);
  }
  init();
  new MutationObserver(init).observe(document.documentElement, { childList: true, subtree: true });
})();