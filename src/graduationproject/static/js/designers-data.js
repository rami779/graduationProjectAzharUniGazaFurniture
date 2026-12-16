/* Nestro Home — demo designers (used by designer-profile.js and portfolio-item.js)
   With Django, pass real data instead (window.NESTRO_DESIGNER) and this file is ignored.
   Projects: title, image (card), gallery (slides), description, spec { space, styles, area, year }. */

(function () {
  "use strict";

  var CFG = window.NESTRO_CONFIG || {};
  var STATIC = CFG.staticUrl || "../";
  var IMG = STATIC + "assets/images/";
  var D = IMG + "designers/";
  var TZ = "All times are in Palestine Time (UTC+2)";

  window.NestroDesignerData = {
    designers: {
      "ameer-ghaben": {
        name: "Ameer Ghaben", title: "Interior Architect", photo: D + "ameer-profile.png", verified: true, experience: 8,
        specialties: ["kitchens", "dining-rooms"], styles: ["modern", "modern-luxury", "minimalist", "japandi"],
        about: [
          "I’m Ameer Ghaben, an Interior Architect specializing in residential interior design, particularly kitchens and dining spaces.",
          "I’m passionate about creating spaces that are both visually elegant and highly functional. My approach combines modern aesthetics, luxurious details, and minimalist principles to create balanced interiors that reflect each client's personality and lifestyle."
        ],
        hours: [["Saturday", "01:00 PM – 05:00 PM"], ["Monday", "03:00 PM – 06:00 PM"], ["Thursday", "10:00 AM – 08:00 PM"]],
        timezone: TZ,
        projects: [
          { title: "The Amber Hearth Project", image: D + "ameer-project-1.jpg",
            gallery: [D + "ameer-project-1-large.jpg", D + "ameer-project-2.jpg", D + "ameer-project-3.jpg",
              IMG + "home/General catalog kitchen & dining.jpeg", IMG + "styles/modern-luxury.jpg"],
            description: "This project showcases a warm modern kitchen blending Japandi aesthetics with subtle neoclassical touches. The U-shaped layout features natural oak cabinetry, fluted wood panels, and a central marble island with integrated ambient lighting. Handleless upper cabinets and concealed appliances maintain a clean look, while the window-side sink corner and illuminated open shelving create a bright, inviting, and highly functional culinary space.",
            spec: { space: "Kitchen & Dining", styles: "Modern , Japandi", area: "24 m²", year: "2024" } },
          { title: "Fluted Oak Kitchen Project", image: D + "ameer-project-2.jpg" },
          { title: "Sunlit Minimalist Kitchen Project", image: D + "ameer-project-3.jpg" },
          { title: "Warm Dining Corner Project", image: IMG + "home/General catalog kitchen & dining.jpeg" },
          { title: "Modern Luxury Kitchen Project", image: IMG + "styles/modern-luxury.jpg" }
        ]
      },

      "mera-deep": {
        name: "Mera Deep", title: "Color & Styling Consultant", photo: D + "mera-profile.png", verified: true, experience: 5,
        specialties: ["living-rooms", "dining-rooms"], styles: ["modern", "minimalist", "scandinavian"],
        specLabels: { "dining-rooms": "Dining rooms" },
        about: [
          "I’m Mera Deep, a Color & Styling Consultant with 5 years of experience specializing in living rooms and dining spaces.",
          "I’m passionate about bringing harmony, warmth, and effortless style into everyday interiors. My approach blends Modern, Minimalist, and Scandinavian principles with thoughtful color palettes and curated textures to create balanced spaces that truly reflect your lifestyle and personality."
        ],
        hours: [["Saturday", "01:00 PM – 03:00 PM"], ["Sunday", "04:00 PM – 06:00 PM"], ["Tuesday", "8:00 AM – 04:00 PM"]],
        timezone: TZ,
        projects: [
          { title: "Soft Horizon Living Room", image: D + "mera-project-1.jpg",
            gallery: [D + "mera-project-1-large.jpg", D + "mera-project-2.jpg", D + "mera-project-3.jpg",
              IMG + "styles/scandinavian.jpg", IMG + "home/General catalog living room.jpeg"],
            description: "A serene Scandinavian living space designed to bring warmth, natural light, and calm connection to nature indoors. Featuring a light oak beam ceiling, neutral linen seating with a chunky knit throw, a low wood coffee table, and expansive black-framed windows overlooking calm waters and wooded hills, the open layout flows naturally toward the dining and kitchen area.",
            spec: { space: "Living & Open Dining Space", styles: "Scandinavian, Minimalist", area: "35 m²", year: "2023" } },
          { title: "Verdant View Living Space", image: D + "mera-project-2.jpg" },
          { title: "Warm Aura Living & Dining", image: D + "mera-project-3.jpg" },
          { title: "Calm Scandinavian Lounge", image: IMG + "styles/scandinavian.jpg" },
          { title: "Neutral Minimalist Living Room", image: IMG + "home/General catalog living room.jpeg" }
        ]
      },

      "omar-ahmed": {
        name: "Omar Ahmed", title: "Furniture Selection Specialist", photo: D + "omar.png", verified: true,
        specialties: ["living-rooms", "bedrooms", "kitchens"], styles: ["classic", "minimalist"],
        about: [], hours: [], timezone: TZ,
        projects: [
          { title: "Living Room Project", image: IMG + "home/General catalog living room.jpeg" },
          { title: "Bedroom Project", image: IMG + "home/General catalog bedroom.jpeg" },
          { title: "Classic Interior Project", image: IMG + "styles/classic.jpg" }
        ]
      },

      "lana-kareem": {
        name: "Lana Kareem", title: "Outdoor Designer", photo: D + "lana.png", verified: true,
        specialties: ["outdoors", "space-planning"], styles: ["modern", "scandinavian", "organic-modern"],
        about: [], hours: [], timezone: TZ,
        projects: [
          { title: "Outdoor Lounge Project", image: IMG + "home/General category outdoor.jpeg" },
          { title: "Garden Seating Project", image: IMG + "home/outdoor.jpg" },
          { title: "Organic Modern Project", image: IMG + "styles/organic-modern.jpg" }
        ]
      },

      "sami-yasser": {
        name: "Sami Yasser", title: "Interior Architect", photo: D + "sami.png", verified: true,
        specialties: ["kitchens", "dining-rooms", "outdoors"], styles: ["modern", "modern-luxury"],
        about: [], hours: [], timezone: TZ,
        projects: [
          { title: "Kitchen & Dining Project", image: IMG + "home/General catalog kitchen & dining.jpeg" },
          { title: "Modern Interior Project", image: IMG + "styles/modern.jpg" },
          { title: "Modern Luxury Project", image: IMG + "styles/modern-luxury.jpg" }
        ]
      }
    }
  };
})();
