(function () {
  "use strict";

  var layout = window.NestroLayout || {};
  var LINKS = layout.LINKS || {};
  var DESIGNERS = LINKS.designers || "designers.html";

  var tabs = Array.prototype.slice.call(document.querySelectorAll(".styles-tab"));
  var groups = Array.prototype.slice.call(document.querySelectorAll(".styles-group"));
  var content = document.querySelector(".styles-content");
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /*  "Find designers" links (filtered by style)*/
  function designersLink(slug) {
    return DESIGNERS + (DESIGNERS.indexOf("?") > -1 ? "&" : "?") + "style=" + encodeURIComponent(slug);
  }

  document.querySelectorAll("[data-style-link]").forEach(function (a) {
    var url = designersLink(a.getAttribute("data-style-link"));
    a.setAttribute("href", url);
    a.dataset.target = url; /* layout.js turns this into login.html?next=… for visitors */
  });

  /*  Group tabs  */
  function groupOf(el) {
    return el ? el.closest(".styles-group") : null;
  }

  function showGroup(id, opts) {
    opts = opts || {};
    var found = false;

    groups.forEach(function (g) {
      var on = g.id === id;
      g.hidden = !on;
      if (on) found = true;
    });
    if (!found) return false;

    tabs.forEach(function (t) {
      var on = t.getAttribute("data-group") === id;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && t.scrollIntoView && opts.fromTab) {
        t.scrollIntoView({ block: "nearest", inline: "nearest" }); /* small screens: keep tab visible */
      }
    });

    var group = document.getElementById(id);
    setActiveChip(group, group.querySelector(".style-chip"));

    if (opts.updateUrl) {
      try {
        var params = new URLSearchParams(location.search);
        params.delete("style");
        var query = params.toString();
        history.replaceState(null, "", location.pathname + (query ? "?" + query : "") + "#" + id);
      } catch (e) { /* ignore */ }
    }

    /* after switching, show the top of the new group if the user had scrolled down */
    if (opts.fromTab && content && content.getBoundingClientRect().top < 0) {
      scrollToEl(content);
    }
    return true;
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener("click", function () {
      showGroup(tab.getAttribute("data-group"), { updateUrl: true, fromTab: true });
    });

    /* arrow keys move between tabs (ARIA tabs pattern) */
    tab.addEventListener("keydown", function (e) {
      var next = null;
      if (e.key === "ArrowRight") next = tabs[(i + 1) % tabs.length];
      else if (e.key === "ArrowLeft") next = tabs[(i - 1 + tabs.length) % tabs.length];
      else if (e.key === "Home") next = tabs[0];
      else if (e.key === "End") next = tabs[tabs.length - 1];
      if (!next) return;
      e.preventDefault();
      next.focus();
      next.click();
    });
  });

  /*  Style chips → scroll to the style */
  function scrollToEl(el) {
    el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }

  function setActiveChip(group, chip) {
    if (!group) return;
    group.querySelectorAll(".style-chip").forEach(function (c) {
      var on = c === chip;
      c.classList.toggle("is-active", on);
      if (on) c.setAttribute("aria-current", "true");
      else c.removeAttribute("aria-current");
    });

    /* narrow screens: the chip row scrolls sideways, keep the active chip in view */
    var list = group.querySelector(".style-chips__list");
    if (chip && list && list.scrollWidth > list.clientWidth) {
      var left = chip.offsetLeft - list.offsetLeft;
      if (left < list.scrollLeft || left + chip.offsetWidth > list.scrollLeft + list.clientWidth) {
        list.scrollTo({ left: Math.max(0, left - 16), behavior: reduceMotion ? "auto" : "smooth" });
      }
    }
  }

  function goToStyle(slug, smooth) {
    var section = document.getElementById("style-" + slug);
    if (!section) return false;
    var group = groupOf(section);
    if (group.hidden) showGroup(group.id);
    setActiveChip(group, group.querySelector('.style-chip[data-style="' + slug + '"]'));

    if (smooth) scrollToEl(section);
    else section.scrollIntoView({ block: "start" });
    return true;
  }

  document.querySelectorAll(".style-chip").forEach(function (chip) {
    chip.addEventListener("click", function (e) {
      e.preventDefault();
      var slug = chip.getAttribute("data-style");
      goToStyle(slug, true);
      try { history.replaceState(null, "", "#style-" + slug); } catch (err) { /* ignore */ }
    });
  });

  /*  Back arrow  */
  var back = document.querySelector("[data-back]");
  if (back) {
    if (layout.homeLink) back.setAttribute("href", layout.homeLink(layout.role));
    back.addEventListener("click", function (e) {
      var sameSite = document.referrer && document.referrer.indexOf(location.origin) === 0;
      if (sameSite && history.length > 1) {
        e.preventDefault();
        history.back();
      }
    });
  }

  /*  Open from the URL (#group, #style-x or ?style=x)  */
  function openFromUrl(smooth) {
    var params = new URLSearchParams(location.search);
    var styleParam = params.get("style");
    var hash = decodeURIComponent(location.hash.replace(/^#/, ""));

    if (styleParam && goToStyle(styleParam, smooth)) return;
    if (hash.indexOf("style-") === 0 && goToStyle(hash.slice(6), smooth)) return;
    if (hash) showGroup(hash);
  }

  openFromUrl(false);
  window.addEventListener("hashchange", function () { openFromUrl(true); });
})();
