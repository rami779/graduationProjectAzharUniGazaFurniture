/* Nestro Home — designer-workspace.js (Design Workspace, designer only)
   The pages are drawn by Django (templates/workspace/). This file adds what the designer can do
   and sends it to /workspace/api/<action>/ (graduation/designer_workspace.py). */
(function () {
  "use strict";

  var CFG = window.NESTRO_CONFIG || {};
  var API = document.body.dataset.api || "";
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function on(target, type, run) {
    var el = typeof target === "string" ? $(target) : target;
    if (el) el.addEventListener(type, run);
  }
  function json(id) { var el = document.getElementById(id); return el ? JSON.parse(el.textContent) : null; }
  function make(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }

  /* ---------- sending ---------- */
  function send(action, data) { return post(API.replace("/action/", "/" + action + "/"), data); }
  function post(url, data) {
    var form = data instanceof FormData;
    var headers = { "X-CSRFToken": CFG.csrfToken || "" };
    if (!form) headers["Content-Type"] = "application/json";
    return fetch(url, {
      method: "POST", credentials: "same-origin", headers: headers, body: form ? data : JSON.stringify(data)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (answer) {
        if (r.ok) return answer;
        throw new Error(answer.message || "Something went wrong. Please try again.");
      });
    }, function () { throw new Error("No connection. Please check your internet and try again."); });
  }

  function problem(box, text) {
    var el = $(".dw-form-error", box);
    if (!el) return;
    el.textContent = text || "";
    el.hidden = !text;
    if (text) el.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  /* the button waits for the answer; an error is shown inside the box */
  function submit(button, box, action, data, done) {
    if (button.disabled) return;
    problem(box, "");
    button.disabled = true;
    send(action, data).then(done).catch(function (e) {
      button.disabled = false;
      problem(box, e.message);
    });
  }

  var toastTimer;
  function toast(text, info) {
    var el = $("#dwToast");
    el.textContent = text;
    el.classList.toggle("is-info", !!info);
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 4500);
  }
  /* a message that is shown after the page is loaded again */
  function reloadWith(text, url) {
    try { sessionStorage.setItem("dwToast", text); } catch (e) { /* storage blocked */ }
    dirty = false;
    if (url && url.split("#")[0] !== location.pathname + location.search) { location.href = url; return; }
    if (url) history.replaceState(null, "", url);
    location.reload();
  }
  try {
    var waiting = sessionStorage.getItem("dwToast");
    if (waiting) { sessionStorage.removeItem("dwToast"); toast(waiting); }
  } catch (e) { /* storage blocked */ }

  /* ---------- windows ---------- */
  var opened = null, cameFrom = null;
  function openModal(id) {
    if (opened) opened.hidden = true; else cameFrom = document.activeElement;
    opened = document.getElementById(id);
    problem(opened, "");
    opened.hidden = false;
    document.body.classList.add("dw-modal-open");
    ($("textarea, input", opened) || $(".dw-modal__actions button", opened)).focus();
  }
  function closeModal() {
    if (!opened) return;
    opened.hidden = true;
    opened = null;
    document.body.classList.remove("dw-modal-open");
    if (cameFrom) cameFrom.focus();
  }
  document.addEventListener("click", function (e) {
    var open = e.target.closest("[data-open]");
    if (open) openModal(open.dataset.open);
    var soon = e.target.closest("[data-soon]");
    if (soon) toast(soon.dataset.soon, true);
  });
  $$(".dw-modal").forEach(function (modal) {
    modal.addEventListener("mousedown", function (e) { if (e.target === modal) closeModal(); });
    modal.addEventListener("click", function (e) { if (e.target.closest("[data-close]")) closeModal(); });
  });
  document.addEventListener("keydown", function (e) {
    if (!opened) return;
    if (e.key === "Escape") closeModal();
    if (e.key === "Tab") {
      var items = $$("button, input, textarea, select", opened).filter(function (x) { return !x.disabled && x.offsetParent; });
      var last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); items[0].focus(); }
    }
  });

  /* ---------- unsaved changes (profile and project forms) ---------- */
  var dirty = false, afterLeave = null;
  function leave(run) {
    if (!dirty) { run(); return; }
    afterLeave = run;
    openModal("unsavedModal");
  }
  on("#leaveYes", "click", function () { dirty = false; closeModal(); if (afterLeave) afterLeave(); });
  if ($("#unsavedModal")) {
    document.addEventListener("click", function (e) {
      var a = e.target.closest("a[href]");
      if (!dirty || !a || a.target || e.ctrlKey || e.metaKey || a.getAttribute("href").charAt(0) === "#") return;
      e.preventDefault();
      leave(function () { location.href = a.href; });
    });
    window.addEventListener("beforeunload", function (e) { if (dirty) e.preventDefault(); });
  }

  /* ---------- project cards ---------- */
  $$("[data-slider]").forEach(function (slider) {
    var track = $(".dw-slider__track", slider), prev = $("[data-prev]", slider), next = $("[data-next]", slider);
    function update() {
      prev.disabled = track.scrollLeft < 2;
      next.disabled = track.scrollLeft + track.clientWidth > track.scrollWidth - 2;
    }
    function move(way) { track.scrollBy({ left: way * (track.firstElementChild.offsetWidth + 36) }); }
    prev.addEventListener("click", function () { move(-1); });
    next.addEventListener("click", function () { move(1); });
    track.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    update();
  });

  /* ---------- new requests: review, accept, decline ---------- */
  var reviews = json("dwReviews");
  if (reviews) {
    var request = null;
    var review = function (id) {
      request = reviews.filter(function (r) { return String(r.id) === String(id); })[0];
      if (!request) return;
      $("#reviewTitle").textContent = request.client + "’s request";
      $("#declineTitle").textContent = "Decline " + request.client + "'s Request";
      $("#reviewRows").replaceChildren.apply($("#reviewRows"), request.rows.filter(function (r) { return r[1]; }).map(function (r) {
        var row = make("div");
        row.append(make("dt", "", r[0]), make("dd", "", r[1]));
        return row;
      }));
      openModal("reviewModal");
    };
    $$("[data-review]").forEach(function (b) { b.addEventListener("click", function () { review(b.dataset.review); }); });
    on("#reviewDecline", "click", function () { openModal("declineModal"); });
    on("#declineBack", "click", function () { openModal("reviewModal"); });
    on("#reviewAccept", "click", function () {
      submit(this, $("#reviewModal"), "respond", { id: request.id, decision: "accept" }, function (answer) {
        reloadWith("You accepted " + request.first + "’s request.", answer.url + "#messages");
      });
    });
    on("#declineForm", "submit", function (e) {
      e.preventDefault();
      var reason = this.elements.reason.value.trim();
      if (!reason) { problem(this, "Please write the rejection reason."); return; }
      submit($("[type=submit]", this), this, "respond", { id: request.id, decision: "decline", reason: reason }, function () {
        reloadWith("The request was declined.", location.pathname);
      });
    });
    var asked = new URLSearchParams(location.search).get("review");
    if (asked) review(asked);
  }

  /* ---------- list of consultations ---------- */
  $$("[data-filter]").forEach(function (button) {
    button.addEventListener("click", function () {
      var shown = 0;
      $$("[data-filter]").forEach(function (b) { b.setAttribute("aria-pressed", String(b === button)); });
      $$("#consultationList [data-group]").forEach(function (li) {
        li.hidden = !!button.dataset.filter && li.dataset.group !== button.dataset.filter;
        if (!li.hidden) shown += 1;
      });
      $("#consultationNone").hidden = shown > 0;
    });
  });

  /* ---------- one consultation ---------- */
  var room = $("#room");
  if (room) {
    var ID = room.dataset.id;
    var names = $$(".cw-tab").map(function (t) { return t.dataset.tab; });
    var showTab = function (name) {
      if (names.indexOf(name) < 0) name = "overview";
      $$(".cw-tab").forEach(function (t) {
        var active = t.dataset.tab === name;
        t.setAttribute("aria-selected", String(active));
        t.tabIndex = active ? 0 : -1;
      });
      $$(".cw-panel").forEach(function (p) { p.hidden = p.id !== "panel-" + name; });
      history.replaceState(null, "", "#" + name);
      if (name === "messages") {
        var list = $("#chatList");
        list.scrollTop = list.scrollHeight;
        if ($("#unread")) send("read", { id: ID }).then(function () { if ($("#unread")) $("#unread").remove(); }).catch(function () { /* tried again next time */ });
      }
    };
    $$(".cw-tab").forEach(function (t, i) {
      t.addEventListener("click", function () { showTab(t.dataset.tab); });
      t.addEventListener("keydown", function (e) {
        var step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        var to = $$(".cw-tab")[(i + step + names.length) % names.length];
        showTab(to.dataset.tab);
        to.focus();
      });
    });
    $$("[data-go]").forEach(function (b) { b.addEventListener("click", function () { showTab(b.dataset.go); window.scrollTo({ top: 0, behavior: "smooth" }); }); });
    window.addEventListener("hashchange", function () { showTab(location.hash.slice(1)); });
    showTab(location.hash.slice(1));

    var note = function (text, error) {
      var el = $("#chatNote");
      el.textContent = text;
      el.className = "cw-composer__note" + (error ? " cw-composer__note--error" : "");
      el.hidden = !text;
    };
    /* messages: send, and the three dots (edit, delete) beside the designer's own */
    var chat = $("#chatList"), editing = null;
    var closeMenus = function (but) {
      $$(".cw-msg__actions", chat).forEach(function (m) {
        if (m === but) return;
        m.hidden = true;
        m.previousElementSibling.setAttribute("aria-expanded", "false");
      });
    };
    var stopEdit = function () {
      if (!editing) return;
      editing = null;
      $("#chatSend").textContent = "Send";
      $("#chatInput").value = "";
      note("");
    };
    on("#chatForm", "submit", function (e) {
      e.preventDefault();
      var input = $("#chatInput"), button = $("[type=submit]", this), text = input.value.trim();
      if (button.disabled) return;
      if (!text) { note("Please write a message first.", true); input.focus(); return; }
      button.disabled = true;
      var box = editing;
      (box ? send("message-edit", { id: ID, message: box.dataset.id, body: text }) : send("message", { id: ID, body: text })).then(function (m) {
        if (box) {
          var bubble = $(".cw-msg__bubble", box);
          bubble.textContent = m.text;
          bubble.append(make("span", "cw-msg__edited", "(edited)"));
          stopEdit();
          return;
        }
        var row = make("div", "cw-msg__row"), menu = $("#msgMenu"), days = $$(".cw-day", chat);
        box = make("div", "cw-msg cw-msg--out");
        box.dataset.id = m.id;
        if (menu) row.append(menu.content.cloneNode(true));
        row.append(make("div", "cw-msg__bubble", m.text));
        box.append(make("p", "cw-msg__meta", "You " + m.time), row);
        if ($("#chatEmpty")) $("#chatEmpty").remove();
        if (!days.length || days[days.length - 1].textContent !== m.day) chat.append(make("p", "cw-day", m.day));
        chat.append(box);
        chat.scrollTop = chat.scrollHeight;
        input.value = "";
        note(m.notice);
      }).catch(function (err) { note(err.message, true); }).then(function () { button.disabled = false; input.focus(); });
    });
    on("#chatInput", "keydown", function (e) { if (e.key === "Escape") stopEdit(); });
    document.addEventListener("click", function (e) {
      var dots = e.target.closest(".cw-msg__dots"), menu = dots && dots.nextElementSibling;
      closeMenus(menu);
      if (!dots) return;
      menu.hidden = !menu.hidden;
      dots.setAttribute("aria-expanded", String(!menu.hidden));
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMenus(); });
    chat.addEventListener("click", function (e) {
      var button = e.target.closest("[data-msg-edit], [data-msg-delete]");
      if (!button) return;
      var box = button.closest(".cw-msg"), input = $("#chatInput");
      if (button.hasAttribute("data-msg-edit")) {
        editing = box;
        input.value = $(".cw-msg__bubble", box).firstChild.nodeValue;
        $("#chatSend").textContent = "Save";
        note("Editing your message. ");
        var cancel = make("button", "", "Cancel");
        cancel.type = "button";
        cancel.addEventListener("click", stopEdit);
        $("#chatNote").append(cancel);
        input.focus();
        return;
      }
      button.disabled = true;
      send("message-delete", { id: ID, message: box.dataset.id }).then(function () {
        if (editing === box) stopEdit();
        var before = box.previousElementSibling, after = box.nextElementSibling;
        box.remove();
        /* a day without messages loses its label */
        if (before && before.matches(".cw-day") && (!after || after.matches(".cw-day"))) before.remove();
        toast("Message deleted.");
      }).catch(function (err) { button.disabled = false; toast(err.message, true); });
    });
    $$("[data-upload]").forEach(function (input) {
      input.addEventListener("change", function () {
        if (!input.files.length) return;
        var data = new FormData(), count = input.files.length;
        data.append("id", ID);
        Array.prototype.forEach.call(input.files, function (f) { data.append("files", f); });
        input.value = "";
        toast("Uploading…", true);
        send("files", data).then(function () {
          reloadWith(count + (count > 1 ? " files were shared." : " file was shared."), location.pathname + "#files");
        }).catch(function (err) { toast(err.message, true); });
      });
    });

    /* terms: form → review → "Accept & Propose" */
    var form = $("#termsForm"), draft = null;
    var step = function (id) {
      ["termsView", "termsForm", "termsDraft"].forEach(function (x) { document.getElementById(x).hidden = x !== id; });
    };
    on("#termsEdit", "click", function () { step("termsForm"); form.elements.price.focus(); });
    on("#termsCancel", "click", function () { step("termsView"); });
    on("#termsBack", "click", function () { step("termsForm"); });
    /* the fee is typed by hand: digits and one point (Arabic digits become 0-9) */
    if (form) form.elements.price.addEventListener("input", function () {
      var clean = this.value
        .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, function (d) { return d.charCodeAt(0) & 15; })
        .replace(/\u066B/g, ".").replace(/[^\d.]/g, "").replace(/^(\d*\.\d{0,2}).*$/, "$1");
      if (clean !== this.value) this.value = clean;
    });
    on(form, "submit", function (e) {
      e.preventDefault();
      problem(form, "");
      var fee = Number(form.elements.price.value);
      form.elements.price.setCustomValidity(fee >= 1 && fee <= 50000 ? "" : "fee");
      var bad = $$("input, textarea", form).filter(function (x) { return !x.checkValidity() || (x.required && !x.value.trim()); })[0];
      if (bad) {
        problem(form, bad.name === "price" ? "The fee must be between $1 and $50,000." :
          bad.name === "scope" ? "Please describe the scope in at least 10 characters." :
          "Please fill in all the required fields.");
        bad.focus();
        return;
      }
      draft = { id: ID };
      $$("input, textarea", form).forEach(function (x) { draft[x.name] = x.value.trim(); });
      var lines = draft.deliverables.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
      draft.deliverables = lines.join("\n");
      var view = $("#termsDraft");
      $("[data-show=price]", view).textContent = "$" + Number(draft.price).toFixed(2) + " USD";
      ["duration", "scope", "scheduling_details"].forEach(function (key) { $("[data-show=" + key + "]", view).textContent = draft[key]; });
      $("[data-block=scheduling_details]", view).hidden = !draft.scheduling_details;
      $("[data-show=deliverables]", view).replaceChildren.apply($("[data-show=deliverables]", view), lines.map(function (x) { return make("li", "", x); }));
      step("termsDraft");
    });
    on("#termsSend", "click", function () {
      submit(this, $("#termsDraft"), "terms", draft, function () {
        reloadWith("The terms were sent to the client.", location.pathname + "#terms");
      });
    });
    on("#deliverYes", "click", function () {
      submit(this, $("#deliverModal"), "deliver", { id: ID }, function () {
        reloadWith("The work was marked as delivered.", location.pathname + "#files");
      });
    });
    on("#reportForm", "submit", function (e) {
      e.preventDefault();
      var data = new FormData(this);
      if (!data.get("reason")) { problem(this, "Please choose a reason."); return; }
      submit($("[type=submit]", this), this, "report", { id: ID, reason: data.get("reason"), details: data.get("details").trim() }, function () {
        reloadWith("Your report was sent to our team.", location.pathname + "#overview");
      });
    });
  }

  /* ---------- profile ---------- */
  var profile = json("dwProfile"), profileForm = $("#profileForm");
  if (profileForm) {
    var ARROW = '<svg viewBox="0 0 14 10" width="14" height="10" fill="none" aria-hidden="true"><path d="M1.5 1.5L7 8l5.5-6.5" stroke="currentColor" stroke-width="2"/></svg>';

    /* list with check boxes and chips; options: [[value, label], ...] */
    var multi = function (name, options, chosen, max, changed) {
      var root = $('[data-multi="' + name + '"]');
      var box = make("div", "dw-multi__box"), chips = make("div", "dw-multi__chips"), list = make("div", "dw-multi__list");
      var toggle = make("button", "dw-multi__toggle");
      toggle.type = "button";
      toggle.innerHTML = ARROW;
      toggle.setAttribute("aria-label", "Choose");
      list.hidden = true;
      var open = function (yes) { list.hidden = !yes; toggle.setAttribute("aria-expanded", String(yes)); };
      open(false);
      var draw = function () {
        chips.replaceChildren.apply(chips, options.filter(function (o) { return chosen.indexOf(o[0]) > -1; }).map(function (o) {
          var chip = make("span", "dw-multi__chip", o[1]), x = make("button", "", "×");
          x.type = "button";
          x.setAttribute("aria-label", "Remove " + o[1]);
          x.addEventListener("click", function (e) { e.stopPropagation(); set(o[0], false); });
          chip.append(x);
          return chip;
        }));
        $$("input", list).forEach(function (input, i) {
          input.checked = chosen.indexOf(options[i][0]) > -1;
          input.disabled = !input.checked && chosen.length >= max;
        });
      };
      var set = function (value, yes) {
        chosen = chosen.filter(function (v) { return v !== value; });
        if (yes) chosen.push(value);
        dirty = true;
        draw();
        if (changed) changed(chosen);
      };
      options.forEach(function (o) {
        var label = make("label", "dw-check"), input = make("input");
        input.type = "checkbox";
        input.addEventListener("change", function () { set(o[0], input.checked); });
        label.append(input, o[1]);
        list.append(label);
      });
      box.append(chips, toggle);
      root.append(box, list);
      box.addEventListener("click", function () { open(list.hidden); });
      document.addEventListener("click", function (e) { if (!root.contains(e.target)) open(false); });
      root.addEventListener("keydown", function (e) { if (e.key === "Escape") { open(false); toggle.focus(); } });
      draw();
      return function () { return chosen; };
    };

    var specs = multi("specializations", profile.specializations, profile.chosen.specializations, 5);
    var styles = multi("styles", profile.styles, profile.chosen.styles, 5);

    var slots = profile.slots.map(function (s) { return s.slice(); });   /* [day, start, end] */
    var clock = function (t) {
      var h = Number(t.slice(0, 2));
      return (h % 12 || 12) + t.slice(2) + (h < 12 ? " am" : " pm");
    };
    var timeSelect = function (slot, part, label) {
      var select = make("select"), times = [];
      for (var i = 0; i < 48; i++) times.push(("0" + Math.floor(i / 2)).slice(-2) + (i % 2 ? ":30" : ":00"));
      if (times.indexOf(slot[part]) < 0) times.push(slot[part]);
      times.sort().forEach(function (t) { select.add(new Option(clock(t), t, false, t === slot[part])); });
      select.setAttribute("aria-label", label);
      select.addEventListener("change", function () { slot[part] = select.value; dirty = true; });
      return select;
    };
    var drawSlots = function () {
      slots.sort(function (a, b) { return a[0] - b[0] || (a[1] < b[1] ? -1 : 1); });
      $("#slots").replaceChildren.apply($("#slots"), slots.map(function (slot) {
        var row = make("div", "dw-slot"), name = profile.days[slot[0]];
        row.append(make("b", "", name), make("span", "", "Available from"), timeSelect(slot, 1, name + " from"), make("span", "", "to"), timeSelect(slot, 2, name + " to"));
        return row;
      }));
    };
    multi("days", profile.days.map(function (d, i) { return [i, d]; }),
      slots.map(function (s) { return s[0]; }).filter(function (d, i, all) { return all.indexOf(d) === i; }), 7,
      function (days) {
        slots = slots.filter(function (s) { return days.indexOf(s[0]) > -1; });
        days.forEach(function (d) { if (!slots.some(function (s) { return s[0] === d; })) slots.push([d, "09:00", "17:00"]); });
        drawSlots();
      });
    drawSlots();

    profileForm.addEventListener("input", function () { dirty = true; });
    on(profileForm.elements.designer_photo, "change", function () {
      if (this.files[0]) $("#photoView").src = URL.createObjectURL(this.files[0]);
    });
    var saveProfile = function (button, publish) {
      var data = new FormData();
      ["name", "years_experience", "professional_title", "designer_about"].forEach(function (key) { data.append(key, profileForm.elements[key].value); });
      if (profileForm.elements.designer_photo.files[0]) data.append("designer_photo", profileForm.elements.designer_photo.files[0]);
      specs().forEach(function (v) { data.append("specializations", v); });
      styles().forEach(function (v) { data.append("styles", v); });
      slots.forEach(function (s) { data.append("day", s[0]); data.append("start", s[1]); data.append("end", s[2]); });
      data.append("publish", publish ? "1" : "0");
      submit(button, profileForm, "profile", data, function () {
        reloadWith(publish ? "Your profile is published." : "Your draft was saved. Clients can’t see your profile until you publish it.", location.pathname);
      });
    };
    profileForm.addEventListener("submit", function (e) { e.preventDefault(); saveProfile($("[type=submit]", profileForm), true); });
    on("#saveDraft", "click", function () { if (profile.published) openModal("draftModal"); else saveProfile(this, false); });
    on("#draftYes", "click", function () { closeModal(); saveProfile($("#saveDraft"), false); });
  }

  /* ---------- portfolio ---------- */
  var projectForm = $("#projectForm");
  if (projectForm) {
    var projects = json("dwProjects") || [], editing = null, cover = null, photos = [], removed = [], deleting = null;
    var MIN = Number(projectForm.dataset.min), MAX = Number(projectForm.dataset.max), WORDS = 80;
    var PLUS = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 2v20M2 12h20"/></svg>';
    var PEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4.500L17 3.500l3.5 3.500L8.5 19z"/></svg>';

    var coverInput = function (html, cls) {
      var label = make("label", cls), input = make("input", "visually-hidden");
      label.innerHTML = html;
      label.append(make("span", "visually-hidden", "Choose the project cover"));
      input.type = "file";
      input.accept = "image/jpeg,image/png,image/webp";
      input.addEventListener("change", function () {
        if (!input.files[0]) return;
        cover = { file: input.files[0], url: URL.createObjectURL(input.files[0]) };
        dirty = true;
        drawPhotos();
      });
      label.append(input);
      return label;
    };
    var thumb = function (photo, tool, tag) {
      var box = make(tag, "dw-thumb"), img = make("img");
      img.src = photo.url;
      img.alt = "";
      box.append(img, tool);
      return box;
    };
    var drawPhotos = function () {
      $("#coverBox").replaceChildren(cover ? thumb(cover, coverInput(PEN, ""), "div") : coverInput(PLUS, "dw-drop"));
      $("#photosBox").replaceChildren.apply($("#photosBox"), photos.map(function (photo, i) {
        var x = make("button", "", "×");
        x.type = "button";
        x.setAttribute("aria-label", "Remove photo " + (i + 1));
        x.addEventListener("click", function () {
          if (photo.id) removed.push(photo.id);
          photos.splice(i, 1);
          dirty = true;
          drawPhotos();
        });
        return thumb(photo, x, "li");
      }));
      $("#photoCount").textContent = photos.length ? photos.length + " added" : "";
    };
    var words = function () {
      var n = (projectForm.elements.description.value.match(/\S+/g) || []).length;
      $("#wordCount").textContent = n ? n + " / " + WORDS : "";
      return n;
    };
    var openForm = function (project) {
      editing = project;
      removed = [];
      projectForm.reset();
      problem(projectForm, "");
      var list = project ? project.photos.slice() : [];
      cover = list.shift() || null;
      photos = list;
      ["title", "description", "space_type", "design_style", "area", "completion_year"].forEach(function (key) {
        projectForm.elements[key].value = project && project[key] != null ? project[key] : "";
      });
      $("#projectFormTitle").textContent = project ? "Edit this Project" : "Add a Project to Your Portfolio";
      $("[type=submit]", projectForm).textContent = !project ? "Add this Project" : project.status === "draft" ? "Save & publish" : "Save project";
      drawPhotos();
      words();
      dirty = false;
      projectForm.hidden = false;
      projectForm.scrollIntoView({ behavior: "smooth" });
      $("#projectFormTitle").focus({ preventScroll: true });
    };
    var find = function (id) { return projects.filter(function (p) { return String(p.id) === id; })[0]; };

    on("#addProject", "click", function () { leave(function () { openForm(null); }); });
    on("#projectCancel", "click", function () { leave(function () { projectForm.hidden = true; }); });
    $$("[data-edit]").forEach(function (b) { b.addEventListener("click", function () { leave(function () { openForm(find(b.dataset.edit)); }); }); });
    projectForm.addEventListener("input", function (e) { if (e.target.name) { dirty = true; words(); } });
    on("#photosInput", "change", function () {
      Array.prototype.forEach.call(this.files, function (f) { photos.push({ file: f, url: URL.createObjectURL(f) }); });
      this.value = "";
      dirty = true;
      drawPhotos();
    });

    projectForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var f = projectForm.elements, fields = ["title", "description", "space_type", "design_style", "area", "completion_year"];
      var least = editing ? Math.min(MIN, Math.max(editing.photos.length - 1, 0)) : MIN;
      var empty = fields.filter(function (key) { return !f[key].value.trim(); })[0];
      if (!cover) { problem(projectForm, "Please add a project cover."); return; }
      if (photos.length < least || photos.length > MAX) { problem(projectForm, "Please add " + MIN + " to " + MAX + " project photos."); return; }
      if (empty) { problem(projectForm, "Please fill in all the required fields."); f[empty].focus({ preventScroll: true }); return; }
      if (words() > WORDS) { problem(projectForm, "The description can have at most " + WORDS + " words."); return; }
      var data = new FormData();
      if (editing) data.append("id", editing.id);
      fields.forEach(function (key) { data.append(key, f[key].value.trim()); });
      if (cover.file) data.append("cover", cover.file);
      photos.forEach(function (p) { if (p.file) data.append("photos", p.file); });
      removed.forEach(function (id) { data.append("removed", id); });
      submit($("[type=submit]", projectForm), projectForm, "project", data, function () {
        reloadWith(editing ? "Your project was saved." : "Your project was added to your portfolio.", location.pathname);
      });
    });

    $$("[data-delete]").forEach(function (b) { b.addEventListener("click", function () { deleting = b.dataset.delete; openModal("deleteModal"); }); });
    on("#deleteYes", "click", function () {
      submit(this, $("#deleteModal"), "project-delete", { id: deleting }, function () {
        reloadWith("The project was deleted.", location.pathname);
      });
    });
  }

  /* ---------- earnings: withdraw and bank card ----------
     The backend adds two addresses to NESTRO_CONFIG.api (nestro_config.html):
       withdraw      POST {amount: "405.00"}
       payoutMethod  POST {holder, last4, expiry: "MM/YY"}   (the full card number never leaves this page)
     Any 2xx answer = saved; an error answer is {message}. Until then nothing is saved: the windows only show
     how it will look, and earnings/?demo=1 shows them with a sample balance. */
  var balance = $("#balance");
  if (balance) {
    var LINKS = CFG.api || {};
    var usd = function (cents) { return "$" + (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " USD"; };
    var cents = function (text) {
      var clean = String(text).replace(/[$,\s]/g, "");
      return /^\d+(\.\d{1,2})?$/.test(clean) ? Math.round(parseFloat(clean) * 100) : NaN;
    };
    var available = cents(balance.dataset.available) || 0, method = balance.dataset.method;
    var amount = $("#withdrawAmount"), openWithdraw = $("#withdrawOpen"), thenWithdraw = false;
    var NOT_SAVED = " (preview only, not saved yet)";

    var showBalance = function () {
      $(".is-green .dw-balance__sum", balance).textContent = usd(available);
      openWithdraw.firstChild.nodeValue = "Withdraw " + usd(available) + " ";
      openWithdraw.disabled = available <= 0;
    };
    if (!LINKS.withdraw && new URLSearchParams(location.search).has("demo")) { available = 40500; showBalance(); }

    var showGet = function () { var sum = cents(amount.value); $("#withdrawGet").textContent = usd(sum > 0 && sum <= available ? sum : 0); };
    var startWithdraw = function () {
      $("[data-available-text]").textContent = usd(available);
      $("#withdrawTo").textContent = method;
      amount.value = (available / 100).toFixed(2);
      amount.removeAttribute("aria-invalid");
      showGet();
      openModal("withdrawModal");
    };
    /* waits for the answer; resolves by itself while there is no address */
    var save = function (url, form, data, done) {
      var button = $("[type=submit]", form);
      if (button.disabled) return;
      problem(form, "");
      button.disabled = true;
      (url ? post(url, data) : Promise.resolve({})).then(function (answer) { button.disabled = false; done(answer); })
        .catch(function (e) { button.disabled = false; problem(form, e.message); });
    };
    var wrong = function (form, input, text) { problem(form, text); input.setAttribute("aria-invalid", "true"); input.focus({ preventScroll: true }); };

    openWithdraw.addEventListener("click", function () {
      if (method) startWithdraw(); else { thenWithdraw = true; openModal("cardModal"); }
    });
    $(".dw-balance__change", balance).addEventListener("click", function () { thenWithdraw = false; });
    amount.addEventListener("input", function () { amount.removeAttribute("aria-invalid"); showGet(); });
    on("#withdrawAll", "click", function () { amount.value = (available / 100).toFixed(2); amount.removeAttribute("aria-invalid"); showGet(); });
    on("#withdrawForm", "submit", function (e) {
      e.preventDefault();
      var form = this, sum = cents(amount.value);
      if (!(sum > 0)) { wrong(form, amount, "Please enter a valid amount, for example 100.00."); return; }
      if (sum > available) { wrong(form, amount, "You can withdraw up to " + usd(available) + "."); return; }
      save(LINKS.withdraw, form, { amount: (sum / 100).toFixed(2) }, function () {
        available -= sum;
        showBalance();
        $("#withdrawDoneSum").textContent = usd(sum);
        openModal("withdrawDoneModal");
      });
    });
    on("#withdrawDone", "click", function () {
      closeModal();
      if (LINKS.withdraw) location.reload(); else toast("Withdrawal" + NOT_SAVED, true);
    });

    var card = $("#cardForm"), f = card.elements;
    var digits = function (input) { return input.value.replace(/\D/g, ""); };
    var luhn = function (number) {
      return number.split("").reverse().reduce(function (sum, d, i) {
        var n = Number(d) * (i % 2 ? 2 : 1);
        return sum + (n > 9 ? n - 9 : n);
      }, 0) % 10 === 0;
    };
    card.addEventListener("input", function (e) { e.target.removeAttribute("aria-invalid"); });
    f.number.addEventListener("input", function () { f.number.value = digits(f.number).slice(0, 19).replace(/(.{4})(?=.)/g, "$1 "); });
    f.expiry.addEventListener("input", function () {
      var d = digits(f.expiry).slice(0, 4);
      f.expiry.value = d.length > 2 ? d.slice(0, 2) + " / " + d.slice(2) : d;
    });
    card.addEventListener("submit", function (e) {
      e.preventDefault();
      var number = digits(f.number), exp = digits(f.expiry), month = Number(exp.slice(0, 2)), now = new Date();
      if (!f.holder.value.trim()) { wrong(card, f.holder, "Please enter the name on the card."); return; }
      if (number.length < 13 || !luhn(number)) { wrong(card, f.number, "Please enter a valid card number."); return; }
      if (exp.length !== 4 || month < 1 || month > 12) { wrong(card, f.expiry, "Please enter the expiry date as MM / YY."); return; }
      if (new Date(2000 + Number(exp.slice(2)), month, 1) <= now) { wrong(card, f.expiry, "This card has expired."); return; }
      var last4 = number.slice(-4);
      save(LINKS.payoutMethod, card, { holder: f.holder.value.trim(), last4: last4, expiry: exp.slice(0, 2) + "/" + exp.slice(2) }, function () {
        method = "Bank card •••• " + last4;
        $("#payoutMethod").textContent = method;
        $(".dw-balance__change", balance).textContent = "change";
        $("#cardTitle").textContent = "Link another bank card";
        card.reset();
        closeModal();
        toast(method + " added successfully" + (LINKS.payoutMethod ? "" : NOT_SAVED), !LINKS.payoutMethod);
        if (thenWithdraw) { thenWithdraw = false; startWithdraw(); }
      });
    });
  }
})();
