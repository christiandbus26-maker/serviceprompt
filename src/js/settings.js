(function () {
  "use strict";

  const DEFAULTS = {
    accent: "#7c6fff",
    animations: true,
    showUpNext: false,
    showClock: false,
    canvas: {
      fontFamily: "Montserrat",
      fontSize: 96,
      alignment: "center",
      margin: 48,
      lineHeight: 1.3,
      fontWeight: 700,
      color: "#f4f6fb",
      background: "#0b0c0f"
    }
  };

  function isPlainObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function deepMerge(base, patch) {
    const out = Object.assign({}, base);
    for (const k of Object.keys(patch || {})) {
      if (isPlainObject(patch[k]) && isPlainObject(base[k])) {
        out[k] = deepMerge(base[k], patch[k]);
      } else if (patch[k] !== undefined) {
        out[k] = patch[k];
      }
    }
    return out;
  }

  function hexToRgb(hex) {
    let h = String(hex || "").replace("#", "").trim();
    if (h.length === 3) {
      h = h
        .split("")
        .map((c) => c + c)
        .join("");
    }
    const n = parseInt(h, 16);
    if (isNaN(n)) return { r: 124, g: 111, b: 255 };
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function rgbToHex(r, g, b) {
    return (
      "#" +
      [r, g, b]
        .map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0"))
        .join("")
    );
  }

  function lighten(hex, amt) {
    const { r, g, b } = hexToRgb(hex);
    const f = (c) => c + (255 - c) * amt;
    return rgbToHex(f(r), f(g), f(b));
  }

  function darken(hex, amt) {
    const { r, g, b } = hexToRgb(hex);
    const f = (c) => c * (1 - amt);
    return rgbToHex(f(r), f(g), f(b));
  }

  function rgba(hex, a) {
    const { r, g, b } = hexToRgb(hex);
    return "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }

  function applyAccent(hex) {
    const accent = hex || DEFAULTS.accent;
    const root = document.documentElement;
    root.style.setProperty("--accent", accent);
    root.style.setProperty("--accent-hover", lighten(accent, 0.14));
    root.style.setProperty("--accent-active", darken(accent, 0.12));
    root.style.setProperty("--accent-soft", rgba(accent, 0.16));
    root.style.setProperty("--accent-soft-strong", rgba(accent, 0.28));
  }

  let settings = null;

  async function load() {
    if (settings) return settings;
    const row = await SP.store.db.settings.get("app");
    settings = deepMerge(structuredClone(DEFAULTS), row ? row.value : {});
    return settings;
  }

  async function persist() {
    await SP.store.db.settings.put({ key: "app", value: settings });
  }

  async function update(patch) {
    settings = deepMerge(settings || structuredClone(DEFAULTS), patch);
    await persist();
    return settings;
  }

  function applyTheme(s) {
    const st = s || settings || DEFAULTS;
    document.documentElement.setAttribute("data-theme", "dark");
    document.documentElement.setAttribute("data-anim", st.animations ? "on" : "off");
    applyAccent(st.accent);
  }

  window.SP = window.SP || {};
  window.SP.settings = {
    DEFAULTS,
    load,
    update,
    applyTheme,
    applyAccent,
    deepMerge,
    hexToRgb,
    rgbToHex,
    lighten,
    darken,
    rgba
  };
})();
