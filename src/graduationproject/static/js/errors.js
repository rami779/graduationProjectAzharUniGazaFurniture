/* Nestro Home — error and status pages (errors.css)
   Uses layout.js (NestroLayout) and common.js (Nestro).

   Links in the URL (all optional):
     ?from=/page/       the page that failed → "Try Again" / "Login" go back to it
     ?admin=1           admin version (Back to Dashboard)
     ?reason=...        Account suspended: the reason text
   Admin version also when the page or the previous page is under /admin/ */
(function () {
  "use strict";

  var L = window.NestroLayout || {};
  var LINKS = L.LINKS || {};
  var CFG = window.NESTRO_CONFIG || {};
  var params = new URLSearchParams(location.search);

  /* only links on this site */
  function sameSite(url) {
    if (!url) return "";
    try {
      var u = new URL(url, location.href);
      return u.origin === location.origin ? u.pathname + u.search + u.hash : "";
    } catch (e) { return ""; }
  }

  var from = sameSite(params.get("from"));
  var previous = sameSite(document.referrer);
  var underAdmin = /^\/admin(\/|$)/;
  var isAdmin = params.get("admin") === "1" ||
    underAdmin.test(location.pathname) || underAdmin.test(from) || underAdmin.test(previous);

  var home = L.homeLink ? L.homeLink(L.role) : "home.html";
  var dashboard = LINKS.adminDashboard || "admin-dashboard.html";
  var targets = {
    home: home,
    dashboard: dashboard,
    contact: LINKS.contact || "contact.html",
    login: (LINKS.login || "login.html") + (from ? "?next=" + encodeURIComponent(from) : "")
  };

  /* user / admin buttons */
  var scope = isAdmin ? "admin" : "user";
  document.documentElement.setAttribute("data-scope", scope);
  document.querySelectorAll("[data-for]").forEach(function (el) {
    el.hidden = el.getAttribute("data-for") !== scope;
  });

  document.querySelectorAll("[data-go]").forEach(function (a) {
    var key = a.getAttribute("data-go");
    if (key === "support" && window.Nestro && window.Nestro.supportMailto) {
      a.href = window.Nestro.supportMailto("Account suspended");
    } else if (targets[key]) {
      a.href = targets[key];
    }
  });

  /* the logo goes to the dashboard in the admin version */
  if (isAdmin) {
    document.querySelectorAll(".site-header__logo").forEach(function (a) { a.href = dashboard; });
  }

  /* Try Again: back to the page that failed, or reload this one */
  var offlinePage = document.body.hasAttribute("data-offline");

  function retry(btn) {
    if (offlinePage && navigator.onLine === false) {
      if (btn) {
        btn.classList.remove("is-shake");
        void btn.offsetWidth;
        btn.classList.add("is-shake");
      }
      return;
    }
    if (from) location.href = from;
    else if (!CFG.links && previous && history.length > 1) history.back();   /* Django shows 500 at the failed URL → reload */
    else location.reload();
  }

  document.querySelectorAll("[data-retry]").forEach(function (btn) {
    btn.addEventListener("click", function () { retry(btn); });
  });

  /* No internet: go back by itself when the connection returns */
  if (offlinePage) window.addEventListener("online", function () { retry(); });

  /* Session expired: the user is logged out */
  if (document.body.hasAttribute("data-session-expired")) {
    if (window.Nestro && window.Nestro.MockAuth && !CFG.links) window.Nestro.MockAuth.logout();
    if (L.setRole && !CFG.links) L.setRole("visitor");
  }

  /* Account suspended: reason from the URL, login (common.js) or Django */
  var reasonEl = document.getElementById("suspensionReason");
  if (reasonEl) {
    var reason = params.get("reason");
    if (!reason && window.Nestro && window.Nestro.MockAuth && window.Nestro.MockAuth.getSuspension) {
      var saved = window.Nestro.MockAuth.getSuspension();
      reason = saved && saved.reason;
    }
    if (reason) reasonEl.textContent = reason;
  }
})();
