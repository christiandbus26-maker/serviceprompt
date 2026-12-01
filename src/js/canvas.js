(function () {
  "use strict";

  const PREVIEW = new URLSearchParams(window.location.search).get("preview") === "1";
  const SOURCE = PREVIEW ? "preview" : "canvas";

  const $ = (id) => document.getElementById(id);
  const stage = $("stage");
  let slideOld = $("slide-old");
  let slideNew = $("slide-new");
  const logo = $("logo");
  const logoImg = $("logo-img");
  const watermark = $("watermark");
  const widget = $("widget");
  const widgetClock = $("widget-clock");
  const widgetTimer = $("widget-timer");
  const widgetTimerLabel = $("widget-timer-label");

  let active = null;
  let widgetMode = "none";
  let clockTickId = null;
  let timerId = null;
  let timerEnd = null;
  let heartbeatId = null;

  const DEFAULTS = SP.settings.DEFAULTS;
  let settings = JSON.parse(JSON.stringify(DEFAULTS));

  function applySettings(s) {
    settings = SP.settings.deepMerge(JSON.parse(JSON.stringify(DEFAULTS)), s || {});
    document.documentElement.setAttribute("data-theme", "dark");
    document.documentElement.setAttribute("data-anim", settings.animations ? "on" : "off");
    SP.settings.applyAccent(settings.accent);
    document.documentElement.style.setProperty(
      "--canvas-bg",
      (settings.canvas && settings.canvas.background) || "#0b0c0f"
    );
  }

  function refreshActiveStyle() {
    if (!active || !active.mainText) return;
    [slideOld, slideNew].forEach((layer) => {
      const content = layer.querySelector(".slide-content");
      if (content) setSlideVars(content, active.mainText);
    });
  }

  function setSlideVars(el, text) {
    const c = settings.canvas || {};
    el.style.setProperty("--fs", Math.round(c.fontSize || 96));
    el.style.setProperty("--lh", c.lineHeight || 1.3);
    el.style.setProperty("--margin", Math.max(16, c.margin || 48) + "px");
    el.style.setProperty("--align", c.alignment || "center");
    el.style.setProperty("--fw", c.fontWeight || 700);
    el.style.setProperty("--font-display", c.fontFamily || "Montserrat");
    el.style.setProperty("--canvas-color", c.color || "#f4f6fb");
  }

  function renderMain(text, title) {
    setWidget("none");
    const div = document.createElement("div");
    div.className = "slide-content";
    setSlideVars(div, text || "");
    div.innerHTML =
      (title ? '<span class="slide-title">' + escapeHtml(title) + "</span>" : "") +
      escapeHtml(text || "");

    slideNew.innerHTML = "";
    slideNew.appendChild(div);
    slideNew.scrollTop = 0;

    slideOld.classList.remove("show");
    slideOld.classList.add("out");
    slideNew.classList.add("show");
    slideNew.classList.remove("out");

    const tmp = slideOld;
    slideOld = slideNew;
    slideNew = tmp;
    active = { mainText: text, title: title };
  }

  function activeSlideEl() {
    if (slideNew.classList.contains("show")) return slideNew;
    if (slideOld.classList.contains("show")) return slideOld;
    return null;
  }

  function scrollActiveSlide(dir, amount) {
    const el = activeSlideEl();
    if (!el || el.scrollHeight <= el.clientHeight) return;
    const step = amount || Math.round(el.clientHeight * 0.35);
    el.scrollBy({ top: dir * step, behavior: "smooth" });
  }

  function applyScrollRatio(ratio) {
    const el = activeSlideEl();
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 0) return;
    el.scrollTop = Math.max(0, Math.min(1, Number(ratio) || 0)) * max;
  }

  function broadcastScrollRatio() {
    const el = activeSlideEl();
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 0) return;
    const msg = { type: "SCROLL_SYNC", ratio: el.scrollTop / max };
    if (PREVIEW) SP.comms.post(msg);
    else SP.comms.previewPost(msg);
  }

  function showLogo(show) {
    const hasLogo = !!logoImg.getAttribute("src");
    logo.classList.toggle("show", show && hasLogo);
    watermark.classList.toggle("hidden", !show || hasLogo);
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* ---------- Widgets (clock / timer) ---------- */

  function setWidget(mode) {
    widgetMode = mode;
    const show = mode !== "none";
    stage.classList.toggle("has-widget", show);
    widget.classList.toggle("show", show);
    widgetClock.classList.toggle("show", mode === "clock");
    widgetTimer.classList.toggle("show", mode === "timer");
    if (mode === "clock") startClockTick();
    else stopClockTick();
    if (mode !== "timer") stopTimerTick();
  }

  function setFlipNum(part, value) {
    const numEl = document.querySelector('.flip-card__num[data-part="' + part + '"]');
    if (!numEl || numEl.textContent === value) return;
    numEl.textContent = value;
    const card = numEl.closest(".flip-card");
    if (card) {
      card.classList.remove("flip");
      void card.offsetWidth;
      card.classList.add("flip");
    }
  }

  function startClockTick() {
    if (clockTickId) return;
    const tick = () => {
      const now = new Date();
      let h = now.getHours();
      const ampm = h >= 12 ? "PM" : "AM";
      h = h % 12 || 12;
      setFlipNum("ch", String(h).padStart(2, "0"));
      setFlipNum("cm", String(now.getMinutes()).padStart(2, "0"));
      const ap = document.querySelector('.flip-card__ampm[data-part="ampm"]');
      if (ap) ap.textContent = ampm;
    };
    tick();
    clockTickId = window.setInterval(tick, 1000);
  }

  function stopClockTick() {
    if (clockTickId) window.clearInterval(clockTickId);
    clockTickId = null;
  }

  function startTimer(label, seconds) {
    widgetTimerLabel.textContent = label || "Timer";
    timerEnd = Date.now() + seconds * 1000;
    const tick = () => {
      const remain = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000));
      const m = Math.floor(remain / 60);
      const s = remain % 60;
      setFlipNum("th", String(m).padStart(2, "0"));
      setFlipNum("tm", String(s).padStart(2, "0"));
      widgetTimer.classList.toggle("is-warning", remain <= 60 && remain > 0);
      if (remain <= 0) {
        stopTimerTick();
        timerEnd = null;
      }
    };
    tick();
    if (timerId) window.clearInterval(timerId);
    timerId = window.setInterval(tick, 1000);
  }

  function stopTimerTick() {
    if (timerId) window.clearInterval(timerId);
    timerId = null;
  }

  function handle(msg) {
    switch (msg.type) {
      case "RENDER": {
        renderMain(msg.mainText || "", msg.contentType === "LYRIC" ? "" : msg.title || "");
        showLogo(false);
        break;
      }
      case "SCROLL": {
        scrollActiveSlide(msg.dir || 1, msg.amount);
        break;
      }
      case "SCROLL_SYNC": {
        applyScrollRatio(msg.ratio);
        break;
      }
      case "CANVAS_CLOSE": {
        if (heartbeatId) {
          window.clearInterval(heartbeatId);
          heartbeatId = null;
        }
        SP.comms.post({ type: "GOODBYE", source: "canvas" });
        try {
          window.close();
        } catch (e) {
          /* ignore */
        }
        break;
      }
      case "CLEAR": {
        setWidget("none");
        active = null;
        slideOld.classList.remove("show");
        slideNew.classList.remove("show");
        showLogo(true);
        break;
      }
      case "CLOCK":
        if (msg.visible) setWidget("clock");
        else if (widgetMode === "clock") setWidget("none");
        break;
      case "TIMER":
        setWidget("timer");
        startTimer(msg.label, msg.seconds);
        break;
      case "TIMER_CLEAR":
        stopTimerTick();
        timerEnd = null;
        if (widgetMode === "timer") setWidget("none");
        break;
      case "LOGO":
        if (msg.dataUrl) logoImg.src = msg.dataUrl;
        else logoImg.removeAttribute("src");
        break;
      case "SETTINGS":
        applySettings(msg.settings);
        refreshActiveStyle();
        break;
      case "STATE_RESPONSE":
        applySettings(msg.settings);
        if (msg.logo) logoImg.src = msg.logo;
        else logoImg.removeAttribute("src");
        if (msg.mode === "clock") {
          setWidget("clock");
        } else if (msg.current && msg.current.type === "RENDER") {
          renderMain(
            msg.current.mainText || "",
            msg.current.contentType === "LYRIC" ? "" : msg.current.title || ""
          );
          showLogo(false);
        } else {
          setWidget("none");
          showLogo(true);
        }
        break;
    }
  }

  async function init() {
    try {
      await SP.store.ensureBibleSeed();
    } catch (e) {
      console.warn("bible seed skipped", e);
    }
    try {
      const logoData = await SP.store.getLogo();
      if (logoData) logoImg.src = logoData.dataUrl;
    } catch (e) {
      /* ignore */
    }

    function reportSize() {
      if (PREVIEW) return;
      SP.comms.post({
        type: "CANVAS_SIZE",
        source: SOURCE,
        width: window.innerWidth,
        height: window.innerHeight
      });
    }

    if (PREVIEW) {
      SP.comms.onPreviewMessage(handle);
      const handshake = () => {
        SP.comms.previewPost({ type: "HELLO", source: "preview" });
        SP.comms.previewPost({ type: "STATE_REQUEST" });
      };
      window.setTimeout(handshake, 200);
      window.addEventListener("load", handshake);
    } else {
      SP.comms.onMessage(handle);
      window.setTimeout(() => {
        SP.comms.post({ type: "HELLO", source: "canvas" });
        SP.comms.post({ type: "STATE_REQUEST" });
        reportSize();
      }, 300);
      window.addEventListener("load", reportSize);
      window.addEventListener(
        "resize",
        debounce(reportSize, 120)
      );
      window.addEventListener("pagehide", () =>
        SP.comms.post({ type: "GOODBYE", source: "canvas" })
      );

      heartbeatId = window.setInterval(
        () => SP.comms.post({ type: "HEARTBEAT", source: "canvas" }),
        2000
      );
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          SP.comms.post({ type: "HELLO", source: "canvas" });
          SP.comms.post({ type: "STATE_REQUEST" });
          reportSize();
        }
      });
    }

    window.addEventListener("resize", debounce(refreshActiveStyle, 120));

    document.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "PageDown") {
        e.preventDefault();
        scrollActiveSlide(1);
      } else if (e.key === "ArrowUp" || e.key === "PageUp") {
        e.preventDefault();
        scrollActiveSlide(-1);
      }
    });

    document.addEventListener(
      "wheel",
      (e) => {
        const el = activeSlideEl();
        if (!el || el.scrollHeight <= el.clientHeight) return;
        e.preventDefault();
        el.scrollTop += e.deltaY;
        broadcastScrollRatio();
      },
      { passive: false }
    );
  }

  function debounce(fn, ms) {
    let t;
    return function () {
      clearTimeout(t);
      t = setTimeout(fn, ms);
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
