
(function () {
  "use strict";

  /*  Settings */
  const MESSAGE_MAX = 200;            // max characters for the message
  const CONTACT_ENDPOINT = "";        // put your API URL here (e.g. "/api/contact"); empty = simulated send
  const TOAST_DURATION = 4500;

  const ICONS = {
    alert: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="currentColor"/><rect x="7.1" y="3.5" width="1.8" height="6" rx=".9" fill="#fff"/><circle cx="8" cy="11.8" r="1.1" fill="#fff"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 12.5 5 5L20 6.5"/></svg>',
    cross: '<svg viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" aria-hidden="true"><path d="M5 5l20 20M25 5 5 25"/></svg>'
  };

  /*  Validation rules */
  const RULES = {
    name(v) {
      if (!v) return "Please enter your full name";
      if (!/^[\p{L}][\p{L}\s'.-]*$/u.test(v) || v.replace(/\s/g, "").length < 2) return "Please enter a valid name";
      return "";
    },
    email(v) {
      if (!v) return "Please enter your email address.";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return "Please enter a valid email address";
      return "";
    },
    subject(v) {
      if (!v) return "Please enter a subject of your issue";
      if ((v.match(/\p{L}/gu) || []).length <= 2) return "Please enter more than two letters";
      return "";
    },
    message(v) {
      if (!v) return "Please enter a message";
      if (v.length > MESSAGE_MAX) return "You’ve exceeded the maximum character limit";
      return "";
    }
  };

  /* Toasts (top of the page)  */
  const toastRegion = document.getElementById("cs-toast-region");

  function showToast(type, text) {
    if (!toastRegion) return;
    toastRegion.innerHTML = "";
    const el = document.createElement("div");
    el.className = `cs-toast cs-toast--${type}`;
    el.setAttribute("role", type === "error" ? "alert" : "status");
    el.innerHTML = `${type === "success" ? ICONS.check : ICONS.cross}<span>${text}</span>
      <button class="cs-toast__close" type="button" aria-label="Close">&times;</button>`;
    toastRegion.appendChild(el);

    const remove = () => {
      el.classList.add("is-leaving");
      el.addEventListener("animationend", () => el.remove(), { once: true });
    };
    el.querySelector(".cs-toast__close").addEventListener("click", remove);
    setTimeout(remove, TOAST_DURATION);
  }

  /*  Form  */
  const form = document.getElementById("contact-form");
  if (!form) return;
  const submitBtn = document.getElementById("submit-btn");
  let attempted = false;

  function setFieldState(name) {
    const input = form.elements[name];
    const wrap = form.querySelector(`[data-field="${name}"]`);
    const errEl = wrap.querySelector(".cs-field__error");
    const msg = RULES[name](input.value.trim());

    wrap.classList.toggle("has-error", Boolean(msg));
    input.setAttribute("aria-invalid", msg ? "true" : "false");
    errEl.innerHTML = msg ? `${ICONS.alert}<span>${msg}</span>` : "";
    return !msg;
  }

  function validateAll() {
    return Object.keys(RULES).map(setFieldState).every(Boolean);
  }

  Object.keys(RULES).forEach(name => {
    const input = form.elements[name];
    input.addEventListener("input", () => { if (attempted) setFieldState(name); });
    input.addEventListener("blur", () => { if (attempted || input.value.trim()) setFieldState(name); });
  });

  function sendMessage(data) {
    const forceFail = new URLSearchParams(location.search).get("simulate") === "fail";

    if (CONTACT_ENDPOINT) {
      return fetch(CONTACT_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      }).then(res => { if (!res.ok) throw new Error(res.status); });
    }
    return new Promise((resolve, reject) => {
      setTimeout(() => (forceFail || !navigator.onLine ? reject(new Error("offline")) : resolve()), 1200);
    });
  }

  function setLoading(on) {
    submitBtn.disabled = on;
    submitBtn.classList.toggle("is-loading", on);
    submitBtn.innerHTML = on ? '<span class="cs-spinner" aria-hidden="true"></span>Sending' : "Submit";
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    attempted = true;

    if (!validateAll()) {
      const firstError = form.querySelector(".has-error input, .has-error textarea");
      if (firstError) firstError.focus();
      return;
    }

    const data = Object.fromEntries(
      Object.keys(RULES).map(k => [k, form.elements[k].value.trim()])
    );
    data.role = document.documentElement.dataset.role || document.body.dataset.role || "visitor";

    setLoading(true);
    sendMessage(data)
      .then(() => {
        showToast("success", "Your Message Submitted Successfully");
        form.reset();
        attempted = false;
        form.querySelectorAll(".cs-field").forEach(f => f.classList.remove("has-error"));
      })
      .catch(() => showToast("error", "Something went wrong. Please try again."))
      .finally(() => setLoading(false));
  });

  /*  FAQ toggle */
  document.querySelectorAll(".cs-faq-item").forEach(item => {
    const btn = item.querySelector(".cs-faq-toggle");
    const panel = item.querySelector(".cs-faq-item__a");

    btn.addEventListener("click", () => {
      const isOpen = btn.getAttribute("aria-expanded") === "true";

      if (isOpen) {
        panel.style.height = panel.scrollHeight + "px";
        requestAnimationFrame(() => { panel.style.height = "0px"; });
        item.classList.add("is-collapsed");
      } else {
        item.classList.remove("is-collapsed");
        panel.style.height = panel.scrollHeight + "px";
        panel.addEventListener("transitionend", function done(e) {
          if (e.propertyName !== "height") return;
          panel.style.height = "";
          panel.removeEventListener("transitionend", done);
        });
      }
      panel.hidden = false;
      btn.setAttribute("aria-expanded", String(!isOpen));
      btn.setAttribute("aria-label", isOpen ? "Show answer" : "Hide answer");
    });
  });

  /* Pagination (visual only)  */
  const pages = document.querySelectorAll(".cs-pagination .cs-page:not(.is-current)");
  pages.forEach(btn => {
    btn.addEventListener("click", () => {
      pages.forEach(p => p.classList.remove("is-selected"));
      btn.classList.add("is-selected");
    });
  });
})();
