/* Nestro Home — Browse Designers (customer + designer)

   Data: window.NESTRO_DESIGNERS (from Django). No data = "No designers On the platform yet".
   Links: window.NESTRO_CONFIG.links can set designerProfile, portfolioItem,
          styles, consultations, home (same idea as layout.js).
          designerProfile / portfolioItem may contain {id} and {item}.
   Logged-in designer: NESTRO_CONFIG.currentDesignerId (demo: "mera-deep").
   URL options: ?q=  ?style=modern  ?specialty=kitchens */

(function () {
  "use strict";

  var CFG = window.NESTRO_CONFIG || {};
  var LAYOUT = window.NestroLayout || {};
  var ROLE = LAYOUT.role || document.documentElement.getAttribute("data-role") || "visitor";
  var L = LAYOUT.LINKS || {};
  var CL = CFG.links || {};

  var LINKS = {
    login: L.login || "login.html",
    home: (L.home && L.home[ROLE]) || "home.html",
    styles: L.styles || "styles.html",
    consultations: L.consultations || "my-consultations.html",
    designerProfile: CL.designerProfile || "designer-profile.html",
    portfolioItem: CL.portfolioItem || "portfolio-item.html"
  };

  /* Browsing designers needs an account (same rule as the consultation page) */
  if (ROLE === "visitor") {
    location.replace(LINKS.login + "?next=" + encodeURIComponent((window.NESTRO_CONFIG ? location.pathname : "designers.html") + location.search));
    return;
  }

  /*  Filters  */
  var SPECIALTIES = [
    { key: "residential", label: "Residential Interiors" },
    { key: "living-rooms", label: "Living Rooms" },
    { key: "dining-rooms", label: "Dining Rooms" },
    { key: "kitchens", label: "Kitchens" },
    { key: "bedrooms", label: "Bedrooms" },
    { key: "outdoors", label: "Outdoor Spaces" },
    { key: "space-planning", label: "Space Planning", extra: true }
  ];

  var STYLE_GROUPS = [
    { key: "modern-contemporary", label: "Modern & Contemporary", open: true, styles: [
      ["modern", "Modern style"], ["minimalist", "Minimalist style"], ["modern-luxury", "Modern luxury style"],
      ["contemporary-classic", "Contemporary classic style"], ["transitional", "Transitional Style"],
      ["mid-century-modern", "Mid-Century Modern Style"], ["industrial", "Industrial style"]] },
    { key: "classic-timeless", label: "Classic & Timeless", styles: [
      ["classic", "Classic style"], ["traditional", "Traditional style"], ["art-deco", "Art Deco style"], ["victorian", "Victorian style"]] },
    { key: "natural-organic", label: "Natural & Organic", styles: [
      ["scandinavian", "Scandinavian style"], ["japandi", "Japandi style"], ["organic-modern", "Organic Modern style"], ["mediterranean", "Mediterranean style"]] },
    { key: "rustic-country", label: "Rustic & Country", styles: [
      ["rustic", "Rustic style"], ["farmhouse", "Farmhouse style"], ["french-country", "French Country style"],
      ["english-country", "English Country style"], ["cottage", "Cottage style"]] },
    { key: "artistic-expressive", label: "Artistic & Expressive", styles: [
      ["bohemian", "Bohemian style"], ["eclectic", "Eclectic style"], ["artistic-modern", "Artistic Modern style"],
      ["postmodern", "Postmodern style"], ["maximalist", "Maximalist style"]] }
  ];

  /* short tag name shown on the cards */
  var STYLE_TAG = {
    modern: "Modern", minimalist: "Minimalist", "modern-luxury": "Modern Luxury", "contemporary-classic": "Contemporary Classic",
    transitional: "Transitional", "mid-century-modern": "Mid-Century Modern", industrial: "Industrial",
    classic: "Classic", traditional: "Traditional", "art-deco": "Art Deco", victorian: "Victorian",
    scandinavian: "Scandinavian", japandi: "Japandi", "organic-modern": "Organic Modern", mediterranean: "Mediterranean",
    rustic: "Rustic", farmhouse: "Farmhouse", "french-country": "French Country", "english-country": "English Country",
    cottage: "Cottage", bohemian: "Bohemian", eclectic: "Eclectic", "artistic-modern": "Artistic Modern",
    postmodern: "Postmodern", maximalist: "Maximalist"
  };

  var SPEC_TAG = {
    "living-rooms": "Living Rooms", "dining-rooms": "Dining Rooms", kitchens: "Kitchens",
    bedrooms: "Bedrooms", outdoors: "Outdoors", "space-planning": "Space Planning"
  };

  var params = new URLSearchParams(location.search);
  /* Designers come from the backend (window.NESTRO_DESIGNERS). Every designer needs:
     id, name, title, photo, verified, specialties, styles (the keys used above), works (3 photo links). */
  var DESIGNERS = Array.isArray(window.NESTRO_DESIGNERS) ? window.NESTRO_DESIGNERS : [];

  /* Which designer is logged in (designer view) */
  function currentDesignerId() {
    if (CFG.currentDesignerId) return String(CFG.currentDesignerId);
    if (ROLE !== "designer") return "";
    try {
      var s = window.Nestro && Nestro.MockAuth ? Nestro.MockAuth.getSession() : null;
      if (s && s.designerId) return s.designerId;
    } catch (e) { /* ignore */ }
    return "mera-deep";
  }
  var ME = currentDesignerId();

  /*  Helpers  */
  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function norm(s) {
    return String(s || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9؀-ۿ]+/g, " ").trim();
  }

  function fill(tpl, id, item) {
    var hasId = tpl.indexOf("{id}") > -1;
    var url = tpl.replace("{id}", encodeURIComponent(id)).replace("{item}", encodeURIComponent(item || ""));
    if (hasId) return url;
    var q = "id=" + encodeURIComponent(id) + (item ? "&item=" + encodeURIComponent(item) : "");
    return url + (url.indexOf("?") > -1 ? "&" : "?") + q;
  }

  function profileLink(d) { return fill(LINKS.designerProfile, d.id); }
  function workLink(d, i) {
    if (d.workLinks && d.workLinks[i]) return d.workLinks[i];
    var tpl = LINKS.portfolioItem;
    var hasId = tpl.indexOf("{id}") > -1;
    if (hasId) return fill(tpl, d.id, i + 1);
    return tpl + (tpl.indexOf("?") > -1 ? "&" : "?") + "designer=" + encodeURIComponent(d.id) + "&item=" + (i + 1);
  }

  var VERIFY_ICON = (function () {
    var pts = [], n = 12, cx = 10.5, cy = 10.5;
    for (var i = 0; i < n * 2; i++) {
      var r = i % 2 ? 5.6 : 6.8, a = (Math.PI * i) / n - Math.PI / 2;
      pts.push((cx + r * Math.cos(a)).toFixed(2) + "," + (cy + r * Math.sin(a)).toFixed(2));
    }
    return '<svg class="dsg-card__verify" viewBox="0 0 21 21" width="21" height="21" role="img" aria-label="Verified designer">' +
      '<polygon points="' + pts.join(" ") + '" fill="currentColor"/>' +
      '<path d="M8.2 10.7l1.7 1.7 3.2-3.5" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  })();

  var CHEVRON = '<svg viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var X_ICON = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M3 3l14 14M17 3L3 17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

  /*  Sidebar  */
  function option(name, value, label, extra) {
    return '<label class="dsg-opt' + (extra ? " is-extra" : "") + '">' +
      '<input type="checkbox" name="' + name + '" value="' + value + '">' +
      '<span class="dsg-opt__box" aria-hidden="true"></span>' + esc(label) + "</label>";
  }

  function buildSidebar() {
    $("dsgSpecOptions").innerHTML = SPECIALTIES.map(function (s) {
      return option("specialty", s.key, s.label, s.extra);
    }).join("");
    if (!SPECIALTIES.some(function (s) { return s.extra; })) $("dsgSpecMore").hidden = true;

    $("dsgStyleGroups").innerHTML = STYLE_GROUPS.map(function (g) {
      return '<div class="dsg-sub">' +
        '<button class="dsg-sub__head" type="button" aria-expanded="' + (g.open ? "true" : "false") + '" aria-controls="sub-' + g.key + '">' +
          esc(g.label) + CHEVRON + "</button>" +
        '<div class="dsg-sub__body" id="sub-' + g.key + '"' + (g.open ? "" : " hidden") + '>' +
          '<div class="dsg-options">' + g.styles.map(function (s) { return option("style", s[0], s[1]); }).join("") + "</div>" +
        "</div></div>";
    }).join("");
  }

  function checked(name) {
    return Array.prototype.map.call(
      document.querySelectorAll('#dsgFiltersPanel input[name="' + name + '"]:checked'),
      function (i) { return i.value; });
  }

  function labelOf(name, value) {
    var input = document.querySelector('#dsgFiltersPanel input[name="' + name + '"][value="' + value + '"]');
    var text = input ? input.parentNode.textContent.trim() : value;
    if (name === "specialty" && SPEC_TAG[value]) return SPEC_TAG[value];
    return name === "style" ? text.replace(/\s*style$/i, "") : text;
  }

  function renderChips(spec, styles) {
    var chips = [];
    if (spec.length) chips.push({ name: "specialty", text: spec.map(function (v) { return labelOf("specialty", v); }).join(" , ") });
    if (styles.length) chips.push({ name: "style", text: styles.map(function (v) { return labelOf("style", v); }).join(" , ") });

    $("dsgChips").innerHTML = chips.map(function (c) {
      return '<li class="dsg-chip"><button class="dsg-chip__x" type="button" data-clear="' + c.name + '" aria-label="Remove ' +
        esc(c.text) + '">' + X_ICON + "</button><span>" + esc(c.text) + "</span></li>";
    }).join("");
    $("dsgNoFilters").hidden = chips.length > 0;
  }

  /*  Cards  */
  /* at most 3 specialization tags and 3 style tags per card (search and filters still use all of them) */
  var MAX_TAGS = 3;

  function card(d) {
    var own = ME && d.id === ME;
    var specs = (d.specialties || []).slice(0, MAX_TAGS).map(function (k) {
      return '<li class="dsg-tag">' + esc(SPEC_TAG[k] || k) + "</li>";
    }).join("");
    var styles = (d.styles || []).slice(0, MAX_TAGS).map(function (k) {
      return '<li class="dsg-tag dsg-tag--style">' + esc(STYLE_TAG[k] || k) + "</li>";
    }).join("");
    var href = profileLink(d);

    return '<li class="dsg-card">' +
      '<a class="dsg-card__photo" href="' + esc(href) + '" aria-label="' + esc(d.name) + ' profile">' +
        '<img src="' + esc(d.photo) + '" width="134" height="162" alt="' + esc(d.name) + '" loading="lazy"></a>' +
      '<div class="dsg-card__info">' +
        '<div class="dsg-card__name-row"><a class="dsg-card__name" href="' + esc(href) + '">' + esc(d.name) + "</a>" +
          (d.verified ? VERIFY_ICON : "") + "</div>" +
        '<p class="dsg-card__role">' + esc(d.title) + "</p>" +
        (specs ? '<ul class="dsg-tags dsg-tags--spec" aria-label="Specialization">' + specs + "</ul>" : "") +
        (styles ? '<ul class="dsg-tags dsg-tags--style" aria-label="Styles">' + styles + "</ul>" : "") +
      "</div>" +
      '<div class="dsg-card__side">' +
        '<div class="dsg-works">' + (d.works || []).slice(0, 3).map(function (src, i) {
          return '<a class="dsg-work" href="' + esc(workLink(d, i)) + '" aria-label="' + esc(d.name) + " — portfolio item " + (i + 1) + '">' +
            '<img src="' + esc(src) + '" width="97" height="79" alt="" loading="lazy"></a>';
        }).join("") + "</div>" +
        (own
          ? '<a class="dsg-card__btn dsg-card__btn--own" href="' + esc(href) + '">Your Profile</a>'
          : '<a class="dsg-card__btn" href="' + esc(href) + '">View Profile</a>') +
      "</div></li>";
  }

  /*  Filtering  */
  function matches(d, q, spec, styles) {
    var keys = (d.specialties || []).concat(d.areas || []);
    if (spec.length && !spec.some(function (s) { return keys.indexOf(s) > -1; })) return false;
    if (styles.length && !styles.some(function (s) { return (d.styles || []).indexOf(s) > -1; })) return false;
    if (!q) return true;
    var hay = norm([d.name, d.title].concat(
      (d.specialties || []).map(function (k) { return SPEC_TAG[k] || k; }),
      (d.styles || []).map(function (k) { return STYLE_TAG[k] || k; })
    ).join(" "));
    return norm(q).split(" ").every(function (w) { return hay.indexOf(w) > -1; });
  }

  function showEmpty(kind) {
    var title = $("dsgEmptyTitle"), text = $("dsgEmptyText");
    if (kind === "none") {
      title.textContent = "No designers On the platform yet";
      text.innerHTML = 'Please try again or <a href="' + esc(LINKS.home) + '">Go to Homepage</a>';
    } else if (kind === "search") {
      title.textContent = "No designers Matches your search";
      text.innerHTML = 'Please try again or <button type="button" data-goto-filters>search on Categories</button>';
    } else {
      title.textContent = "No designers Matches your filters";
      text.innerHTML = 'Please try again or <button type="button" data-clear="all">Clear Filters</button>';
    }
    $("dsgEmpty").hidden = false;
  }

  function render() {
    var q = $("dsgSearchInput").value.trim();
    var spec = checked("specialty");
    var styles = checked("style");
    renderChips(spec, styles);

    var list = DESIGNERS.filter(function (d) { return matches(d, q, spec, styles); });

    /* the logged-in designer sees their own card first */
    if (ME) {
      list.sort(function (a, b) { return (b.id === ME) - (a.id === ME); });
    }

    $("dsgList").innerHTML = list.map(card).join("");
    $("dsgEmpty").hidden = true;
    $("dsgPager").hidden = list.length === 0;

    if (!DESIGNERS.length) showEmpty("none");
    else if (!list.length) showEmpty(q ? "search" : "filters");
  }

  /*  Events  */
  function clear(name) {
    document.querySelectorAll("#dsgFiltersPanel input[type=checkbox]").forEach(function (i) {
      if (name === "all" || i.name === name) i.checked = false;
    });
    render();
  }

  function setup() {
    buildSidebar();

    /* links from NESTRO_CONFIG (Django) */
    $("dsgStylesLink").setAttribute("href", LINKS.styles);
    $("dsgTrackLink").setAttribute("href", LINKS.consultations);

    /* start values from the URL (?q= ?style= ?specialty=) */
    if (params.get("q")) $("dsgSearchInput").value = params.get("q");
    params.getAll("style").concat(params.getAll("specialty")).forEach(function (v) {
      var input = document.querySelector('#dsgFiltersPanel input[value="' + CSS.escape(v) + '"]');
      if (!input) return;
      input.checked = true;
      var sub = input.closest(".dsg-sub__body");
      if (sub) { sub.hidden = false; sub.previousElementSibling.setAttribute("aria-expanded", "true"); }
      if (input.closest(".dsg-opt").classList.contains("is-extra")) {
        $("dsgSpecOptions").classList.add("show-all");
        $("dsgSpecMore").setAttribute("aria-expanded", "true");
        $("dsgSpecMore").querySelector("span").textContent = "Show less";
      }
    });

    $("dsgFiltersPanel").addEventListener("change", render);

    var timer;
    $("dsgSearchInput").addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(render, 200);
    });
    $("dsgSearchForm").addEventListener("submit", function (e) {
      e.preventDefault();
      clearTimeout(timer);
      render();
    });

    $("dsgClearFilters").addEventListener("click", function () { clear("all"); });

    $("dsgSpecMore").addEventListener("click", function () {
      var open = $("dsgSpecOptions").classList.toggle("show-all");
      this.setAttribute("aria-expanded", String(open));
      this.querySelector("span").textContent = open ? "Show less" : "Show more";
    });

    $("dsgStyleGroups").addEventListener("click", function (e) {
      var head = e.target.closest(".dsg-sub__head");
      if (!head) return;
      var open = head.getAttribute("aria-expanded") !== "true";
      head.setAttribute("aria-expanded", String(open));
      $(head.getAttribute("aria-controls")).hidden = !open;
    });

    $("dsgFiltersToggle").addEventListener("click", function () {
      var box = $("dsgFilters");
      var open = box.classList.toggle("is-open");
      this.setAttribute("aria-expanded", String(open));
      this.textContent = open ? "Hide filters" : "Show filters";
    });

    document.addEventListener("click", function (e) {
      var c = e.target.closest("[data-clear]");
      if (c) { clear(c.getAttribute("data-clear")); return; }
      if (e.target.closest("[data-goto-filters]")) {
        $("dsgSearchInput").value = "";
        var box = $("dsgFilters");
        if (!box.classList.contains("is-open") && getComputedStyle($("dsgFiltersToggle")).display !== "none") {
          $("dsgFiltersToggle").click();
        }
        render();
        $("dsgSpecGroup").scrollIntoView({ behavior: "smooth", block: "start" });
        var first = document.querySelector('#dsgSpecOptions input');
        if (first) first.focus({ preventScroll: true });
      }
    });

    /* page numbers: hover only for now */
    $("dsgPager").addEventListener("click", function (e) { e.preventDefault(); });

    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup);
  else setup();
})();
