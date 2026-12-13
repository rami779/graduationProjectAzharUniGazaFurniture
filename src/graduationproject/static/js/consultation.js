(function () {
  "use strict";

  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion || !("IntersectionObserver" in window)) return;

  document.documentElement.classList.add("js-reveal");

  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15 });

  /* small delay between cards of the same row */
  document.querySelectorAll("[data-reveal]").forEach(function (el) {
    var siblings = el.parentElement.querySelectorAll(":scope > [data-reveal]");
    var index = Array.prototype.indexOf.call(siblings, el);
    el.style.transitionDelay = (index > 0 ? index * 0.08 : 0) + "s";
    observer.observe(el);
  });
})();
