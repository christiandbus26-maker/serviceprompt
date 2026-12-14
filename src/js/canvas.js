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
  let activeContentType = "";
  let verseStepAt = 0;
  let widgetMode = "none";
  let clockTickId = null;
  let timerId = null;
  let timerEnd = null;
  let heartbeatId = null;
  let wheelTargetEl = null;
  let wheelTarget = 0;
  let wheelRaf = 0;
  let wheelPendingEl = null;
  let wheelPendingMax = 0;
  let lastSectionReported = -1;
  let sectionReportTimer = null;
  let suppressSectionReportUntil = 0;
  let sectionSwapTimerDelay = null;
  let sectionSwapTimerClear = null;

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

  function buildSongHtml(song) {
    let html = "";
    if (song.title) html += '<div class="song-doc-title">' + escapeHtml(song.title) + "</div>";
    if (song.artist) html += '<div class="song-doc-artist">' + escapeHtml(song.artist) + "</div>";
    (song.sections || []).forEach((sec, i) => {
      html += '<div class="song-doc-section" data-section="' + i + '">';
      if (sec.label) {
        html += '<div class="song-doc-label">[' + escapeHtml(String(sec.label).replace(/^\[|\]$/g, "")) + "]</div>";
      }
      const lines = (sec.lines || []).map((l) => escapeHtml(l)).join("<br>");
      html += '<div class="song-doc-lines">' + lines + "</div>";
      html += "</div>";
    });
    return html;
}

  function renderMain(text, title, song) {
    setWidget("none");
    const div = document.createElement("div");
    div.className = "slide-content";
    setSlideVars(div, text || "");
    if (song && (song.sections || []).length) {
      div.classList.add("slide-content--song");
      div.innerHTML = buildSongHtml(song);
    } else {
      div.innerHTML =
        (title ? '<span class="slide-title">' + escapeHtml(title) + "</span>" : "") +
        escapeHtml(text || "");
    }

    slideNew.innerHTML = "";
    slideNew.appendChild(div);
    slideNew.scrollTop = 0;
    cancelWheelScroll();
    wheelTargetEl = null;
    wheelTarget = 0;

    slideOld.classList.remove("show");
    slideOld.classList.add("out");
    slideNew.classList.add("show");
    slideNew.classList.remove("out");

    const tmp = slideOld;
    slideOld = slideNew;
    slideNew = tmp;
    active = { mainText: text, title: title };
    lastSectionReported = -1;
    scheduleSectionReport();
  }

  function activeSlideEl() {
    if (slideNew.classList.contains("show")) return slideNew;
    if (slideOld.classList.contains("show")) return slideOld;
    return null;
  }

  function scrollBehavior() {
    return settings.animations ? "smooth" : "auto";
  }

  function prefersReducedMotion() {
    return (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function scrollActiveSlide(dir, amount) {
    const el = activeSlideEl();
    if (!el || el.scrollHeight <= el.clientHeight) return;
    const step = amount || Math.round(el.clientHeight * 0.35);
    cancelWheelScroll();
    el.scrollBy({ top: dir * step, behavior: scrollBehavior() });
    wheelTargetEl = null;
  }

  function applyScrollRatio(ratio) {
    const el = activeSlideEl();
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 0) return;
    const top = Math.max(0, Math.min(1, Number(ratio) || 0)) * max;
    cancelWheelScroll();
    el.scrollTop = top;
    wheelTargetEl = el;
    wheelTarget = top;
  }

  function scrollToSection(index, instant) {
    const el = activeSlideEl();
    if (!el) return;
    const target = el.querySelector('.song-doc-section[data-section="' + index + '"]');
    if (!target) return;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 0) return;
    const top = Math.max(
      0,
      Math.min(max, el.scrollTop + (target.getBoundingClientRect().top - el.getBoundingClientRect().top))
    );
    const applyJump = () => {
      cancelWheelScroll();
      el.scrollTop = top;
      wheelTargetEl = el;
      wheelTarget = top;
      lastSectionReported = Number(index);
      suppressSectionReportUntil = Date.now() + 600;
    };

    if (instant) {
      // Already at this section: nothing to animate.
      if (Math.abs(top - el.scrollTop) < 2) return;
      if (settings.animations && !prefersReducedMotion()) {
        // Fade out, jump while hidden, then fade back in.
        if (sectionSwapTimerDelay) window.clearTimeout(sectionSwapTimerDelay);
        if (sectionSwapTimerClear) window.clearTimeout(sectionSwapTimerClear);
        el.classList.remove("section-swap");
        void el.offsetWidth;
        el.classList.add("section-swap");
        sectionSwapTimerDelay = window.setTimeout(applyJump, 150);
        sectionSwapTimerClear = window.setTimeout(() => {
          el.classList.remove("section-swap");
          sectionSwapTimerDelay = null;
          sectionSwapTimerClear = null;
        }, 340);
      } else {
        applyJump();
      }
      return;
    }
    cancelWheelScroll();
    el.scrollTo({ top, behavior: scrollBehavior() });
    wheelTargetEl = el;
    wheelTarget = top;
  }

  function currentSectionIndex() {
    const el = activeSlideEl();
    if (!el) return -1;
    const sections = el.querySelectorAll(".song-doc-section");
    if (!sections.length) return -1;
    const probe = el.getBoundingClientRect().top + el.clientHeight * 0.35;
    let idx = 0;
    sections.forEach((sec, i) => {
      if (sec.getBoundingClientRect().top <= probe) idx = i;
    });
    return idx;
  }

  function scheduleSectionReport() {
    if (sectionReportTimer) return;
    sectionReportTimer = window.setTimeout(() => {
      sectionReportTimer = null;
      if (Date.now() < suppressSectionReportUntil) return;
      const idx = currentSectionIndex();
      if (idx >= 0 && idx !== lastSectionReported) {
        lastSectionReported = idx;
        // Main channel reaches the Operator, which updates the active chip.
        SP.comms.post({ type: "SONG_POSITION", index: idx });
      }
    }, 120);
  }

  function broadcastScrollRatio(ratio) {
    const el = activeSlideEl();
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    if (max <= 0) return;
    const value = ratio == null ? el.scrollTop / max : ratio;
    const msg = { type: "SCROLL_SYNC", ratio: value };
    if (PREVIEW) SP.comms.post(msg);
    else SP.comms.previewPost(msg);
  }

  // Coalesce high-frequency trackpad wheel events into a single per-frame
  // scroll. Smooth-scrolling on every event restarts the animation and stutters,
  // so we accumulate the target and apply it once per animation frame.
  function flushWheelScroll() {
    wheelRaf = 0;
    const el = wheelPendingEl;
    if (!el) return;
    el.scrollTop = wheelTarget;
    if (wheelPendingMax > 0) broadcastScrollRatio(wheelTarget / wheelPendingMax);
  }

  function cancelWheelScroll() {
    if (wheelRaf) {
      window.cancelAnimationFrame(wheelRaf);
      wheelRaf = 0;
    }
    wheelPendingEl = null;
    wheelPendingMax = 0;
  }

  function queueWheelScroll(el, max, deltaY) {
    if (wheelTargetEl !== el) {
      wheelTargetEl = el;
      wheelTarget = el.scrollTop;
    }
    wheelTarget = Math.max(0, Math.min(max, wheelTarget + deltaY));
    wheelPendingEl = el;
    wheelPendingMax = max;
    if (!wheelRaf) wheelRaf = window.requestAnimationFrame(flushWheelScroll);
  }

  function stepVerse(dir) {
    const now = Date.now();
    if (now - verseStepAt < 450) return; // one verse per scroll gesture
    verseStepAt = now;
    SP.comms.post({ type: "VERSE_STEP", dir: dir >= 0 ? 1 : -1 });
  }

  // Up/Down (and SCROLL messages): scroll scripture text, or step to the
  // next / previous verse when the text fits or a boundary is reached.
  function navigateScroll(dir) {
    const el = activeSlideEl();
    const max = el ? el.scrollHeight - el.clientHeight : 0;
    if (activeContentType === "SCRIPTURE" && widgetMode === "none" && active) {
      const atTop = !el || el.scrollTop <= 1;
      const atBottom = !el || el.scrollTop >= max - 1;
      if (max > 0 && !(dir > 0 ? atBottom : atTop)) {
        scrollActiveSlide(dir);
        return;
      }
      stepVerse(dir);
      return;
    }
    scrollActiveSlide(dir);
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
    const card = document.querySelector('.flip-card[data-part="' + part + '"]');
    if (!card) return;
    const cur = card.dataset.value || "00";
    if (cur === value) return;
    card.dataset.value = value;

    const glyph = (leaf) => card.querySelector('.flip-card__glyph[data-leaf="' + leaf + '"]');
    const top = glyph("top");
    const bottom = glyph("bottom");
    const flipTop = glyph("fliptop");
    const flipBottom = glyph("flipbottom");

    // New top reveals immediately; outgoing top leaf carries the old value.
    if (top) top.textContent = value;
    if (flipTop) flipTop.textContent = cur;
    // Bottom leaf keeps the old value until the incoming leaf lands.
    if (bottom) bottom.textContent = cur;
    if (flipBottom) flipBottom.textContent = value;

    card.classList.remove("is-flipping");
    void card.offsetWidth;
    card.classList.add("is-flipping");

    if (card._flipTimer) window.clearTimeout(card._flipTimer);
    card._flipTimer = window.setTimeout(() => {
      if (bottom) bottom.textContent = value;
      card.classList.remove("is-flipping");
      card._flipTimer = null;
    }, 520);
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

  function startTimer(label, endMs) {
    widgetTimerLabel.textContent = label || "Timer";
    // Absolute end time so hiding/resuming never restarts the countdown.
    timerEnd = endMs != null ? Number(endMs) : timerEnd || Date.now();
    stopTimerTick();

    const render = () => {
      if (!timerEnd) return;
      const remain = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000));
      setFlipNum("th", String(Math.floor(remain / 60)).padStart(2, "0"));
      setFlipNum("tm", String(remain % 60).padStart(2, "0"));
      widgetTimer.classList.toggle("is-warning", remain <= 60 && remain > 0);
      if (remain <= 0) {
        stopTimerTick();
        timerEnd = null;
      }
    };

    // Align ticks to the absolute end (end - k*1000) so the Preview and the
    // Canvas render the same second at the same instant rather than drifting.
    const schedule = () => {
      const remaining = Math.max(0, timerEnd - Date.now());
      const delay = remaining % 1000 || 1000;
      timerId = window.setTimeout(() => {
        render();
        if (timerEnd) schedule();
      }, delay);
    };

    render();
    if (timerEnd) schedule();
  }

  function setStaticTimer(label, seconds) {
    widgetTimerLabel.textContent = label || "Timer";
    stopTimerTick();
    timerEnd = null;
    const remain = Math.max(0, Math.round(Number(seconds) || 0));
    setFlipNum("th", String(Math.floor(remain / 60)).padStart(2, "0"));
    setFlipNum("tm", String(remain % 60).padStart(2, "0"));
    widgetTimer.classList.toggle("is-warning", remain <= 60 && remain > 0);
  }

  function stopTimerTick() {
    if (timerId) window.clearTimeout(timerId);
    timerId = null;
  }

  function startHeartbeat() {
    if (heartbeatId || PREVIEW) return;
    heartbeatId = window.setInterval(
      () => SP.comms.post({ type: "HEARTBEAT", source: "canvas" }),
      2000
    );
  }

  function stopHeartbeat() {
    if (heartbeatId) {
      window.clearInterval(heartbeatId);
      heartbeatId = null;
    }
  }

  function toggleFullscreen() {
    // Prefer the native window (removes the OS title bar); the browser
    // Fullscreen API only fills the document inside the webview.
    if (SP.comms.isTauri()) {
      try {
        SP.comms.invoke("toggle_canvas_fullscreen").catch(() => {});
        return;
      } catch (e) {
        /* ignore */
      }
    }
    try {
      if (document.fullscreenElement) {
        document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen();
      }
    } catch (e) {
      /* ignore */
    }
  }

  function handle(msg) {
    switch (msg.type) {
      case "RENDER": {
        activeContentType = msg.contentType || "";
        renderMain(
          msg.mainText || "",
          msg.contentType === "LYRIC" ? "" : msg.title || "",
          msg.song || null
        );
        showLogo(false);
        break;
      }
      case "SONG_SECTION": {
        scrollToSection(msg.index, true);
        break;
      }
      case "SCROLL": {
        navigateScroll(msg.dir || 1);
        break;
      }
      case "SCROLL_SYNC": {
        applyScrollRatio(msg.ratio);
        break;
      }
      case "CANVAS_CLOSE": {
        // The Rust window is hidden (not destroyed) by the operator; just
        // stop reporting and blank the stage so it is ready to be reshown.
        stopHeartbeat();
        stopTimerTick();
        stopClockTick();
        setWidget("none");
        active = null;
        activeContentType = "";
        slideOld.classList.remove("show");
        slideNew.classList.remove("show");
        showLogo(true);
        SP.comms.post({ type: "GOODBYE", source: "canvas" });
        break;
      }
      case "TOGGLE_FULLSCREEN": {
        toggleFullscreen();
        break;
      }
      case "CLEAR": {
        setWidget("none");
        active = null;
        activeContentType = "";
        slideOld.classList.remove("show");
        slideNew.classList.remove("show");
        showLogo(true);
        break;
      }
      case "CLOCK":
        if (msg.visible) setWidget("clock");
        else if (widgetMode === "clock") {
          setWidget("none");
          showLogo(!active);
        }
        break;
      case "TIMER":
        setWidget("timer");
        startTimer(msg.label, msg.end != null ? msg.end : undefined);
        break;
      case "TIMER_SET":
        setWidget("timer");
        setStaticTimer(msg.label, msg.seconds);
        break;
      case "TIMER_HIDE":
        stopTimerTick();
        if (widgetMode === "timer") {
          setWidget("none");
          showLogo(!active);
        }
        break;
      case "TIMER_CLEAR":
        stopTimerTick();
        timerEnd = null;
        if (widgetMode === "timer") {
          setWidget("none");
          showLogo(!active);
        }
        break;
      case "LOGO":
        if (msg.dataUrl) logoImg.src = msg.dataUrl;
        else logoImg.removeAttribute("src");
        showLogo(widgetMode === "none" && !active);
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
          if (widgetMode !== "clock") setWidget("clock");
        } else if (msg.mode === "timer" && msg.timer) {
          setWidget("timer");
          if (msg.timer.end) startTimer(msg.timer.label, msg.timer.end);
          else setStaticTimer(msg.timer.label, msg.timer.seconds);
        } else if (msg.current && msg.current.type === "RENDER") {
          activeContentType = msg.current.contentType || "";
          const title = msg.current.contentType === "LYRIC" ? "" : msg.current.title || "";
          const text = msg.current.mainText || "";
          // Avoid re-rendering identical content (keeps scroll position on resync).
          if (!active || active.mainText !== text || active.title !== title) {
            renderMain(text, title, msg.current.song || null);
          }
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
      const logoData = await SP.store.getLogo();
      if (logoData) logoImg.src = logoData.dataUrl;
    } catch (e) {
      /* ignore */
    }
    // Show the church logo (if uploaded) or the app watermark while blank.
    showLogo(true);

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
      const requestState = () => {
        SP.comms.post({ type: "STATE_REQUEST" });
        reportSize();
      };
      window.addEventListener("resize", debounce(reportSize, 120));
      window.addEventListener("pagehide", () =>
        SP.comms.post({ type: "GOODBYE", source: "canvas" })
      );

      if (SP.comms.isTauri()) {
        // Desktop: liveness is decided by the operator purely from the canvas
        // window's visibility (Rust canvas_status). The canvas must NOT send
        // HELLO/heartbeat here, or the operator would flip to "End Live" at
        // launch even though nothing was opened. It only fetches state so it
        // can render whenever the operator shows it.
        window.addEventListener("load", requestState);
        window.addEventListener("focus", requestState);
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") requestState();
        });
        window.setInterval(() => {
          if (document.visibilityState === "visible") SP.comms.post({ type: "STATE_REQUEST" });
        }, 4000);
      } else {
        // Browser: HELLO + heartbeat drive liveness across windows.
        const resync = () => {
          SP.comms.post({ type: "HELLO", source: "canvas" });
          requestState();
        };
        window.setTimeout(resync, 300);
        window.addEventListener("load", resync);
        startHeartbeat();
        window.setInterval(() => {
          if (document.visibilityState === "visible") SP.comms.post({ type: "STATE_REQUEST" });
        }, 4000);
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") {
            startHeartbeat();
            resync();
          } else {
            stopHeartbeat();
          }
        });
        window.addEventListener("focus", resync);
        window.addEventListener("pageshow", (e) => {
          if (e.persisted) resync();
        });
      }
    }

    // The operator owns first-run bible seeding. Only fall back to seeding
    // here when the operator is not present (standalone browser canvas) and the
    // library is still empty, so the heavy parse never runs twice.
    SP.store
      .isBibleSeeded()
      .then((seeded) => {
        if (seeded) return;
        if (SP.comms.isTauri() || typeof BroadcastChannel !== "undefined") {
          // Operator/app window will handle it; avoid a duplicate parse.
          return;
        }
        return SP.store.ensureBibleSeed();
      })
      .catch(() => {});

    window.addEventListener("resize", debounce(refreshActiveStyle, 120));

    [slideOld, slideNew].forEach((s) =>
      s.addEventListener("scroll", scheduleSectionReport, { passive: true })
    );

    document.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "PageDown") {
        e.preventDefault();
        navigateScroll(1);
      } else if (e.key === "ArrowUp" || e.key === "PageUp") {
        e.preventDefault();
        navigateScroll(-1);
      } else if (e.key === "F11") {
        e.preventDefault();
        toggleFullscreen();
      }
    });

    document.addEventListener(
      "wheel",
      (e) => {
        const el = activeSlideEl();
        const max = el ? el.scrollHeight - el.clientHeight : 0;
        const down = e.deltaY > 0;

        // Scripture: scrolling past a boundary (or when the verse fits on
        // screen) moves to the next / previous verse.
        if (activeContentType === "SCRIPTURE" && widgetMode === "none" && active) {
          const atTop = !el || el.scrollTop <= 1;
          const atBottom = !el || el.scrollTop >= max - 1;
          if (max > 0 && !(down ? atBottom : atTop)) {
            e.preventDefault();
            queueWheelScroll(el, max, e.deltaY);
            return;
          }
          e.preventDefault();
          stepVerse(down ? 1 : -1);
          return;
        }

        if (!el || max <= 0) return;
        e.preventDefault();
        queueWheelScroll(el, max, e.deltaY);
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
