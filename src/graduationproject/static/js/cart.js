/* Nestro Home — Cart page logic (needs layout.js loaded first)
   Uses from layout.js:
     NestroLayout.role         "visitor" | "customer" | "designer"
     NestroLayout.LINKS        login / shop / cart links (Django-ready)
     NestroLayout.refreshCart  updates the number on the header cart icon

   Cart data: the same localStorage key layout.js reads ("nestroCart"),
   an array of items with at least { id, price, qty }.

   Demo only (URL params, remove later):
     ?state=unavailable | price-changed | empty | default */
(function () {
  "use strict";

  var CART_KEY = "nestroCart";
  var CFG = window.NESTRO_CONFIG || {};
  var STATIC = CFG.staticUrl || "../";
  var L = window.NestroLayout || {};
  var LINKS = L.LINKS || {};
  var ROLE = L.role || "visitor";

  var LINK_SHOP = LINKS.shop || "shop.html";
  var LINK_LOGIN = LINKS.login || "login.html";
  var LINK_CART = LINKS.cart || "cart.html";
  var LINK_CHECKOUT = LINKS.checkout || (CFG.links && CFG.links.checkout) || "checkout.html";
  var LINK_PRODUCT = LINKS.product || (CFG.links && CFG.links.product) || "product.html";

  /* "product.html?id=5" now, or Django "/product/{id}/" → "/product/5/" */
  function productLink(id) {
    return LINK_PRODUCT.indexOf("{id}") > -1
      ? LINK_PRODUCT.replace("{id}", encodeURIComponent(id))
      : LINK_PRODUCT + "?id=" + encodeURIComponent(id);
  }

  /*  demo data  */
  function demoCart() {
    var img = STATIC + "assets/images/cart/";
    return [
      { id: "LR-SSS-9342", name: "Soft Summer Sofa", category: "Sofas & Loveseats", material: "Fabric", color: "Beige", shape: "Armchair", price: 700, qty: 1, image: img + "sofa.jpg" },
      { id: "LR-SST-9437", name: "Soft Summer Table", category: "Living Tables", material: "Wood", color: "Dark Brown", shape: "Circle", price: 260, qty: 1, image: img + "table.jpg" },
      { id: "LR-SST-8975", name: "Soft Summer TV Unit", category: "TV & Media units", material: "Wood", color: "Dark Brown", shape: "Rounded", price: 320, qty: 1, image: img + "tv-unit.jpg" },
      { id: "LR-CML-2578", name: "Cozy Moment Lighting", category: "Lighting", material: "Metal", color: "Brown", shape: "Circle", price: 140, qty: 2, image: img + "lighting.jpg" }
    ];
  }

  /*  state  */
  var items = load();
  var scenario = new URLSearchParams(location.search).get("state");
  if (scenario && !CFG.userId) {
    items = scenario === "empty" ? [] : demoCart();
    if (scenario === "unavailable") items[1].available = false;
    if (scenario === "price-changed") { items[1].oldPrice = 260; items[1].price = 240; }
    save();
  }

  function load() {
    try {
      var data = JSON.parse(localStorage.getItem(CART_KEY));
      return Array.isArray(data) ? data : [];
    } catch (e) { return []; }
  }
  function save() {
    try { localStorage.setItem(CART_KEY, JSON.stringify(items)); } catch (e) { /* storage blocked */ }
    if (L.refreshCart) L.refreshCart();
  }

  var API = CFG.api || {};
  function removeLine(raw) {
    var next = items.filter(function (it) { return it !== raw; });
    var serverCall = API.cartRemove
      ? fetch(API.cartRemove, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRFToken": CFG.csrfToken || "" },
          body: JSON.stringify({ product_id: f(raw).id, color: raw.color || "", material: raw.material || "", shape: raw.shape || "" })
        }).then(function (r) { if (!r.ok) throw new Error(r.status); })
      : Promise.resolve();

    return serverCall.then(function () {
      localStorage.setItem(CART_KEY, JSON.stringify(next));   // throws if storage fails → error toast
      items = next;
      if (L.refreshCart) L.refreshCart();
    });
  }


  function f(it) {
    return {
      key: [it.id != null ? it.id : (it.productId != null ? it.productId : it.sku), it.color, it.material, it.shape].join("|"),
      id: String(it.id != null ? it.id : (it.productId != null ? it.productId : it.sku)),
      sku: it.sku || "",
      name: it.name || it.title || "",
      category: it.category || "",
      material: it.material || "",
      color: it.color || "",
      shape: it.shape || "",
      price: Number(it.price) || 0,
      qty: Number(it.qty) || 1,
      image: it.image || it.img || "",
      stock: it.stock != null && it.stock !== "" && !isNaN(it.stock) ? Number(it.stock) : null,   // null = unknown, no limit
      available: it.available !== false && !(it.stock != null && it.stock !== "" && Number(it.stock) <= 0),
      priceChanged: it.oldPrice != null && Number(it.oldPrice) !== Number(it.price)
    };
  }

  /*  helpers  */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n) { return "$" + n.toLocaleString("en-US"); }
  function money2(n) { return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  var INFO_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="currentColor"/><rect x="10.6" y="10" width="2.8" height="8" rx="1" fill="#fff"/><circle cx="12" cy="6.8" r="1.7" fill="#fff"/></svg>';
  var TRASH_ICON = '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h22M10 7V4.5A1.5 1.5 0 0 1 11.5 3h5A1.5 1.5 0 0 1 18 4.5V7"/><path d="M5.5 7 7 24a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 21 24l1.5-17"/><path d="M11 12v9M14 12v9M17 12v9"/></svg>';

  var QTY_MSG = "The quantity you selected isn\u2019t available. We\u2019ve adjusted it.";

  /*toast  */
  var toastZone = document.createElement("div");
  toastZone.className = "cart-toast-zone";
  toastZone.setAttribute("aria-live", "polite");
  document.body.appendChild(toastZone);

  var TOAST_ICONS = {
    success: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.7 2.7L16.5 9.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    warning: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3.5 22 20.5H2z" stroke-linejoin="round"/><path d="M12 10v4.5M12 17.5v.5" stroke-linecap="round"/></svg>',
    error: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5" stroke-linecap="round"/></svg>'
  };

  function showToast(msg, type) {
    type = type === "error" || type === "warning" ? type : "success";
    var t = document.createElement("div");
    t.className = "cart-toast" + (type === "success" ? "" : " is-" + type);
    t.setAttribute("role", type === "error" ? "alert" : "status");
    t.innerHTML =
      '<span class="cart-toast__icon">' + TOAST_ICONS[type] + "</span>" +
      '<span class="cart-toast__msg">' + esc(msg) + "</span>" +
      '<button type="button" class="cart-toast__close" aria-label="Close">' +
        '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M1 1l12 12M13 1 1 13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>' +
      "</button>";
    var gone = false;
    function close() {
      if (gone) return; gone = true;
      t.classList.add("is-leaving");
      setTimeout(function () { t.remove(); }, 250);
    }
    t.querySelector(".cart-toast__close").addEventListener("click", close);
    toastZone.appendChild(t);
    setTimeout(close, 4000);
  }

  function attr(label, value) {
    return value ? '<p class="cart-item__attr">' + label + ' :<b>' + esc(value) + "</b></p>" : "";
  }

  /*  render  */
  function itemHTML(raw) {
    var it = f(raw);
    var off = it.available ? "" : " disabled";
    var tag = !it.available ? '<p class="cart-item__tag">' + INFO_ICON + "This item is no longer available</p>"
            : it.priceChanged ? '<p class="cart-item__tag">' + INFO_ICON + "New Price</p>" : "";

    var img = it.image
      ? '<img class="cart-item__img" src="' + esc(it.image) + '" alt="' + esc(it.name) + '" onerror="this.removeAttribute(\'src\');this.className+=\' cart-item__img--empty\'">'
      : '<div class="cart-item__img cart-item__img--empty" aria-hidden="true"></div>';

    var link = productLink(it.id);

    return '<article class="cart-item' + (it.available ? "" : " is-unavailable") + '" data-key="' + esc(it.key) + '">' +
      '<a class="cart-item__media" href="' + esc(link) + '" tabindex="-1" aria-hidden="true">' + img + "</a>" +
      '<div class="cart-item__info">' +
        (it.sku ? '<p class="cart-item__sku">SKU :<b>' + esc(it.sku) + "</b></p>" : "") +
        '<h3 class="cart-item__name"><a href="' + esc(link) + '">' + esc(it.name) + "</a></h3>" +
        (it.category ? '<p class="cart-item__cat">' + esc(it.category) + "</p>" : '<div class="cart-item__cat"></div>') +
        attr("Material", it.material) + attr("Color", it.color) + attr("Shape", it.shape) +
      "</div>" +
      '<div class="cart-qty">' +
        '<button type="button" data-action="dec" aria-label="Decrease quantity"' + (off || (it.qty <= 1 ? " disabled" : "")) + ">−</button>" +
        '<span aria-live="polite">' + it.qty + "</span>" +
        '<button type="button" data-action="inc" aria-label="Increase quantity"' + off + ">+</button>" +
      "</div>" +
      '<p class="cart-item__price">' + money(it.price * it.qty) + "</p>" +
      '<button class="cart-item__remove" type="button" data-action="remove" aria-label="Remove ' + esc(it.name) + '">' + TRASH_ICON + "</button>" +
      tag +
    "</article>";
  }

  function render() {
    var list = items.map(f);
    var empty = list.length === 0;
    var hasUnavailable = list.some(function (i) { return !i.available; });
    var subtotal = list.reduce(function (s, i) { return i.available ? s + i.price * i.qty : s; }, 0);

    $("cartFilled").hidden = empty;
    $("cartEmpty").hidden = !empty;
    var page = document.querySelector(".cart-page");
    if (page) page.classList.toggle("is-empty", empty);
    $("cartItems").innerHTML = items.map(itemHTML).join("");

    $("itemCount").textContent = list.length + (list.length === 1 ? " Item" : " Items");
    $("subtotal").textContent = money2(subtotal);
    $("unavailableWarn").hidden = !hasUnavailable;
    $("checkoutBtn").disabled = empty || hasUnavailable;
    $("priceBanner").hidden = !list.some(function (i) { return i.priceChanged; });
  }

  /*  links */
  $("continueShopping").href = LINK_SHOP;
  $("goShop").href = LINK_SHOP;

  /*  events  */
  $("cartItems").addEventListener("click", function (e) {
    var btn = e.target.closest("button[data-action]");
    if (!btn) return;
    var key = btn.closest(".cart-item").getAttribute("data-key");
    var action = btn.getAttribute("data-action");

    if (action === "remove") {
      var raw = items.filter(function (it) { return f(it).key === key; })[0];
      if (!raw) return;
      btn.disabled = true;
      removeLine(raw).then(function () {
        render();
        showToast("Item removed from your cart successfully");
      }).catch(function () {
        btn.disabled = false;
        showToast("The item couldn't be removed. Please try again later.", "error");
      });
      return;
    } else {
      items.forEach(function (it) {
        if (f(it).key !== key) return;
        var q = Number(it.qty) || 1;
        var stock = f(it).stock;
        if (action === "inc") {
          if (stock != null && q + 1 > stock) {
            it.qty = Math.max(1, stock);
            showToast(QTY_MSG, "warning");
          } else {
            it.qty = q + 1;
          }
        }
        if (action === "dec" && q > 1) it.qty = q - 1;
      });
    }
    save();
    render();
  });

  $("clearBtn").addEventListener("click", function () {
    items = [];
    save();
    render();
  });

  $("checkoutBtn").addEventListener("click", function () {
    if (ROLE === "visitor") {
      location.href = LINK_LOGIN + "?next=" + encodeURIComponent(LINK_CART);
    } else {
      location.href = LINK_CHECKOUT;
    }
  });

  /* Cart changed in another tab (e.g. Add to Cart on the shop page) */
  window.addEventListener("storage", function (e) {
    if (e.key === CART_KEY) { items = load(); render(); }
  });

  /* Quantities saved before the stock dropped: bring them down to what is available */
  var adjusted = false;
  items.forEach(function (it) {
    var s = f(it).stock;
    if (s != null && s > 0 && (Number(it.qty) || 1) > s) { it.qty = s; adjusted = true; }
  });
  if (adjusted) save();

  render();
  if (adjusted) showToast(QTY_MSG, "warning");
})();
