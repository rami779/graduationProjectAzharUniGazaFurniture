/* Nestro Home — "Congratulations" pop-up: shown once on the home page after the
   designer application is approved. Needs layout.js (NestroLayout.application).
   Django: NESTRO_CONFIG.links.designerProfileEdit = page of "Set up your profile" (My Profile until it exists).
   Try it: home.html?role=designer&application=approved */
(function () {
  "use strict";

  var LAYOUT = window.NestroLayout || {};
  var popup = document.getElementById("approvedPopup");
  var link = document.getElementById("approvedLink");
  var application = LAYOUT.application && LAYOUT.application.get();
  if (!popup || LAYOUT.role !== "designer" || !application || application.status !== "approved" || LAYOUT.application.isSeen()) return;

  var links = (window.NESTRO_CONFIG || {}).links || {};
  if (links.designerProfileEdit) link.href = links.designerProfileEdit;

  function close() {
    LAYOUT.application.setSeen();
    popup.hidden = true;
    document.body.classList.remove("approved-open");
  }

  link.addEventListener("click", function () { LAYOUT.application.setSeen(); });
  popup.addEventListener("click", function (e) { if (e.target === popup) close(); });
  popup.addEventListener("keydown", function (e) {
    if (e.key === "Escape") close();
    if (e.key === "Tab") { e.preventDefault(); link.focus(); }   /* the button is the only control */
  });

  popup.hidden = false;
  document.body.classList.add("approved-open");
  popup.firstElementChild.focus({ preventScroll: true });
})();
