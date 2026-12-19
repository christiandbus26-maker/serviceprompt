(function () {
  "use strict";

  const op = window.SP.op;
  const state = op.state;
  let dragIdx = null;

  /* ---------- Preview zone (exact scaled canvas replica) ---------- */

  const previewSize = { width: 1280, height: 720 };

  function mountPreview() {
    const wrap = op.$("preview");
    if (!wrap) return;
    if (!op.$("preview-frame")) {
      wrap.innerHTML =
        '<iframe id="preview-frame" class="preview-frame" src="canvas.html?preview=1" title="Canvas preview"></iframe>';
    }
    layoutPreview();
  }

  function setCanvasSize(width, height) {
    if (!width || !height) return;
    previewSize.width = Math.round(width);
    previewSize.height = Math.round(height);
    layoutPreview();
  }

  function layoutPreview() {
    const wrap = op.$("preview");
    const frame = op.$("preview-frame");
    if (!wrap || !frame) return;
    wrap.style.aspectRatio = previewSize.width + " / " + previewSize.height;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(w / previewSize.width, h / previewSize.height);
    frame.style.width = previewSize.width + "px";
    frame.style.height = previewSize.height + "px";
    frame.style.transform = "scale(" + scale + ")";
  }

  function pushPreviewSettings() {
    SP.comms.previewPost({ type: "SETTINGS", settings: op.currentSettings() });
  }

  function previewStateResponse() {
    const kind = state.stagedKind;
    const mode = kind === "clock" ? "clock" : kind === "timer" ? "timer" : "content";
    SP.comms.previewPost({
      type: "STATE_RESPONSE",
      mode,
      settings: op.currentSettings(),
      logo: state.logo,
      current: kind === "content" && state.preview ? state.preview.payload : null,
      timer:
        kind === "timer" && state.timer.active
          ? {
              label: state.timer.label,
              end: state.timer.running ? state.timer.end : null,
              seconds: state.timer.remaining
            }
          : null
    });
  }

  function currentPreviewScrollRatio() {
    try {
      const frame = op.$("preview-frame");
      const doc = frame && frame.contentDocument;
      if (!doc) return null;
      const el = doc.querySelector(".slide.show");
      if (!el) return null;
      const max = el.scrollHeight - el.clientHeight;
      if (max <= 0) return null;
      return Math.max(0, Math.min(1, el.scrollTop / max));
    } catch (e) {
      return null;
    }
  }

  function updatePreviewZone() {
    layoutPreview();
  }

  function renderPreview() {
    /* Staging is driven by postRender; kept for compatibility. */
  }

  function scrollLyrics(dir) {
    SP.comms.post({ type: "SCROLL", dir });
    SP.comms.previewPost({ type: "SCROLL", dir });
  }

  /* ---------- Now Showing ---------- */

  // The definitive state of what is actually rendered on the canvas.
  function liveKind() {
    if (!state.live) {
      // A canvas window that is open but has not reported a heartbeat yet is
      // still "live" from the operator's perspective - treat it as empty.
      const winOpen = SP.comms.hasCanvasWindow && SP.comms.hasCanvasWindow();
      return winOpen ? "empty" : "offline";
    }
    if (state.displayMode === "clock") return "clock";
    if (state.displayMode === "timer" && state.timer.active) return "timer";
    if (state.lastSent && state.lastSent.ctx) return "content";
    return "empty";
  }

  function updateNowStatus(kind) {
    const status = op.$("now-status");
    if (!status) return;
    let s, t, sub, iconName;
    if (kind === "offline") {
      s = "offline"; t = "Canvas offline"; sub = "Go Live to open the canvas window."; iconName = "device-desktop";
    } else if (kind === "empty") {
      s = "empty"; t = "Canvas is empty"; sub = "The canvas is live but nothing is displayed."; iconName = "device-desktop";
    } else if (kind === "clock") {
      s = "live"; t = "Clock is live"; sub = "The clock is shown on the canvas."; iconName = "clock";
    } else if (kind === "timer") {
      s = "live"; t = "Timer is live"; sub = "The timer is shown on the canvas."; iconName = "stopwatch";
    } else {
      s = "live"; t = "Content is live"; sub = "Content is shown on the canvas."; iconName = "device-desktop";
    }
    status.dataset.state = s;
    const titleEl = op.$("now-status-title");
    if (titleEl) titleEl.textContent = t;
    const subEl = op.$("now-status-sub");
    if (subEl) subEl.textContent = sub;
    const icon = op.$("now-status-icon");
    if (icon && icon.getAttribute("data-icon") !== iconName) {
      icon.setAttribute("data-icon", iconName);
      SP.icons.inject(status);
    }
  }

  // Whether the staged preview matches what is actually on the canvas.
  function stagedMatchesLive() {
    const kind = state.stagedKind;
    const live = liveKind();
    if (kind == null) return live === "empty" || live === "offline";
    if (kind === "clock") return live === "clock";
    if (kind === "timer") return live === "timer";
    if (kind === "content") {
      if (live !== "content") return false;
      const p = state.preview && state.preview.payload;
      const l = state.lastSent;
      if (!p || !l) return false;
      return (
        (p.mainText || "") === (l.mainText || "") &&
        (p.contentType || "") === (l.contentType || "") &&
        (p.title || "") === (l.title || "")
      );
    }
    return false;
  }

  function updateNowMatch() {
    const badge = op.$("now-match");
    if (!badge) return;
    const match = stagedMatchesLive();
    badge.dataset.state = match ? "match" : "diff";
    const label = op.$("now-match-label");
    if (label) label.textContent = match ? "Preview matches the canvas" : "Preview has unsent changes";
  }

  function renderNowShowing() {
    const refEl = op.$("now-ref");
    const textEl = op.$("now-text");
    const chips = op.$("now-chips");
    if (!refEl || !textEl || !chips) return;
    chips.innerHTML = "";

    const kind = liveKind();
    updateNowStatus(kind);
    updateNowMatch();

    if (kind === "offline") {
      refEl.textContent = "Canvas offline";
      textEl.textContent = "Go Live to open the canvas window, then send content from the preview.";
      return;
    }
    if (kind === "empty") {
      refEl.textContent = "Canvas is empty";
      textEl.textContent = "The canvas is live but nothing is displayed. Send content from the preview to show it.";
      return;
    }
    if (kind === "clock") {
      refEl.textContent = "Clock";
      textEl.textContent = "The clock is displayed on the canvas.";
      return;
    }
    if (kind === "timer") {
      const remain =
        state.timer.running && state.timer.end
          ? Math.max(0, Math.ceil((state.timer.end - Date.now()) / 1000))
          : Math.max(0, Math.round(state.timer.remaining || 0));
      const mm = String(Math.floor(remain / 60)).padStart(2, "0");
      const ss = String(remain % 60).padStart(2, "0");
      refEl.textContent = state.timer.label || "Timer";
      textEl.textContent = state.timer.running
        ? "Timer running on canvas - " + mm + ":" + ss + " remaining"
        : "Timer on canvas - " + mm + ":" + ss;
      return;
    }

    const ctx = state.lastSent.ctx;
    if (!ctx) {
      refEl.textContent = "Nothing on canvas";
      textEl.textContent = "";
      return;
    }
    if (ctx.kind === "song") {
      const song = ctx.song;
      const sections = song.sections || [];
      refEl.textContent = song.title + (song.artist ? " - " + song.artist : "");
      const doc =
        (song.title || "") +
        (song.artist ? "\n" + song.artist : "") +
        "\n\n" +
        sections
          .map((sec) => "[" + (sec.label || "") + "]\n" + (sec.lines || []).join("\n"))
          .join("\n\n");
      textEl.textContent = doc.trim();
      const activeIdx = ctx.sectionIndex || 0;
      sections.forEach((sec, i) => {
        const chip = document.createElement("button");
        chip.className = "section-chip" + (i === activeIdx ? " active" : "");
        chip.textContent = sec.label || "Section " + (i + 1);
        chip.addEventListener("click", () => scrollToSection(i));
        chips.appendChild(chip);
      });
    } else if (ctx.kind === "scripture") {
      refEl.textContent = ctx.ref;
      textEl.textContent = ctx.data && ctx.data.verses ? ctx.data.verses.map((v) => v.text).join("\n") : "";
    } else if (ctx.kind === "note") {
      refEl.textContent = "Announcement";
      textEl.textContent = ctx.text;
    }
  }

  /* ---------- Send ---------- */

  function buildSongPayload(song) {
    const sections = (song.sections || []).map((s) => ({
      label: String(s.label || "").trim(),
      lines: (Array.isArray(s.lines) ? s.lines : []).map(String)
    }));
    const plain = [];
    if (song.title) plain.push(String(song.title));
    if (song.artist) plain.push(String(song.artist));
    sections.forEach((s) => {
      if (s.label) plain.push("[" + s.label + "]");
      s.lines.forEach((l) => plain.push(l));
      plain.push("");
    });
    return {
      type: "RENDER",
      contentType: "LYRIC",
      title: "",
      mainText: plain.join("\n").trim(),
      styling: op.buildStyling(op.currentSettings()),
      song: { title: song.title || "", artist: song.artist || "", sections }
    };
  }

  function postRender(payload, ctx) {
    state.stagedKind = "content";
    state.preview = { payload, ctx };
    updateNowMatch();
    SP.comms.previewPost(payload);
    if (op.updateShortcutLabels) op.updateShortcutLabels();
    if (op.updateClockButtonLabel) op.updateClockButtonLabel();
    if (op.updateTimerButton) op.updateTimerButton();
  }

  function stageClock() {
    if (state.stagedKind === "clock") {
      state.stagedKind = state.preview && state.preview.payload ? "content" : null;
      SP.comms.previewPost({ type: "CLOCK", visible: false });
      if (state.preview && state.preview.payload) SP.comms.previewPost(state.preview.payload);
    } else {
      state.stagedKind = "clock";
      state.preview = null;
      updateNowMatch();
      SP.comms.previewPost({ type: "CLOCK", visible: true });
    }
    if (op.updateClockButtonLabel) op.updateClockButtonLabel();
    if (op.updateTimerButton) op.updateTimerButton();
    if (op.updateShortcutLabels) op.updateShortcutLabels();
  }

  function commitPreview(silent) {
    const canvasActive =
      state.live || (SP.comms.hasCanvasWindow && SP.comms.hasCanvasWindow());
    if (!canvasActive) {
      if (!silent) op.toast("No active canvas. Go Live before sending.", "err");
      return;
    }
    const kind = state.stagedKind;

    if (kind === "clock") {
      SP.comms.post({ type: "CLOCK", visible: true });
      state.displayMode = "clock";
      state.lastSent = null;
      state.canvasShown = true;
      renderNowShowing();
      if (op.updateClockButtonLabel) op.updateClockButtonLabel();
      op.updateLiveButton();
      if (!silent) op.toast("Clock sent to Canvas", "ok");
      return;
    }

    if (kind === "timer") {
      if (!state.timer.active) {
        if (!silent) op.toast("No timer to send.", "err");
        return;
      }
      if (state.timer.running) {
        SP.comms.post({ type: "TIMER", label: state.timer.label, end: state.timer.end });
      } else {
        SP.comms.post({ type: "TIMER_SET", label: state.timer.label, seconds: state.timer.remaining });
      }
      state.displayMode = "timer";
      state.lastSent = null;
      state.canvasShown = true;
      renderNowShowing();
      if (op.updateTimerButton) op.updateTimerButton();
      op.updateLiveButton();
      if (!silent) op.toast("Timer sent to Canvas", "ok");
      return;
    }

    if (!state.preview) {
      if (!silent) op.toast("Nothing in the preview. Add content first.", "err");
      return;
    }
    const payload = state.preview.payload;
    // Capture the preview's current scroll so the canvas shows the exact same
    // position after the render (which otherwise resets to the top).
    const scrollRatio = currentPreviewScrollRatio();
    SP.comms.post(payload);
    if (scrollRatio != null) SP.comms.post({ type: "SCROLL_SYNC", ratio: scrollRatio });
    state.lastSent = {
      contentType: payload.contentType,
      title: payload.title,
      mainText: payload.mainText,
      nextText: payload.nextText,
      ctx: state.preview.ctx
    };
    state.displayMode = "content";
    state.canvasShown = true;
    renderNowShowing();
    op.updateLiveButton();
    if (!silent) op.toast("Sent to Canvas", "ok");
  }

  function clearPreview() {
    state.preview = null;
    state.stagedKind = null;
    SP.comms.previewPost({ type: "CLEAR" });
    updateNowMatch();
    if (op.updateClockButtonLabel) op.updateClockButtonLabel();
    if (op.updateTimerButton) op.updateTimerButton();
    op.toast("Preview cleared", "ok");
  }

  /* ---------- Service plan (setlist) ---------- */

  function renderSetlist() {
    const list = op.$("setlist");
    if (!state.service.items.length) {
      list.innerHTML =
        '<div class="setlist-empty">Empty service plan.<br/>Add songs, scripture, or announcements from the library.</div>';
      return;
    }
    list.innerHTML = "";
    state.service.items.forEach((item, idx) => {
      const row = document.createElement("div");
      row.className = "list-item" + (idx === state.selectedIndex ? " active" : "");
      row.draggable = true;
      row.dataset.index = idx;
      row.innerHTML =
        '<span class="grip" data-icon="grip-vertical"></span>' +
        '<span class="type-chip" data-icon="' +
        (item.type === "song" ? "music" : item.type === "scripture" ? "book" : "speakerphone") +
        '"></span>' +
        '<div class="grow"><div class="title">' +
        op.esc(item.title) +
        '</div><div class="sub">' +
        op.esc(item.subtitle || "") +
        "</div></div>" +
        '<div class="actions">' +
        '<button class="icon-btn" data-act="send" title="Send" data-icon="send"></button>' +
        '<button class="icon-btn" data-act="edit" title="Edit" data-icon="pencil"></button>' +
        '<button class="icon-btn" data-act="del" title="Remove" data-icon="trash"></button>' +
        "</div>";
      list.appendChild(row);
    });
    SP.icons.inject(list);
  }

  function removeServiceItem(idx) {
    state.service.items.splice(idx, 1);
    if (state.selectedIndex >= state.service.items.length) {
      state.selectedIndex = state.service.items.length - 1;
    }
    renderSetlist();
    renderUpNext();
  }

  function bindSetlistDelegation() {
    const list = op.$("setlist");
    list.addEventListener("click", (e) => {
      const row = e.target.closest(".list-item");
      if (!row) return;
      const idx = Number(row.dataset.index);
      const actEl = e.target.closest("[data-act]");
      if (!actEl) {
        selectServiceItem(idx);
        return;
      }
      const act = actEl.dataset.act;
      if (act === "send") selectServiceItem(idx);
      else if (act === "edit") editServiceItem(idx);
      else if (act === "del") removeServiceItem(idx);
    });

    list.addEventListener("dragstart", (e) => {
      const row = e.target.closest(".list-item");
      if (!row) return;
      dragIdx = Number(row.dataset.index);
      try {
        e.dataTransfer.setData("text/plain", String(dragIdx));
      } catch (err) {
        /* ignore */
      }
      row.classList.add("dragging");
    });
    list.addEventListener("dragover", (e) => {
      const row = e.target.closest(".list-item");
      if (!row) return;
      e.preventDefault();
      list.querySelectorAll(".drop-target").forEach((r) => r.classList.remove("drop-target"));
      if (Number(row.dataset.index) !== dragIdx) row.classList.add("drop-target");
    });
    list.addEventListener("drop", (e) => {
      const row = e.target.closest(".list-item");
      if (!row) return;
      e.preventDefault();
      const to = Number(row.dataset.index);
      list.querySelectorAll(".dragging,.drop-target").forEach((r) => r.classList.remove("dragging", "drop-target"));
      if (dragIdx === null || dragIdx === to) return;
      const items = state.service.items;
      const moved = items.splice(dragIdx, 1)[0];
      items.splice(to, 0, moved);
      if (state.selectedIndex === dragIdx) state.selectedIndex = to;
      dragIdx = null;
      renderSetlist();
      renderUpNext();
    });
    list.addEventListener("dragend", () => {
      dragIdx = null;
      list.querySelectorAll(".dragging,.drop-target").forEach((r) => r.classList.remove("dragging", "drop-target"));
    });
  }

  function selectServiceItem(idx) {
    state.selectedIndex = idx;
    state.songSectionIndex = 0;
    const item = state.service.items[idx];
    if (!item) return;
    renderSetlist();
    renderUpNext();
    sendServiceItem(item, 0);
  }

  function sendServiceItem(item, sectionIndex) {
    const s = op.currentSettings();
    if (item.type === "song") {
      const songLike = {
        id: item.songId,
        title: item.title,
        artist: item.artist,
        sections: item.sections || []
      };
      const payload = buildSongPayload(songLike);
      state.activeSong = { song: songLike, sectionIndex: 0, serviceIndex: state.selectedIndex };
      state.activeScripture = null;
      postRender(payload, { kind: "song", song: songLike, sectionIndex: 0 });
    } else if (item.type === "scripture") {
      showScripture({
        translation: item.translation,
        book: item.book,
        chapter: item.chapter,
        verse: item.from,
        serviceIndex: state.selectedIndex,
        fallbackVerses: item.verses
      });
    } else if (item.type === "announcement") {
      const payload = {
        type: "RENDER",
        contentType: "ANNOUNCEMENT",
        title: item.title || "Announcement",
        mainText: item.text || "",
        nextText: null,
        styling: op.buildStyling(s)
      };
      postRender(payload, { kind: "note", text: item.text || "" });
    }
  }

  function isLiveSong(song) {
    if (!state.canvasShown || !state.lastSent) return false;
    const ctx = state.lastSent.ctx;
    if (!ctx || ctx.kind !== "song" || !ctx.song) return false;
    const live = ctx.song;
    return (
      (live.id != null && song.id != null && live.id === song.id) ||
      (!!live.title && !!song.title && live.title === song.title)
    );
  }

  function applySectionToLive(i) {
    if (state.lastSent && state.lastSent.ctx && state.lastSent.ctx.kind === "song") {
      state.lastSent.ctx.sectionIndex = i;
    }
    // Keep the staged preview ctx aligned so a re-send commits the section
    // that is actually in view rather than a stale index.
    if (state.preview && state.preview.ctx && state.preview.ctx.kind === "song") {
      state.preview.ctx.sectionIndex = i;
    }
  }

  function scrollToSection(index) {
    const a = state.activeSong;
    if (!a || !a.song) return;
    const n = (a.song.sections || []).length;
    if (!n) return;
    const i = ((Number(index) % n) + n) % n;
    a.sectionIndex = i;
    state.songSectionIndex = i;
    applySectionToLive(i);
    SP.comms.post({ type: "SONG_SECTION", index: i });
    SP.comms.previewPost({ type: "SONG_SECTION", index: i });
    renderNowShowing();
  }

  function setActiveSection(index) {
    const a = state.activeSong;
    if (!a || !a.song) return;
    const n = (a.song.sections || []).length;
    if (!n) return;
    const i = Math.max(0, Math.min(n - 1, Number(index) || 0));
    a.sectionIndex = i;
    state.songSectionIndex = i;
    applySectionToLive(i);
    renderNowShowing();
  }

  function cycleSection(dir) {
    const a = state.activeSong;
    if (!a || !a.song) return false;
    const sections = a.song.sections || [];
    if (sections.length < 2) return false;
    scrollToSection((a.sectionIndex || 0) + dir);
    return true;
  }

async function showScripture(opts) {
    const translation = opts.translation;
    const book = opts.book;
    const chapter = opts.chapter;
    let rows = [];
    try {
      rows = await SP.store.getVerses(translation, book, chapter);
    } catch (e) {
      rows = [];
    }
    let verses;
    if (rows && rows.length) {
      verses = rows.map((r) => ({ verse: Number(r.verse), text: r.text }));
    } else if (opts.fallbackVerses && opts.fallbackVerses.length) {
      verses = opts.fallbackVerses.map((t, i) => ({ verse: i + 1, text: t }));
    } else {
      return false;
    }
    let idx = 0;
    if (opts.verse != null) {
      const found = verses.findIndex((v) => v.verse === Number(opts.verse));
      if (found >= 0) idx = found;
    }
    state.activeScripture = {
      translation,
      book,
      chapter: Number(chapter),
      verses,
      index: idx,
      serviceIndex: opts.serviceIndex != null ? opts.serviceIndex : -1
    };
    state.activeSong = null;
    renderScriptureVerse();
    return true;
  }

  function scriptureRef(scr) {
    const v = scr.verses[scr.index] || {};
    const bookName = (SP.store.BOOKS && SP.store.BOOKS[Number(scr.book) - 1]) || scr.book || "";
    const code = scr.translation ? String(scr.translation).toUpperCase() : "";
    return (
      bookName +
      " " +
      scr.chapter +
      ":" +
      (v.verse != null ? v.verse : "") +
      (code ? " (" + code + ")" : "")
    );
  }

  function renderScriptureVerse() {
    const scr = state.activeScripture;
    if (!scr) return;
    const v = scr.verses[scr.index];
    if (!v) return;
    const ref = scriptureRef(scr);
    const payload = {
      type: "RENDER",
      contentType: "SCRIPTURE",
      title: ref,
      mainText: v.text,
      styling: op.buildStyling(op.currentSettings())
    };
    postRender(payload, { kind: "scripture", ref, data: { verses: [{ text: v.text }], verse: v.verse } });
  }

  async function cycleVerse(dir) {
    const scr = state.activeScripture;
    if (!scr || !scr.verses.length) return false;
    const wasLive = state.canvasShown && state.lastSent && state.lastSent.contentType === "SCRIPTURE";
    const idx = scr.index + dir;
    if (idx < 0 || idx >= scr.verses.length) {
      const nextChapter = Number(scr.chapter) + dir;
      if (nextChapter < 1) return false;
      let rows = [];
      try {
        rows = await SP.store.getVerses(scr.translation, scr.book, nextChapter);
      } catch (e) {
        rows = [];
      }
      if (!rows.length) return false;
      scr.chapter = nextChapter;
      scr.verses = rows.map((r) => ({ verse: Number(r.verse), text: r.text }));
      scr.index = dir > 0 ? 0 : scr.verses.length - 1;
    } else {
      scr.index = idx;
    }
    renderScriptureVerse();
    if (wasLive) commitPreview(true);
    return true;
  }

  function renderUpNext() {
    /* Up Next removed. */
  }

  function editServiceItem(idx) {
    const item = state.service.items[idx];
    if (!item) return;
    if (item.type === "song") {
      const song = {
        id: item.songId,
        title: item.title,
        artist: item.artist,
        sections: (item.sections || []).map((x) => ({ label: x.label, lines: Array.from(x.lines || []) }))
      };
      state.songEditContext = { index: idx, song };
      op.openSongModal(song, "service");
    } else if (item.type === "announcement") {
      op.switchTab("notes");
      op.$("note-text").value = item.text || "";
    } else if (item.type === "scripture") {
      op.switchTab("scripture");
      const apply = op.setScriptureSelection
        ? op.setScriptureSelection(item.translation, item.book, item.chapter, item.from)
        : Promise.resolve();
      apply.then(() => op.scripturePreview());
    }
  }

  function setPlanTitle(name) {
    const el = op.$("setlist-title");
    if (el) el.textContent = name || "Today's Service";
  }

  async function saveService() {
    const name = state.service.name || "Today's Service";
    state.service.name = name;
    const record = {
      name,
      date: new Date().toISOString(),
      items: state.service.items,
      updatedAt: Date.now()
    };
    if (state.service.id) {
      await SP.store.db.services.update(state.service.id, record);
    } else {
      state.service.id = await SP.store.db.services.add(record);
    }
    if (op.renderPlans) op.renderPlans();
    op.toast("Service plan saved", "ok");
  }

  function newService() {
    state.service = { id: null, name: "Today's Service", items: [] };
    state.selectedIndex = -1;
    state.songSectionIndex = 0;
    setPlanTitle("Today's Service");
    renderSetlist();
    renderUpNext();
    if (op.renderPlans) op.renderPlans();
    op.toast("New service plan started", "ok");
  }

  bindSetlistDelegation();

  mountPreview();
  window.addEventListener("resize", layoutPreview);
  if (typeof ResizeObserver !== "undefined" && op.$("preview")) {
    new ResizeObserver(layoutPreview).observe(op.$("preview"));
  }
  SP.comms.onPreviewMessage((msg) => {
    if (msg.type === "HELLO" || msg.type === "STATE_REQUEST") previewStateResponse();
  });

  Object.assign(window.SP.op, {
    postRender,
    buildSongPayload,
    stageClock,
    updateNowMatch,
    commitPreview,
    clearPreview,
    pushPreviewSettings,
    renderPreview,
    updatePreviewZone,
    mountPreview,
    setCanvasSize,
    layoutPreview,
    renderNowShowing,
    renderSetlist,
    setPlanTitle,
    selectServiceItem,
    sendServiceItem,
    cycleSection,
    setActiveSection,
    scrollToSection,
    showScripture,
    cycleVerse,
    scrollLyrics,
    renderUpNext,
    editServiceItem,
    removeServiceItem,
    saveService,
    newService
  });
})();
