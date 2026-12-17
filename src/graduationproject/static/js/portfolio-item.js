/* Nestro Home — Portfolio Item Details (customer + designer)

   Page: portfolio-item.html?designer=<designer id>&item=<project number, from 1>
   Data: window.NESTRO_DESIGNER (from Django, same shape as designers-data.js) or the demo data.
   Links: window.NESTRO_CONFIG.links can set designerProfile, portfolioItem (may contain {id} / {item}).
   Shows "Previous project" and/or "Next project" when they exist. */

(function () {
  "use strict";

  var CFG = window.NESTRO_CONFIG || {};
  var LAYOUT = window.NestroLayout || {};
  var ROLE = LAYOUT.role || document.documentElement.getAttribute("data-role") || "visitor";
  var L = LAYOUT.LINKS || {};
  var CL = CFG.links || {};

  var LINKS = {
    login: L.login || "login.html",
    designers: CL.designers || L.designers || "designers.html",
    designerProfile: CL.designerProfile || "designer-profile.html",
    portfolioItem: CL.portfolioItem || "portfolio-item.html",
    notFound: CL.notFound || "404.html"
  };

  if (ROLE === "visitor") {
    location.replace(LINKS.login + "?next=" + encodeURIComponent((window.NESTRO_CONFIG ? location.pathname : "portfolio-item.html") + location.search));
    return;
  }

  var params = new URLSearchParams(location.search);
  var DEMO = (window.NestroDesignerData && window.NestroDesignerData.designers) || {};
  var id = params.get("designer") || params.get("id") || "";
  var designer = window.NESTRO_DESIGNER || DEMO[id];
  if (window.NESTRO_DESIGNER && designer.id) id = String(designer.id);

  if (!designer) { location.replace(id ? LINKS.notFound : LINKS.designers); return; }

  var projects = designer.projects || [];
  var num = parseInt(params.get("item"), 10) || 1;
  var project = projects[num - 1];
  if (!project) { location.replace(LINKS.notFound); return; }

  /*  Helpers  */
  var $ = function (x) { return document.getElementById(x); };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function profileLink() {
    var t = LINKS.designerProfile;
    if (t.indexOf("{id}") > -1) return t.replace("{id}", encodeURIComponent(id));
    return t + (t.indexOf("?") > -1 ? "&" : "?") + "id=" + encodeURIComponent(id);
  }

  function itemLink(n) {
    var p = projects[n - 1];
    if (p && p.link) return p.link;
    var t = LINKS.portfolioItem;
    if (t.indexOf("{id}") > -1) return t.replace("{id}", encodeURIComponent(id)).replace("{item}", n);
    return t + (t.indexOf("?") > -1 ? "&" : "?") + "designer=" + encodeURIComponent(id) + "&item=" + n;
  }

  var CHEV_L = '<svg viewBox="0 0 10 18" width="10" height="18" aria-hidden="true"><path d="M8 2L2 9l6 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var CHEV_R = '<svg viewBox="0 0 10 18" width="10" height="18" aria-hidden="true"><path d="M2 2l6 7-6 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /*  Text  */
  function renderText() {
    document.title = project.title + " | Nestro Home";
    $("piBack").setAttribute("href", profileLink());
    $("piTopTitle").textContent = project.title;
    $("piTitle").textContent = project.title;

    if (project.description) $("piDesc").textContent = project.description;
    else $("piDesc").hidden = true;

    var s = project.spec || {};
    var rows = [["Space type", s.space], ["Design style", s.styles], ["Area", s.area], ["Completion year", s.year]]
      .filter(function (r) { return r[1]; });
    if (rows.length) {
      $("piSpecList").innerHTML = rows.map(function (r) {
        return '<div class="pi-spec__row"><dt>' + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd></div>";
      }).join("");
    } else {
      $("piSpec").hidden = true;
    }

    var nav = "";
    if (num > 1) {
      nav += '<a class="pi-nav__item pi-nav__item--prev" href="' + esc(itemLink(num - 1)) + '">' +
        '<span class="pi-nav__icon">' + CHEV_L + "</span>" +
        '<span class="pi-nav__text"><span class="pi-nav__label">Previous project</span>' +
        '<span class="pi-nav__name">' + esc(projects[num - 2].title) + "</span></span></a>";
    }
    if (num < projects.length) {
      nav += '<a class="pi-nav__item pi-nav__item--next" href="' + esc(itemLink(num + 1)) + '">' +
        '<span class="pi-nav__text"><span class="pi-nav__label">Next project</span>' +
        '<span class="pi-nav__name">' + esc(projects[num].title) + "</span></span>" +
        '<span class="pi-nav__icon">' + CHEV_R + "</span></a>";
    }
    $("piNav").innerHTML = nav;
  }

  /*  Gallery  */
  var slides = (project.gallery && project.gallery.length) ? project.gallery : [project.image];
  var current = 0;

  function renderGallery() {
    $("piTrack").innerHTML = slides.map(function (src, i) {
      return '<li class="pi-gallery__slide" aria-roledescription="slide" aria-label="' + (i + 1) + " of " + slides.length + '">' +
        '<img src="' + esc(src) + '" alt="' + esc(project.title) + " — photo " + (i + 1) + '"' + (i ? ' loading="lazy"' : "") + "></li>";
    }).join("");

    $("piDots").innerHTML = slides.map(function (_, i) {
      return '<button type="button" role="tab" data-i="' + i + '" aria-label="Photo ' + (i + 1) + '"></button>';
    }).join("");

    var single = slides.length < 2;
    $("piPrev").hidden = $("piNext").hidden = $("piDots").hidden = $("piCount").hidden = single;
    go(0);
  }

  function go(i) {
    var n = slides.length;
    current = (i + n) % n;
    $("piTrack").style.transform = "translateX(" + (-current * 100) + "%)";
    $("piCount").textContent = (current + 1) + " / " + n;
    Array.prototype.forEach.call($("piDots").children, function (b, k) {
      b.setAttribute("aria-selected", k === current ? "true" : "false");
    });
    Array.prototype.forEach.call($("piTrack").children, function (li, k) {
      li.setAttribute("aria-hidden", k === current ? "false" : "true");
    });
  }

  function setup() {
    renderText();
    renderGallery();

    $("piPrev").addEventListener("click", function () { go(current - 1); });
    $("piNext").addEventListener("click", function () { go(current + 1); });
    $("piDots").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-i]");
      if (b) go(parseInt(b.getAttribute("data-i"), 10));
    });

    document.addEventListener("keydown", function (e) {
      if (slides.length < 2 || /input|textarea|select/i.test(e.target.tagName)) return;
      if (e.key === "ArrowLeft") go(current - 1);
      if (e.key === "ArrowRight") go(current + 1);
    });

    var x0 = null;
    var frame = document.querySelector(".pi-gallery__frame");
    frame.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    frame.addEventListener("touchend", function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 40) go(current + (dx < 0 ? 1 : -1));
      x0 = null;
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup);
  else setup();
})();
