(function () {
  "use strict";

  var THIS_PAGE = (window.NESTRO_CONFIG && NESTRO_CONFIG.links && NESTRO_CONFIG.links.about) || "about.html";
  var ALLOWED = ["visitor" , "customer", "designer"];

  /*  Logged-in users only  */
  var layout = window.NestroLayout || {};
  var role = layout.role || document.documentElement.getAttribute("data-role") || "visitor";

  if (ALLOWED.indexOf(role) === -1) {
    var login = (layout.LINKS && layout.LINKS.login) || "login.html";
    window.location.replace(login + "?next=" + encodeURIComponent(THIS_PAGE));
    return;
  }

  /*  Appear on scroll  */
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hasObserver = "IntersectionObserver" in window;

  if (hasObserver && !reduceMotion) {
    document.documentElement.classList.add("js-reveal");

    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15 });

    document.querySelectorAll("[data-reveal]").forEach(function (el) {
      revealObserver.observe(el);
    });
  }

  /*  Count-up numbers  */
  function countUp(el) {
    var target = Number(el.getAttribute("data-count")) || 0;
    var withComma = el.textContent.indexOf(",") > -1;
    var duration = 1400;
    var start = null;

    function format(n) {
      return "+" + (withComma ? n.toLocaleString("en-US") : String(n));
    }

    function step(now) {
      if (start === null) start = now;
      var p = Math.min((now - start) / duration, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = format(Math.round(target * eased));
      if (p < 1) requestAnimationFrame(step);
    }

    requestAnimationFrame(step);
  }

  if (hasObserver && !reduceMotion) {
    var countObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          countUp(entry.target);
          countObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.6 });

    document.querySelectorAll("[data-count]").forEach(function (el) {
      countObserver.observe(el);
    });
  }
})();
