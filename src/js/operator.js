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
    live: false,
    lastSent: null,
    preview: null,
    canvasShown: false,
    displayMode: "content",
    timer: { active: false, end: null, label: "", tickId: null },
    translations: [],
    importPath: null,
    importFileName: null,
    songEditContext: null,
    logo: null
  };

  let confirmResolve = null;

  function toast(message, type) {
    const wrap = $("toast-wrap");
    const el = document.createElement("div");
    el.className = "toast " + (type || "");
    el.innerHTML =
      '<span class="icon" data-icon="' +
      (type === "err" ? "circle-x" : type === "ok" ? "check" : "info-circle") +
      '"></span><span>' +
      esc(message) +
      "</span>";
    wrap.appendChild(el);
    SP.icons.inject(el);
    window.setTimeout(() => {
      el.classList.add("leaving");
      window.setTimeout(() => el.remove(), 260);
    }, 2600);
  }

  function openModalById(id) {
    document.querySelectorAll(".modal-overlay.open").forEach((m) => m.classList.remove("open"));
    $(id).classList.add("open");
  }

  function closeModals() {
    const confirmOpen = $("confirm-modal").classList.contains("open");
    document.querySelectorAll(".modal-overlay.open").forEach((m) => m.classList.remove("open"));
    if (confirmOpen) resolveConfirm(false);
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
    if (SP.comms.isTauri()) {
      try {
        state.live = await SP.comms.canvasStatus();
      } catch (e) {
        /* keep */
      }
    }
    updateLiveBadge();
  }

  async function goLive() {
    await SP.comms.openCanvas();
    if (SP.comms.isTauri()) {
      state.live = await SP.comms.canvasStatus();
    } else {
      state.live = true;
    }
    updateLiveBadge();
    updateLiveButton();
  }

  function canvasIsShowing() {
    if (state.displayMode === "clock") return true;
    if (state.timer.active) return true;
    return state.canvasShown;
  }

  function updateLiveButton() {
    const showing = canvasIsShowing();
    const btn = $("btn-go-live");
    const label = $("go-live-label");
    const icon = $("go-live-icon");
    btn.classList.toggle("btn-clear-canvas", showing);
    const text = showing ? "Clear Canvas" : "Go Live";
    if (label.textContent !== text) label.textContent = text;
    const name = showing ? "square" : "player-play";
    if (icon.getAttribute("data-icon") !== name) {
      icon.setAttribute("data-icon", name);
      SP.icons.inject(btn);
    }
  }

  async function onGoLiveClick() {
    if (canvasIsShowing()) clearCanvas();
    else await goLive();
  }

  /* ---------- Settings ---------- */

  async function saveSettings(patch, broadcast) {
    const s = await SP.settings.update(patch);
    window.__spSettings = s;
    applyTheme();
    if (broadcast) {
      SP.comms.post({ type: "SETTINGS", settings: s });
    }
    SP.op.updatePreviewZone();
    return s;
  }

  /* ---------- Clock & timer ---------- */

  function updateClockButtonLabel() {
    $("clock-label").textContent = state.displayMode === "clock" ? "Hide Clock" : "Show Clock";
  }

  function toggleClock() {
    const next = state.displayMode !== "clock";
    state.displayMode = next ? "clock" : "content";
    SP.settings.update({ showClock: next });
    SP.comms.post({ type: "CLOCK", visible: next });
    updateClockButtonLabel();
    updateLiveButton();
    SP.op.updatePreviewZone();
  }

  function updateTimerButton() {
    const btn = $("btn-timer");
    $("timer-btn-label").textContent = state.timer.active ? "Stop Timer" : "Create Timer";
    btn.classList.toggle("btn-timer-running", state.timer.active);
  }

  function startTimerTick() {
    if (state.timer.tickId) window.clearInterval(state.timer.tickId);
    state.timer.tickId = window.setInterval(() => {
      if (!state.timer.active) return;
      if (Date.now() >= state.timer.end) {
        stopTimer(true);
        return;
      }
      SP.op.updatePreviewZone();
    }, 1000);
  }

  function startTimer() {
    const minutes = Number($("timer-minutes").value) || 0;
    const seconds = Number($("timer-seconds").value) || 0;
    const total = minutes * 60 + seconds;
    if (total <= 0) {
      toast("Timer needs a duration", "err");
      return;
    }
    state.timer = {
      active: true,
      end: Date.now() + total * 1000,
      label: $("timer-label").value.trim() || "Timer",
      tickId: state.timer.tickId
    };
    state.displayMode = "timer";
    SP.comms.post({ type: "TIMER", label: state.timer.label, seconds: total });
    startTimerTick();
    updateTimerButton();
    updateLiveButton();
    SP.op.updatePreviewZone();
    closeModals();
    toast("Timer started", "ok");
  }

  function stopTimer(auto) {
    if (state.timer.tickId) window.clearInterval(state.timer.tickId);
    state.timer = { active: false, end: null, label: "", tickId: null };
    SP.comms.post({ type: "TIMER_CLEAR" });
    if (state.displayMode === "timer") state.displayMode = "content";
    updateTimerButton();
    updateClockButtonLabel();
    updateLiveButton();
    SP.op.updatePreviewZone();
    if (!auto) toast("Timer stopped", "ok");
  }

  function toggleTimer() {
    if (state.timer.active) stopTimer(false);
    else openModalById("timer-modal");
  }

  /* ---------- Clear actions ---------- */

  function clearCanvas() {
    if (state.timer.active) {
      if (state.timer.tickId) window.clearInterval(state.timer.tickId);
      state.timer = { active: false, end: null, label: "", tickId: null };
      SP.comms.post({ type: "TIMER_CLEAR" });
    }
    if (state.displayMode === "clock") SP.comms.post({ type: "CLOCK", visible: false });
    SP.comms.post({ type: "CLEAR" });
    state.canvasShown = false;
    state.lastSent = null;
    state.displayMode = "content";
    SP.op.renderNowShowing(null);
    SP.op.updatePreviewZone();
    updateTimerButton();
    updateClockButtonLabel();
    updateLiveButton();
    toast("Canvas cleared", "ok");
  }

  function clearCanvasOnly() {
    clearCanvas();
  }

  function clearPreview() {
    state.preview = null;
    SP.op.updatePreviewZone();
    toast("Preview cleared", "ok");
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
      } else if (e.key.toLowerCase() === "c" && !e.ctrlKey && !e.metaKey) {
        toggleClock();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        onGoLiveClick();
      } else if (e.key === "Enter") {
        if (state.selectedIndex >= 0 && state.service.items[state.selectedIndex]) {
          SP.op.sendServiceItem(state.service.items[state.selectedIndex], 0);
        } else if (state.service.items.length) {
          SP.op.selectServiceItem(0);
        }
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        SP.op.scrollLyrics(1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        SP.op.scrollLyrics(-1);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        SP.op.cycleSection(e.key === "ArrowRight" ? 1 : -1);
      }
    });
  }

  /* ---------- Tabs ---------- */

  function switchTab(tab) {
    state.tab = tab;
    document.querySelectorAll(".tabs .tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.tab === tab);
    });
    SP.op.renderTab(tab);
  }

  /* ---------- Incoming ---------- */

  function handleIncoming(msg) {
    if (msg.type === "HELLO" && msg.source === "canvas") {
      state.live = true;
      updateLiveBadge();
    } else if (msg.type === "STATE_REQUEST") {
      reloadSettings().then(() => {
        SP.comms.post({
          type: "STATE_RESPONSE",
          mode: state.displayMode,
          settings: currentSettings(),
          logo: state.logo,
          current:
            state.lastSent && state.displayMode === "content"
              ? {
                  type: "RENDER",
                  contentType: state.lastSent.contentType,
                  title: state.lastSent.title,
                  mainText: state.lastSent.mainText,
                  nextText: state.lastSent.nextText
                }
              : null
        });
      });
    }
  }

  /* ---------- Init ---------- */

  async function init() {
    await reloadSettings();
    applyTheme();
    state.displayMode = currentSettings().showClock ? "clock" : "content";
    updateClockButtonLabel();
    updateTimerButton();
    updateLiveButton();

    SP.op.populateBooks();
    try {
      await SP.store.ensureBibleSeed();
    } catch (e) {
      console.warn("bible seed skipped", e);
    }
    await SP.op.loadTranslations();
    await SP.op.loadSongs();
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
        });
      } catch (err) {
        /* ignore */
      }
    }

    bindEvents();
    bindHotkeys();
    SP.icons.inject(document);
    SP.op.renderTab("songs");
    SP.op.renderSetlist();
    SP.op.renderUpNext();
    SP.op.renderPlans();
    SP.op.updatePreviewZone();
    refreshLive();
    window.setTimeout(() => SP.comms.post({ type: "HELLO", source: "operator" }), 300);
    window.setInterval(refreshLive, 4000);

    try {
      const last = await SP.store.db.services.orderBy("updatedAt").last();
      if (last) {
        state.service = { id: last.id, name: last.name || "Today's Service", items: last.items || [] };
        $("service-name-input").value = state.service.name;
        SP.op.renderSetlist();
        SP.op.renderUpNext();
        SP.op.renderPlans();
      }
    } catch (e) {
      /* ignore */
    }
  }

  /* ---------- Events ---------- */

  function bindEvents() {
    $("btn-go-live").addEventListener("click", onGoLiveClick);
    $("btn-clear-preview").addEventListener("click", clearPreview);
    $("btn-clock").addEventListener("click", toggleClock);
    $("btn-timer").addEventListener("click", toggleTimer);
    $("btn-timer-start").addEventListener("click", startTimer);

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

    $("btn-save-service").addEventListener("click", SP.op.saveService);
    $("btn-new-service").addEventListener("click", SP.op.newService);
    $("service-name-input").addEventListener("input", (e) => {
      state.service.name = e.target.value.trim() || "Today's Service";
    });

    $("btn-new-plan").addEventListener("click", SP.op.newService);
    $("btn-import-plan").addEventListener("click", SP.op.importPlan);
    $("btn-export-plans").addEventListener("click", SP.op.exportAllPlans);

    $("btn-scripture-preview").addEventListener("click", SP.op.scripturePreview);
    $("btn-scripture-send").addEventListener("click", SP.op.scriptureSend);
    $("btn-note-send").addEventListener("click", SP.op.noteSend);
    $("btn-note-add").addEventListener("click", SP.op.noteAddToService);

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
    ["set-font-family", "set-font-size", "set-line-height", "set-margin", "set-upnext", "set-animations"].forEach((id) => {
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
    currentSettings,
    reloadSettings,
    applyTheme,
    saveSettings,
    updateLiveBadge,
    refreshLive,
    switchTab,
    goLive,
    updateLiveButton,
    clearCanvas,
    toggleClock,
    updateClockButtonLabel,
    startTimer,
    stopTimer,
    updateTimerButton,
    clearCanvasOnly,
    clearPreview
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
