(function () {
  "use strict";

  var NC = window.NESTRO_CONFIG || {};
  function page(key, file) { return (NC.links && NC.links[key]) || file; }
  var SHOP = page("shop", "shop.html");
  function productLink(id) {
    var p = page("product", "product.html");
    return p.indexOf("{id}") > -1 ? p.replace("{id}", id) : p + "?id=" + id;
  }
  var IMG = (NC.staticUrl || "../") + "assets/images/home/";

  var CATEGORIES = [
    { name: "Living Room", image: "General catalog living room.jpeg", href: SHOP + "?room=living-room" },
    { name: "Bedroom", image: "General catalog bedroom.jpeg", href: SHOP + "?room=bedroom" },
    { name: "Dining & Kitchen", image: "General catalog kitchen & dining.jpeg", href: SHOP + "?room=dining-kitchen" },
    { name: "Home Office", image: "General catalog home office.jpeg", href: SHOP + "?room=home-office" },
    { name: "Outdoor", image: "General category outdoor.jpeg", href: SHOP + "?room=outdoor" },
    { name: "Gamming Room", image: "General catalog gamming room.jpeg", href: SHOP + "?room=gaming-room" }
  ];

  var PRODUCTS = [
    { name: "Harmony Living Chairs", category: "Dining chairs", rating: "5.0", reviews: "10.3k",
      oldPrice: 1760, price: 1260, inStock: true, image: "Homepage best products 1.jpeg",
      colors: ["#5f3d22", "#7a7a7a", "#f0dcd4", "#d9d9d9"], href: productLink(1) },
    { name: "Soft dreams Bed", category: "Beds & Daybeds", rating: "5.0", reviews: "9.8k",
      oldPrice: 1820, price: 1360, inStock: true, image: "Homepage best products 2.jpeg",
      colors: ["#5f3d22", "#6fb35f", "#f0dcd4", "#d9d9d9"], href: productLink(2) },
    { name: "Hawaii Sofas", category: "Sofas & Loveseats", rating: "5.0", reviews: "12.6k",
      oldPrice: 1180, price: 890, inStock: true, image: "Homepage best products 3.jpeg",
      colors: ["#e6d9cc", "#b98762", "#c75b33", "#5fc1c8"], href: productLink(3) },
    { name: "Shining living lights", category: "Lighting", rating: "5.0", reviews: "9.3k",
      oldPrice: 200, price: 150, inStock: true, image: "Homepage best products 4.jpeg",
      colors: ["#b56e35", "#7a7a7a", "#d9d9d9"], href: productLink(4) },
    { name: "Timeless Rug", category: "Rugs & Rummers", rating: "5.0", reviews: "10.3k",
      oldPrice: 350, price: 250, inStock: true, image: "Homepage best products 5 .jpeg",
      colors: ["#8099d9", "#8fd47f", "#f0dcd4", "#d9d9d9"], href: productLink(5) },
    { name: "Relaxation Outdoor Chair", category: "Lounge Chairs", rating: "5.0", reviews: "10.3k",
      oldPrice: 450, price: 300, inStock: true, image: "Homepage best products 6.jpeg",
      colors: ["#e6d9cc", "#f2bb8b", "#a9f0a0", "#ddad7f"], href: productLink(6) }
  ];

  /* ---------- demo switch for the empty states ---------- */
  var empty = new URLSearchParams(location.search).get("empty");
  if (empty === "products" || empty === "all") PRODUCTS = [];
  if (empty === "categories" || empty === "all") CATEGORIES = [];

  /* ---------- icons ---------- */
  var ARROW =
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
      '<path d="M4 12h16M14 6l6 6-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
    "</svg>";
  var STAR =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">' +
      '<path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3 1.7 9.3l7.2-.9z"/>' +
    "</svg>";
  var EMPTY_ICON =
    '<svg class="empty-row__icon" viewBox="0 0 34 34" width="34" height="34" fill="none" aria-hidden="true">' +
      '<circle cx="17" cy="17" r="11" stroke="currentColor" stroke-width="2.6"/>' +
      '<path d="M31 3L3 31" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>' +
    "</svg>";

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function emptyRow(text) {
    return '<div class="empty-row" role="status">' +
      EMPTY_ICON +
      '<p class="empty-row__text">' + esc(text) + "</p>" +
      '<a class="empty-row__btn" href="' + SHOP + '">Go to the Shop</a>' +
    "</div>";
  }

  /* ---------- Rooms Categories ---------- */
  function categoryCard(c) {
    return '<li><a class="room-card" href="' + esc(c.href) + '">' +
      '<img src="' + IMG + esc(c.image) + '" alt="" loading="lazy">' +
      '<span class="room-card__bar">' +
        '<span class="room-card__name">' + esc(c.name) + "</span>" +
        '<span class="room-card__arrow">' + ARROW + "</span>" +
      "</span>" +
    "</a></li>";
  }

  function renderCategories() {
    var section = document.getElementById("rooms");
    if (!section) return;
    var slot = section.querySelector("[data-slot]");

    if (!CATEGORIES.length) {
      section.classList.add("is-empty");
      slot.innerHTML = emptyRow("No categories to show yet");
      return;
    }
    slot.innerHTML =
      '<ul class="rooms__grid">' + CATEGORIES.map(categoryCard).join("") + "</ul>" +
      '<a class="more-link" href="' + SHOP + '">More<span class="more-link__circle">' + ARROW + "</span></a>";
  }

  /* ---------- Best Products on sales ---------- */
  function productCard(p) {
    return '<li class="product-card">' +
      '<div class="product-card__media">' +
        '<img src="' + IMG + esc(p.image) + '" alt="' + esc(p.name) + '" loading="lazy">' +
        '<span class="product-card__badge' + (p.inStock ? "" : " product-card__badge--out") + '">' +
          (p.inStock ? "In Stock" : "Out of Stock") + "</span>" +
      "</div>" +
      '<div class="product-card__body">' +
        '<h3 class="product-card__title">' + esc(p.name) + "</h3>" +
        '<div class="product-card__meta">' +
          '<span class="product-card__category">' + esc(p.category) + "</span>" +
          '<span class="product-card__rating">' + STAR +
            "<span>" + esc(p.rating) + " (" + esc(p.reviews) + " reviews)</span></span>" +
        "</div>" +
        '<div class="product-card__row">' +
          '<p class="product-card__price">' +
            '<del aria-label="Old price">$' + p.oldPrice + "</del>" +
            '<ins aria-label="Sale price">$' + p.price + "</ins>" +
          "</p>" +
          '<ul class="product-card__colors' + (p.colors.length === 3 ? " product-card__colors--3" : "") + '" aria-label="Available colors">' +
            p.colors.map(function (c) {
              return '<li style="--swatch:' + esc(c) + '"></li>';
            }).join("") +
          "</ul>" +
        "</div>" +
      "</div>" +
      '<a class="product-card__btn" href="' + esc(p.href) + '">View Product</a>' +
    "</li>";
  }

  function renderProducts() {
    var section = document.getElementById("products");
    if (!section) return;
    var slot = section.querySelector("[data-slot]");

    if (!PRODUCTS.length) {
      section.classList.add("is-empty");
      slot.innerHTML = emptyRow("NO products to show yet");
      return;
    }
    slot.innerHTML = '<ul class="products__grid">' + PRODUCTS.map(productCard).join("") + "</ul>";
  }

  renderCategories();
  renderProducts();
})();
