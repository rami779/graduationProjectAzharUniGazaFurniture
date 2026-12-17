(function () {
  "use strict";

  /* data  */
  const product = JSON.parse(document.getElementById("product-data").textContent);
  const params = new URLSearchParams(location.search);

  const stockParam = params.get("stock");
  if (stockParam === "in") product.stock = 25;
  else if (stockParam === "low") product.stock = 3;
  else if (stockParam === "out") product.stock = 0;
  else if (stockParam !== null && !isNaN(stockParam)) product.stock = Math.max(0, parseInt(stockParam, 10));
  if (params.get("sale")) product.salePrice = parseFloat(params.get("sale"));
  if (params.get("purchased") === "1") product.purchased = true;

  const role = (window.NestroLayout && window.NestroLayout.role) || document.documentElement.getAttribute("data-role") || "visitor";

  // Sample reviews – replace with data from the backend
  const SAMPLE = [
    { name: "Cate Tedson", rating: 5, text: "We’ve had this sofa for about three months now and I’m still impressed. The light Gray fabric has a lovely woven texture that looks expensive without being fussy. The cushions are firm enough to be supportive but still comfy for long movie nights. Highly recommend!" },
    { name: "Sam Thomas", rating: 5, text: "I was nervous about ordering a sofa online, but this one exceeded my expectations. The walnut-finish legs and the clean lines give the room a really sophisticated look. The seat depth is perfect for lounging, and the wide armrests are great for resting a book or a cup of coffee. Delivery was fast and the packaging was excellent." },
    { name: "Rami Ahmed", rating: 5, text: "We have two kids and a dog, so I was worried about the fabric. So far it has held up really well, and spills wipe away easily with a damp cloth. The color hides everyday dirt nicely. The only reason I’m not giving five stars is that the back cushions needed a little fluffing at first, but they settled in after a week." },
  ];
  const EXTRA_NAMES = ["Lina Haddad", "Omar Saleh", "Mona Khalil", "Yousef Nasser", "Sara Odeh", "Adam Brooks",
    "Huda Ali", "Karim Zaid", "Nour Hassan", "Emma Clark", "Tariq Mansour", "Dana Issa", "Leo Martin",
    "Rana Fares", "Ziad Barakat", "Maya Aziz", "Jad Yassin", "Hana Saeed", "Noah Evans", "Reem Taha",
    "Ali Hamdan", "Laila Amin", "Sami Rizk", "Grace Hill"];
  let reviews = Array.isArray(product.reviews) ? product.reviews : params.get("reviews") === "0" ? [] : SAMPLE.concat(
    EXTRA_NAMES.map((n, i) => ({ name: n, rating: 5, text: SAMPLE[i % 3].text }))
  );
  const PER_PAGE = 3;
  let currentPage = 1;

  /* helpers */
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = v => product.currency + (Number.isInteger(v) ? v : v.toFixed(2));

  const STAR_PATH = "M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.6L12 17.1l-5.9 3.3 1.3-6.6-4.9-4.5 6.6-.8L12 2.5z";
  function starSVG(fill /* 0..1 */, color = "#FFC64B", empty = "#E3E3E3") {
    const id = "g" + Math.random().toString(36).slice(2, 8);
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="${id}">
      <stop offset="${fill * 100}%" stop-color="${color}"/><stop offset="${fill * 100}%" stop-color="${empty}"/>
      </linearGradient></defs><path d="${STAR_PATH}" fill="url(#${id})"/></svg>`;
  }
  const starsHTML = r => Array.from({ length: 5 }, (_, i) => starSVG(Math.max(0, Math.min(1, r - i)))).join("");

  const CHECK = `<svg width="13" height="10" viewBox="0 0 13 10"><path d="M1.5 5 5 8.5 11.5 1.5" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  /*  render product */
  function renderProduct() {
    document.title = `${product.name} | Nestro Home`;
    $("breadcrumb").innerHTML = product.breadcrumb.map((b, i, a) =>
      (i === a.length - 1 ? `<span aria-current="page">${esc(b.label)}</span>` : `<a href="${esc(b.href)}">${esc(b.label)}</a>`) +
      (i < a.length - 1 ? `<span class="sep">&gt;</span>` : "")
    ).join("");

    $("pRoom").textContent = product.room;
    $("pSku").textContent = `SKU ( ${product.sku} )`;
    $("pName").textContent = product.name;
    $("pCategory").textContent = product.category;
    $("pDesc").textContent = product.description;
    $("pStars").innerHTML = starsHTML(product.rating);
    $("pRatingText").textContent = `${product.rating.toFixed(1)} (${product.reviewsCount} reviews)`;
    $("pDetails").innerHTML = product.details.map(d => `<span class="pd-chip">${esc(d)}</span>`).join("");

    // stock badge
    const badge = $("pStock");
    badge.className = "pd-stock";
    if (product.stock <= 0) { badge.textContent = "Out of Stock"; badge.classList.add("is-out"); }
    else if (product.stock <= product.lowStockThreshold) { badge.textContent = "Low Stock"; badge.classList.add("is-low"); badge.title = `Only ${product.stock} left`; }
    else { badge.textContent = "In Stock"; }

    // price / sale
    const onSale = product.salePrice != null && product.salePrice < product.price;
    $("pPrice").innerHTML = onSale
      ? `<span class="old" aria-label="Old price">${money(product.price)}</span>
         <span class="new" aria-label="Sale price">${money(product.salePrice)}</span>
         <span class="off">-${Math.round((1 - product.salePrice / product.price) * 100)}%</span>`
      : `<span>${money(product.price)}</span>`;

    // variants (hide a group if the product has no options for it)
    $("pColors").innerHTML = product.colors.map((c, i) =>
      `<button type="button" class="pd-swatch" role="radio" aria-checked="false" data-value="${esc(c.name)}"
        title="${esc(c.name)}" aria-label="${esc(c.name)}"><span style="background:${esc(c.hex)}"></span></button>`).join("");
    $("colorGroup").hidden = !product.colors.length;

    const optionHTML = (name, list) => list.map(v =>
      `<label class="pd-option"><input type="checkbox" name="${name}" value="${esc(v)}">
        <span class="box">${CHECK}</span><span>${esc(v)}</span></label>`).join("");
    $("pMaterials").innerHTML = optionHTML("material", product.materials);
    $("pShapes").innerHTML = optionHTML("shape", product.shapes);
    $("materialGroup").hidden = !product.materials.length;
    $("shapeGroup").hidden = !product.shapes.length;

    // rate button: only a logged-in customer / designer who purchased the product
    $("rateBtn").hidden = !(role !== "visitor" && product.purchased);
  }

  /* ---------- gallery ---------- */
  let imgIndex = 0;
  function renderGallery() {
    $("thumbList").innerHTML = product.images.map((src, i) =>
      `<button type="button" class="pd-thumb${i === imgIndex ? " is-active" : ""}" data-i="${i}" aria-label="Image ${i + 1}">
        <img src="${esc(src)}" alt=""></button>`).join("");
    showImage(imgIndex, false);
  }
  function showImage(i, animate = true) {
    imgIndex = (i + product.images.length) % product.images.length;
    const main = $("mainImage");
    const set = () => { main.src = product.images[imgIndex]; main.alt = `${product.name} – image ${imgIndex + 1}`; main.classList.remove("fade"); };
    if (animate) { main.classList.add("fade"); setTimeout(set, 180); } else set();
    document.querySelectorAll(".pd-thumb").forEach((t, k) => t.classList.toggle("is-active", k === imgIndex));
    const active = document.querySelector(".pd-thumb.is-active");
    if (active) active.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }
  $("thumbList").addEventListener("click", e => {
    const b = e.target.closest(".pd-thumb"); if (b) showImage(+b.dataset.i);
  });
  $("thumbPrev").addEventListener("click", () => showImage(imgIndex - 1));
  $("thumbNext").addEventListener("click", () => showImage(imgIndex + 1));

  /* ---------- variants ---------- */
  const selection = { color: null, material: null, shape: null };
  const LABELS = { color: "Color", material: "Material", shape: "Shape" };

  $("pColors").addEventListener("click", e => {
    const b = e.target.closest(".pd-swatch"); if (!b) return;
    const already = b.classList.contains("is-selected");
    document.querySelectorAll(".pd-swatch").forEach(s => { s.classList.remove("is-selected"); s.setAttribute("aria-checked", "false"); });
    if (!already) { b.classList.add("is-selected"); b.setAttribute("aria-checked", "true"); }
    selection.color = already ? null : b.dataset.value;
    clearVariantError("color");
  });

  // checkbox look, but only one option per group
  [["material", "pMaterials"], ["shape", "pShapes"]].forEach(([name, containerId]) => {
    $(containerId).addEventListener("change", e => {
      const input = e.target;
      if (input.name !== name) return;
      if (input.checked) document.querySelectorAll(`input[name="${name}"]`).forEach(o => { if (o !== input) o.checked = false; });
      selection[name] = input.checked ? input.value : null;
      clearVariantError(name);
    });
  });

  function requiredVariants() {
    const r = [];
    if (product.colors.length) r.push("color");
    if (product.materials.length) r.push("material");
    if (product.shapes.length) r.push("shape");
    return r;
  }
  function clearVariantError(name) {
    $(name + "Group").classList.remove("has-error");
    $(name + "Error").textContent = "";
    const missing = requiredVariants().filter(v => !selection[v]);
    if (!missing.length || !$("variantError").textContent) { $("variantError").textContent = ""; return; }
    $("variantError").textContent = `Please choose ${missing.map(m => LABELS[m].toLowerCase()).join(", ")} before adding to cart.`;
  }
  function validateVariants() {
    const missing = requiredVariants().filter(v => !selection[v]);
    requiredVariants().forEach(v => {
      const bad = missing.includes(v);
      $(v + "Group").classList.toggle("has-error", bad);
      $(v + "Error").textContent = bad ? `Please choose a ${LABELS[v].toLowerCase()}.` : "";
    });
    $("variantError").textContent = missing.length
      ? `Please choose ${missing.map(m => LABELS[m].toLowerCase()).join(", ")} before adding to cart.` : "";
    if (missing.length) $(missing[0] + "Group").scrollIntoView({ behavior: "smooth", block: "center" });
    return missing.length === 0;
  }

  /*  quantity stepper  */
  const qtyInput = $("qtyInput");
  const MAX_MSG = "You’ve reached the maximum available quantity.";
  let qty = 1;

  function setQtyError(msg) {
    $("qtyError").textContent = msg || "";
    $("qtyBox").classList.toggle("has-error", !!msg);
  }
  function updateQtyUI() {
    const out = product.stock <= 0;
    qtyInput.value = out ? 0 : qty;
    qtyInput.disabled = out;
    $("qtyMinus").disabled = out || qty <= 1;
    $("qtyPlus").disabled = out;          // disabled only when out of stock; at max it shows the error
  }
  $("qtyPlus").addEventListener("click", () => {
    if (qty >= product.stock) { setQtyError(MAX_MSG); return; }
    qty++; setQtyError(""); updateQtyUI();
  });
  $("qtyMinus").addEventListener("click", () => {
    if (qty > 1) qty--; setQtyError(""); updateQtyUI();
  });
  qtyInput.addEventListener("input", () => { qtyInput.value = qtyInput.value.replace(/\D/g, ""); });
  qtyInput.addEventListener("change", () => {
    let v = parseInt(qtyInput.value, 10);
    if (isNaN(v) || v < 1) v = 1;
    if (v > product.stock) { v = product.stock; setQtyError(MAX_MSG); } else setQtyError("");
    qty = v; updateQtyUI();
  });
  qtyInput.addEventListener("keydown", e => { if (e.key === "Enter") qtyInput.blur(); });

  /*  add to cart  */
  const addBtn = $("addToCart");
  function updateCartBtn() {
    const out = product.stock <= 0;
    addBtn.disabled = out;
    addBtn.textContent = "Add to Cart";
    addBtn.setAttribute("aria-disabled", String(out));
    if (out) addBtn.title = "This product is out of stock";
  }
  addBtn.addEventListener("click", () => {
    if (product.stock <= 0) return;
    if (!validateVariants()) return;
    if (qty > product.stock) { setQtyError(MAX_MSG); return; }

    // Same cart format layout.js reads ("nestroCart", each item has qty)
    // TODO (Django): POST to your cart endpoint instead, then:
    //   document.dispatchEvent(new CustomEvent("nestro:cart-updated", { detail: { count: data.cartCount } }));
    const price = product.salePrice != null && product.salePrice < product.price ? product.salePrice : product.price;
    let cart = [];
    try { cart = JSON.parse(localStorage.getItem("nestroCart")) || []; } catch (e) {}
    const same = it => it.productId === product.id && it.color === selection.color &&
      it.material === selection.material && it.shape === selection.shape;

    // the same product already in the cart counts toward the available stock
    const inCart = cart.filter(it => it.productId === product.id).reduce((n, it) => n + (Number(it.qty) || 0), 0);
    if (inCart + qty > product.stock) {
      const left = Math.max(0, product.stock - inCart);
      setQtyError(left
        ? `${MAX_MSG} You already have ${inCart} in your cart, you can add ${left} more.`
        : `${MAX_MSG} All available items are already in your cart.`);
      return;
    }

    const existing = cart.find(same);
    if (existing) { existing.qty = (Number(existing.qty) || 0) + qty; existing.stock = product.stock; }
    else cart.push({
      productId: product.id, name: product.name, sku: product.sku, image: product.images[0],
      price, qty, stock: product.stock, color: selection.color, material: selection.material, shape: selection.shape,
    });
    try { localStorage.setItem("nestroCart", JSON.stringify(cart)); } catch (e) {}
    document.dispatchEvent(new CustomEvent("nestro:cart-updated"));   // layout.js updates the cart badge
    showToast("This Product added to the cart successfully");
  });

  /*  toast  */
  function showToast(msg, type = "success") {
    const t = document.createElement("div");
    t.className = "pd-toast" + (type === "error" ? " is-error" : "");
    t.setAttribute("role", "status");
    t.innerHTML = `
      <span class="pd-toast__icon">${type === "error"
        ? `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5" stroke-linecap="round"/></svg>`
        : `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.7 2.7L16.5 9.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`}</span>
      <span class="pd-toast__msg">${esc(msg)}</span>
      <button type="button" class="pd-toast__close" aria-label="Close">
        <svg width="14" height="14" viewBox="0 0 14 14"><path d="M1 1l12 12M13 1 1 13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      </button>`;
    const close = () => { t.classList.add("is-leaving"); setTimeout(() => t.remove(), 250); };
    t.querySelector(".pd-toast__close").addEventListener("click", close);
    $("toastZone").appendChild(t);
    setTimeout(close, 4000);
  }

  /* reviews  */
  function renderReviews() {
    const empty = reviews.length === 0;
    $("reviewsEmpty").hidden = !empty;
    $("reviewsList").hidden = empty;
    if (empty) { $("reviewsList").innerHTML = ""; $("pagination").innerHTML = ""; return; }

    const pages = Math.ceil(reviews.length / PER_PAGE);
    currentPage = Math.min(Math.max(1, currentPage), pages);
    const slice = reviews.slice((currentPage - 1) * PER_PAGE, currentPage * PER_PAGE);

    $("reviewsList").innerHTML = slice.map(r => `
      <article class="pd-review${r.isNew ? " is-new" : ""}">
        <div class="pd-review__head">
          <span class="pd-review__name">${esc(r.name)}</span>
          <span class="pd-stars" aria-label="${r.rating} out of 5">${starsHTML(r.rating)}</span>
          <span class="pd-review__score">${r.rating.toFixed(1)}</span>
        </div>
        <p class="pd-review__text">“ ${esc(r.text)} ”</p>
      </article>`).join("");
    reviews.forEach(r => delete r.isNew);
    renderPagination(pages);
  }

  function pageList(total, cur) {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const set = new Set([1, 2, 3, total - 1, total, cur - 1, cur, cur + 1].filter(p => p >= 1 && p <= total));
    const sorted = [...set].sort((a, b) => a - b);
    const out = [];
    sorted.forEach((p, i) => { if (i && p - sorted[i - 1] > 1) out.push("…"); out.push(p); });
    return out;
  }
  function renderPagination(pages) {
    if (pages <= 1) { $("pagination").innerHTML = ""; return; }
    const arrowL = `<svg width="12" height="12" viewBox="0 0 12 12"><path d="M11 6H1m4-4L1 6l4 4" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const arrowR = `<svg width="12" height="12" viewBox="0 0 12 12"><path d="M1 6h10M7 2l4 4-4 4" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    $("pagination").innerHTML =
      `<button type="button" class="pd-page pd-page--nav" data-p="${currentPage - 1}" ${currentPage === 1 ? "disabled" : ""}>${arrowL} Previous</button>` +
      pageList(pages, currentPage).map(p => p === "…"
        ? `<span class="pd-page-dots">…</span>`
        : `<button type="button" class="pd-page${p === currentPage ? " is-active" : ""}" data-p="${p}" ${p === currentPage ? 'aria-current="page"' : ""}>${p}</button>`).join("") +
      `<button type="button" class="pd-page pd-page--nav" data-p="${currentPage + 1}" ${currentPage === pages ? "disabled" : ""}>Next ${arrowR}</button>`;
  }
  $("pagination").addEventListener("click", e => {
    const b = e.target.closest("button[data-p]"); if (!b || b.disabled) return;
    currentPage = +b.dataset.p; renderReviews();
    $("reviews").scrollIntoView({ behavior: "smooth" });
  });

  // click on stars / "(6.3k reviews)" -> smooth scroll to reviews
  $("ratingLink").addEventListener("click", () => $("reviews").scrollIntoView({ behavior: "smooth", block: "start" }));

  /*  rate modal*/
  const modal = $("rateModal");
  let rating = 0, lastFocus = null;

  function renderRateStars(preview) {
    const v = preview != null ? preview : rating;
    $("rateStars").innerHTML = Array.from({ length: 5 }, (_, i) =>
      `<button type="button" role="radio" aria-checked="${i + 1 === rating}" aria-label="${i + 1} star${i ? "s" : ""}" data-v="${i + 1}">
        <svg viewBox="0 0 24 24"><path d="${STAR_PATH}" fill="${i < v ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>
      </button>`).join("");
    $("rateValueText").textContent = `${(preview || rating).toFixed(1)} out of 5.0`;
  }
  $("rateStars").addEventListener("click", e => {
    const b = e.target.closest("button[data-v]"); if (!b) return;
    rating = +b.dataset.v; $("rateStarsError").textContent = ""; renderRateStars();
  });
  $("rateStars").addEventListener("mouseover", e => {
    const b = e.target.closest("button[data-v]"); if (b) {
      const v = +b.dataset.v;
      $("rateStars").querySelectorAll("path").forEach((p, i) => p.setAttribute("fill", i < v ? "currentColor" : "none"));
      $("rateValueText").textContent = `${v.toFixed(1)} out of 5.0`;
    }
  });
  $("rateStars").addEventListener("mouseleave", () => renderRateStars());

  function openModal() {
    lastFocus = document.activeElement;
    rating = 0; $("rateText").value = "";
    $("rateStarsError").textContent = ""; $("rateTextError").textContent = "";
    $("rateText").classList.remove("has-error");
    $("rateImg").src = product.images[0]; $("rateImg").alt = product.name;
    renderRateStars();
    modal.hidden = false; document.body.classList.add("modal-open");
    setTimeout(() => $("rateStars").querySelector("button").focus(), 50);
  }
  function closeModal() {
    modal.hidden = true; document.body.classList.remove("modal-open");
    if (lastFocus) lastFocus.focus();
  }
  $("rateBtn").addEventListener("click", openModal);
  modal.addEventListener("click", e => { if (e.target.closest("[data-close]")) closeModal(); });
  document.addEventListener("keydown", e => {
    if (modal.hidden) return;
    if (e.key === "Escape") closeModal();
    if (e.key === "Tab") { // keep focus inside the modal
      const f = [...modal.querySelectorAll("button, textarea")].filter(el => !el.disabled && el.offsetParent);
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  $("rateText").addEventListener("input", () => { $("rateTextError").textContent = ""; $("rateText").classList.remove("has-error"); });

  $("rateForm").addEventListener("submit", e => {
    e.preventDefault();
    const text = $("rateText").value.trim();
    let ok = true;
    if (!rating) { $("rateStarsError").textContent = "Please select a rating."; ok = false; }
    if (!text) { $("rateTextError").textContent = "Please write your review."; $("rateText").classList.add("has-error"); ok = false; }
    if (!ok) return;

    // TODO (Django): POST { rating, text } to your reviews endpoint, then run the code below on success
    const submitBtn = e.target.querySelector(".pd-btn-submit");
    submitBtn.disabled = true;
    setTimeout(() => {
      submitBtn.disabled = false;
      reviews.unshift({ name: document.body.dataset.username || "You", rating, text, isNew: true });
      currentPage = 1;
      renderReviews();
      closeModal();
      const rb = $("rateBtn");
      rb.disabled = true;
      rb.querySelector("span").textContent = "You rated this product";
      showToast("Your review has been submitted successfully. Thank you!");
    }, 400);
  });

  /*  init  */
  renderProduct();
  renderGallery();
  updateQtyUI();
  updateCartBtn();
  renderReviews();
})();
