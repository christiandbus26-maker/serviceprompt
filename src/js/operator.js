(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const state = {
    tab: "songs",
    search: "",
    songs: [],
    plans: [],
    service: { id: null, name: "Today's Service", items: [] },
    selectedIndex: -1,
    songSectionIndex: 0,
    activeSong: null,
    activeScripture: null,
    live: false,
    lastBeat: 0,
    lastSent: null,
    preview: null,
    stagedKind: null,
    canvasShown: false,
    displayMode: "content",
    timer: { active: false, running: false, duration: 0, remaining: 0, end: null, label: "", tickId: null },
    translations: [],
    importPath: null,
    importFileName: null,
    songEditContext: null,
    logo: null
  };

  let confirmResolve = null;
  let choiceResolve = null;

  function toast(message, type) {
    const wrap = $("toast-wrap");
    if (!wrap) return;
    const el = document.createElement("div");
    el.className = "toast " + (type || "");
    const iconName = type === "err" ? "circle-x" : type === "ok" ? "check" : "info-circle";
    const LIFE = 2800;
    el.style.setProperty("--toast-ms", LIFE + "ms");
    el.innerHTML =
      '<span class="toast__icon">' +
      '<svg class="toast__ring" viewBox="0 0 36 36" aria-hidden="true">' +
      '<circle class="toast__ring-track" cx="18" cy="18" r="16"></circle>' +
      '<circle class="toast__ring-fill" cx="18" cy="18" r="16"></circle>' +
      "</svg>" +
      '<span class="icon" data-icon="' + iconName + '"></span>' +
      "</span>" +
      '<span class="toast__msg">' + esc(message) + "</span>";
    wrap.appendChild(el);
    SP.icons.inject(el);
    window.setTimeout(() => {
      el.classList.add("leaving");
      window.setTimeout(() => el.remove(), 210);
    }, LIFE);
  }

  function openModalById(id) {
    document.querySelectorAll(".modal-overlay.open").forEach((m) => m.classList.remove("open"));
    $(id).classList.add("open");
  }

  function closeModals() {
    const confirmOpen = $("confirm-modal").classList.contains("open");
    const choiceOpen = $("choice-modal").classList.contains("open");
    document.querySelectorAll(".modal-overlay.open").forEach((m) => m.classList.remove("open"));
    if (confirmOpen) resolveConfirm(false);
    if (choiceOpen) resolveChoice(null);
  }

  function confirmDialog(message, title) {
    $("confirm-title").textContent = title || "Confirm";
    $("confirm-message").textContent = message;
    openModalById("confirm-modal");
    return new Promise((resolve) => {
      confirmResolve = resolve;
    });
  }

  function resolveConfirm(val) {
    if (confirmResolve) {
      const r = confirmResolve;
      confirmResolve = null;
      r(val);
    }
  }

  // Resolves with "override", "skip", or null (cancel).
  function choiceDialog(message, title) {
    $("choice-title").textContent = title || "Choose an action";
    $("choice-message").textContent = message;
    openModalById("choice-modal");
    return new Promise((resolve) => {
      choiceResolve = resolve;
    });
  }

  function resolveChoice(val) {
    if (choiceResolve) {
      const r = choiceResolve;
      choiceResolve = null;
      r(val);
    }
  }

  function currentSettings() {
    return window.__spSettings || SP.settings.DEFAULTS;
  }

  async function reloadSettings() {
    window.__spSettings = await SP.settings.load();
    return window.__spSettings;
  }

  function applyTheme() {
    SP.settings.applyTheme(currentSettings());
  }

  /* ---------- Live status ---------- */

  function updateLiveBadge() {
    const badge = $("live-badge");
    badge.classList.toggle("badge-live", state.live);
    badge.classList.toggle("badge-offline", !state.live);
    $("live-label").textContent = state.live ? "Live" : "Offline";
  }

  async function refreshLive() {
    // A backgrounded/unfocused canvas can have its heartbeat timer throttled,
    // so do not treat a short gap as a disconnect while its window is open.
    const prev = state.live;
    const fresh = state.lastBeat > 0 && Date.now() - state.lastBeat < 30000;
    if (SP.comms.isTauri()) {
      try {
        // Window visibility is the source of truth in the desktop app, so a
        // hidden (ended) canvas reports Offline even if a stale beat arrived.
        state.live = await SP.comms.canvasStatus();
      } catch (e) {
        state.live = fresh;
      }
    } else {
      state.live = fresh || SP.comms.hasCanvasWindow();
    }
    updateLiveBadge();
    updateLiveButton();
    if (state.live !== prev && SP.op.renderNowShowing) SP.op.renderNowShowing();
  }

  async function goLive() {
    state.lastSent = null;
    state.canvasShown = false;
    state.displayMode = "content";
    await SP.comms.openCanvas();
    if (SP.comms.isTauri()) {
      state.live = await SP.comms.canvasStatus();
    } else {
      state.live = true;
    }
    SP.comms.post({ type: "CLEAR" });
    updateClockButtonLabel();
    updateTimerButton();
    updateLiveBadge();
    updateLiveButton();
    SP.op.renderNowShowing();
  }

  async function endLive() {
    await SP.comms.closeCanvas();
    state.live = false;
    state.lastBeat = 0;
    state.canvasShown = false;
    state.displayMode = "content";
    state.lastSent = null;
    updateLiveBadge();
    updateLiveButton();
    SP.op.renderNowShowing();
    toast("Canvas closed", "ok");
  }

  function updateLiveButton() {
    const btn = $("btn-go-live");
    const label = $("go-live-label");
    const icon = $("go-live-icon");
    const live = state.live;
    btn.classList.toggle("btn-clear-canvas", live);
    const text = live ? "End Live" : "Go Live";
    if (label.textContent !== text) label.textContent = text;
    const name = live ? "device-desktop-cancel" : "player-play";
    if (icon.getAttribute("data-icon") !== name) {
      icon.setAttribute("data-icon", name);
      SP.icons.inject(btn);
    }
  }

  function onGoLiveClick() {
    if (state.live) endLive();
    else goLive();
  }

  /* ---------- Settings ---------- */

  async function saveSettings(patch, broadcast) {
    const s = await SP.settings.update(patch);
    window.__spSettings = s;
    applyTheme();
    if (broadcast) {
      SP.comms.post({ type: "SETTINGS", settings: s });
    }
    if (SP.op.pushPreviewSettings) SP.op.pushPreviewSettings();
    SP.op.updatePreviewZone();
    return s;
  }

  /* ---------- Clock & timer ---------- */

  function updateClockButtonLabel() {
    $("clock-label").textContent =
      state.stagedKind === "clock" ? "Remove Clock from Preview" : "Add Clock to Preview";
  }

  function toggleClock() {
    SP.op.stageClock();
  }

  function updateTimerButton() {
    const btn = $("btn-timer");
    const runBtn = $("btn-timer-run");
    const resetBtn = $("btn-timer-reset");
    const stopBtn = $("btn-timer-stop");
    const active = state.timer.active;
    const running = state.timer.running;

    $("timer-btn-label").textContent = "Create Timer";
    btn.classList.toggle("btn-timer-running", active);

    [runBtn, resetBtn, stopBtn].forEach((el) => {
      if (el) el.style.display = active ? "inline-flex" : "none";
    });

    if (!active) return;

    let runLabel = "Start Timer";
    if (running) runLabel = "Pause Timer";
    else if ((state.timer.remaining || 0) > 0 && state.timer.remaining < state.timer.duration) {
      runLabel = "Resume Timer";
    }
    const runLabelEl = $("timer-run-label");
    if (runLabelEl) runLabelEl.textContent = runLabel;
    const icon = $("timer-run-icon");
    if (icon) {
      const name = running ? "player-pause" : "player-play";
      if (icon.getAttribute("data-icon") !== name) {
        icon.setAttribute("data-icon", name);
        SP.icons.inject(runBtn);
      }
    }
  }

  function timerSecondsLeft() {
    if (state.timer.running && state.timer.end) {
      return Math.max(0, Math.ceil((state.timer.end - Date.now()) / 1000));
    }
    return Math.max(0, Math.round(state.timer.remaining || 0));
  }

  function timerPayload() {
    return state.timer.running
      ? { type: "TIMER", label: state.timer.label, end: state.timer.end }
      : { type: "TIMER_SET", label: state.timer.label, seconds: timerSecondsLeft() };
  }

  function pushTimer() {
    if (state.stagedKind === "timer") SP.comms.previewPost(timerPayload());
    if (state.displayMode === "timer") SP.comms.post(timerPayload());
  }

  function startTimerTick() {
    if (state.timer.tickId) window.clearInterval(state.timer.tickId);
    state.timer.tickId = window.setInterval(() => {
      if (!state.timer.running) return;
      if (Date.now() >= state.timer.end) {
        timerReachedZero();
        return;
      }
      if (state.displayMode === "timer") {
        SP.op.renderNowShowing();
      }
      SP.op.updatePreviewZone();
    }, 1000);
  }

  function timerReachedZero() {
    if (state.timer.tickId) window.clearInterval(state.timer.tickId);
    state.timer.tickId = null;
    state.timer.running = false;
    state.timer.end = null;
    state.timer.remaining = 0;
    SP.comms.previewPost({ type: "TIMER_SET", label: state.timer.label, seconds: 0 });
    if (state.displayMode === "timer") {
      SP.comms.post({ type: "TIMER_SET", label: state.timer.label, seconds: 0 });
      SP.op.renderNowShowing();
    }
    updateTimerButton();
    toast("Timer finished", "ok");
  }

  // "Add to Preview": create the timer without starting the countdown.
  function addTimerToPreview() {
    const minutes = Number($("timer-minutes").value) || 0;
    const seconds = Number($("timer-seconds").value) || 0;
    const total = minutes * 60 + seconds;
    if (total <= 0) {
      toast("Timer needs a duration", "err");
      return;
    }
    state.timer = {
      active: true,
      running: false,
      duration: total,
      remaining: total,
      end: null,
      label: $("timer-label").value.trim() || "Timer",
      tickId: null
    };
    state.stagedKind = "timer";
    SP.comms.previewPost(timerPayload());
    updateTimerButton();
    updateClockButtonLabel();
    SP.op.updatePreviewZone();
    closeModals();
    toast("Timer added to preview", "ok");
  }

  function startTimerRun() {
    if (!state.timer.active || state.timer.running) return;
    if (!state.timer.remaining || state.timer.remaining <= 0) {
      state.timer.remaining = state.timer.duration;
    }
    state.timer.running = true;
    state.timer.end = Date.now() + state.timer.remaining * 1000;
    state.stagedKind = "timer";
    pushTimer();
    startTimerTick();
    updateTimerButton();
    updateClockButtonLabel();
    if (state.displayMode === "timer") {
      SP.op.renderNowShowing();
    }
    toast("Timer started", "ok");
  }

  function pauseTimerRun() {
    if (!state.timer.active || !state.timer.running) return;
    state.timer.remaining = Math.max(0, Math.ceil((state.timer.end - Date.now()) / 1000));
    state.timer.running = false;
    state.timer.end = null;
    if (state.timer.tickId) window.clearInterval(state.timer.tickId);
    state.timer.tickId = null;
    state.stagedKind = "timer";
    pushTimer();
    updateTimerButton();
    updateClockButtonLabel();
    if (state.displayMode === "timer") {
      SP.op.renderNowShowing();
    }
    toast("Timer paused", "ok");
  }

  function resetTimer() {
    if (!state.timer.active) return;
    if (state.timer.tickId) window.clearInterval(state.timer.tickId);
    state.timer.tickId = null;
    state.timer.running = false;
    state.timer.end = null;
    state.timer.remaining = state.timer.duration;
    state.stagedKind = "timer";
    pushTimer();
    updateTimerButton();
    updateClockButtonLabel();
    if (state.displayMode === "timer") {
      SP.op.renderNowShowing();
    }
    toast("Timer reset", "ok");
  }

  function stopTimer() {
    if (!state.timer.active) return;
    if (state.timer.tickId) window.clearInterval(state.timer.tickId);
    state.timer = { active: false, running: false, duration: 0, remaining: 0, end: null, label: "", tickId: null };
    // Stop the timer and leave both the Preview Canvas and the Canvas cleared.
    SP.comms.previewPost({ type: "TIMER_CLEAR" });
    SP.comms.post({ type: "TIMER_CLEAR" });
    SP.comms.previewPost({ type: "CLEAR" });
    SP.comms.post({ type: "CLEAR" });
    state.preview = null;
    state.stagedKind = null;
    state.displayMode = "content";
    state.canvasShown = false;
    state.lastSent = null;
    SP.op.renderNowShowing();
    if (SP.op.updateNowMatch) SP.op.updateNowMatch();
    updateTimerButton();
    updateClockButtonLabel();
    updateLiveButton();
    SP.op.updatePreviewZone();
    toast("Timer stopped", "ok");
  }

  function toggleTimer() {
    openModalById("timer-modal");
  }

  /* ---------- Clear actions ---------- */

  function clearCanvas() {
    // Clearing the canvas hides whatever is displayed but must not reset a
    // running timer; its end time is preserved so it can be shown again.
    if (state.displayMode === "clock") SP.comms.post({ type: "CLOCK", visible: false });
    SP.comms.post({ type: "CLEAR" });
    state.canvasShown = false;
    state.lastSent = null;
    state.displayMode = "content";
    SP.op.renderNowShowing();
    updateShortcutLabels();
    updateTimerButton();
    updateClockButtonLabel();
    updateLiveButton();
    toast("Canvas cleared", "ok");
  }

  function clearCanvasOnly() {
    clearCanvas();
  }

  

  /* ---------- Hotkeys ---------- */

  function isTypingTarget(e) {
    const t = e.target;
    return (
      t &&
      (t.tagName === "INPUT" ||
        t.tagName === "TEXTAREA" ||
        t.tagName === "SELECT" ||
        t.isContentEditable)
    );
  }

  function bindHotkeys() {
    document.addEventListener("keydown", (e) => {
      const anyOpen = document.querySelector(".modal-overlay.open");
      if (e.key === "Escape") {
        if (anyOpen) {
          closeModals();
          return;
        }
      }
      if (isTypingTarget(e) && e.key !== "Escape") return;

      if (e.key === "?") {
        openModalById("help-modal");
      } else if (e.key === "F5") {
        e.preventDefault();
        clearCanvasOnly();
      } else if (e.key === "F11") {
        e.preventDefault();
        if (SP.comms.isTauri()) {
          SP.comms.invoke("toggle_canvas_fullscreen").catch(() => {});
        } else {
          SP.comms.post({ type: "TOGGLE_FULLSCREEN" });
        }
      } else if (e.key.toLowerCase() === "c" && !e.ctrlKey && !e.metaKey) {
        toggleClock();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        onGoLiveClick();
      } else if (e.key === "Enter") {
        e.preventDefault();
        SP.op.commitPreview();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        SP.op.scrollLyrics(1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        SP.op.scrollLyrics(-1);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const dir = e.key === "ArrowRight" ? 1 : -1;
        if (isScriptureContext()) SP.op.cycleVerse(dir);
        else SP.op.cycleSection(dir);
      }
    });
  }

  /* ---------- Tabs ---------- */

  function isScriptureContext() {
    // Prefer what is actually being presented (e.g. a scripture from the Plan),
    // then fall back to the active tab.
    const liveType =
      state.lastSent && state.displayMode === "content" ? state.lastSent.contentType : null;
    const stagedType =
      state.preview && state.preview.payload ? state.preview.payload.contentType : null;
    const type = liveType || stagedType;
    if (type) return type === "SCRIPTURE";
    return state.tab === "scripture";
  }

  function updateShortcutLabels() {
    const scripture = isScriptureContext();
    const scroll = $("sc-scroll");
    const cycle = $("sc-cycle");
    if (scroll) scroll.textContent = scripture ? "Scroll Scripture" : "Scroll lyrics";
    if (cycle) cycle.textContent = scripture ? "Prev / Next Verse" : "Cycle song section";
    const hs = $("sc-help-scroll");
    const hc = $("sc-help-cycle");
    if (hs) hs.textContent = scripture ? "Scroll scripture that overflows the viewport" : "Scroll lyrics that overflow the viewport";
    if (hc) hc.textContent = scripture ? "Go to the previous / next verse" : "Cycle sections of the selected song";
  }

  function switchTab(tab) {
    state.tab = tab;
    document.querySelectorAll(".tabs .tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.tab === tab);
    });
    SP.op.renderTab(tab);
    updateShortcutLabels();
  }

  /* ---------- Incoming ---------- */

  function postStateResponse() {
    SP.comms.post({
      type: "STATE_RESPONSE",
      mode: state.displayMode,
      settings: currentSettings(),
      logo: state.logo,
      timer:
        state.displayMode === "timer" && state.timer.active
          ? {
              label: state.timer.label,
              end: state.timer.running ? state.timer.end : null,
              seconds: state.timer.remaining
            }
          : null,
      current:
        state.lastSent && state.displayMode === "content"
          ? {
              type: "RENDER",
              contentType: state.lastSent.contentType,
              title: state.lastSent.title,
              mainText: state.lastSent.mainText,
              nextText: state.lastSent.nextText,
              song:
                state.lastSent.ctx && state.lastSent.ctx.kind === "song"
                  ? state.lastSent.ctx.song
                  : null
            }
          : null
    });
  }

  function handleIncoming(msg) {
    if (msg.type === "HELLO" && msg.source === "canvas") {
      state.lastBeat = Date.now();
      // On desktop, liveness is decided from the window's visibility
      // (canvas_status), not by the canvas announcing itself.
      if (!SP.comms.isTauri()) {
        state.live = true;
        updateLiveBadge();
        updateLiveButton();
      }
      reloadSettings().then(postStateResponse);
    } else if (msg.type === "HEARTBEAT" && msg.source === "canvas") {
      state.lastBeat = Date.now();
      if (!SP.comms.isTauri() && !state.live) {
        state.live = true;
        updateLiveBadge();
        updateLiveButton();
      }
    } else if (msg.type === "GOODBYE" && msg.source === "canvas") {
      state.lastBeat = 0;
      state.live = false;
      updateLiveBadge();
      updateLiveButton();
    } else if (msg.type === "SONG_POSITION") {
      if (SP.op.setActiveSection) SP.op.setActiveSection(msg.index);
    } else if (msg.type === "VERSE_STEP") {
      if (SP.op.cycleVerse && Date.now() - (state.lastVerseStep || 0) > 300) {
        state.lastVerseStep = Date.now();
        SP.op.cycleVerse(msg.dir);
      }
    } else if (msg.type === "CANVAS_SIZE" && msg.source === "canvas") {
      if (SP.op.setCanvasSize) SP.op.setCanvasSize(msg.width, msg.height);
    } else if (msg.type === "STATE_REQUEST") {
      reloadSettings().then(postStateResponse);
    }
  }

  /* ---------- Init ---------- */

  function setLoadingText(text) {
    const el = $("loading-text");
    if (el && text) el.textContent = text;
  }

  function hideLoading() {
    const el = $("loading-screen");
    if (el) el.hidden = true;
  }

  function setLoadingProgress(pct, text) {
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    const fill = $("loading-fill");
    if (fill) fill.style.width = p + "%";
    const pctEl = $("loading-percent");
    if (pctEl) pctEl.textContent = p + "%";
    if (text != null) setLoadingText(text);
  }

  // Seeding can report progress before the Scripture section is rendered, so
  // keep the latest snapshot and replay it when the bar first appears.
  let scriptureSeed = { active: false, value: 0, text: "Loading translations...", state: "loading" };
  let scriptureSeedHideTimer = null;

  let scriptureSeedPaintQueued = false;

  function paintScriptureSeed() {
    if (!SP.op.showScriptureLoading) return;
    SP.op.showScriptureLoading({
      value: scriptureSeed.value,
      text: scriptureSeed.text,
      state: scriptureSeed.state
    });
  }

  // Coalesce bursts of progress reports into one paint per frame so the bar
  // visibly advances during seeding instead of only on tab switches.
  function queueScriptureSeedPaint() {
    if (scriptureSeedPaintQueued) return;
    scriptureSeedPaintQueued = true;
    const flush = () => {
      scriptureSeedPaintQueued = false;
      paintScriptureSeed();
    };
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(flush);
    } else {
      window.setTimeout(flush, 16);
    }
  }

  function scriptureSectionVisible() {
    return state.tab === "scripture";
  }

  function finishScriptureSeed(stateName, text) {
    scriptureSeed.active = false;
    scriptureSeed.value = 1;
    scriptureSeed.state = stateName;
    scriptureSeed.text = text;
    paintScriptureSeed();
    // Keep the finished bar in view only when the operator is on Scripture;
    // otherwise clear it so returning to the section shows a clean picker.
    if (!scriptureSectionVisible()) {
      if (SP.op.showScriptureLoading) SP.op.showScriptureLoading(null);
      return;
    }
    if (scriptureSeedHideTimer) window.clearTimeout(scriptureSeedHideTimer);
    scriptureSeedHideTimer = window.setTimeout(() => {
      if (scriptureSeed.active) return;
      if (SP.op.showScriptureLoading) SP.op.showScriptureLoading(null);
    }, stateName === "error" ? 6000 : 2200);
  }

  async function seedBiblesInBackground() {
    if (scriptureSeed.active) return;
    if (scriptureSeedHideTimer) {
      window.clearTimeout(scriptureSeedHideTimer);
      scriptureSeedHideTimer = null;
    }
    scriptureSeed = { active: true, value: 0, text: "Loading translations...", state: "loading" };
    paintScriptureSeed();
    try {
      await SP.store.ensureBibleSeed((value, text, meta) => {
        if (!scriptureSeed.active) return;
        const next = meta && typeof meta.overall === "number" ? meta.overall : value;
        scriptureSeed.value = Math.max(scriptureSeed.value, Math.min(1, next || 0));
        if (text) scriptureSeed.text = text;
        queueScriptureSeedPaint();
      });
      await SP.op.loadTranslations();
      if (SP.op.resetScripturePickers) await SP.op.resetScripturePickers();
      finishScriptureSeed("ready", "Bible library ready");
      if (!scriptureSectionVisible()) toast("Bible library ready", "ok");
    } catch (e) {
      console.warn("bible seed skipped", e);
      finishScriptureSeed("error", "Bible library failed to load");
      if (!scriptureSectionVisible()) toast("Bible library failed to load", "err");
    }
  }

  async function init() {
    try {
      // Wire the UI immediately so icons/buttons render and respond without
      // waiting for data or first-run seeding. bindEvents/hotkeys and icon
      // injection do not depend on any async data.
      bindEvents();
      bindHotkeys();
      SP.icons.inject(document);
      state.displayMode = "content";
      updateClockButtonLabel();
      updateTimerButton();
      updateLiveButton();
      SP.op.populateBooks();
      SP.op.renderTab("songs");
      updateShortcutLabels();

      setLoadingProgress(3, "Loading settings...");
      await reloadSettings();
      applyTheme();

      // Paint the progress bar before any heavy first-run work.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      // Check seed state up front but do NOT block startup on parsing bibles.
      // Seeding 11+ translations is heavy; run it in the background after the
      // app is interactive instead of gating the loading screen.
      let seedPending = false;
      try {
        const flag = await SP.store.isBibleSeeded();
        seedPending = !flag;
      } catch (e) {
        seedPending = true;
      }

      setLoadingProgress(82, "Loading translations...");
      await SP.op.loadTranslations();
      if (SP.op.resetScripturePickers) await SP.op.resetScripturePickers();
      setLoadingProgress(90, "Loading song library...");
      await SP.op.loadSongs();
      setLoadingProgress(96, "Loading logo...");
      try {
        const logo = await SP.store.getLogo();
        if (logo) state.logo = logo.dataUrl;
      } catch (e) {
        /* ignore */
      }

      SP.comms.onMessage(handleIncoming);
      if (SP.comms.isTauri()) {
        try {
          window.__TAURI__.event.listen("canvas-status", (e) => {
            state.live = !!e.payload;
            updateLiveBadge();
            updateLiveButton();
          });
        } catch (err) {
          /* ignore */
        }
      }

      SP.op.renderTab("songs");
      updateShortcutLabels();
      SP.op.renderSetlist();
      SP.op.renderUpNext();
      SP.op.renderPlans();
      SP.op.updatePreviewZone();
      SP.op.renderNowShowing();
      refreshLive();
      window.setTimeout(() => SP.comms.post({ type: "HELLO", source: "operator" }), 300);
      window.setInterval(refreshLive, 4000);
      window.addEventListener("focus", refreshLive);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") refreshLive();
      });

      try {
        const last = await SP.store.db.services.orderBy("updatedAt").last();
        if (last) {
          state.service = { id: last.id, name: last.name || "Today's Service", items: last.items || [] };
          SP.op.setPlanTitle(state.service.name);
          SP.op.renderSetlist();
          SP.op.renderUpNext();
          SP.op.renderPlans();
        }
      } catch (e) {
        /* ignore */
      }

      postStateResponse();
      if (SP.op.pushPreviewSettings) SP.op.pushPreviewSettings();
      setLoadingProgress(100, "Ready");

      if (seedPending) {
        // First run: parse and store the bundled bibles in the background so
        // the operator is usable immediately. The Scripture section shows a
        // progress bar while this runs; a toast is only used when the operator
        // is not on that section so they still get a confirmation.
        window.setTimeout(() => seedBiblesInBackground(), 300);
      }
    } catch (e) {
      console.error("startup error", e);
    } finally {
      // Brief pause so the completed bar is visible before dismissal.
      await new Promise((resolve) => setTimeout(resolve, 150));
      hideLoading();
    }
  }

  /* ---------- Events ---------- */

  function bindEvents() {
    $("btn-go-live").addEventListener("click", onGoLiveClick);
    $("btn-send-canvas").addEventListener("click", () => SP.op.commitPreview());
    $("btn-clear-canvas").addEventListener("click", clearCanvas);
    $("btn-clear-preview").addEventListener("click", () => SP.op.clearPreview());
    $("btn-clock").addEventListener("click", toggleClock);
    $("btn-timer").addEventListener("click", toggleTimer);
    $("btn-timer-run").addEventListener("click", () => {
      if (state.timer.running) pauseTimerRun();
      else startTimerRun();
    });
    $("btn-timer-reset").addEventListener("click", resetTimer);
    $("btn-timer-stop").addEventListener("click", stopTimer);
    $("btn-timer-start").addEventListener("click", addTimerToPreview);

    $("btn-settings").addEventListener("click", SP.op.openSettingsModal);
    $("btn-help").addEventListener("click", () => openModalById("help-modal"));

    document.querySelectorAll(".tabs .tab").forEach((tab) => {
      tab.addEventListener("click", () => switchTab(tab.dataset.tab));
    });

    $("lib-search").addEventListener("input", (e) => {
      state.search = e.target.value;
      SP.op.renderLibrary();
    });

    $("btn-new-item").addEventListener("click", SP.op.onFooterNew);
    $("btn-import-item").addEventListener("click", SP.op.onFooterImport);
    $("btn-export-item").addEventListener("click", SP.op.onFooterExport);

    $("btn-import-pick").addEventListener("click", SP.op.pickImportFile);
    $("btn-import-start").addEventListener("click", SP.op.startImport);

    $("btn-new-plan").addEventListener("click", () => SP.op.openPlanModal(null));
    $("btn-import-plan").addEventListener("click", SP.op.importPlan);
    $("btn-export-plans").addEventListener("click", SP.op.exportAllPlans);

    $("btn-scripture-preview").addEventListener("click", SP.op.scripturePreview);
    $("btn-scripture-send").addEventListener("click", SP.op.scriptureSend);
    $("btn-note-send").addEventListener("click", SP.op.noteSend);

    $("btn-add-section").addEventListener("click", SP.op.addSection);
    $("btn-song-save").addEventListener("click", () => SP.op.saveSongFromModal("save"));
    $("btn-song-save-new").addEventListener("click", () => SP.op.saveSongFromModal("new"));
    $("btn-song-service-only").addEventListener("click", () => SP.op.saveSongFromModal("serviceonly"));

    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.addEventListener("click", closeModals);
    });
    $("confirm-ok").addEventListener("click", () => {
      resolveConfirm(true);
      closeModals();
    });
    $("choice-skip").addEventListener("click", () => {
      resolveChoice("skip");
      closeModals();
    });
    $("choice-override").addEventListener("click", () => {
      resolveChoice("override");
      closeModals();
    });

    document.querySelectorAll(".modal-overlay").forEach((ov) => {
      ov.addEventListener("mousedown", (e) => {
        ov._downOnSelf = e.target === ov;
      });
      ov.addEventListener("click", (e) => {
        if (ov._downOnSelf && e.target === ov) closeModals();
        ov._downOnSelf = false;
      });
    });

    $("btn-logo-upload").addEventListener("click", SP.op.uploadLogo);
    $("btn-logo-remove").addEventListener("click", SP.op.removeLogo);
    $("btn-backup-export").addEventListener("click", SP.op.exportBackup);
    $("btn-backup-import").addEventListener("click", SP.op.importBackup);

    $("set-font-size").addEventListener("input", () => SP.op.syncSettingsControls());
    $("set-line-height").addEventListener("input", () => SP.op.syncSettingsControls());
    $("set-margin").addEventListener("input", () => SP.op.syncSettingsControls());
    $("set-accent").addEventListener("input", () => SP.op.applySettingsFromControls());
    $("set-text-color").addEventListener("input", () => SP.op.applySettingsFromControls());
    $("set-canvas-bg").addEventListener("input", () => SP.op.applySettingsFromControls());
    document.querySelectorAll("#set-alignment button").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("#set-alignment button").forEach((x) => x.classList.toggle("active", x === b));
        SP.op.applySettingsFromControls();
      });
    });
    document.querySelectorAll("#set-weight button").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("#set-weight button").forEach((x) => x.classList.toggle("active", x === b));
        SP.op.applySettingsFromControls();
      });
    });
    ["set-font-family", "set-font-size", "set-line-height", "set-margin", "set-animations"].forEach((id) => {
      const el = $(id);
      const evt = el.tagName === "INPUT" && el.type === "checkbox" ? "change" : "input";
      el.addEventListener(evt, () => SP.op.applySettingsFromControls());
    });
    document.querySelectorAll("#accent-swatches .accent-swatch").forEach((sw) => {
      sw.addEventListener("click", () => SP.op.applyAccentChoice(sw.dataset.accent));
    });
    document.querySelectorAll("#text-swatches .accent-swatch").forEach((sw) => {
      sw.addEventListener("click", () => SP.op.applyTextColorChoice(sw.dataset.color));
    });
    document.querySelectorAll("#bg-swatches .accent-swatch").forEach((sw) => {
      sw.addEventListener("click", () => SP.op.applyBgChoice(sw.dataset.bg));
    });
  }

  window.SP = window.SP || {};
  window.SP.op = {
    state,
    $,
    esc,
    toast,
    openModalById,
    closeModals,
    confirmDialog,
    choiceDialog,
    currentSettings,
    reloadSettings,
    applyTheme,
    saveSettings,
    updateLiveBadge,
    refreshLive,
    switchTab,
    updateShortcutLabels,
    getScriptureSeed: () => scriptureSeed,
    goLive,
    updateLiveButton,
    clearCanvas,
    toggleClock,
    updateClockButtonLabel,
    addTimerToPreview,
    startTimerRun,
    pauseTimerRun,
    resetTimer,
    stopTimer,
    updateTimerButton,
    clearCanvasOnly
  };

  // Run init only after all sibling module scripts (operator-library,
  // operator-service, operator-plans, operator-utils) have executed, since
  // init wires the UI synchronously before awaiting.
  if (document.readyState === "complete") {
    init();
  } else {
    window.addEventListener("load", init, { once: true });
  }
})();
