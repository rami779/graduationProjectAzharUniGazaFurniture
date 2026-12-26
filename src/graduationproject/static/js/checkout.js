(function () {
  "use strict";

  var CART_KEY = "nestroCart";
  var ACCOUNT_ID = (window.NestroLayout && window.NestroLayout.accountId) || "";
  var ADDR_KEY = "nestroAddresses" + (ACCOUNT_ID ? "." + ACCOUNT_ID : "");   /* own addresses for every account */
  var RESERVE_KEY = "nestroReservationEnd";
  var RESERVE_MINUTES = 15;

  var CFG = window.NESTRO_CONFIG || {};
  var API = CFG.api || {};
  var L = window.NestroLayout || {};
  var LINKS = L.LINKS || {};

  var LINK_CART = LINKS.cart || "cart.html";
  var LINK_CONTACT = LINKS.contact || "contact.html";
  var LINK_PAYMENT = LINKS.payment || (CFG.links && CFG.links.payment) || "payment.html";
  var LINK_HOME = L.homeLink ? L.homeLink(L.role) : "home.html";

  /*  shipping rules (Django later: send them in NESTRO_CONFIG.shipping)  */
  var SHIPPING = CFG.shipping || {
    Palestine: { zone: "Palestine", fee: 25, maxWeightKg: 1000 }
  };

  var COUNTRIES = CFG.countries || {
    Palestine: [
      "Nablus Governorate", "Ramallah & Al-Bireh Governorate", "Jerusalem Governorate",
      "Hebron Governorate", "Bethlehem Governorate", "Jenin Governorate",
      "Tulkarm Governorate", "Qalqilya Governorate", "Salfit Governorate",
      "Tubas Governorate", "Jericho Governorate", "Gaza Governorate",
      "North Gaza Governorate", "Deir al-Balah Governorate",
      "Khan Yunis Governorate", "Rafah Governorate"
    ],
    Jordan: ["Amman Governorate", "Irbid Governorate", "Zarqa Governorate", "Aqaba Governorate"],
    Egypt: ["Cairo Governorate", "Giza Governorate", "Alexandria Governorate"]
  };


  var DEMO_WEIGHTS = { "LR-SSS-9342": 60, "LR-SST-9437": 25, "LR-SST-8975": 40, "LR-CML-2578": 5 };

  /* storage  */
  function read(store, key) {
    try { return JSON.parse(store.getItem(key)); } catch (e) { return null; }
  }
  function write(store, key, value) {
    try { store.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }

  /*  state */
  var items = read(localStorage, CART_KEY);
  if (!Array.isArray(items) || !items.length) {
    location.replace(LINK_CART);                            
    return;
  }

  var addresses = read(localStorage, ADDR_KEY);             
  if (!Array.isArray(addresses)) addresses = [];
  if (window.NESTRO_ACCOUNT) {                               /* Django: the addresses in the database */
    addresses = window.NESTRO_ACCOUNT.addresses;
    write(localStorage, ADDR_KEY, addresses);
  }

  var reservationEnd = Number(read(sessionStorage, RESERVE_KEY));
  if (!reservationEnd) {
    reservationEnd = Date.now() + RESERVE_MINUTES * 60 * 1000;
    write(sessionStorage, RESERVE_KEY, reservationEnd);
  }

  var selectedId = defaultAddressId();
  var editingId = null;

  /* Items may come from shop.js with slightly different field names (same as cart.js) */
  function f(it) {
    var id = String(it.id != null ? it.id : (it.productId != null ? it.productId : it.sku));
    var w = Number(it.weight != null ? it.weight : it.weightKg);
    return {
      id: id,
      name: it.name || it.title || "",
      meta: [it.color, it.material, it.shape].filter(Boolean),
      price: Number(it.price) || 0,
      qty: Number(it.qty) || 1,
      image: it.image || it.img || "",
      weight: !isNaN(w) && w > 0 ? w : (DEMO_WEIGHTS[id] || 0),
      available: it.available !== false && !(it.stock != null && it.stock !== "" && Number(it.stock) <= 0),
      priceChanged: it.oldPrice != null && Number(it.oldPrice) !== Number(it.price)
    };
  }

  /*  helpers */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n) { return "$" + n.toLocaleString("en-US"); }
  function money2(n) { return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  function defaultAddressId() {
    if (!addresses.length) return null;
    var def = addresses.filter(function (a) { return a.isDefault; })[0];
    return (def || addresses[0]).id;
  }
  function findAddress(id) {
    return addresses.filter(function (a) { return a.id === id; })[0] || null;
  }
  function secondsLeft() {
    return Math.max(0, Math.round((reservationEnd - Date.now()) / 1000));
  }
  function saveAddresses() {
    write(localStorage, ADDR_KEY, addresses);
  }

  /*  static links (Django-ready)  */
  $("coLogo").href = LINK_HOME;
  if (L.ICONS && L.ICONS.sofa) $("coLogoIcon").outerHTML = L.ICONS.sofa;
  $("coHelp").href = LINK_CONTACT;
  $("stepCart").href = LINK_CART;
  $("editCart").href = LINK_CART;
  $("changeBannerBtn").href = LINK_CART;

  /*  checkout status  */
  function compute() {
    var list = items.map(f);
    var address = findAddress(selectedId);
    var zone = address ? SHIPPING[address.country] || null : null;
    var shownZone = zone || (address ? null : SHIPPING[Object.keys(SHIPPING)[0]]); // before an address is chosen
    var weight = list.reduce(function (s, i) { return s + i.weight * i.qty; }, 0);
    var subtotal = list.reduce(function (s, i) { return i.available ? s + i.price * i.qty : s; }, 0);

    var expired = secondsLeft() <= 0;
    var noAddress = !address;
    var unsupported = !!address && !zone;
    var weightExceeded = !!shownZone && weight > shownZone.maxWeightKg;
    var unavailable = list.some(function (i) { return !i.available; });
    var priceChanged = list.some(function (i) { return i.priceChanged; });
    var fee = shownZone && !unsupported ? shownZone.fee : null;

    var blocker = "";
    if (!expired) {
      if (noAddress) blocker = "You have to choose an address first";
      else if (unsupported) blocker = "We don't deliver to this address yet";
      else if (weightExceeded) blocker = "Checkout cannot proceed until a valid shipping option is available.";
      else if (unavailable) blocker = "Remove unavailable items to continue";
    }

    return {
      list: list, address: address, zone: shownZone, weight: weight, subtotal: subtotal,
      fee: fee, total: subtotal + (fee || 0), expired: expired, unsupported: unsupported,
      weightExceeded: weightExceeded, unavailable: unavailable, priceChanged: priceChanged,
      blocker: blocker
    };
  }

  /* render  */
  function clock(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ":" + (s < 10 ? "0" : "") + s + " min";
  }

  function renderReservation(st) {
    $("reservationBar").classList.toggle("co-reserve--expired", st.expired);
    $("reservationText").innerHTML = st.expired
      ? "<strong>Your reservation has expired. Please review your cart and try again.</strong>"
      : 'Your items are reserved for <strong id="reservationTime">' + clock(secondsLeft()) + "</strong>";
  }

  function renderBanner(st) {
    var banner = $("changeBanner");
    banner.classList.remove("co-banner--danger", "co-banner--info");
    if (!st.expired && st.unavailable) {
      banner.classList.add("co-banner--danger");
      $("changeBannerText").innerHTML = "Some items sold out and no longer available.<br>Please update your cart then continue to pay.";
      $("changeBannerBtn").textContent = "Go to Cart";
      banner.hidden = false;
    } else if (!st.expired && st.priceChanged) {
      banner.classList.add("co-banner--info");
      $("changeBannerText").innerHTML = "Some prices have changed since your last visit.<br>Your total has been updated.";
      $("changeBannerBtn").textContent = "View Changes";
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
  }

  function renderAddresses() {
    var list = $("addressList");
    list.hidden = addresses.length === 0;
    list.innerHTML = addresses.map(function (a) {
      var on = a.id === selectedId;
      var text = [a.street, a.city, a.province, a.country].filter(Boolean).map(esc).join(", ");
      return '<div class="co-addr' + (on ? " is-selected" : "") + '" role="radio" tabindex="0" aria-checked="' + on + '" data-id="' + esc(a.id) + '">' +
        '<div class="co-addr__top">' +
          '<span class="co-radio" aria-hidden="true"></span>' +
          '<span class="co-addr__label">' + esc(a.label) + "</span>" +
          (a.isDefault ? '<span class="co-addr__default">Default</span>' : "") +
        "</div>" +
        '<p class="co-addr__text">' + text + "</p>" +
        '<button type="button" class="co-addr__edit" data-edit="' + esc(a.id) + '">Edit</button>' +
      "</div>";
    }).join("");
  }

  function renderShipping(st) {
    $("shipZone").textContent = st.zone ? st.zone.zone : (st.address ? st.address.country : "—");
    $("shipWeight").textContent = st.weight + " kg";
    $("shipFee").textContent = st.fee != null ? money2(st.fee) : "—";
    $("weightBadge").hidden = !st.weightExceeded;
    $("weightAlert").hidden = !st.weightExceeded;
    $("shipFeeRow").hidden = st.weightExceeded;
  }

  var INFO_ICON = '<svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="currentColor"/><rect x="10.6" y="10" width="2.8" height="8" rx="1" fill="#fff"/><circle cx="12" cy="6.8" r="1.7" fill="#fff"/></svg>';

  function renderSummary(st) {
    var lines = st.list.length;                              // same count as the cart page
    $("itemCount").textContent = lines + (lines === 1 ? " Item" : " Items");

    $("itemList").innerHTML = st.list.map(function (it) {
      var img = it.image
        ? '<img class="co-item__img" src="' + esc(it.image) + '" alt="' + esc(it.name) + '">'
        : '<div class="co-item__img co-item__img--empty" aria-hidden="true"></div>';
      return '<li class="co-item' + (it.available ? "" : " is-unavailable") + '">' +
        img +
        '<div class="co-item__info">' +
          (it.available ? "" : '<p class="co-item__note">' + INFO_ICON + "This item is no longer available</p>") +
          '<p class="co-item__name">' + esc(it.name) + "</p>" +
          '<p class="co-item__meta">' + it.meta.map(esc).join(" · ") + "</p>" +
          '<p class="co-item__qty">Quantity : ' + it.qty + "</p>" +
        "</div>" +
        '<p class="co-item__price">' + money(it.price * it.qty) + "</p>" +
      "</li>";
    }).join("");

    
    $("itemList").querySelectorAll("img.co-item__img").forEach(function (img) {
      img.addEventListener("error", function () {
        var tile = document.createElement("div");
        tile.className = "co-item__img";
        tile.setAttribute("aria-hidden", "true");
        img.replaceWith(tile);
      }, { once: true });
    });

    $("subtotal").textContent = money2(st.subtotal);
    $("shippingFees").textContent = st.fee != null ? money2(st.fee) : "—";
    $("total").textContent = money2(st.total);
  }

  function renderCta(st) {
    var btn = $("ctaBtn");
    btn.classList.remove("is-disabled", "co-cta--back");
    btn.removeAttribute("aria-disabled");
    btn.removeAttribute("tabindex");

    if (st.expired) {
      btn.classList.add("co-cta--back");
      btn.href = LINK_CART;
      $("ctaText").textContent = "Back to cart";
      $("blockerMsg").hidden = true;
      return;
    }

    btn.href = LINK_PAYMENT;
    $("ctaText").textContent = "Continue to Payment";
    $("blockerMsg").hidden = !st.blocker;
    $("blockerText").textContent = st.blocker;
    if (st.blocker) {
      btn.classList.add("is-disabled");
      btn.setAttribute("aria-disabled", "true");
      btn.setAttribute("tabindex", "-1");
    }
  }

  function render() {
    var st = compute();
    renderReservation(st);
    renderBanner(st);
    renderAddresses();
    renderShipping(st);
    renderSummary(st);
    renderCta(st);
    return st;
  }

  /*  reservation timer  */
  var timer = setInterval(function () {
    var left = secondsLeft();
    if (left <= 0) {
      clearInterval(timer);
      try { sessionStorage.removeItem(RESERVE_KEY); } catch (e) { /* ignore */ }  // new reservation next time
      render();
      return;
    }
    var t = $("reservationTime");
    if (t) t.textContent = clock(left);
  }, 1000);

  /* toast (common.css .toast look; green for success)  */
  var ICON_ERROR = '<svg viewBox="0 0 26 26" fill="none" aria-hidden="true"><circle cx="13" cy="13" r="11" stroke="currentColor" stroke-width="1.6"/><path d="M9.5 9.5l7 7M16.5 9.5l-7 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  var ICON_SUCCESS = '<svg viewBox="0 0 26 26" fill="none" aria-hidden="true"><circle cx="13" cy="13" r="11" stroke="currentColor" stroke-width="1.6"/><path d="M8.5 13.5l3 3 6-6.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var toastTimer = null;

  function showToast(msg, type) {
    var t = $("coToast");
    t.hidden = true;                                         
    t.classList.toggle("co-toast--success", type === "success");
    t.setAttribute("role", type === "success" ? "status" : "alert");
    $("coToastIcon").innerHTML = type === "success" ? ICON_SUCCESS : ICON_ERROR;
    $("coToastText").textContent = msg;
    void t.offsetWidth;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 4500);
  }
  function hideToast() { $("coToast").hidden = true; }
  $("coToastClose").addEventListener("click", hideToast);

  /*  address selection  */
  function selectAddress(id) {
    if (id === selectedId) return;
    selectedId = id;
    if (render().unsupported) showToast("We don't deliver to this address yet", "error");
  }

  $("addressList").addEventListener("click", function (e) {
    var edit = e.target.closest("[data-edit]");
    if (edit) { openModal(edit.getAttribute("data-edit")); return; }
    var card = e.target.closest(".co-addr");
    if (card) selectAddress(card.getAttribute("data-id"));
  });
  $("addressList").addEventListener("keydown", function (e) {
    var card = e.target.closest(".co-addr");
    if (!card || e.target.closest("[data-edit]")) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectAddress(card.getAttribute("data-id")); }
  });

  /*  add / edit address modal */
  var modal = $("addressModal");
  var form = $("addressForm");
  var fields = form.elements;
  var lastFocus = null;

  function options(list, selected, placeholder) {
    return '<option value="" disabled' + (selected ? "" : " selected") + ">" + placeholder + "</option>" +
      list.map(function (v) {
        return '<option value="' + esc(v) + '"' + (v === selected ? " selected" : "") + ">" + esc(v) + "</option>";
      }).join("");
  }
  function fillProvinces(country, selected) {
    fields.province.innerHTML = options(COUNTRIES[country] || [], selected, "Select Province");
    fields.province.disabled = !country;
  }

  function clearErrors() {
    form.querySelectorAll(".co-field").forEach(function (el) {
      el.classList.remove("has-error");
      el.querySelector(".co-field__error").textContent = "";
    });
  }
  function setError(input, msg) {
    var field = input.closest(".co-field");
    field.classList.add("has-error");
    field.querySelector(".co-field__error").textContent = msg;
  }

  function openModal(id) {
    editingId = id || null;
    var a = editingId ? findAddress(editingId) : null;
    $("modalTitle").textContent = a ? "Edit delivery address" : "Add delivery address";
    $("modalSubmit").textContent = a ? "Save this address" : "Add this address";

    form.reset();
    clearErrors();
    fields.label.value = a ? a.label : "";
    fields.country.innerHTML = options(Object.keys(COUNTRIES), a ? a.country : "", "Select Country");
    fillProvinces(a ? a.country : "", a ? a.province : "");
    fields.city.value = a ? a.city : "";
    fields.postal.value = a ? a.postal || "" : "";
    fields.street.value = a ? a.street : "";
    fields.isDefault.checked = a ? !!a.isDefault : false;

    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.classList.add("no-scroll");
    requestAnimationFrame(function () { fields.label.focus(); });
  }

  function closeModal() {
    modal.hidden = true;
    document.body.classList.remove("no-scroll");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  fields.country.addEventListener("change", function () { fillProvinces(fields.country.value, ""); });
  modal.addEventListener("click", function (e) { if (e.target.closest("[data-close]")) closeModal(); });
  document.addEventListener("keydown", function (e) {
    if (modal.hidden) return;
    if (e.key === "Escape") { closeModal(); return; }
    if (e.key === "Tab") {                                   
      var f = form.querySelectorAll("input, select:not([disabled]), button");
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  function validate() {
    clearErrors();
    var ok = true;
    [
      [fields.label, "Please enter an address label"],
      [fields.country, "Please select a country"],
      [fields.province, "Please select a province"],
      [fields.city, "Please enter a city"],
      [fields.street, "Please enter the street address"]
    ].forEach(function (p) {
      if (!String(p[0].value || "").trim()) { setError(p[0], p[1]); ok = false; }
    });
    var postal = fields.postal.value.trim();
    if (postal && !/^[0-9A-Za-z -]{3,10}$/.test(postal)) {
      setError(fields.postal, "Please enter a valid postal code");
      ok = false;
    }
    if (!ok) {
      var bad = form.querySelector(".has-error input, .has-error select");
      if (bad) bad.focus();
    }
    return ok;
  }

  /* Django later: set NESTRO_CONFIG.api.addressSave and the address is saved on the server first */
  var serverList = null;   /* all the addresses after a save (Django) */
  function saveOnServer(address, isNew) {
    if (window.NESTRO_ACCOUNT && API.account) {
      var body = Object.assign({}, address, { id: isNew ? "" : address.id, isDefault: address.isDefault && !!SHIPPING[address.country] });
      return fetch(API.account.replace("/action/", "/address/"), {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRFToken": CFG.csrfToken || "" },
        body: JSON.stringify(body)
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) { var error = new Error(r.status); error.forUser = d.message; throw error; }
          serverList = d.account.addresses;
          return serverList.filter(function (a) { return a.id === d.id; })[0];
        });
      });
    }
    if (!API.addressSave) return Promise.resolve(address);
    return fetch(API.addressSave, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRFToken": CFG.csrfToken || "" },
      body: JSON.stringify({ address: address, is_new: isNew })
    }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json().then(function (d) { return d.address || address; }, function () { return address; });
    });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!validate()) return;

    var isNew = !editingId;
    var data = {
      id: editingId || "addr-" + Date.now(),
      label: fields.label.value.trim(),
      country: fields.country.value,
      province: fields.province.value,
      city: fields.city.value.trim(),
      postal: fields.postal.value.trim(),
      street: fields.street.value.trim(),
      isDefault: fields.isDefault.checked || addresses.length === 0
    };

    var submit = $("modalSubmit");
    submit.disabled = true;

    saveOnServer(data, isNew).then(function (saved) {
      if (saved.isDefault) addresses.forEach(function (a) { a.isDefault = false; });
      if (isNew) {
        addresses.push(saved);
      } else {
        addresses = addresses.map(function (a) { return a.id === editingId ? saved : a; });
        if (!addresses.some(function (a) { return a.isDefault; })) addresses[0].isDefault = true;
      }
      if (serverList) addresses = serverList;
      saveAddresses();
      selectedId = saved.id;
      closeModal();

      var st = render();
      if (st.unsupported) {
        showToast("We don't deliver to this address yet", "error");
      } else {
        showToast(isNew ? "Address added successfully" : "Your changes have been saved successfully", "success");
      }
    }).catch(function (error) {
      showToast(error.forUser || "The address couldn't be saved. Please try again later.", "error");
    }).then(function () {
      submit.disabled = false;
    });
  });

  $("addAddressBtn").addEventListener("click", function () { openModal(null); });

  /*  Continue to Payment */
  $("ctaBtn").addEventListener("click", function (e) {
    if (this.classList.contains("is-disabled")) { e.preventDefault(); return; }
    write(sessionStorage, "nestroCheckoutAddress", selectedId);  
  });

  /*  start  */
  var first = render();
  if (first.unsupported && !first.expired) showToast("We don't deliver to this address yet", "error");
})();