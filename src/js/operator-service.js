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
    SP.comms.previewPost({
      type: "STATE_RESPONSE",
      mode: "content",
      settings: op.currentSettings(),
      logo: state.logo,
      current: state.preview ? state.preview.payload : null
    });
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

  function renderNowShowing(ctx) {
    const refEl = op.$("now-ref");
    const textEl = op.$("now-text");
    const chips = op.$("now-chips");
    chips.innerHTML = "";

    if (!ctx) {
      refEl.textContent = "Nothing on canvas";
      textEl.textContent = "Send content from the library or service plan to display it here and on the live canvas.";
      return;
    }

    if (ctx.kind === "song") {
      const song = ctx.song;
      const sections = song.sections || [];
      refEl.textContent = song.title + (song.artist ? " - " + song.artist : "");
      textEl.textContent = op.sectionText(song, ctx.sectionIndex) || "No lyrics in this section";
      sections.forEach((sec, i) => {
        const chip = document.createElement("button");
        chip.className = "section-chip" + (i === ctx.sectionIndex ? " active" : "");
        chip.textContent = sec.label || "Section " + (i + 1);
        chip.addEventListener("click", () => op.sendSongAdhoc(song, i));
        chips.appendChild(chip);
      });
    } else if (ctx.kind === "scripture") {
      refEl.textContent = ctx.ref;
      textEl.textContent = ctx.data.verses.map((v) => v.text).join("\n");
    } else if (ctx.kind === "note") {
      refEl.textContent = "Announcement";
      textEl.textContent = ctx.text;
    }
  }

  /* ---------- Send ---------- */

  function postRender(payload, ctx) {
    state.preview = { payload, ctx };
    renderNowShowing(ctx);
    SP.comms.previewPost(payload);
    if (op.updateShortcutLabels) op.updateShortcutLabels();
  }

  function commitPreview(silent) {
    if (!state.preview) {
      if (!silent) op.toast("Nothing in the preview. Select or preview content first.", "err");
      return;
    }
    const payload = state.preview.payload;
    SP.comms.post(payload);
    state.lastSent = {
      contentType: payload.contentType,
      title: payload.title,
      mainText: payload.mainText,
      nextText: payload.nextText,
      ctx: state.preview.ctx
    };
    state.displayMode = "content";
    state.canvasShown = true;
    if (op.currentSettings().showClock) {
      op.saveSettings({ showClock: false }, false);
      op.updateClockButtonLabel();
    }
    op.updateLiveButton();
    if (!silent) op.toast("Sent to Canvas", "ok");
  }

  function clearPreview() {
    state.preview = null;
    SP.comms.previewPost({ type: "CLEAR" });
    renderNowShowing(null);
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
      const sections = item.sections || [];
      const sec = sections[sectionIndex] || sections[0];
      const text = sec ? (Array.isArray(sec.lines) ? sec.lines.join("\n") : String(sec.lines || "")) : "";
      let nextText = null;
      if (sec && sectionIndex + 1 < sections.length) nextText = "Next: " + sections[sectionIndex + 1].label;
      else {
        const nxt = state.service.items[state.selectedIndex + 1];
        if (nxt) nextText = "Next: " + nxt.title;
      }
      const payload = {
        type: "RENDER",
        contentType: "LYRIC",
        title: item.title,
        mainText: text,
        nextText,
        styling: op.buildStyling(s)
      };
      const songLike = { id: item.songId, title: item.title, artist: item.artist, sections };
      state.activeSong = { song: songLike, sectionIndex: sectionIndex || 0, serviceIndex: state.selectedIndex };
      state.activeScripture = null;
      postRender(payload, { kind: "song", song: songLike, sectionIndex: sectionIndex || 0 });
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

  function cycleSection(dir) {
    const a = state.activeSong;
    if (!a || !a.song) return false;
    const sections = a.song.sections || [];
    if (sections.length < 2) return false;
    const targetSong = a.song;
    const wasLive = isLiveSong(targetSong);
    const idx = (a.sectionIndex + dir + sections.length) % sections.length;
    a.sectionIndex = idx;
    state.songSectionIndex = idx;
    if (a.serviceIndex >= 0 && state.service.items[a.serviceIndex]) {
      sendServiceItem(state.service.items[a.serviceIndex], idx);
    } else {
      op.sendSongAdhoc(targetSong, idx);
    }
    if (wasLive) commitPreview(true);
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
    return bookName + " " + scr.chapter + ":" + (v.verse != null ? v.verse : "");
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
      op.$("translation-select").value = item.translation;
      op.$("book-select").value = item.book;
      op.$("chapter-input").value = item.chapter;
      op.$("verse-from").value = item.from;
      op.$("verse-to").value = item.to;
      op.switchTab("scripture");
      op.scripturePreview();
    }
  }

  async function saveService() {
    const name = op.$("service-name-input").value.trim() || "Today's Service";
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
    op.$("service-name-input").value = "Today's Service";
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
    selectServiceItem,
    sendServiceItem,
    cycleSection,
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
