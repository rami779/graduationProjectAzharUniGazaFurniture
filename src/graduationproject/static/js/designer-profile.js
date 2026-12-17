/* Nestro Home — Designer Profile (customer + designer)

   Page: designer-profile.html?id=<designer id>
   Data: window.NESTRO_DESIGNER (one designer, from Django) or the demo list below.
   Links: window.NESTRO_CONFIG.links can set consultationRequest, editProfile,
          portfolioItem, designers (may contain {id} and {item}).
   Logged-in designer: NESTRO_CONFIG.currentDesignerId (demo: "mera-deep").
   - customer, or a designer looking at someone else -> "Start a Consultation"
   - designer looking at their own profile           -> "Edit Profile" */

(function () {
  "use strict";

  var CFG = window.NESTRO_CONFIG || {};
  var LAYOUT = window.NestroLayout || {};
  var ROLE = LAYOUT.role || document.documentElement.getAttribute("data-role") || "visitor";
  var L = LAYOUT.LINKS || {};
  var CL = CFG.links || {};
  var STATIC = CFG.staticUrl || "../";

  var LINKS = {
    login: L.login || "login.html",
    designers: CL.designers || L.designers || "designers.html",
    consultationRequest: CL.consultationRequest || "consultation-request.html",
    editProfile: CL.editProfile || "designer-edit-profile.html",
    portfolioItem: CL.portfolioItem || "portfolio-item.html",
    notFound: CL.notFound || "404.html"
  };

  if (ROLE === "visitor") {
    location.replace(LINKS.login + "?next=" + encodeURIComponent((window.NESTRO_CONFIG ? location.pathname : "designer-profile.html") + location.search));
    return;
  }

  /*  Demo data (Figma: Ameer Ghaben, Mera Deep)  */
  var IMG = STATIC + "assets/images/";
  var D = IMG + "designers/";

  var SPEC_TAG = {
    "living-rooms": "Living Rooms", "dining-rooms": "Dining Rooms", kitchens: "Kitchens",
    bedrooms: "Bedrooms", outdoors: "Outdoors", "space-planning": "Space Planning", residential: "Residential Interiors"
  };
  var STYLE_TAG = {
    modern: "Modern", minimalist: "Minimalist", "modern-luxury": "Modern Luxury", "contemporary-classic": "Contemporary Classic",
    transitional: "Transitional", "mid-century-modern": "Mid-Century Modern", industrial: "Industrial",
    classic: "Classic", traditional: "Traditional", "art-deco": "Art Deco", victorian: "Victorian",
    scandinavian: "Scandinavian", japandi: "Japandi", "organic-modern": "Organic Modern", mediterranean: "Mediterranean",
    rustic: "Rustic", farmhouse: "Farmhouse", "french-country": "French Country", "english-country": "English Country",
    cottage: "Cottage", bohemian: "Bohemian", eclectic: "Eclectic", "artistic-modern": "Artistic Modern",
    postmodern: "Postmodern", maximalist: "Maximalist"
  };

  var TZ = "All times are in Palestine Time (UTC+2)";

  /* demo designers live in designers-data.js (shared with portfolio-item.js) */
  var DEMO = (window.NestroDesignerData && window.NestroDesignerData.designers) || {};

  /*  Helpers  */
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function withQuery(tpl, id, extra) {
    if (tpl.indexOf("{id}") > -1) {
      return tpl.replace("{id}", encodeURIComponent(id)).replace("{item}", encodeURIComponent(extra || ""));
    }
    var q = (extra ? "designer=" : "id=") + encodeURIComponent(id) + (extra ? "&item=" + encodeURIComponent(extra) : "");
    return tpl + (tpl.indexOf("?") > -1 ? "&" : "?") + q;
  }

  function consultLink() {
    var tpl = LINKS.consultationRequest;
    if (tpl.indexOf("{id}") > -1) return tpl.replace("{id}", encodeURIComponent(id));
    return tpl + (tpl.indexOf("?") > -1 ? "&" : "?") + "designer=" + encodeURIComponent(id);
  }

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

  /* which designer to show */
  var id = params.get("id") || (ROLE === "designer" ? ME : "");
  var designer = window.NESTRO_DESIGNER || DEMO[id];

  if (!id && !window.NESTRO_DESIGNER) { location.replace(LINKS.designers); return; }
  if (!designer) { location.replace(LINKS.notFound); return; }
  if (window.NESTRO_DESIGNER && designer.id) id = String(designer.id);

  var IS_OWN = ROLE === "designer" && ME && id === ME;

  var VERIFY_SVG = (function () {
    var pts = [], n = 12, c = 12;
    for (var i = 0; i < n * 2; i++) {
      var r = i % 2 ? 9 : 10.6, a = (Math.PI * i) / n - Math.PI / 2;
      pts.push((c + r * Math.cos(a)).toFixed(2) + "," + (c + r * Math.sin(a)).toFixed(2));
    }
    return '<polygon points="' + pts.join(" ") + '" fill="currentColor"/>' +
      '<path d="M8 12.3l2.8 2.8 5.4-5.8" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>';
  })();

  var CHAT_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M3 4.5h18v12.5H9l-4.5 4v-4H3z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  var ARROW_ICON = '<svg class="dp-btn__arrow" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true"><path d="M1.5 7h11M8 2.5L12.5 7 8 11.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /*  Render  */
  function render() {
    var d = designer;
    document.title = d.name + " | Nestro Home";

    $("dpBack").setAttribute("href", LINKS.designers);

    var photo = $("dpPhoto");
    photo.src = d.photo;
    photo.alt = d.name;

    $("dpName").textContent = d.name;
    if (d.verified) { $("dpVerify").innerHTML = VERIFY_SVG; $("dpVerify").removeAttribute("hidden"); }
    $("dpTitle").textContent = d.title || "";

    if (d.experience) {
      $("dpExp").textContent = d.experience + (d.experience === 1 ? " year" : " years") + " of experience";
    } else {
      $("dpExpRow").hidden = true;
    }

    var labels = d.specLabels || {};
    $("dpSpecs").innerHTML = (d.specialties || []).map(function (k) {
      return '<li class="dp-tag">' + esc(labels[k] || SPEC_TAG[k] || k) + "</li>";
    }).join("");
    $("dpStyles").innerHTML = (d.styles || []).map(function (k) {
      return '<li class="dp-tag dp-tag--style">' + esc(STYLE_TAG[k] || k) + "</li>";
    }).join("");

    $("dpAction").innerHTML = IS_OWN
      ? '<a class="dp-btn dp-btn--edit" href="' + esc(LINKS.editProfile) + '">Edit Profile</a>'
      : '<a class="dp-btn dp-btn--consult" href="' + esc(consultLink()) + '">' +
          CHAT_ICON + "<span>Start a Consultation</span>" + ARROW_ICON + "</a>";

    var about = d.about || [];
    if (typeof about === "string") about = about.split(/\n\s*\n/);
    $("dpAbout").innerHTML = about.length
      ? about.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("")
      : "<p>" + esc(IS_OWN ? "You haven’t added a bio yet." : "This designer hasn’t added a bio yet.") + "</p>";

    var hours = d.hours || [];
    $("dpHours").innerHTML = hours.length
      ? hours.map(function (h) {
          return '<li class="dp-hours__item"><span class="dp-hours__dot" aria-hidden="true"></span>' +
            '<span class="dp-hours__day">' + esc(h[0]) + '</span><span class="dp-hours__time">' + esc(h[1]) + "</span></li>";
        }).join("")
      : '<li class="dp-hours__empty">No working hours added yet.</li>';
    $("dpTz").textContent = d.timezone || TZ;

    renderProjects(d.projects || []);
  }

  /*  Projects slider  */
  var index = 0;

  function perView() {
    var w = window.innerWidth;
    return w <= 700 ? 1 : w <= 900 ? 2 : 3;
  }

  function renderProjects(list) {
    $("dpCount").textContent = "( " + list.length + (list.length === 1 ? " Project )" : " Projects )");

    if (!list.length) {
      $("dpTrack").innerHTML = "";
      $("dpPrev").hidden = $("dpNext").hidden = true;
      var p = document.createElement("p");
      p.className = "dp-projects__empty";
      p.textContent = "No projects yet.";
      $("dpTrack").closest(".dp-slider").replaceWith(p);
      return;
    }

    $("dpTrack").innerHTML = list.map(function (pr, i) {
      var href = pr.link || withQuery(LINKS.portfolioItem, id, i + 1);
      return '<li class="dp-proj"><a class="dp-proj__link" href="' + esc(href) + '">' +
        '<div class="dp-proj__media"><img src="' + esc(pr.image) + '" alt="" loading="lazy"></div>' +
        '<div class="dp-proj__body"><h3 class="dp-proj__title">' + esc(pr.title) + "</h3></div></a></li>";
    }).join("");

    update();
  }

  function update() {
    var items = $("dpTrack").children;
    var max = Math.max(0, items.length - perView());
    index = Math.min(Math.max(index, 0), max);

    var step = items.length > 1 ? items[1].offsetLeft - items[0].offsetLeft : 0;
    $("dpTrack").style.transform = "translateX(" + (-index * step) + "px)";

    var noSlide = max === 0;
    $("dpPrev").hidden = $("dpNext").hidden = noSlide;
    $("dpPrev").disabled = index === 0;
    $("dpNext").disabled = index === max;

    Array.prototype.forEach.call(items, function (li, i) {
      var visible = i >= index && i < index + perView();
      li.setAttribute("aria-hidden", visible ? "false" : "true");
      li.querySelector("a").tabIndex = visible ? 0 : -1;
    });
  }

  function setup() {
    render();
    $("dpPrev").addEventListener("click", function () { index -= 1; update(); });
    $("dpNext").addEventListener("click", function () { index += 1; update(); });

    var t;
    window.addEventListener("resize", function () { clearTimeout(t); t = setTimeout(update, 120); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup);
  else setup();
})();
