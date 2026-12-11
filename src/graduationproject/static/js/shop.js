/* Nestro Home — Shop page */
(function () {
  "use strict";

  /* Settings */
  var NC = window.NESTRO_CONFIG || {};
  var NC_LINKS = NC.links || {};
  var NC_API = NC.api || {};
  var CONFIG = {
    perPage: 12,
    priceMax: 4000,
    detailsPage: NC_LINKS.product || "product.html", // the details page
    homePage: NC_LINKS.home || "home.html",
    imgPath: (NC.staticUrl || "../") + "assets/images/shop/", // all shop images are in this folder
    productsUrl: NC_API.products || "",  // empty = use the demo products below
    cartAddUrl: NC_API.cartAdd || "",    // empty = save the cart in the browser
    csrfToken: NC.csrfToken || "",
    cartKey: "nestroCart",
    toastTime: 3000
  };

  /*  Lists */
  var ROOMS = [
    { id: "all", name: "All Products" },
    { id: "living-room", name: "Living Room" },
    { id: "bedroom", name: "Bedroom" },
    { id: "dining-kitchen", name: "Dining & Kitchen" },
    { id: "home-office", name: "Home Office" },
    { id: "outdoor", name: "Outdoor" },
    { id: "gaming-room", name: "Gaming Room" }
  ];
  var ROOM_ALIASES = { living: "living-room", dining: "dining-kitchen", kitchen: "dining-kitchen", office: "home-office", gaming: "gaming-room" };

  var FURNITURE_TYPES = [
    { id: "sofas", name: "Sofas & Loveseats", img: "type-sofas.jpg" },
    { id: "sectionals", name: "Sectionals", img: "type-sectionals.jpg" },
    { id: "lounge-chairs", name: "Lounge chairs", img: "type-lounge-chairs.jpg" },
    { id: "living-tables", name: "Living Tables", img: "type-living-tables.jpg" },
    { id: "tv-units", name: "TV & Media Units", img: "type-tv-media.jpg" },
    { id: "benches", name: "Benches", img: "type-benches.jpg" }
  ];

  var DECOR_TYPES = [
    { id: "lighting", name: "Lighting", img: "type-lighting.jpg" },
    { id: "rugs", name: "Rugs & Runners", img: "type-rugs.jpg" },
    { id: "pillows", name: "Pillows & Poufs", img: "type-pillows.jpg" },
    { id: "mirrors", name: "Mirrors", img: "type-mirrors.jpg" },
    { id: "shelves", name: "Shelves", img: "type-shelves.jpg" },
    { id: "planters", name: "Planters", img: "type-planters.jpg" }
  ];

  var MATERIALS = ["Fabric", "Performance", "Wood", "Leather", "Velvet", "Metal", "Rattan", "Ceramic"];
  var SHAPES = ["Straight", "L-shaped", "U-shaped", "Curved", "Circular", "Square", "Rectangular", "Oval"];
  var COLORS = [
    { name: "Beige", hex: "#ffe0c6", light: true },
    { name: "Gray", hex: "#8f8f8f" },
    { name: "Blue", hex: "#7f9bdb" },
    { name: "Green", hex: "#6abb64" },
    { name: "Brown", hex: "#604025" },
    { name: "Light brown", hex: "#b8763e" },
    { name: "White", hex: "#f3f1ee", light: true },
    { name: "Black", hex: "#4f4f4f" },
    { name: "Orange", hex: "#c75b33" },
    { name: "Pink", hex: "#ffe1d6", light: true },
    { name: "Cyan", hex: "#75dbe2" }
  ];
  var VISIBLE_OPTIONS = 5; //  "Show more"
  var VISIBLE_COLORS = 6;

  /* Products 
     Demo data. Later, change getProducts() to call the backend:
       return fetch("/api/products/").then(function (r) { return r.json(); });
     Every product needs these fields.
     "img" is optional: if the image is missing, the type image is shown. */
  var P = function (name, type, room, price, oldPrice, stock, material, shape, colors, rating, reviews, img) {
    return { name: name, type: type, room: room, price: price, oldPrice: oldPrice, stock: stock,
      material: material, shape: shape, colors: colors, rating: rating, reviews: reviews, img: img };
  };
  var DEMO_PRODUCTS = [
    // Living Room
    P("Soft Summer Sofa", "sofas", "living-room", 700, 0, "in", "Fabric", "Straight", ["Beige", "Light brown", "Gray", "Black"], 5.0, "12.6k", "soft-summer-sofa.jpg"),
    P("Luxury life Sofas", "sofas", "living-room", 850, 0, "low", "Velvet", "Curved", ["Beige", "Light brown", "Orange", "Gray"], 5.0, "15.6k", "luxury-life-sofa.jpg"),
    P("Elegant Living Sectional", "sectionals", "living-room", 1100, 0, "out", "Performance", "L-shaped", ["Beige", "Gray", "Pink", "Cyan"], 5.0, "32.6k", "elegant-living-sectional.jpg"),
    P("Cloud Leather Loveseat", "sofas", "living-room", 2650, 3100, "in", "Leather", "Straight", ["Brown", "Black"], 4.8, "3.1k"),
    P("Velvet Wave Sectional", "sectionals", "living-room", 2400, 0, "low", "Velvet", "U-shaped", ["Green", "Blue", "Beige"], 4.7, "8.4k"),
    P("Modular Comfort Sectional", "sectionals", "living-room", 1850, 2100, "in", "Fabric", "L-shaped", ["Gray", "Beige", "White"], 4.9, "6.7k"),
    P("Oslo Lounge Chair", "lounge-chairs", "living-room", 420, 520, "in", "Velvet", "Curved", ["Blue", "Gray", "Beige"], 4.9, "6.2k"),
    P("Round Oak Coffee Table", "living-tables", "living-room", 360, 0, "in", "Wood", "Circular", ["Light brown", "Brown"], 4.6, "2.3k"),
    P("Stone Side Table", "living-tables", "living-room", 290, 0, "out", "Ceramic", "Circular", ["White", "Beige"], 4.5, "1.4k"),
    P("Walnut Media Console", "tv-units", "living-room", 780, 0, "in", "Wood", "Rectangular", ["Brown", "Light brown"], 4.8, "4.9k"),
    P("Linen Entry Bench", "benches", "living-room", 240, 0, "low", "Fabric", "Straight", ["Beige", "Gray"], 4.4, "980"),
    P("Globe Pendant Light", "lighting", "living-room", 190, 240, "in", "Metal", "Circular", ["Light brown", "Black"], 4.7, "5.5k"),
    P("Framed Wool Rug", "rugs", "living-room", 330, 0, "in", "Fabric", "Rectangular", ["Beige", "Gray"], 4.6, "2.8k"),
    P("Textured Pillow Set", "pillows", "living-room", 60, 0, "in", "Fabric", "Square", ["Green", "Beige", "Brown"], 4.9, "11.2k"),
    P("Round Wood Mirror", "mirrors", "living-room", 210, 0, "low", "Wood", "Circular", ["Light brown"], 4.8, "3.7k"),
    P("Ceramic Floor Planter", "planters", "living-room", 75, 0, "in", "Ceramic", "Circular", ["Beige", "White"], 4.7, "4.1k"),

    // Bedroom
    P("Bedroom Reading Chair", "lounge-chairs", "bedroom", 380, 0, "low", "Fabric", "Curved", ["Beige", "Blue"], 4.5, "1.1k"),
    P("Velvet Bed Bench", "benches", "bedroom", 320, 380, "in", "Velvet", "Straight", ["Pink", "Green", "Gray"], 4.7, "2.4k"),
    P("Arch Floor Mirror", "mirrors", "bedroom", 260, 0, "in", "Wood", "Oval", ["Light brown", "Black"], 4.8, "5.1k"),
    P("Soft Bedside Rug", "rugs", "bedroom", 140, 0, "in", "Fabric", "Oval", ["Beige", "White"], 4.6, "1.9k"),
    P("Linen Pillow Pair", "pillows", "bedroom", 45, 0, "out", "Fabric", "Rectangular", ["White", "Beige", "Gray"], 4.4, "870"),
    P("Bedside Table Lamp", "lighting", "bedroom", 95, 120, "in", "Ceramic", "Curved", ["White", "Beige"], 4.8, "3.6k"),
    P("Bedroom TV Stand", "tv-units", "bedroom", 540, 0, "low", "Wood", "Rectangular", ["White", "Light brown"], 4.5, "1.2k"),
    P("Cozy Bedroom Loveseat", "sofas", "bedroom", 690, 0, "in", "Velvet", "Curved", ["Pink", "Beige"], 4.7, "2.2k"),

    // Dining & Kitchen
    P("Rattan Dining Bench", "benches", "dining-kitchen", 310, 0, "in", "Rattan", "Straight", ["Light brown"], 4.4, "760"),
    P("Oval Breakfast Table", "living-tables", "dining-kitchen", 1450, 0, "in", "Wood", "Oval", ["Brown", "Light brown"], 4.8, "3.3k"),
    P("Kitchen Pendant Trio", "lighting", "dining-kitchen", 260, 320, "low", "Metal", "Circular", ["Black", "Light brown"], 4.6, "2.0k"),
    P("Kitchen Runner Rug", "rugs", "dining-kitchen", 110, 0, "in", "Fabric", "Rectangular", ["Gray", "Beige"], 4.3, "640"),
    P("Open Kitchen Shelves", "shelves", "dining-kitchen", 130, 0, "in", "Wood", "Rectangular", ["Light brown", "White"], 4.5, "1.6k"),
    P("Herb Planter Set", "planters", "dining-kitchen", 55, 0, "out", "Ceramic", "Square", ["White", "Green"], 4.6, "2.7k"),

    // Home Office
    P("Floating Wall Shelves", "shelves", "home-office", 85, 0, "in", "Wood", "Rectangular", ["White", "Light brown"], 4.5, "1.9k"),
    P("Desk Task Lamp", "lighting", "home-office", 75, 0, "in", "Metal", "Curved", ["Black", "White", "Green"], 4.5, "3.4k"),
    P("Office Lounge Chair", "lounge-chairs", "home-office", 560, 640, "low", "Leather", "Curved", ["Brown", "Black"], 4.8, "2.5k"),
    P("Office Accent Rug", "rugs", "home-office", 180, 0, "in", "Fabric", "Rectangular", ["Blue", "Gray"], 4.4, "820"),
    P("Desk Planter", "planters", "home-office", 35, 0, "in", "Ceramic", "Circular", ["White", "Beige"], 4.7, "3.0k"),
    P("Compact Media Shelf", "tv-units", "home-office", 470, 0, "out", "Metal", "Rectangular", ["Black"], 4.3, "540"),

    // Outdoor
    P("Patio Rattan Sofa", "sofas", "outdoor", 1250, 0, "in", "Rattan", "Straight", ["Light brown", "Beige"], 4.7, "2.0k"),
    P("Garden Lounge Chair", "lounge-chairs", "outdoor", 330, 0, "out", "Rattan", "Curved", ["Light brown", "Gray"], 4.3, "870"),
    P("Outdoor Coffee Table", "living-tables", "outdoor", 260, 300, "in", "Metal", "Square", ["Black", "Gray"], 4.4, "640"),
    P("Patio Corner Sectional", "sectionals", "outdoor", 2900, 3400, "low", "Performance", "L-shaped", ["Gray", "Beige"], 4.8, "1.7k"),
    P("Garden Bench", "benches", "outdoor", 290, 0, "in", "Wood", "Straight", ["Brown"], 4.5, "1.1k"),
    P("Terracotta Planter", "planters", "outdoor", 65, 0, "in", "Ceramic", "Circular", ["Orange", "Light brown"], 4.6, "2.9k"),
    P("Outdoor Pillow Set", "pillows", "outdoor", 70, 90, "in", "Performance", "Square", ["Blue", "White", "Green"], 4.5, "1.3k"),

    // Gaming Room
    P("Gamer Lounge Sofa", "sofas", "gaming-room", 980, 0, "in", "Performance", "Straight", ["Black", "Gray", "Blue"], 4.8, "4.4k"),
    P("Gaming Media Wall", "tv-units", "gaming-room", 1150, 0, "low", "Wood", "Rectangular", ["Black", "Brown"], 4.6, "1.3k"),
    P("LED Strip Shelf", "shelves", "gaming-room", 130, 0, "in", "Metal", "Straight", ["Black", "White"], 4.4, "2.1k"),
    P("Gaming Floor Pouf", "pillows", "gaming-room", 95, 120, "in", "Leather", "Circular", ["Black", "Blue", "Green"], 4.6, "1.8k"),
    P("Ambient Game Light", "lighting", "gaming-room", 150, 0, "out", "Metal", "Curved", ["Black", "Blue"], 4.7, "3.2k"),
    P("Gaming Room Rug", "rugs", "gaming-room", 210, 0, "in", "Fabric", "Rectangular", ["Black", "Gray", "Blue"], 4.5, "990"),
    P("Gamer U Sectional", "sectionals", "gaming-room", 3600, 0, "in", "Performance", "U-shaped", ["Black", "Gray"], 4.9, "2.6k")
  ].map(function (p, i) {
    p.id = i + 1;
    p.addedAt = Date.UTC(2026, 0, 1) + ((i * 37) % 50) * 86400000 * 5; // demo date for "Newest"
    return p;
  });

  function getProducts() {
    // Django: products from the backend
    if (CONFIG.productsUrl) {
      return fetch(CONFIG.productsUrl, { headers: { "Accept": "application/json" } })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (data) { return Array.isArray(data) ? data : (data.results || data.products || []); });
    }
    // now: demo products (shop.html?empty=shop shows the empty shop)
    if (new URLSearchParams(location.search).get("empty") === "shop") return Promise.resolve([]);
    return Promise.resolve(DEMO_PRODUCTS);
  }

  function detailsLink(id) {
    return CONFIG.detailsPage.indexOf("{id}") > -1
      ? CONFIG.detailsPage.replace("{id}", encodeURIComponent(id))
      : CONFIG.detailsPage + "?id=" + encodeURIComponent(id);
  }

  /* Helpers */
  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // Search text: English + Arabic
  function normalize(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[ً-ٟـ]/g, "")
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/(^|\s)ال/g, "$1")
      .replace(/[^a-z0-9؀-ۿ]+/g, " ")
      .trim();
  }

  var ALL_TYPES = FURNITURE_TYPES.concat(DECOR_TYPES);
  function typeById(id) { return ALL_TYPES.filter(function (t) { return t.id === id; })[0]; }
  function roomById(id) { return ROOMS.filter(function (r) { return r.id === id; })[0] || ROOMS[0]; }
  function colorOf(name) { return COLORS.filter(function (c) { return c.name === name; })[0] || { hex: "#ccc" }; }

  // Image with fallback: product image → type image → empty box
  window.NestroShopImg = function (img) {
    var next = img.getAttribute("data-fallback");
    if (next) { img.removeAttribute("data-fallback"); img.src = next; }
    else { img.style.visibility = "hidden"; img.onerror = null; }
  };
  // a file name → in the shop images folder; a full link from the backend ("/media/...", "http...") → as it is
  function imgSrc(file) {
    return /^(https?:)?\/|^data:/.test(file) ? file : CONFIG.imgPath + file;
  }
  function imgTag(file, alt, fallbackFile) {
    var src = file ? imgSrc(file) : imgSrc(fallbackFile);
    var fb = file && fallbackFile ? ' data-fallback="' + imgSrc(fallbackFile) + '"' : "";
    return '<img src="' + esc(src) + '"' + fb + ' alt="' + esc(alt) + '" loading="lazy" onerror="NestroShopImg(this)">';
  }

  var ICONS = {
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.5l2.9 6.2 6.6.7-5 4.5 1.4 6.6L12 17.1l-5.9 3.4 1.4-6.6-5-4.5 6.6-.7z"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
        check: '<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7.5 12.4l3.1 3.1 6-6.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    error: '<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v6M12 16.5v.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    bigCheck: '<svg class="type-card__check" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  /*  State  */
  var products = [];
  var DEFAULTS = function () {
    return { types: [], sort: "", material: [], color: [], shape: [], priceMin: 0, priceMax: CONFIG.priceMax, stock: ["all"], sale: ["all"] };
  };
  var state = Object.assign({ room: "all", query: "", page: 1 }, DEFAULTS());
  var chosenColor = {}; // product id → chosen color

  /*  Build the fixed parts */
  function buildRooms() {
    $("shopRooms").innerHTML = ROOMS.map(function (r) {
      return '<li><button class="shop-rooms__btn" type="button" data-room="' + r.id + '">' + esc(r.name) + "</button></li>";
    }).join("");
  }

  function buildTypes() {
    function cards(list) {
      return list.map(function (t) {
        return '<li><button class="type-card" type="button" data-type="' + t.id + '" aria-pressed="false">' +
          '<span class="type-card__img">' + imgTag(t.img, "") + ICONS.bigCheck + "</span>" +
          '<span class="type-card__name">' + esc(t.name) + "</span>" +
        "</button></li>";
      }).join("");
    }
    /* furniture and decor together in one row */
    $("shopTypesList").innerHTML = cards(ALL_TYPES);
  }

  function buildOptions(boxId, name, items, visible, isColor) {
    var html = items.map(function (item, i) {
      var label = isColor ? item.name : item;
      var cls = "opt" + (isColor ? " opt--color" + (item.light ? " is-light" : "") : "") + (i >= visible ? " is-extra" : "");
      var style = isColor ? ' style="--swatch:' + item.hex + '"' : "";
      return '<label class="' + cls + '"' + style + '><input type="checkbox" name="' + name + '" value="' + esc(label) + '"><span class="opt__box"></span>' + esc(label) + "</label>";
    }).join("");
    if (items.length > visible) {
      html += '<button class="show-more" type="button" aria-expanded="false">' + ICONS.down + "<span>Show more</span></button>";
    }
    $(boxId).innerHTML = html;
  }

  /*  Filtering */
  function matchesQuery(p) {
    if (!state.query) return true;
    var t = typeById(p.type);
    var text = normalize([p.name, t ? t.name : "", roomById(p.room).name, p.material, p.shape, p.colors.join(" ")].join(" "));
    return normalize(state.query).split(" ").every(function (w) { return text.indexOf(w) !== -1; });
  }

  function filteredProducts() {
    var list = products.filter(function (p) {
      if (!state.query && state.room !== "all" && p.room !== state.room) return false; // search looks in the whole shop
      if (!matchesQuery(p)) return false;
      if (state.types.length && state.types.indexOf(p.type) === -1) return false;
      if (state.material.length && state.material.indexOf(p.material) === -1) return false;
      if (state.shape.length && state.shape.indexOf(p.shape) === -1) return false;
      if (state.color.length && !p.colors.some(function (c) { return state.color.indexOf(c) !== -1; })) return false;
      if (p.price < state.priceMin || p.price > state.priceMax) return false;
      if (state.stock.indexOf("all") === -1 && state.stock.indexOf(p.stock) === -1) return false;
      if (state.sale.indexOf("all") === -1) {
        var onSale = p.oldPrice > p.price;
        if (!(onSale ? state.sale.indexOf("on") !== -1 : state.sale.indexOf("off") !== -1)) return false;
      }
      return true;
    });
    if (state.sort === "price-desc") list.sort(function (a, b) { return b.price - a.price; });
    if (state.sort === "price-asc") list.sort(function (a, b) { return a.price - b.price; });
    if (state.sort === "newest") list.sort(function (a, b) { return new Date(b.addedAt) - new Date(a.addedAt); });
    return list;
  }

  function hasFilters() {
    return state.types.length || state.material.length || state.color.length || state.shape.length ||
      state.priceMin > 0 || state.priceMax < CONFIG.priceMax ||
      state.stock.indexOf("all") === -1 || state.sale.indexOf("all") === -1;
  }

  /* Rendering  */
  function render() {
    var shopEmpty = products.length === 0;

    // rooms bar: line under the open room (none while searching)
    document.querySelectorAll(".shop-rooms__btn").forEach(function (b) {
      var active = !state.query && b.getAttribute("data-room") === state.room;
      b.classList.toggle("is-active", active);
      if (active) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    // on small screens: scroll the bar so the open room is visible
    var activeBtn = document.querySelector(".shop-rooms__btn.is-active");
    var bar = $("shopRooms");
    if (activeBtn && bar.scrollWidth > bar.clientWidth) {
      var li = activeBtn.parentElement;
      if (li.offsetLeft < bar.scrollLeft || li.offsetLeft + li.offsetWidth > bar.scrollLeft + bar.clientWidth) {
        bar.scrollLeft = li.offsetLeft - 20;
      }
    }

    // type images: check mark only on the ones the user clicked
    $("shopTypes").hidden = shopEmpty;
    document.querySelectorAll(".type-card").forEach(function (b) {
      b.setAttribute("aria-pressed", state.types.indexOf(b.getAttribute("data-type")) !== -1 ? "true" : "false");
    });

    $("shopTitle").textContent = state.query ? "Search Results" : roomById(state.room).name;
    renderChips();

    var list = shopEmpty ? [] : filteredProducts();
    var pages = Math.max(1, Math.ceil(list.length / CONFIG.perPage));
    if (state.page > pages) state.page = pages;
    var pageItems = list.slice((state.page - 1) * CONFIG.perPage, state.page * CONFIG.perPage);

    $("shopProducts").innerHTML = pageItems.map(cardHTML).join("");
    $("shopProducts").hidden = pageItems.length === 0;
    renderEmpty(pageItems.length === 0, shopEmpty);
    renderPager(pages, list.length);
  }

  function renderEmpty(show, shopEmpty) {
    $("shopEmpty").hidden = !show;
    if (!show) return;
    var title, text;
    if (shopEmpty) {
      title = "No Products On the Shop yet";
      text = 'Please try again or Go to <a href="' + CONFIG.homePage + '">Homepage</a>';
    } else if (state.query) {
      title = "No Products Matches your search";
      text = 'Please try again or search on <a href="#" data-action="reset">Shop Categories</a>';
    } else if (hasFilters()) {
      title = "No Products Matches the filters you choosen";
      text = "Please try again or select another filters";
    } else {
      title = "No Products in " + roomById(state.room).name + " yet";
      text = 'Please try again or Go to <a href="#" data-action="reset">All Products</a>';
    }
    $("shopEmptyTitle").textContent = title;
    $("shopEmptyText").innerHTML = text;
  }

  function cardHTML(p) {
    var t = typeById(p.type) || {};
    var badge = { in: "In Stock", low: "Low Stock", out: "Out of Stock" }[p.stock];
    var swatches = p.colors.map(function (c) {
      return '<button class="pcard__swatch" type="button" style="--swatch:' + colorOf(c).hex + '" data-color="' + esc(c) + '"' +
        ' aria-label="' + esc(c) + '" title="' + esc(c) + '" aria-pressed="' + (chosenColor[p.id] === c) + '"></button>';
    }).join("");

    return '<li><article class="pcard" data-id="' + p.id + '">' +
      '<a class="pcard__media" href="' + esc(detailsLink(p.id)) + '" tabindex="-1">' + imgTag(p.img, p.name, t.img) +
        '<span class="pcard__badge pcard__badge--' + p.stock + '">' + badge + "</span>" +
        (p.oldPrice > p.price ? '<span class="pcard__sale">Sale</span>' : "") +
      "</a>" +
      '<div class="pcard__body">' +
        '<h3 class="pcard__name">' + esc(p.name) + "</h3>" +
        '<div class="pcard__meta"><span>' + esc(t.name || "") + "</span>" +
          '<span class="pcard__rating">' + ICONS.star + p.rating.toFixed(1) + " (" + esc(p.reviews) + " reviews)</span></div>" +
        '<div class="pcard__row">' +
          '<span class="pcard__price">$' + p.price +
            (p.oldPrice > p.price ? '<span class="pcard__old">$' + p.oldPrice + "</span>" : "") + "</span>" +
          '<div class="pcard__swatches" role="group" aria-label="Choose a color">' + swatches + "</div>" +
          '<p class="pcard__hint" aria-live="polite"></p>' +
        "</div>" +
        '<div class="pcard__actions">' +
          '<a class="pcard__btn pcard__btn--outline" href="' + esc(detailsLink(p.id)) + '">Product Details</a>' +
          '<button class="pcard__btn pcard__btn--solid" type="button" data-action="add">Add to Cart</button>' +
        "</div>" +
      "</div>" +
    "</article></li>";
  }

  // Every checked option shows here
  function renderChips() {
    var chips = [];
    state.types.forEach(function (id) {
      chips.push({ label: (typeById(id) || {}).name || id, key: "type", value: id });
    });
    if (state.sort) chips.push({ label: "Sort : " + { "price-desc": "High to Low Price", "price-asc": "Low to High Price", newest: "Newest" }[state.sort], key: "sort" });
    if (state.material.length) chips.push({ label: "Materials : " + state.material.join(", "), key: "material" });
    if (state.color.length) chips.push({ label: "Colors : " + state.color.join(", "), key: "color" });
    if (state.shape.length) chips.push({ label: "Shapes : " + state.shape.join(", "), key: "shape" });
    if (state.priceMin > 0 || state.priceMax < CONFIG.priceMax) chips.push({ label: "Price : $" + state.priceMin + "-" + state.priceMax, key: "price" });
    if (state.stock.indexOf("all") === -1) chips.push({ label: "Availability : " + state.stock.map(function (s) { return { in: "In Stock", low: "Low Stock", out: "Out of Stock" }[s]; }).join(", "), key: "stock" });
    if (state.sale.indexOf("all") === -1) chips.push({ label: "Sale : " + state.sale.map(function (s) { return s === "on" ? "On sale" : "Not on Sale"; }).join(", "), key: "sale" });

    $("shopChips").innerHTML = chips.map(function (c) {
      return '<li class="shop-chip"><button class="shop-chip__x" type="button" data-chip="' + c.key + '"' +
        (c.value ? ' data-value="' + esc(c.value) + '"' : "") + ' aria-label="Remove ' + esc(c.label) + '">' + ICONS.x + "</button>" +
        "<span>" + esc(c.label) + "</span></li>";
    }).join("");
  }

  function renderPager(pages, total) {
    if (total <= CONFIG.perPage) { $("shopPager").innerHTML = ""; return; }
    var cur = state.page, nums = [];
    for (var i = 1; i <= pages; i++) {
      if (i <= 3 || i > pages - 2 || Math.abs(i - cur) <= 1) nums.push(i);
      else if (nums[nums.length - 1] !== "...") nums.push("...");
    }
    $("shopPager").innerHTML =
      '<button type="button" data-page="' + (cur - 1) + '"' + (cur === 1 ? " disabled" : "") + ">" + ICONS.prev + "Previous</button>" +
      nums.map(function (n) {
        return n === "..." ? "<span>...</span>" :
          '<button type="button" data-page="' + n + '"' + (n === cur ? ' aria-current="page"' : "") + ">" + n + "</button>";
      }).join("") +
      '<button type="button" data-page="' + (cur + 1) + '"' + (cur === pages ? " disabled" : "") + ">Next" + ICONS.next + "</button>";
  }

  /*  Message at the top */
  var toastTimer;
  function toast(message, isError) {
    var box = $("shopToast");
    box.classList.toggle("is-error", !!isError);
    box.querySelector(".shop-toast__icon").innerHTML = isError ? ICONS.error : ICONS.check;
    $("shopToastText").textContent = message;
    box.hidden = false;
    requestAnimationFrame(function () { requestAnimationFrame(function () { box.classList.add("is-visible"); }); });
        clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, CONFIG.toastTime);
  }
  function hideToast() {
    var box = $("shopToast");
    box.classList.remove("is-visible");
    setTimeout(function () { if (!box.classList.contains("is-visible")) box.hidden = true; }, 260);
  }

  /*  Cart 
     Saved in the browser for now. Later, send it to the backend in saveToCart(). */
  function readCart() {
    try { return JSON.parse(localStorage.getItem(CONFIG.cartKey)) || []; } catch (e) { return []; }
  }
  function cartUpdated(count) {
    document.dispatchEvent(new CustomEvent("nestro:cart-updated", { detail: { count: count } }));
  }

  // Django: send to the backend. It should answer with { "cart_count": 3 }
  function saveToServer(p, color) {
    return fetch(CONFIG.cartAddUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRFToken": CONFIG.csrfToken },
      body: JSON.stringify({ product_id: p.id, color: color, qty: 1 })
    }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (data) {
      if (typeof data.cart_count === "number") cartUpdated(data.cart_count);
    });
  }

  function stockNumber(stock) {
    if (typeof stock === "number") return stock;
    return { in: 25, low: 3, out: 0 }[stock] != null ? { in: 25, low: 3, out: 0 }[stock] : null;
  }

  // now: saved in the browser
  function saveToCart(p, color) {
    var cart = readCart();
    var line = cart.filter(function (l) { return l.id === p.id && l.color === color; })[0];
    if (line) { line.qty += 1; line.stock = stockNumber(p.stock); }
    else {
      var type = typeById(p.type) || {};
      cart.push({
        id: p.id, name: p.name, price: p.price, color: color, qty: 1, stock: stockNumber(p.stock),
        image: imgSrc(p.img || type.img || ""), category: type.name || "",
        material: p.material || "", shape: p.shape || ""
      });
    }
    try { localStorage.setItem(CONFIG.cartKey, JSON.stringify(cart)); } catch (e) { /* storage blocked */ }
    var count = cart.reduce(function (n, l) { return n + l.qty; }, 0);
    // the header's cart number, if it has one of these
    cartUpdated(count);
    return Promise.resolve();
  }

  function addToCart(card) {
    var id = Number(card.getAttribute("data-id"));
    var p = products.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    var hint = card.querySelector(".pcard__hint");

    if (p.stock === "out") {
      hint.textContent = "";
      toast("Sorry, this product is out of stock", true);
      return;
    }
    if (!chosenColor[id]) {
      hint.textContent = "Please choose a color";
      toast("Please choose a color first", true);
      var sw = card.querySelector(".pcard__swatches");
      sw.classList.remove("is-shaking");
      void sw.offsetWidth; // restart the shake
      sw.classList.add("is-shaking");
      return;
    }
    var save = CONFIG.cartAddUrl ? saveToServer : saveToCart;
    save(p, chosenColor[id]).then(function () {
      hint.textContent = "";
      toast("This Product added to the cart successfully");
    }, function () {
      toast("Sorry, the product could not be added. Please try again", true);
    });
  }

  /*  Events  */
  function checkedValues(name) {
    return Array.prototype.map.call(document.querySelectorAll('#shopFiltersPanel input[name="' + name + '"]:checked'), function (i) { return i.value; });
  }

  // "All" in Availability / Sale
  function updateAllGroup(input) {
    var name = input.name;
    var all = document.querySelector('#shopFiltersPanel input[name="' + name + '"][value="all"]');
    if (input === all && all.checked) {
      document.querySelectorAll('#shopFiltersPanel input[name="' + name + '"]').forEach(function (b) { if (b !== all) b.checked = false; });
    } else if (input.checked) {
      all.checked = false;
    }
    var picked = checkedValues(name);
    if (!picked.length) { all.checked = true; picked = ["all"]; }
    state[name] = picked;
  }

  function syncInputs() {
    ["material", "color", "shape", "stock", "sale"].forEach(function (name) {
      document.querySelectorAll('#shopFiltersPanel input[name="' + name + '"]').forEach(function (i) {
        i.checked = state[name].indexOf(i.value) !== -1;
      });
    });
    document.querySelectorAll('#shopFiltersPanel input[name="sort"]').forEach(function (i) { i.checked = i.value === state.sort; });
    $("shopPriceMin").value = state.priceMin;
    $("shopPriceMax").value = state.priceMax;
    updatePriceUI();
  }

  function updatePriceUI() {
    var min = Number($("shopPriceMin").value), max = Number($("shopPriceMax").value);
    $("shopPriceValue").textContent = "$" + min + "-" + max;
    $("shopPriceFill").style.left = (min / CONFIG.priceMax * 100) + "%";
    $("shopPriceFill").style.right = (100 - max / CONFIG.priceMax * 100) + "%";
  }

  function clearFilters() {
    Object.assign(state, DEFAULTS());
    state.page = 1;
    syncInputs();
    render();
  }

  // keep the room / search in the link (so refresh stays on it)
  function updateUrl() {
    var params = new URLSearchParams(location.search);
    params.delete("room"); params.delete("q"); params.delete("search");
    if (state.query) params.set("q", state.query);
    else if (state.room !== "all") params.set("room", state.room);
    var qs = params.toString();
    try { history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "")); } catch (e) { /* file:// in some browsers */ }
  }

  function scrollToResults() {
    var top = $("shopTitle").getBoundingClientRect().top + window.pageYOffset - 24;
    if (window.pageYOffset > top) window.scrollTo({ top: top, behavior: "smooth" });
  }

    function bind() {
    // X on the message at the top
    $("shopToastClose").addEventListener("click", function () {
      clearTimeout(toastTimer);
      hideToast();
    });

        // rooms
    $("shopRooms").addEventListener("click", function (e) {
      var b = e.target.closest("[data-room]");
      if (!b) return;
      state.room = b.getAttribute("data-room");
      state.query = "";
      $("shopSearchInput").value = "";
      state.page = 1;
      updateUrl();
      render();
    });

    // type images (check on / off)
    ["shopTypesList"].forEach(function (id) {
      $(id).addEventListener("click", function (e) {
        var b = e.target.closest("[data-type]");
        if (!b) return;
        var type = b.getAttribute("data-type");
        var i = state.types.indexOf(type);
        if (i === -1) state.types.push(type); else state.types.splice(i, 1);
        state.page = 1;
        render();
      });
    });
    document.querySelectorAll(".shop [data-scroll]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var list = $(btn.getAttribute("data-scroll"));
        list.scrollBy({ left: Number(btn.getAttribute("data-dir")) * list.clientWidth * 0.8, behavior: "smooth" });
      });
    });

    // arrows are off at the start / end of the row
    var typesList = $("shopTypesList");
    function updateTypeArrows() {
      var max = typesList.scrollWidth - typesList.clientWidth - 2;
      document.querySelectorAll('.shop [data-scroll="shopTypesList"]').forEach(function (btn) {
        var back = btn.getAttribute("data-dir") === "-1";
        btn.disabled = back ? typesList.scrollLeft <= 2 : typesList.scrollLeft >= max;
      });
    }
    typesList.addEventListener("scroll", updateTypeArrows, { passive: true });
    window.addEventListener("resize", updateTypeArrows);
    updateTypeArrows();

    // search: while typing + Enter
    var typing;
    function runSearch() {
      state.query = $("shopSearchInput").value.trim();
      state.page = 1;
      updateUrl();
      render();
    }
    $("shopSearchInput").addEventListener("input", function () {
      clearTimeout(typing);
      typing = setTimeout(runSearch, 250);
    });
    $("shopSearchForm").addEventListener("submit", function (e) {
      e.preventDefault();
      e.stopPropagation();
      clearTimeout(typing);
      runSearch();
      scrollToResults();
    });

    // open / close filter groups
    document.querySelectorAll("#shopFiltersPanel .fgroup__head").forEach(function (h) {
      h.addEventListener("click", function () {
        h.setAttribute("aria-expanded", h.getAttribute("aria-expanded") === "true" ? "false" : "true");
      });
    });

    // show more / less
    $("shopFiltersPanel").addEventListener("click", function (e) {
      var b = e.target.closest(".show-more");
      if (!b) return;
      var open = b.parentElement.classList.toggle("show-all");
      b.setAttribute("aria-expanded", open);
      b.querySelector("span").textContent = open ? "Show less" : "Show more";
    });

    // checkboxes + sort
    $("shopFiltersPanel").addEventListener("change", function (e) {
      var input = e.target;
      if (input.name === "sort") state.sort = input.value;
      else if (input.name === "stock" || input.name === "sale") updateAllGroup(input);
      else if (input.name === "material" || input.name === "color" || input.name === "shape") state[input.name] = checkedValues(input.name);
      else return;
      state.page = 1;
      render();
    });

    // price
    var priceTimer;
    ["shopPriceMin", "shopPriceMax"].forEach(function (id) {
      $(id).addEventListener("input", function () {
        var min = Number($("shopPriceMin").value), max = Number($("shopPriceMax").value);
        if (min > max) { if (id === "shopPriceMin") $("shopPriceMin").value = max; else $("shopPriceMax").value = min; }
        updatePriceUI();
        clearTimeout(priceTimer);
        priceTimer = setTimeout(function () {
          state.priceMin = Number($("shopPriceMin").value);
          state.priceMax = Number($("shopPriceMax").value);
          state.page = 1;
          render();
        }, 150);
      });
    });

    // chips + Clear Filters
    $("shopClearFilters").addEventListener("click", clearFilters);
    $("shopChips").addEventListener("click", function (e) {
      var b = e.target.closest("[data-chip]");
      if (!b) return;
      var key = b.getAttribute("data-chip");
      if (key === "type") state.types = state.types.filter(function (t) { return t !== b.getAttribute("data-value"); });
      else if (key === "sort") state.sort = "";
      else if (key === "price") { state.priceMin = 0; state.priceMax = CONFIG.priceMax; }
      else if (key === "stock" || key === "sale") state[key] = ["all"];
      else state[key] = [];
      state.page = 1;
      syncInputs();
      render();
    });

    // phone: show / hide filters
    $("shopFiltersToggle").addEventListener("click", function () {
      var open = $("shopFilters").classList.toggle("is-open");
      this.setAttribute("aria-expanded", open);
      this.textContent = open ? "Hide filters" : "Show filters";
    });

    // cards: pick a color, Add to Cart
    $("shopProducts").addEventListener("click", function (e) {
      var card = e.target.closest(".pcard");
      if (!card) return;
      var sw = e.target.closest(".pcard__swatch");
      if (sw) {
        chosenColor[card.getAttribute("data-id")] = sw.getAttribute("data-color");
        card.querySelectorAll(".pcard__swatch").forEach(function (s) { s.setAttribute("aria-pressed", s === sw ? "true" : "false"); });
        card.querySelector(".pcard__hint").textContent = "";
        return;
      }
      if (e.target.closest('[data-action="add"]')) addToCart(card);
    });

    // empty card link → back to all products
    $("shopEmpty").addEventListener("click", function (e) {
      if (!e.target.closest('[data-action="reset"]')) return;
      e.preventDefault();
      state.query = "";
      state.room = "all";
      $("shopSearchInput").value = "";
      updateUrl();
      clearFilters();
    });

    // pages
    $("shopPager").addEventListener("click", function (e) {
      var b = e.target.closest("[data-page]");
      if (!b || b.disabled) return;
      state.page = Number(b.getAttribute("data-page"));
      render();
      scrollToResults();
    });
  }

  /* Start */
  function readUrl() {
    var params = new URLSearchParams(location.search);
    var room = (params.get("room") || "").toLowerCase();
    room = ROOM_ALIASES[room] || room;
    state.room = ROOMS.some(function (r) { return r.id === room; }) ? room : "all";
    state.query = (params.get("q") || params.get("search") || "").trim();
    $("shopSearchInput").value = state.query;
  }

  function start() {
    if (!$("shopProducts")) return; // not the shop page
    buildRooms();
    buildTypes();
    buildOptions("shopMaterialOptions", "material", MATERIALS, VISIBLE_OPTIONS);
    buildOptions("shopColorOptions", "color", COLORS, VISIBLE_COLORS, true);
    buildOptions("shopShapeOptions", "shape", SHAPES, VISIBLE_OPTIONS);
    bind();
    readUrl();
    syncInputs();
    render(); // shows the page right away, then fills the products

    getProducts().then(function (list) {
      products = Array.isArray(list) ? list : [];
      render();
    }, function () {
      products = [];
      render();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
