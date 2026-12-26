/* Nestro Home — Apply for a Designer Account (customer)

   One page with 5 steps, plus the add / edit project form of step 3.
   Needs common.js and layout.js.

   Rules:
   - "Next" checks the step. A correct step becomes complete (+20%).
   - "Back" keeps the answers. The step you go back to stays complete; the step you
     leave stays incomplete unless it was already completed with "Next".

   Everything starts empty. Django (all optional):
   - window.NESTRO_CONFIG.designerApplicationUrl: POST (multipart form), any 2xx answer = sent.
     Text: full_name, phone, professional_title, years_of_experience, bio, education
     Repeated: specializations, design_styles
     JSON text: certifications [{name, issuer, year}],
                projects [{id, name, description, space_type, design_style, area, year, cover, photos}]
                (cover / photos hold only the images that are already on the server)
     Files: photo, project_<n>_cover, project_<n>_photos (n = 0, 1, …),
            governmentId, selfie, qualification, membership, experience, portfolioPdf
   - window.NESTRO_CONFIG.specializations / designStyles: the lists of the two dropdowns
   - window.NESTRO_CONFIG.application: { id, status, sentAt, reason } of the last application.
     "pending" shows the review message and "rejected" shows the reason with "Reapply", not the form.
   - window.NESTRO_APPLICATION: data to start with
     { fullName, email, phone, photo, title, years, specializations, styles, bio, education, certifications,
       projects: [{ id, name, description, space, style, area, year, cover, photos }],
       documents: { governmentId: { name, size } } }   photo, cover and photos are image links

   Try the "Something went wrong" message: become-designer.html?simulate=error */

(function () {
  "use strict";

  var CFG = window.NESTRO_CONFIG || {};
  var LAYOUT = window.NestroLayout || {};
  var L = LAYOUT.LINKS || {};
  var ROLE = LAYOUT.role || "visitor";
  var START = window.NESTRO_APPLICATION || {};

  /* logged-in customers only (visitors log in first, designers already have the account) */
  if (ROLE === "visitor") {
    location.replace((L.login || "login.html") + "?next=" + encodeURIComponent(L.becomeDesigner || "become-designer.html"));
    return;
  }
  if (ROLE === "designer") { location.replace(LAYOUT.homeLink("designer")); return; }

  var SPECIALIZATIONS = CFG.specializations || ["Living room", "Bedroom", "Dining and kitchen", "Home office", "Outdoor", "Gaming room"];
  var STYLES = CFG.designStyles && CFG.designStyles.length ? CFG.designStyles : ["Modern", "Minimalist", "Modern Luxury", "Contemporary Classic", "Transitional",
    "Mid-Century Modern", "Industrial", "Classic", "Traditional", "Art Deco", "Victorian", "Scandinavian", "Japandi",
    "Organic Modern", "Wabi-Sabi", "Mediterranean", "Rustic", "Farmhouse", "French Country", "English Country", "Cottage",
    "Bohemian", "Eclectic", "Artistic Modern", "Postmodern", "Maximalist"];
  var MIN_PHOTOS = 5, MAX_PHOTOS = 30, MAX_WORDS = 80;
  var DOCS = ["governmentId", "selfie", "qualification", "membership", "experience", "portfolioPdf"];

  var X = '<svg viewBox="0 0 512 512" width="SIZE" height="SIZE" aria-hidden="true"><path fill="currentColor" d="M420.48 121.813L390.187 91.52L256 225.92L121.813 91.52L91.52 121.813L225.92 256L91.52 390.187l30.293 30.293L256 286.08l134.187 134.4l30.293-30.293L286.08 256z"/></svg>';
  var ICON_EDIT = '<svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><path d="M5 21h14c1.1 0 2-.9 2-2v-7h-2v7H5V5h7V3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2"/><path d="M7 13v3c0 .55.45 1 1 1h3c.27 0 .52-.11.71-.29l9-9a.996.996 0 0 0 0-1.41l-3-3a.996.996 0 0 0-1.41 0l-9.01 8.99A1 1 0 0 0 7 13m10-7.59L18.59 7L17.5 8.09L15.91 6.5zm-8 8l5.5-5.5l1.59 1.59l-5.5 5.5H9z"/></svg>';
  var ICON_DELETE = '<svg viewBox="0 0 12 12" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M5 3h2a1 1 0 0 0-2 0M4 3a2 2 0 1 1 4 0h2.5a.5.5 0 0 1 0 1h-.441l-.443 5.17A2 2 0 0 1 7.623 11H4.377a2 2 0 0 1-1.993-1.83L1.941 4H1.5a.5.5 0 0 1 0-1zm3.5 3a.5.5 0 0 0-1 0v2a.5.5 0 0 0 1 0zM5 5.5a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-1 0V6a.5.5 0 0 1 .5-.5M3.38 9.085a1 1 0 0 0 .997.915h3.246a1 1 0 0 0 .996-.915L9.055 4h-6.11z"/></svg>';
  var CHECK = '<span class="bd-option__box" aria-hidden="true"><svg viewBox="0 0 12 10" width="11" height="9"><path d="M1.5 5l3 3 6-6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';

  /* ---------- Helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function text(id) { return $(id).value.trim(); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function icon(size) { return X.replace(/SIZE/g, size); }
  function words(s) { return s.trim() ? s.trim().split(/\s+/).length : 0; }
  function isYear(s) { return /^\d{4}$/.test(s) && +s >= 1950 && +s <= new Date().getFullYear(); }
  function sizeText(bytes) {
    if (!bytes) return "";
    return " (" + (bytes < 104858 ? Math.max(1, Math.round(bytes / 1024)) + " KB" : (bytes / 1048576).toFixed(1) + " MB") + ")";
  }

  /* An image is { src, file }. Images that come from Django have a link and no file. */
  function fromFile(file) { return { src: URL.createObjectURL(file), file: file }; }
  function fromLink(src) { return src ? { src: src, file: null } : null; }
  function isImage(file) { return /^image\//.test(file.type); }

  /* a textarea grows with its text */
  function grow(el) {
    if (!el.offsetParent) return;
    el.style.height = "auto";
    el.style.height = Math.max(82, el.scrollHeight + 4) + "px";
  }

  /* ---------- Errors ---------- */
  function box(name) { return document.querySelector('[data-field="' + name + '"]'); }

  function setError(name, message) {
    var wrap = box(name), line = $(name + "Error"), label = line.querySelector("span");
    if (!line.dataset.text) line.dataset.text = label.textContent;
    wrap.classList.toggle("is-error", !!message);
    line.hidden = !message;
    if (message) label.textContent = message === true ? line.dataset.text : message;
    var control = wrap.querySelector("input:not([type=file]), textarea, .bd-toggle, .bd-add, .bd-doc__btn");
    if (control) control.setAttribute("aria-invalid", String(!!message));
    var row = wrap.closest(".bd-row");
    if (row) row.classList.toggle("has-error", !!row.querySelector(".is-error"));
  }

  /* checks: name → "" when correct, true = the default message, or another message */
  function run(checks) {
    var bad = Object.keys(checks).filter(function (name) {
      var message = checks[name]();
      setError(name, message);
      return message;
    });
    if (bad.length) {
      var el = box(bad[0]).querySelector("input:not([type=file]), textarea, .bd-toggle, .bd-add, .bd-doc__btn, .bd-photo__pick, .bd-cover__img");
      if (el) el.focus({ preventScroll: true });
      box(bad[0]).scrollIntoView({ block: "center" });
    }
    return !bad.length;
  }
  function correct(checks) { return Object.keys(checks).every(function (name) { return !checks[name](); }); }
  function clear(checks) { Object.keys(checks).forEach(function (name) { setError(name, ""); }); }
  /* an error goes away as soon as the field is fixed */
  function recheck(checks, name) {
    if (checks[name] && box(name).classList.contains("is-error")) setError(name, checks[name]());
  }
  function filled(id) { return function () { return !text(id); }; }

  /* ---------- Dropdown with many choices ---------- */
  function createSelect(id, options, onChange) {
    var root = $(id), toggle = root.querySelector(".bd-toggle"), chips = root.querySelector(".bd-chips"), value = root.querySelector(".bd-value");
    var selected = [], active = 0;
    var list = document.createElement("ul");
    list.className = "bd-pop";
    list.id = id + "List";
    list.hidden = true;
    list.tabIndex = -1;
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-multiselectable", "true");
    list.setAttribute("aria-labelledby", id + "Label");
    list.innerHTML = options.map(function (o, i) {
      return '<li class="bd-option" role="option" id="' + id + "-" + i + '" data-i="' + i + '">' + CHECK + "<span>" + esc(o) + "</span></li>";
    }).join("");
    root.appendChild(list);

    function render() {
      chips.innerHTML = selected.map(function (s) {
        return '<span class="bd-chip">' + esc(s) + '<button type="button" data-remove="' + esc(s) + '" aria-label="Remove ' + esc(s) + '">' + icon(14) + "</button></span>";
      }).join("");
      chips.hidden = !selected.length;
      value.hidden = !!selected.length;
      all(".bd-option", list).forEach(function (li, i) {
        li.setAttribute("aria-selected", String(selected.indexOf(options[i]) > -1));
        li.classList.toggle("is-active", i === active);
      });
      list.setAttribute("aria-activedescendant", id + "-" + active);
    }
    function flip(option) {
      var at = selected.indexOf(option);
      if (at > -1) selected.splice(at, 1); else selected.push(option);
      render();
      onChange();
    }
    function open() {
      list.hidden = false;
      root.classList.add("is-open");
      toggle.setAttribute("aria-expanded", "true");
      render();
      list.focus({ preventScroll: true });
    }
    function close(back) {
      if (list.hidden) return;
      list.hidden = true;
      root.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      if (back) toggle.focus({ preventScroll: true });
    }
    toggle.addEventListener("click", function () { if (list.hidden) open(); else close(true); });
    toggle.addEventListener("keydown", function (e) { if (e.key === "ArrowDown") { e.preventDefault(); open(); } });
    chips.addEventListener("click", function (e) {
      var b = e.target.closest("[data-remove]");
      if (b) { flip(b.getAttribute("data-remove")); toggle.focus({ preventScroll: true }); }
    });
    list.addEventListener("click", function (e) {
      var li = e.target.closest(".bd-option");
      if (li) { active = +li.dataset.i; flip(options[active]); }
    });
    list.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); close(true); }
      else if (e.key === "Tab") close(true);
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(options[active]); }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        active = (active + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
        render();
        $(id + "-" + active).scrollIntoView({ block: "nearest" });
      }
    });
    document.addEventListener("click", function (e) { if (!e.composedPath().includes(root)) close(false); });
    render();
    return {
      get: function () { return selected.slice(); },
      set: function (v) { selected = (v || []).filter(function (s) { return options.indexOf(s) > -1; }); render(); }
    };
  }

  /* ---------- Data of the application (starts empty) ---------- */
  var photo = null;
  var projects = [];
  var documents = {};
  var done = [false, false, false, false];
  var step = 0;
  var dirty = false;
  var specializations = createSelect("specializations", SPECIALIZATIONS, function () { dirty = true; recheck(CHECKS[1], "specializations"); });
  var styles = createSelect("styles", STYLES, function () { dirty = true; recheck(CHECKS[1], "styles"); });

  var CHECKS = [
    {
      photo: function () { return !photo; },
      fullName: filled("fullName"),
      phone: function () {
        if (!text("phone")) return true;
        return /^\+?[\d\s()-]+$/.test(text("phone")) && text("phone").replace(/\D/g, "").length >= 7 ? "" : "Please enter a valid phone number";
      }
    },
    {
      jobTitle: filled("jobTitle"),
      years: function () { return !/^\d{1,2}$/.test($("years").value) || +$("years").value > 60; },
      specializations: function () { return !specializations.get().length; },
      styles: function () { return !styles.get().length; },
      bio: filled("bio"),
      education: filled("education")
    },
    { projects: function () { return !projects.length; } },
    {}
  ];
  DOCS.forEach(function (id) { CHECKS[3][id] = function () { return !documents[id]; }; });

  /* ---------- Steps ---------- */
  var panels = all("[data-panel]");
  var stepItems = all(".bd-step");

  function firstOpen() { var i = done.indexOf(false); return i < 0 ? 4 : i; }

  function showProgress() {
    var percent = done.filter(Boolean).length * 20;
    $("progressText").textContent = percent + "%";
    $("progressFill").style.width = percent + "%";
    $("progress").setAttribute("aria-valuenow", percent);
    stepItems.forEach(function (li, i) {
      li.classList.toggle("is-done", !!done[i]);
      li.classList.toggle("is-current", i === step && !done[i]);
      if (i === step) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });
  }

  function show(n) {
    step = n;
    $("projectView").hidden = true;
    $("stepsView").hidden = false;
    panels.forEach(function (p, i) { p.hidden = i !== n; });
    if (n < 4) clear(CHECKS[n]);
    if (n === 1) grow($("bio"));
    if (n === 4) fillReview();
    showProgress();
    window.scrollTo(0, 0);
  }

  /* a completed step that is no longer correct is not complete any more */
  function leaveStep() { if (step < 4 && done[step] && !correct(CHECKS[step])) done[step] = false; }

  function go(n) {
    leaveStep();
    show(Math.min(n, firstOpen()));
    history.pushState({ step: step }, "");
    panels[step].querySelector(".bd-title").focus({ preventScroll: true });
  }

  panels.forEach(function (panel, i) {
    panel.addEventListener("submit", function (e) {
      e.preventDefault();
      if (i === 4) { submit(); return; }
      done[i] = run(CHECKS[i]);
      if (done[i]) go(i + 1); else showProgress();
    });
  });
  all("[data-back]").forEach(function (b) { b.addEventListener("click", function () { go(step - 1); }); });
  all("[data-edit]").forEach(function (b) { b.addEventListener("click", function () { go(+b.dataset.edit); }); });

  /* the Back button of the browser works like the Back button of the page */
  history.replaceState({ step: 0 }, "");
  window.addEventListener("popstate", function (e) {
    if (sent) return;
    closeModal();
    if (!$("projectView").hidden) keepDraft();
    leaveStep();
    show(Math.min(e.state && e.state.step || 0, firstOpen()));
  });

  document.addEventListener("input", function (e) {
    if (!e.target.closest(".bd")) return;
    dirty = true;
    var field = e.target.closest("[data-field]");
    if (field) {
      var name = field.getAttribute("data-field");
      recheck(CHECKS[step] || {}, name);
      recheck(PROJECT_CHECKS, name);
    }
    if (e.target.matches("textarea")) grow(e.target);
  });
  window.addEventListener("beforeunload", function (e) { if (dirty && !sent) e.preventDefault(); });

  /* ---------- File buttons ---------- */
  function onFiles(input, take) {
    input.addEventListener("change", function () {
      var files = Array.prototype.slice.call(input.files);
      input.value = "";
      if (files.length) { dirty = true; take(files); }
    });
  }

  /* "+" box ↔ chosen image */
  function showPick(button, image, cls, emptyHtml, label) {
    button.classList.toggle("bd-add", !image);
    button.classList.toggle(cls, !!image);
    button.innerHTML = image ? '<img src="' + esc(image.src) + '" alt="">' : emptyHtml;
    button.setAttribute("aria-label", (image ? "Change " : "Upload ") + label);
  }

  /* ---------- 1. Personal ---------- */
  var photoPlus = $("photoPick").innerHTML;
  function setPhoto(image) {
    photo = image;
    showPick($("photoPick"), photo, "bd-photo__img", photoPlus, "profile photo");
  }
  $("photoPick").addEventListener("click", function () { $("photo").click(); });
  onFiles($("photo"), function (files) {
    if (!isImage(files[0])) { setError("photo", "Please choose an image file"); return; }
    setPhoto(fromFile(files[0]));
    setError("photo", "");
  });

  /* ---------- 2. Professional ---------- */
  all("[data-years]").forEach(function (b) {
    b.addEventListener("click", function () {
      var input = $("years");
      input.value = Math.min(60, Math.max(0, (parseInt(input.value, 10) || 0) + Number(b.dataset.years)));
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  });

  function addCert(c) {
    c = c || {};
    var row = document.createElement("div");
    row.className = "bd-cert";
    row.innerHTML = '<input type="text" maxlength="80" aria-label="Certification name"><input type="text" maxlength="80" aria-label="Issuer">' +
      '<input type="text" maxlength="4" inputmode="numeric" aria-label="Year"><button type="button" aria-label="Remove certification">' + icon(18) + "</button>";
    var inputs = row.querySelectorAll("input");
    inputs[0].value = c.name || "";
    inputs[1].value = c.issuer || "";
    inputs[2].value = c.year || "";
    row.querySelector("button").addEventListener("click", function () { row.remove(); dirty = true; $("addCert").focus(); });
    $("certs").appendChild(row);
    return row;
  }
  $("addCert").addEventListener("click", function () { addCert().querySelector("input").focus(); });
  function certifications() {
    return all(".bd-cert").map(function (row) {
      var v = all("input", row).map(function (i) { return i.value.trim(); });
      return { name: v[0], issuer: v[1], year: v[2] };
    }).filter(function (c) { return c.name; });
  }

  /* ---------- 3. Portfolio showcase ---------- */
  function renderProjects() {
    all(".bd-project").forEach(function (el) { el.remove(); });
    $("projects").insertAdjacentHTML("beforeend", projects.map(function (p, i) {
      return '<article class="bd-project"><img class="bd-project__img" src="' + esc(p.cover.src) + '" alt=""><p class="bd-project__name" title="' + esc(p.name) + '">' + esc(p.name) + "</p>" +
        '<div class="bd-project__tools"><button type="button" data-change="' + i + '" aria-label="Edit ' + esc(p.name) + '">' + ICON_EDIT + "Edit</button>" +
        '<button type="button" data-delete="' + i + '" aria-label="Delete ' + esc(p.name) + '">' + ICON_DELETE + "Delete</button></div></article>";
    }).join(""));
    $("projectCount").textContent = projects.length + (projects.length === 1 ? " project" : " projects") + " added";
  }
  $("addProject").addEventListener("click", function () { openProject(-1); });
  $("projects").addEventListener("click", function (e) {
    var change = e.target.closest("[data-change]"), del = e.target.closest("[data-delete]");
    if (change) openProject(+change.dataset.change);
    if (del) openModal(+del.dataset.delete, del);
  });

  /* delete pop-up */
  var modal = $("deleteModal"), deleteIndex = -1, modalOpener = null;
  function openModal(i, opener) {
    deleteIndex = i;
    modalOpener = opener;
    modal.hidden = false;
    document.body.classList.add("bd-modal-open");
    $("confirmDelete").focus();
  }
  function closeModal() {
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove("bd-modal-open");
    if (modalOpener && modalOpener.isConnected) modalOpener.focus();
  }
  modal.addEventListener("click", function (e) { if (e.target === modal || e.target.closest("[data-close]")) closeModal(); });
  modal.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeModal();
    if (e.key === "Tab") {
      e.preventDefault();
      (document.activeElement === $("confirmDelete") ? modal.querySelector("[data-close]") : $("confirmDelete")).focus();
    }
  });
  $("confirmDelete").addEventListener("click", function () {
    projects.splice(deleteIndex, 1);
    dirty = true;
    if (!projects.length) done[2] = false;
    renderProjects();
    showProgress();
    closeModal();
    $("addProject").focus();
  });

  /* ---------- 3b. Add / edit a project ---------- */
  var TEXTS = { name: "pName", description: "pDescription", space: "pSpace", style: "pStyle", area: "pArea", year: "pYear" };
  var editing = -1;          /* -1 = new project */
  var cover = null, photos = [], projectId = null;
  var draft = null;          /* a new project that is not added yet */
  var coverPlus = $("coverPick").innerHTML;

  var PROJECT_CHECKS = {
    pCover: function () { return !cover; },
    pPhotos: function () {
      return photos.length >= MIN_PHOTOS && photos.length <= MAX_PHOTOS ? "" :
        "Project gallery must contain between " + MIN_PHOTOS + " and " + MAX_PHOTOS + " photos (currently " + photos.length + ").";
    },
    pName: filled("pName"),
    pDescription: function () {
      if (!text("pDescription")) return true;
      var n = words(text("pDescription"));
      return n > MAX_WORDS ? "Project description must be " + MAX_WORDS + " words or fewer (currently " + n + ")." : "";
    },
    pSpace: filled("pSpace"),
    pStyle: filled("pStyle"),
    pArea: function () { return !/\d/.test(text("pArea")); },
    pYear: function () { return text("pYear") ? (isYear(text("pYear")) ? "" : "Please enter a valid completion year") : true; }
  };

  function readProject() {
    var p = { id: projectId, cover: cover, photos: photos.slice() };
    Object.keys(TEXTS).forEach(function (k) { p[k] = text(TEXTS[k]); });
    return p;
  }
  function fillProject(p) {
    projectId = p.id || null;
    cover = p.cover || null;
    photos = (p.photos || []).slice();
    Object.keys(TEXTS).forEach(function (k) { $(TEXTS[k]).value = p[k] || ""; });
    showPick($("coverPick"), cover, "bd-cover__img", coverPlus, "project cover");
    renderPhotos();
    clear(PROJECT_CHECKS);
  }
  function keepDraft() { if (editing < 0) draft = readProject(); }

  function openProject(i) {
    editing = i;
    $("projectTitle").textContent = i < 0 ? "Add a Project to Your Portfolio" : "Edit this Project";
    $("projectSave").textContent = i < 0 ? "Add this Project" : "Save project";
    fillProject(i < 0 ? draft || {} : projects[i]);
    $("stepsView").hidden = true;
    $("projectView").hidden = false;
    history.pushState({ step: 2 }, "");
    window.scrollTo(0, 0);
    grow($("pDescription"));
    $("gallery").scrollLeft = 0;
    updateArrows();
    $("projectTitle").focus({ preventScroll: true });
  }
  all("[data-leave-project]").forEach(function (b) {
    b.addEventListener("click", function () { keepDraft(); go(2); });
  });

  $("coverPick").addEventListener("click", function () { $("pCover").click(); });
  onFiles($("pCover"), function (files) {
    if (!isImage(files[0])) { setError("pCover", "Please choose an image file"); return; }
    cover = fromFile(files[0]);
    showPick($("coverPick"), cover, "bd-cover__img", coverPlus, "project cover");
    setError("pCover", "");
  });

  function renderPhotos() {
    all(".bd-shot").forEach(function (el) { el.remove(); });
    $("gallery").insertAdjacentHTML("beforeend", photos.map(function (p, i) {
      return '<div class="bd-shot"><img src="' + esc(p.src) + '" alt="Project photo ' + (i + 1) + '"><button type="button" data-photo="' + i + '" aria-label="Remove photo ' + (i + 1) + '">' + icon(18) + "</button></div>";
    }).join(""));
    updateArrows();
  }
  $("photosPick").addEventListener("click", function () { $("pPhotos").click(); });
  onFiles($("pPhotos"), function (files) {
    var images = files.filter(isImage);
    photos = photos.concat(images.map(fromFile));
    renderPhotos();
    if (images.length < files.length) setError("pPhotos", "Please choose image files only");
    else if (photos.length > MAX_PHOTOS) setError("pPhotos", PROJECT_CHECKS.pPhotos());
    else recheck(PROJECT_CHECKS, "pPhotos");
  });
  $("gallery").addEventListener("click", function (e) {
    var b = e.target.closest("[data-photo]");
    if (!b) return;
    photos.splice(+b.dataset.photo, 1);
    dirty = true;
    renderPhotos();
    recheck(PROJECT_CHECKS, "pPhotos");
    $("photosPick").focus({ preventScroll: true });
  });

  function updateArrows() {
    var g = $("gallery");
    $("galleryPrev").disabled = g.scrollLeft < 2;
    $("galleryNext").disabled = g.scrollLeft + g.clientWidth > g.scrollWidth - 2;
  }
  function slide(dir) { $("gallery").scrollLeft += dir * 181 * Math.max(1, Math.floor(($("gallery").clientWidth + 24) / 181)); }
  $("galleryPrev").addEventListener("click", function () { slide(-1); });
  $("galleryNext").addEventListener("click", function () { slide(1); });
  $("gallery").addEventListener("scroll", updateArrows);
  window.addEventListener("resize", updateArrows);

  $("projectForm").addEventListener("submit", function (e) {
    e.preventDefault();
    if (!run(PROJECT_CHECKS)) return;
    if (editing < 0) { projects.push(readProject()); draft = null; }
    else projects[editing] = readProject();
    dirty = true;
    renderProjects();
    go(2);
  });

  /* ---------- 4. Verification documents ---------- */
  function setDocument(id, doc) {
    documents[id] = doc;
    var wrap = box(id), line = wrap.querySelector(".bd-doc__file");
    line.hidden = !doc;
    line.querySelector("span").textContent = doc ? doc.name + sizeText(doc.size) : "";
    wrap.querySelector(".bd-doc__btn").textContent = doc ? "Replace file" : "Upload file";
  }
  DOCS.forEach(function (id) {
    var input = $(id);
    box(id).querySelector(".bd-doc__btn").addEventListener("click", function () { input.click(); });
    onFiles(input, function (files) {
      var f = files[0], pdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
      var ok = id === "selfie" ? isImage(f) : id === "portfolioPdf" ? pdf : pdf || isImage(f);
      if (!ok) { setError(id, id === "selfie" ? "Please choose an image file" : id === "portfolioPdf" ? "Please choose a PDF file" : "Please choose a PDF or image file"); return; }
      setDocument(id, { name: f.name, size: f.size, file: f });
      setError(id, "");
    });
  });

  /* ---------- 5. Review and submit ---------- */
  function fillReview() {
    var years = +$("years").value;
    $("rPhoto").src = photo.src;
    $("rName").textContent = text("fullName");
    $("rEmail").textContent = text("email");
    $("rEmailRow").hidden = !text("email");
    $("rPhone").textContent = text("phone");
    $("rTitle").textContent = text("jobTitle");
    $("rYears").textContent = years + (years === 1 ? " year" : " years");
    $("rSpecs").textContent = specializations.get().join(", ");
    $("rStyles").textContent = styles.get().join(", ");
    $("rProjects").textContent = projects.length === 1 ? "1 project is ready" : projects.length + " projects are ready";
    $("rDocs").textContent = DOCS.filter(function (id) { return documents[id]; }).length;
  }

  var sent = false;

  function formData() {
    var fd = new FormData();
    fd.append("full_name", text("fullName"));
    fd.append("phone", text("phone"));
    fd.append("professional_title", text("jobTitle"));
    fd.append("years_of_experience", $("years").value);
    fd.append("bio", text("bio"));
    fd.append("education", text("education"));
    specializations.get().forEach(function (s) { fd.append("specializations", s); });
    styles.get().forEach(function (s) { fd.append("design_styles", s); });
    fd.append("certifications", JSON.stringify(certifications()));
    if (photo.file) fd.append("photo", photo.file);
    fd.append("projects", JSON.stringify(projects.map(function (p) {
      return {
        id: p.id, name: p.name, description: p.description, space_type: p.space, design_style: p.style, area: p.area, year: p.year,
        cover: p.cover.file ? null : p.cover.src,
        photos: p.photos.filter(function (x) { return !x.file; }).map(function (x) { return x.src; })
      };
    })));
    projects.forEach(function (p, i) {
      if (p.cover.file) fd.append("project_" + i + "_cover", p.cover.file);
      p.photos.forEach(function (x) { if (x.file) fd.append("project_" + i + "_photos", x.file); });
    });
    DOCS.forEach(function (id) { if (documents[id].file) fd.append(id, documents[id].file); });
    return fd;
  }

  function send() {
    if (CFG.designerApplicationUrl) {
      return fetch(CFG.designerApplicationUrl, {
        method: "POST", credentials: "same-origin", headers: { "X-CSRFToken": CFG.csrfToken || "" }, body: formData()
      }).then(function (res) { if (!res.ok) throw new Error("Request failed: " + res.status); });
    }
    /* no Django link yet: nothing is sent, layout.js only remembers that an application is pending */
    return new Promise(function (resolve, reject) {
      setTimeout(function () { if (new URLSearchParams(location.search).get("simulate") === "error") reject(new Error("Not sent")); else resolve(); }, 700);
    });
  }

  function sentText(iso) {
    var min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
    function ago(n, unit) { return "Sent " + n + " " + unit + (n === 1 ? "" : "s") + " ago"; }
    if (isNaN(min) || min < 1) return "Sent just now";
    if (min < 60) return ago(min, "minute");
    if (min < 1440) return ago(Math.floor(min / 60), "hour");
    return ago(Math.floor(min / 1440), "day");
  }

  /* "Get Consultation" is underlined in the two result screens */
  function markNav(on) {
    all(".site-nav__link").forEach(function (a) {
      if (a.getAttribute("href") === L.consultation) a.classList.toggle("is-active", on);
    });
  }

  function showSent(iso) {
    sent = true;
    markNav(true);
    $("application").hidden = true;
    $("sentTime").textContent = sentText(iso);
    $("sentHome").href = LAYOUT.homeLink(ROLE);
    $("sentView").hidden = false;
  }

  function showRejected(reason) {
    markNav(true);
    $("application").hidden = true;
    $("rejectedReason").textContent = reason || "";
    $("rejectedBox").hidden = !reason;
    $("rejectedView").hidden = false;
    LAYOUT.application.setSeen();
  }
  $("reapply").addEventListener("click", function () {
    markNav(false);
    $("rejectedView").hidden = true;
    $("application").hidden = false;
    window.scrollTo(0, 0);
    panels[0].querySelector(".bd-title").focus({ preventScroll: true });
  });

  function submit() {
    var buttons = all("#panel-review button");
    window.Nestro.hideToast();
    buttons.forEach(function (b) { b.disabled = true; });
    send().then(function () {
      var now = new Date().toISOString();
      LAYOUT.application.save({ status: "pending", sentAt: now });
      showSent(now);
      window.scrollTo(0, 0);
      $("sentTitle").focus({ preventScroll: true });
    }).catch(function () {
      window.Nestro.showToast("sendErrorToast");
    }).then(function () { buttons.forEach(function (b) { b.disabled = false; }); });
  }

  /* ---------- Start ---------- */
  $("fullName").value = START.fullName || "";
  $("email").value = START.email || "";
  $("phone").value = START.phone || "";
  $("jobTitle").value = START.title || "";
  $("years").value = START.years == null ? "" : START.years;
  $("bio").value = START.bio || "";
  $("education").value = START.education || "";
  specializations.set(START.specializations);
  styles.set(START.styles);
  if (START.photo) setPhoto(fromLink(START.photo));
  var certs = START.certifications && START.certifications.length ? START.certifications : [{}, {}];
  certs.forEach(addCert);
  projects = (START.projects || []).map(function (p) {
    return Object.assign({}, p, { cover: fromLink(p.cover), photos: (p.photos || []).map(fromLink) });
  });
  renderProjects();
  DOCS.forEach(function (id) { if (START.documents && START.documents[id]) setDocument(id, START.documents[id]); });
  show(0);

  /* "Become a designer" opens the status of the application when there is one */
  var application = LAYOUT.application.get();
  if (application && application.status === "pending") showSent(application.sentAt);
  if (application && application.status === "rejected") showRejected(application.reason);
})();
