/* Nestro Home — Consultation request + waiting room (customer + designer)

   Pages:
   - consultation-request.html?designer=<designer id>   new request
   - consultation-request.html?edit=<consultation id>   edit a sent or declined request
   - consultation-waiting-room.html?id=<consultation id> waiting / declined

   Needs common.js, layout.js, designers-data.js and account.js (My Consultations data).
   Try the "Something went wrong" message: add &simulate=error to the form link.

   Django (all optional, in window.NESTRO_CONFIG):
   - links.consultationRequest, links.waitingRoom, links.designerProfile, links.designers
   - consultationRequestUrl: POST (JSON) for new and edited requests, answers { "id": "..." }
   - consultationCancelUrl:  POST (JSON) { "id": "..." }
   Page data: window.NESTRO_DESIGNER (form) and window.NESTRO_CONSULTATION (edit / waiting room):
   { id, designer, designerId, status: "request" | "rejected", sentAt, reason,
     request: { projectType, spaceTypes, styles, budget, details, timing } } */

(function () {
  "use strict";

  var CFG = window.NESTRO_CONFIG || {};
  var CL = CFG.links || {};
  var LAYOUT = window.NestroLayout || {};
  var L = LAYOUT.LINKS || {};
  var ROLE = LAYOUT.role || "visitor";
  var PAGE = document.body.getAttribute("data-page");
  var ACCOUNT = window.NestroAccount;

  /* visitors are sent to the login page by account.js */
  if (ROLE === "visitor" || !ACCOUNT) return;

  var LINKS = {
    designers: CL.designers || L.designers || "designers.html",
    designerProfile: CL.designerProfile || "designer-profile.html",
    request: CL.consultationRequest || "consultation-request.html",
    waitingRoom: CL.waitingRoom || "consultation-waiting-room.html",
    consultations: CL.consultations || L.consultations || "my-consultations.html"
  };

  var PROJECT_TYPES = ["New Interior Design", "Interior Redesign", "Furniture Selection", "Space Planning", "Full Home Design"];
  var ALL_ROOMS = "All rooms";
  var SPACE_TYPES = ["Living room", "Bedroom", "Dining and kitchen", "Home office", "Outdoor", "Gaming room", ALL_ROOMS];
  var STYLES = ["Modern Style", "Minimalist Style", "Modern Luxury Style", "Contemporary Classic Style", "Transitional Style",
    "Mid-Century Modern Style", "Industrial Style", "Classic Style", "Traditional Style", "Art Deco Style", "Victorian Style",
    "Scandinavian Style", "Japandi Style", "Organic Modern Style", "Wabi-Sabi Style", "Mediterranean Style", "Rustic Style",
    "Farmhouse Style", "French Country Style", "English Country Style", "Cottage Style", "Bohemian Style", "Eclectic Style",
    "Artistic Modern Style", "Postmodern Style", "Maximalist Style"];
  var MAX_STYLES = 3;

  var DESIGNERS = (window.NestroDesignerData && window.NestroDesignerData.designers) || {};
  var params = new URLSearchParams(location.search);

  /* ---------- Helpers ---------- */
  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function link(page, key, value) {
    if (page.indexOf("{id}") > -1) return page.replace("{id}", encodeURIComponent(value));
    return page + (page.indexOf("?") > -1 ? "&" : "?") + key + "=" + encodeURIComponent(value);
  }

  function shortStyle(name) { return name.replace(/ Style$/, ""); }

  function findConsultation(id) {
    var given = window.NESTRO_CONSULTATION;
    if (given) return given;
    return (ACCOUNT.data.consultations || []).filter(function (c) { return c.id === id; })[0] || null;
  }

  /* older consultations only keep the designer name */
  function designerIdOf(c) {
    if (c.designerId) return c.designerId;
    var ids = Object.keys(DESIGNERS);
    var name = String(c.designer || "").toLowerCase();
    var last = name.split(" ").pop();
    return ids.filter(function (id) { return DESIGNERS[id].name.toLowerCase() === name; })[0] ||
      ids.filter(function (id) { return DESIGNERS[id].name.toLowerCase().split(" ").pop() === last; })[0] || "";
  }

  function setBackLink(designerId) {
    $("crBack").href = designerId ? link(LINKS.designerProfile, "id", designerId) : LINKS.designers;
  }

  function post(url, body) {
    return fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRFToken": CFG.csrfToken || "" },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.ok) return data;
        var error = new Error("Request failed: " + res.status);
        error.forUser = data.message || "";
        throw error;
      });
    });
  }

  /* the server's own message when there is one, else "Something went wrong" */
  var TOAST_TEXT = document.querySelector("#sendErrorToast span:not([class])");
  var DEFAULT_ERROR = TOAST_TEXT ? TOAST_TEXT.textContent : "";
  function showError(error) {
    if (TOAST_TEXT) TOAST_TEXT.textContent = (error && error.forUser) || DEFAULT_ERROR;
    window.Nestro.showToast("sendErrorToast");
  }

  /* save in My Consultations, and make sure the browser really kept it */
  function saveAccount(id) {
    ACCOUNT.save();
    if ((localStorage.getItem(LAYOUT.accountKey || "nestro.account." + ROLE) || "").indexOf(id) < 0) throw new Error("Not saved");
  }

  /* ---------- Pop-ups ---------- */
  function setupModal(modal) {
    var lastFocus = null;

    function close() {
      if (modal.hidden) return;
      modal.hidden = true;
      document.body.classList.remove("cr-modal-open");
      document.removeEventListener("keydown", onKey);
      if (lastFocus) lastFocus.focus();
    }
    function open() {
      lastFocus = document.activeElement;
      modal.hidden = false;
      document.body.classList.add("cr-modal-open");
      document.addEventListener("keydown", onKey);
      modal.querySelector(".cr-btn").focus();
    }
    function onKey(e) {
      if (e.key === "Escape") { if (!modal.hasAttribute("data-busy")) close(); return; }
      if (e.key !== "Tab") return;
      var items = modal.querySelectorAll("button:not(:disabled)");
      if (!items.length) { e.preventDefault(); return; }
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    modal.addEventListener("click", function (e) {
      if (modal.hasAttribute("data-busy")) return;
      if (e.target === modal || e.target.closest("[data-close]")) close();
    });
    function busy(on) {
      modal.toggleAttribute("data-busy", on);
      modal.querySelectorAll("button").forEach(function (b) { b.disabled = on; });
    }
    return { open: open, close: close, busy: busy };
  }

  /* ---------- Dropdown (one choice, many choices, or chips with search) ---------- */
  var CHECK = '<span class="cr-option__box" aria-hidden="true"><svg viewBox="0 0 12 10" width="11" height="9"><path d="M1.5 5l3 3 6-6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
  var REMOVE = '<svg viewBox="0 0 13 13" width="13" height="13" aria-hidden="true"><path d="M2.4 2.4l8.2 8.2M10.6 2.4l-8.2 8.2" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>';

  function createSelect(o) {
    var root = $(o.id);
    var control = root.querySelector(".cr-control");
    var toggle = root.querySelector(".cr-toggle");
    var valueBox = $(o.id + "Value");
    var selected = [];
    var shown = o.options.slice();
    var active = -1;

    var pop = document.createElement("div");
    pop.className = "cr-pop";
    pop.hidden = true;
    pop.innerHTML = (o.search ? '<input class="cr-pop__search" type="text" role="combobox" aria-expanded="true" aria-autocomplete="list" autocomplete="off" placeholder="Search" aria-label="Search styles" aria-controls="' + o.id + 'List">' : "") +
      '<ul class="cr-pop__list" id="' + o.id + 'List" role="listbox" tabindex="-1" aria-labelledby="' + o.id + 'Label"' + (o.multi ? ' aria-multiselectable="true"' : "") + "></ul>";
    root.appendChild(pop);
    var list = pop.querySelector("ul");
    var search = pop.querySelector("input");
    var keyTarget = search || list;

    function isFull() { return !!o.max && selected.length >= o.max; }

    function renderList() {
      list.innerHTML = shown.length ? shown.map(function (opt, i) {
        var on = selected.indexOf(opt) > -1;
        return '<li class="cr-option' + (i === active ? " is-active" : "") + '" id="' + o.id + "-" + i + '" role="option" data-i="' + i + '" aria-selected="' + on + '"' +
          (!on && isFull() ? ' aria-disabled="true"' : "") + ">" + (o.multi ? CHECK : "") + "<span>" + esc(opt) + "</span></li>";
      }).join("") : '<li class="cr-pop__empty" role="presentation">No styles found.</li>';
      if (active > -1 && shown.length) keyTarget.setAttribute("aria-activedescendant", o.id + "-" + active);
      else keyTarget.removeAttribute("aria-activedescendant");
    }

    function renderValue() {
      if (o.chips) {
        valueBox.innerHTML = selected.map(function (s) {
          return '<span class="cr-chip">' + esc(shortStyle(s)) + '<button class="cr-chip__remove" type="button" data-remove="' + esc(s) + '" aria-label="Remove ' + esc(s) + '">' + REMOVE + "</button></span>";
        }).join("");
        $(o.id + "Count").textContent = selected.length + " / " + o.max;
        return;
      }
      var text = api.text();
      valueBox.textContent = text || o.placeholder;
      valueBox.title = text;
      valueBox.classList.toggle("is-placeholder", !text);
    }

    function changed() {
      renderValue();
      renderList();
      if (o.onChange) o.onChange();
    }

    function choose(i) {
      var opt = shown[i];
      if (!opt) return;
      var at = selected.indexOf(opt);
      if (!o.multi) { selected = [opt]; changed(); close(true); return; }
      if (o.all && opt === o.all) {
        selected = at > -1 ? [] : o.options.slice();
      } else {
        if (at < 0 && isFull()) return;
        if (at > -1) selected.splice(at, 1); else selected.push(opt);
        if (o.all) {
          var rooms = o.options.filter(function (x) { return x !== o.all; });
          selected = rooms.filter(function (x) { return selected.indexOf(x) > -1; });
          if (selected.length === rooms.length) selected = o.options.slice();
        }
      }
      changed();
    }

    function scrollToActive() {
      var el = list.querySelector(".is-active");
      if (!el) return;
      if (el.offsetTop < list.scrollTop + list.offsetTop) list.scrollTop = el.offsetTop - list.offsetTop;
      else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.offsetTop + list.clientHeight) list.scrollTop = el.offsetTop + el.offsetHeight - list.offsetTop - list.clientHeight;
    }

    function open() {
      if (!pop.hidden) return;
      shown = o.options.slice();
      if (search) search.value = "";
      active = Math.max(0, shown.indexOf(selected[0]));
      pop.hidden = false;
      root.classList.add("is-open");
      toggle.setAttribute("aria-expanded", "true");
      renderList();
      keyTarget.focus({ preventScroll: true });
      pop.scrollIntoView({ block: "nearest" });
      scrollToActive();
    }

    function close(focusBack) {
      if (pop.hidden) return;
      pop.hidden = true;
      root.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      if (focusBack) toggle.focus();
    }

    toggle.addEventListener("click", function () { if (pop.hidden) open(); else close(true); });
    toggle.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(); }
    });

    control.addEventListener("click", function (e) {
      var b = e.target.closest("[data-remove]");
      if (!b) return;
      selected = selected.filter(function (s) { return s !== b.getAttribute("data-remove"); });
      changed();
      toggle.focus();
    });

    /* keep the keyboard focus in the list while choosing with the mouse */
    list.addEventListener("mousedown", function (e) { if (e.target.closest(".cr-option")) e.preventDefault(); });
    list.addEventListener("click", function (e) {
      var li = e.target.closest(".cr-option");
      if (!li) return;
      active = Number(li.getAttribute("data-i"));
      choose(active);
    });
    list.addEventListener("mousemove", function (e) {
      var li = e.target.closest(".cr-option");
      if (!li || li.classList.contains("is-active")) return;
      var old = list.querySelector(".is-active");
      if (old) old.classList.remove("is-active");
      li.classList.add("is-active");
      active = Number(li.getAttribute("data-i"));
      keyTarget.setAttribute("aria-activedescendant", li.id);
    });

    if (search) {
      search.addEventListener("input", function () {
        var q = search.value.trim().toLowerCase();
        shown = o.options.filter(function (x) { return x.toLowerCase().indexOf(q) > -1; });
        active = shown.length ? 0 : -1;
        renderList();
        list.scrollTop = 0;
      });
    }

    pop.addEventListener("keydown", function (e) {
      var n = shown.length;
      if (e.key === "Escape") { e.preventDefault(); close(true); }
      else if (e.key === "Tab") { close(true); }
      else if (e.key === "Enter" || (e.key === " " && !search)) { e.preventDefault(); choose(active); }
      else if (n && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        active = (active + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
        renderList();
        scrollToActive();
      }
    });

    document.addEventListener("click", function (e) {
      if (!pop.hidden && !e.composedPath().includes(root)) close(false);
    });

    var api = {
      get: function () { return selected.slice(); },
      set: function (values) {
        selected = (values || []).filter(function (v) { return o.options.indexOf(v) > -1; }).slice(0, o.max || undefined);
        if (o.all && selected.indexOf(o.all) > -1) selected = o.options.slice();
        renderValue();
      },
      text: function () { return o.all && selected.indexOf(o.all) > -1 ? o.all : selected.join(", "); },
      focus: function () { toggle.focus(); },
      toggle: toggle
    };
    renderValue();
    return api;
  }

  /* ========== PAGE: request form ========== */
  function pageRequest() {
    var editId = params.get("edit");
    var old = editId || window.NESTRO_CONSULTATION ? findConsultation(editId) : null;
    if (editId && (!old || (old.status !== "request" && old.status !== "rejected"))) { location.replace(LINKS.consultations); return; }

    var designerId = old ? designerIdOf(old) : params.get("designer") || "";
    var designer = window.NESTRO_DESIGNER || DESIGNERS[designerId];
    if (window.NESTRO_DESIGNER && designer.id) designerId = String(designer.id);
    if (!designer && old) designer = { name: old.designer };
    if (!designer) { location.replace(LINKS.designers); return; }

    /* a designer can't send a request to their own profile (demo designer: mera-deep, same as designer-profile.js) */
    if (ROLE === "designer" && !old && designerId === String(CFG.currentDesignerId || "mera-deep")) {
      location.replace(link(LINKS.designerProfile, "id", designerId));
      return;
    }
    setBackLink(designerId);

    var form = $("crForm");
    var budget = $("budget"), details = $("details"), timing = $("timing");
    var projectType = createSelect({ id: "projectType", options: PROJECT_TYPES, placeholder: "Choose Project type", onChange: function () { recheck("projectType"); } });
    var spaceTypes = createSelect({ id: "spaceTypes", options: SPACE_TYPES, multi: true, all: ALL_ROOMS, placeholder: "Choose Space type", onChange: function () { recheck("spaceTypes"); } });
    var styles = createSelect({ id: "styles", options: STYLES, multi: true, max: MAX_STYLES, chips: true, search: true, onChange: function () { recheck("styles"); } });

    if (old) {
      var r = old.request || fromOldData(old);
      projectType.set([r.projectType]);
      spaceTypes.set(r.spaceTypes);
      styles.set(r.styles);
      budget.value = r.budget || "";
      details.value = r.details || "";
      timing.value = r.timing || "";
    }

    var FIELDS = {
      projectType: { el: projectType.toggle, ok: function () { return projectType.get().length > 0; } },
      spaceTypes: { el: spaceTypes.toggle, ok: function () { return spaceTypes.get().length > 0; } },
      styles: { el: styles.toggle, ok: function () { return styles.get().length > 0; } },
      budget: { el: budget, ok: function () { return /\d/.test(budget.value); } },
      details: { el: details, ok: function () { return details.value.trim() !== ""; } }
    };

    function check(name) {
      var ok = FIELDS[name].ok();
      var box = form.querySelector('[data-field="' + name + '"]');
      box.classList.toggle("is-error", !ok);
      $(name + "Error").hidden = ok;
      FIELDS[name].el.setAttribute("aria-invalid", String(!ok));
      var row = box.closest(".cr-row");
      if (row) row.classList.toggle("has-error", !!row.querySelector(".is-error"));
      return ok;
    }
    /* after an error is shown, remove it as soon as the field is fixed */
    function recheck(name) {
      if (form.querySelector('[data-field="' + name + '"]').classList.contains("is-error")) check(name);
    }
    budget.addEventListener("input", function () { recheck("budget"); });
    details.addEventListener("input", function () { recheck("details"); });

    /* "200-500" → "$200 - $500" */
    budget.addEventListener("blur", function () {
      var m = budget.value.trim().match(/^\$?\s*(\d[\d,]*)(?:\s*[-–]\s*\$?\s*(\d[\d,]*))?\s*\$?$/);
      if (m) budget.value = "$" + m[1] + (m[2] ? " - $" + m[2] : "");
    });

    var modal = setupModal($("reviewModal"));
    var request = null;

    function row(label, html, mod) {
      return '<div class="cr-review__row' + (mod ? " cr-review__row--" + mod : "") + '"><dt>' + label + "</dt><dd>" + html + "</dd></div>";
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      window.Nestro.hideToast();
      var bad = Object.keys(FIELDS).filter(function (name) { return !check(name); });
      if (bad.length) { FIELDS[bad[0]].el.focus(); return; }

      request = {
        projectType: projectType.get()[0],
        spaceTypes: spaceTypes.get(),
        styles: styles.get(),
        budget: budget.value.trim(),
        details: details.value.trim(),
        timing: timing.value.trim()
      };
      $("reviewText").textContent = "Check your answers before sending them to " + designer.name + ".";
      $("reviewList").innerHTML =
        row("Project type", esc(request.projectType)) +
        row("Space type", esc(spaceTypes.text())) +
        row("Design preferences", '<span class="cr-review__tags">' + request.styles.map(function (s) { return "<span>" + esc(shortStyle(s)) + "</span>"; }).join("") + "</span>") +
        row("Budget", esc(request.budget)) +
        row("Project details", esc(request.details), "details") +
        (request.timing ? row("Preferred timing", esc(request.timing)) : "");
      modal.open();
    });

    $("confirmSend").addEventListener("click", function () {
      modal.busy(true);
      send().then(function (id) {
        location.href = link(LINKS.waitingRoom, "id", id);
      }).catch(function (error) {
        modal.busy(false);
        modal.close();
        showError(error);
      });
    });

    function send() {
      if (CFG.consultationRequestUrl) {
        return post(CFG.consultationRequestUrl, { id: old ? old.id : null, designerId: designerId, request: request }).then(function (res) {
          if (!res.id && !old) throw new Error("No consultation id");
          return res.id || old.id;
        });
      }
      /* demo: saved in this browser (My Consultations) */
      return new Promise(function (resolve) { setTimeout(resolve, 700); }).then(function () {
        if (navigator.onLine === false || params.get("simulate") === "error") throw new Error("Not sent");
        var rows = ACCOUNT.data.consultations;
        var c = old;
        if (!c) {
          var year = new Date().getFullYear();
          var last = rows.reduce(function (n, x) {
            var m = String(x.id).match(/^CONS-(\d{4})-(\d+)$/);
            return m && Number(m[1]) === year ? Math.max(n, Number(m[2])) : n;
          }, 0);
          c = { id: "CONS-" + year + "-" + String(last + 1).padStart(3, "0"), designer: designer.name, designerId: designerId, img: designer.photo, payment: "unpaid" };
        }
        var before = JSON.stringify(c);
        c.room = spaceTypes.text();
        c.service = request.projectType;
        c.status = "request";
        c.unread = false;
        c.reason = "";
        c.sentAt = new Date().toISOString();
        c.request = request;
        if (!old) rows.unshift(c);
        try { saveAccount(c.sentAt); } catch (err) {
          if (!old) rows.shift(); else Object.assign(c, JSON.parse(before));
          throw err;
        }
        return c.id;
      });
    }
  }

  /* the first demo consultations have a room and a service only */
  function fromOldData(c) {
    var room = String(c.room || "").toLowerCase();
    var space = /dining|kitchen/.test(room) ? "Dining and kitchen"
      : SPACE_TYPES.filter(function (s) { return s.toLowerCase() === room; })[0];
    return { projectType: c.service, spaceTypes: space ? [space] : [], styles: [] };
  }

  /* ========== PAGE: waiting room / declined ========== */
  function sentText(iso) {
    var min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
    if (isNaN(min)) return "";
    function ago(n, unit) { return "Sent " + n + " " + unit + (n === 1 ? "" : "s") + " ago"; }
    if (min < 1) return "Sent just now";
    if (min < 60) return ago(min, "minute");
    if (min < 1440) return ago(Math.floor(min / 60), "hour");
    return ago(Math.floor(min / 1440), "day");
  }

  function pageWaiting() {
    var c = findConsultation(params.get("id"));
    if (!c || (c.status !== "request" && c.status !== "rejected")) { location.replace(LINKS.consultations); return; }

    setBackLink(designerIdOf(c));
    document.querySelectorAll("[data-edit]").forEach(function (a) { a.href = link(LINKS.request, "edit", c.id); });

    if (c.status === "rejected") {
      document.title = "Request Declined | Nestro Home";
      /* the first demo consultations have no saved reason: use a sample text */
      var reason = c.reason || (c.request || window.NESTRO_CONSULTATION ? "" :
        "Unfortunately, my current schedule is fully booked, and I won't be able to dedicate the time needed to deliver your " +
        String(c.room || "").toLowerCase() + " redesign within your requested timeframe.");
      $("rejectedName").textContent = c.designer;
      $("reasonText").textContent = reason;
      $("reasonBox").hidden = !reason;
      $("otherDesigner").href = LINKS.designers;
      $("rejectedCard").hidden = false;
      return;
    }

    $("waitingTitle").textContent = "Waiting for " + c.designer + " to review and accept your request";
    $("waitingText").textContent = "Your request has been delivered to " + String(c.designer).split(" ")[0] +
      ". Once the designer reviews your project scope and accepts the request, you will be notified to discuss the terms and confirm your consultation.";
    function showTime() {
      var text = c.sentAt ? sentText(c.sentAt) : "";
      $("sentTime").textContent = text;
      $("sentTime").hidden = !text;
    }
    showTime();
    setInterval(showTime, 30000);
    $("waitingCard").hidden = false;

    var modal = setupModal($("cancelModal"));
    $("cancelRequest").addEventListener("click", modal.open);
    $("confirmCancel").addEventListener("click", function () {
      modal.busy(true);
      cancel().then(function () {
        /* short message shown by account.js on My Consultations */
        try { sessionStorage.setItem("nestro.flash", JSON.stringify({ type: "success", text: "Your request has been cancelled." })); } catch (e) { /* ignore */ }
        location.replace(LINKS.consultations);
      }).catch(function (error) {
        modal.busy(false);
        modal.close();
        showError(error);
      });
    });

    function cancel() {
      if (CFG.consultationCancelUrl) return post(CFG.consultationCancelUrl, { id: c.id });
      return new Promise(function (resolve) {
        c.status = "cancelled";
        try { saveAccount(c.id); } catch (e) { c.status = "request"; throw e; }
        resolve();
      });
    }
  }

  if (PAGE === "consultation-request") pageRequest();
  if (PAGE === "consultation-waiting-room") pageWaiting();
})();
