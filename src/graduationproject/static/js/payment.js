/* Nestro Home — payment.js
   Payment page, "Processing Payment", "Payment Successful", the problem pages
   (failed / unavailable / reservation expired) and the order confirmation.

   Needs layout.js first (role + links). Visitors are sent to login in each page <head>.
   Uses the same browser data as cart.js and checkout.js:
     localStorage  "nestroCart"            cart items
     localStorage  "nestroAddresses"       saved addresses (checkout)
     sessionStorage "nestroReservationEnd" reservation end time (checkout)
     sessionStorage "nestroCheckoutAddress" address chosen in checkout
   Until the real payment provider is connected, the card number decides the result
   (see TEST_CARDS). Django can send links in NESTRO_CONFIG.links. */

(function () {
  "use strict";

  var CFG = window.NESTRO_CONFIG || {};
  var L = window.NestroLayout || {};
  var LL = L.LINKS || {};
  var CL = CFG.links || {};
  var STATIC = CFG.staticUrl || "../";
  var PAGE = document.body.getAttribute("data-page");
  var ROLE = L.role || "visitor";

  function link(key, file) { return CL[key] || LL[key] || file; }
  var LINKS = {
    home: L.homeLink ? L.homeLink(ROLE) : link("home", "home.html"),
    shop: link("shop", "shop.html"),
    cart: link("cart", "cart.html"),
    checkout: link("checkout", "checkout.html"),
    contact: link("contact", "contact.html"),
    payment: link("payment", "payment.html"),
    processing: link("paymentProcessing", "payment-processing.html"),
    success: link("paymentSuccess", "payment-success.html"),
    problem: link("paymentProblem", "payment-problem.html"),
    confirmation: link("orderConfirmation", "order-confirmation.html"),
    orderDetails: link("orderDetails", "order-details.html")
  };

  var CART_KEY = "nestroCart";
  var ACCOUNT_ID = (window.NestroLayout && window.NestroLayout.accountId) || "";
  var ADDR_KEY = "nestroAddresses" + (ACCOUNT_ID ? "." + ACCOUNT_ID : "");   /* own addresses for every account */
  var RESERVE_KEY = "nestroReservationEnd";
  var CHOSEN_KEY = "nestroCheckoutAddress";
  var ATTEMPT_KEY = "nestroPaymentAttempt";
  var LAST_ORDER_KEY = "nestroLastOrder";
  var PLACED_KEY = "nestroPlacedOrders";
  var RESERVE_MINUTES = 15;
  var SHIPPING_FEE = (CFG.shipping && CFG.shipping.Palestine && CFG.shipping.Palestine.fee) || 25;

  /* Test cards until the payment provider is connected (any other valid card = success) */
  var TEST_CARDS = {
    "4000000000000002": "declined",
    "4000000000009995": "insufficient",
    "4000000000009987": "not-permitted",
    "4000000000000119": "unavailable"
  };

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function read(store, key) { try { return JSON.parse(store.getItem(key)); } catch (e) { return null; } }
  function write(store, key, v) { try { store.setItem(key, JSON.stringify(v)); } catch (e) { /* storage blocked */ } }
  function remove(store, key) { try { store.removeItem(key); } catch (e) { /* ignore */ } }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n) { return "$" + Number(n).toLocaleString("en-US"); }
  function money2(n) { return "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function param(k) { return new URLSearchParams(location.search).get(k); }
  function withId(page, id) { return page + (page.indexOf("?") > -1 ? "&" : "?") + "id=" + encodeURIComponent(id); }

  function cartItems() {
    var items = read(localStorage, CART_KEY);
    return Array.isArray(items) ? items.map(function (it) {
      return {
        id: String(it.id != null ? it.id : (it.productId != null ? it.productId : it.sku)),
        name: it.name || it.title || "",
        meta: [it.color, it.material, it.shape].filter(Boolean),
        price: Number(it.price) || 0,
        qty: Number(it.qty) || 1,
        image: it.image || it.img || "",
        available: it.available !== false
      };
    }).filter(function (it) { return it.available; }) : [];
  }

  function chosenAddress() {
    var list = read(localStorage, ADDR_KEY);
    if (!Array.isArray(list) || !list.length) return null;
    var id = read(sessionStorage, CHOSEN_KEY);
    return list.filter(function (a) { return a.id === id; })[0] ||
      list.filter(function (a) { return a.isDefault; })[0] || list[0];
  }

  function totals(items) {
    var sub = items.reduce(function (s, it) { return s + it.price * it.qty; }, 0);
    var address = chosenAddress();
    var rule = CFG.shipping && address && CFG.shipping[address.country];
    var fee = rule ? rule.fee : SHIPPING_FEE;
    return { subtotal: sub, shipping: fee, total: sub + fee };
  }

  function reservationEnd() {
    var end = Number(read(sessionStorage, RESERVE_KEY));
    var test = Number(param("reserve"));                      /* payment.html?reserve=10 → 10 seconds left */
    if (test > 0) { end = Date.now() + test * 1000; write(sessionStorage, RESERVE_KEY, end); }
    if (!end) { end = Date.now() + RESERVE_MINUTES * 60000; write(sessionStorage, RESERVE_KEY, end); }
    return end;
  }

  function clock(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ":" + (s < 10 ? "0" : "") + s + " min";
  }

  function goProblem(reason) { location.replace(LINKS.problem + "?reason=" + encodeURIComponent(reason)); }

  /* ---------- shared header bits ---------- */
  function initHeader() {
    var logo = $("coLogo");
    if (logo) logo.href = LINKS.home;
    var icon = $("coLogoIcon");
    if (icon && L.ICONS && L.ICONS.sofa) icon.outerHTML = L.ICONS.sofa;
    var help = $("coHelp");
    if (help) help.href = LINKS.contact;
  }

  /* ========== Payment page ========== */
  function pagePayment() {
    var items = cartItems();
    if (!items.length) { location.replace(LINKS.cart); return; }
    var address = chosenAddress();
    if (!address) { location.replace(LINKS.checkout); return; }

    var end = reservationEnd();
    function left() { return Math.max(0, Math.round((end - Date.now()) / 1000)); }
    if (left() <= 0) { remove(sessionStorage, RESERVE_KEY); goProblem("expired"); return; }

    $("stepCart").href = LINKS.cart;
    $("stepCheckout").href = LINKS.checkout;
    $("editCart").href = LINKS.cart;
    $("backToReview").href = LINKS.checkout;

    /* reservation timer */
    $("reservationTime").textContent = clock(left());
    var timer = setInterval(function () {
      var s = left();
      if (s <= 0) {
        clearInterval(timer);
        remove(sessionStorage, RESERVE_KEY);
        goProblem("expired");
        return;
      }
      $("reservationTime").textContent = clock(s);
    }, 1000);

    /* order summary */
    var t = totals(items);
    $("itemCount").textContent = items.length + (items.length === 1 ? " Item" : " Items");
    $("itemList").innerHTML = items.map(function (it) {
      return '<li class="co-item">' +
        (it.image ? '<img class="co-item__img" src="' + esc(it.image) + '" alt="' + esc(it.name) + '">' : '<div class="co-item__img" aria-hidden="true"></div>') +
        '<div class="co-item__info"><p class="co-item__name">' + esc(it.name) + '</p><p class="co-item__meta">' + it.meta.map(esc).join(" · ") +
        '</p><p class="co-item__qty">Quantity : ' + it.qty + "</p></div>" +
        '<p class="co-item__price">' + money(it.price * it.qty) + "</p></li>";
    }).join("");
    $("subtotal").textContent = money2(t.subtotal);
    $("shippingFees").textContent = money2(t.shipping);
    $("total").textContent = money2(t.total);
    $("payAmount").textContent = "Pay $" + t.total.toFixed(2) + " USD";
    $("shipTo").innerHTML = "Shipping to : &nbsp;" + esc(address.label) + "<br>" + esc(address.street) + "<br>" +
      [address.city, address.province, address.country].filter(Boolean).map(esc).join(", ");

    /* card fields: formatting while typing */
    var form = $("payForm");
    var f = { name: $("cardName"), number: $("cardNumber"), expiry: $("cardExpiry"), cvc: $("cardCvc") };

    f.number.addEventListener("input", function () {
      var d = f.number.value.replace(/\D/g, "").slice(0, 19);
      f.number.value = d.replace(/(\d{4})(?=\d)/g, "$1 ");
    });
    f.expiry.addEventListener("input", function (e) {
      var d = f.expiry.value.replace(/\D/g, "").slice(0, 4);
      if (d.length === 1 && Number(d) > 1) d = "0" + d;
      var deleting = e.inputType && e.inputType.indexOf("delete") === 0;
      f.expiry.value = d.length > 2 ? d.slice(0, 2) + " / " + d.slice(2) : (d.length === 2 && !deleting ? d + " / " : d);
    });
    f.cvc.addEventListener("input", function () { f.cvc.value = f.cvc.value.replace(/\D/g, "").slice(0, 4); });
    f.name.addEventListener("input", function () { clearField(f.name); });
    [f.number, f.expiry, f.cvc].forEach(function (i) { i.addEventListener("input", function () { clearField(i); }); });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (left() <= 0) { goProblem("expired"); return; }
      var errors = validate(f);
      form.classList.toggle("has-errors", errors > 0);
      if (errors) {
        var bad = form.querySelector('[aria-invalid="true"]');
        if (bad) bad.focus();
        return;
      }
      pay(f, items, t, address, timer);
    });
  }

  var ERR_ICON = '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="6" fill="currentColor"/><rect x="5.2" y="2.6" width="1.6" height="4.4" rx=".8" fill="#fff"/><circle cx="6" cy="8.9" r=".9" fill="#fff"/></svg>';

  function setError(input, msg) {
    var field = input.closest(".pay-field");
    field.classList.add("is-invalid");
    input.setAttribute("aria-invalid", "true");
    var p = document.createElement("p");
    p.className = "pay-error";
    p.id = input.id + "Error";
    p.innerHTML = ERR_ICON + "<span>" + esc(msg) + "</span>";
    field.appendChild(p);
    input.setAttribute("aria-describedby", p.id);
  }

  function clearField(input) {
    var field = input.closest(".pay-field");
    field.classList.remove("is-invalid");
    input.removeAttribute("aria-invalid");
    input.removeAttribute("aria-describedby");
    var p = field.querySelector(".pay-error");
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

  function validate(f) {
    [f.name, f.number, f.expiry, f.cvc].forEach(clearField);
    var errors = 0;

    var name = f.name.value.trim().replace(/\s+/g, " ");
    if (!name) { setError(f.name, "Please enter cardholder name"); errors++; }
    else if (!/^[\p{L}][\p{L}\s'.-]*$/u.test(name) || name.replace(/[^\p{L}]/gu, "").length < 3) {
      setError(f.name, "Please enter a valid cardholder name"); errors++;
    }

    var num = f.number.value.replace(/\D/g, "");
    if (!num) { setError(f.number, "Please enter card number"); errors++; }
    else if (num.length < 13 || num.length > 19 || !luhn(num)) { setError(f.number, "Please enter valid card number"); errors++; }

    var exp = f.expiry.value.replace(/\D/g, "");
    if (!exp) { setError(f.expiry, "Please enter the expiry date"); errors++; }
    else {
      var mm = Number(exp.slice(0, 2)), yy = Number(exp.slice(2, 4));
      if (exp.length !== 4 || mm < 1 || mm > 12) { setError(f.expiry, "Please enter a valid expiry date"); errors++; }
      else {
        var now = new Date();
        var endOfMonth = new Date(2000 + yy, mm, 1);           /* first day after the expiry month */
        if (endOfMonth <= now) { setError(f.expiry, "Card has expired"); errors++; }
      }
    }

    var cvc = f.cvc.value.replace(/\D/g, "");
    if (!cvc) { setError(f.cvc, "Please enter the security code"); errors++; }
    else if (cvc.length < 3) { setError(f.cvc, "Please enter a valid security code"); errors++; }

    return errors;
  }

  /* Validating the card (overlay) → Processing page.
     Django later: send the card to the provider here and use its answer. */
  function pay(f, items, t, address, timer) {
    var body = document.body;
    body.classList.add("is-paying");
    $("payWait").hidden = false;
    Object.keys(f).forEach(function (k) { f[k].readOnly = true; });

    var num = f.number.value.replace(/\D/g, "");
    write(sessionStorage, ATTEMPT_KEY, {
      result: TEST_CARDS[num] || "success",
      total: t.total,
      shipping: t.shipping,
      items: items,
      address: address,
      at: Date.now()
    });
    clearInterval(timer);
    setTimeout(function () { location.href = LINKS.processing; }, 1600);
  }

  /*  Processing Payment  */
  function pageProcessing() {
    var attempt = read(sessionStorage, ATTEMPT_KEY);
    if (!attempt) { location.replace(LINKS.payment); return; }
    setTimeout(function () {
      if (attempt.result === "success") {
        placeOrder(attempt);
        location.replace(LINKS.success);
      } else {
        location.replace(LINKS.problem + "?reason=" + attempt.result);
      }
    }, 2600);
  }

  function newOrderId() { return "NH-" + String(Math.floor(10000 + Math.random() * 90000)); }

  /* Save the order for the confirmation page and for My Orders (account.js reads PLACED_KEY) */
  function placeOrder(a) {
    var order = {
      id: newOrderId(),
      placedAt: new Date().toISOString(),
      status: "pending",
      payment: "paid",
      shipping: a.shipping,
      total: a.total,
      address: { label: a.address.label, street: a.address.street, city: a.address.city, province: a.address.province, country: a.address.country },
      items: a.items.map(function (it) {
        return { pid: it.id, name: it.name, attrs: it.meta.join(" · "), img: it.image, qty: it.qty, price: it.price };
      })
    };
    write(sessionStorage, LAST_ORDER_KEY, order);
    var placed = read(localStorage, PLACED_KEY);
    if (!Array.isArray(placed)) placed = [];
    placed.push({ role: ROLE, account: ACCOUNT_ID, order: order });
    write(localStorage, PLACED_KEY, placed);

    /* the cart is paid: empty it and end the reservation */
    write(localStorage, CART_KEY, []);
    remove(sessionStorage, RESERVE_KEY);
    remove(sessionStorage, CHOSEN_KEY);
    remove(sessionStorage, ATTEMPT_KEY);
    document.dispatchEvent(new CustomEvent("nestro:cart-updated", { detail: { count: 0 } }));
  }

  /*  Payment Successful  */
  function pageSuccess() {
    if (!read(sessionStorage, LAST_ORDER_KEY)) { location.replace(LINKS.home); return; }
    setTimeout(function () { location.replace(LINKS.confirmation); }, 2200);
  }

  /*  Problem pages  */
  var PROBLEMS = {
    declined: {
      icon: "x", title: "Payment Failed",
      text: 'Your card was <b>declined by your bank</b>, and the payment could not be completed.',
      help: "Please contact your bank for more information or try another payment method.",
      buttons: [["Try Again", "payment"]]
    },
    insufficient: {
      icon: "x", title: "Payment Failed",
      text: 'Your payment could not be completed because <b>your card has insufficient funds</b>',
      help: "Try another payment method or contact your bank for assistance",
      buttons: [["Try Again", "payment"]]
    },
    "not-permitted": {
      icon: "x", title: "Payment Failed",
      text: 'Your bank <b>does not allow this transaction</b> with your current card.',
      help: "Please contact your bank for more information or try another payment method.",
      buttons: [["Try Again", "payment"]]
    },
    unavailable: {
      icon: "card", title: "Payment Unavailable",
      text: "Our payment provider is currently unavailable. Please try again later or use another payment method.",
      help: "Try again in a few minutes. If the issue persists, contact our support team.",
      buttons: [["Try Again", "payment"], ["Contact support", "contact"]]
    },
    expired: {
      icon: "clock", title: "Reservation Expired",
      text: "Your cart items reservation has expired because the payment was not completed within the reserved time.",
      help: "Please return to your cart to check product availability and try again.",
      buttons: [["Back to cart", "cart"], ["Contact support", "contact"]]
    }
  };

  var PROBLEM_ICONS = {
    x: '<svg viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="4" aria-hidden="true"><path d="M4 4l36 36M40 4L4 40"/></svg>',
    card: '<svg viewBox="0 0 62 56" fill="none" stroke="currentColor" stroke-width="4.4" stroke-linejoin="round" aria-hidden="true"><path d="M48 32V14a6 6 0 0 0-6-6H9a6 6 0 0 0-6 6v24a6 6 0 0 0 6 6h28"/><path d="M3 18.5h45M11 32h11"/><path d="M45 39l11 11M56 39L45 50" stroke-linecap="round"/></svg>',
    clock: '<svg viewBox="0 0 62 56" aria-hidden="true"><circle cx="26" cy="24" r="20" fill="currentColor"/><path d="M26 12v13l-6 5" fill="none" stroke="#f4e6db" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M40 37l13 13M53 37L40 50" stroke="#f4e6db" stroke-width="9" stroke-linecap="round"/><path d="M40 37l13 13M53 37L40 50" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>'
  };

  function pageProblem() {
    var key = param("reason");
    var p = PROBLEMS[key] || PROBLEMS.declined;
    if (key === "expired") remove(sessionStorage, RESERVE_KEY);
    document.title = p.title + " | Nestro Home";
    $("problemBox").innerHTML =
      '<div class="pay-problem__icon' + (p.icon === "x" ? "" : " pay-problem__icon--cream") + '">' + PROBLEM_ICONS[p.icon] + "</div>" +
      "<h1>" + p.title + "</h1>" +
      '<p class="pay-problem__text">' + p.text + "</p>" +
      '<div class="pay-problem__help"><h2>What can you do?</h2><p>' + esc(p.help) + "</p></div>" +
      '<div class="pay-problem__actions">' + p.buttons.map(function (b) {
        return '<a class="pay-problem__btn" href="' + LINKS[b[1]] + '">' + esc(b[0]) + "</a>";
      }).join("") + "</div>";
  }

  /*  Order confirmation */
  function pageConfirmation() {
    var o = read(sessionStorage, LAST_ORDER_KEY);
    if (!o) { location.replace(LINKS.home); return; }
    $("ocNumber").textContent = o.id;
    $("ocAmount").textContent = "$" + Number(o.total).toFixed(2) + " USD";
    $("ocItems").innerHTML = o.items.map(function (it) {
      return '<div class="oc-item">' +
        (it.img ? '<img src="' + esc(it.img) + '" alt="' + esc(it.name) + '">' : '<div class="oc-item__img" aria-hidden="true"></div>') +
        '<div><p class="oc-item__name">' + esc(it.name) + '</p><p class="oc-item__meta">' + esc(it.attrs) +
        '</p><p class="oc-item__qty">Quantity : ' + it.qty + "</p></div>" +
        '<p class="oc-item__price">' + money(it.price * it.qty) + "</p></div>";
    }).join("");
    $("ocView").href = withId(LINKS.orderDetails, o.id);
    $("ocShop").href = LINKS.shop;
  }

  /*  start  */
  initHeader();
  var pages = {
    payment: pagePayment,
    processing: pageProcessing,
    success: pageSuccess,
    problem: pageProblem,
    confirmation: pageConfirmation
  };
  if (pages[PAGE]) pages[PAGE]();
})();
