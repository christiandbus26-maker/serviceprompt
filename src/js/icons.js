(function () {
  "use strict";

  const cache = new Map();

  async function load(name) {
    if (cache.has(name)) return cache.get(name);
    try {
      const res = await fetch("assets/icons/" + name + ".svg");
      if (!res.ok) throw new Error("missing icon: " + name);
      const text = await res.text();
      cache.set(name, text);
      return text;
    } catch (e) {
      cache.set(name, "");
      return "";
    }
  }

  function injectSvg(el, name) {
    el.setAttribute("data-icon-ready", "true");
    load(name).then((svg) => {
      if (!svg) return;
      el.innerHTML = svg;
      const svgEl = el.querySelector("svg");
      if (svgEl) {
        svgEl.setAttribute("aria-hidden", "true");
        svgEl.setAttribute("focusable", "false");
      }
    });
  }

  window.SP = window.SP || {};
  window.SP.icons = {
    inject(root) {
      const scope = root || document;
      const nodes = scope.querySelectorAll("[data-icon]");
      nodes.forEach((el) => injectSvg(el, el.getAttribute("data-icon")));
    },
    render: load,
    icon(name) {
      return '<span class="icon" data-icon="' + name + '"></span>';
    }
  };
})();
