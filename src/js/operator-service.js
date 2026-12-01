(function () {
  "use strict";

  const op = window.SP.op;
  const state = op.state;
  let dragIdx = null;
  let previewTickId = null;

  /* ---------- Preview zone (content + widgets) ---------- */

  function stopPreviewTick() {
    if (previewTickId) window.clearInterval(previewTickId);
    previewTickId = null;
  }

  function setPreviewNum(el, part, val) {
    const n = el.querySelector('.flip-card__num[data-p="' + part + '"]');
    if (!n || n.textContent === val) return;
    n.textContent = val;
    const card = n.closest(".flip-card");
    if (card) {
      card.classList.remove("flip");
      void card.offsetWidth;
      card.classList.add("flip");
    }
  }

  function miniClockMarkup() {
    return (
      '<div class="preview-widget">' +
      '<div class="flipclock flipclock--mini">' +
      '<div class="flip-card"><span class="flip-card__num" data-p="pch">00</span><div class="flip-card__seam"></div><span class="flip-card__ampm" data-p="pampm">AM</span></div>' +
      '<div class="flip-card"><span class="flip-card__num" data-p="pcm">00</span><div class="flip-card__seam"></div></div>' +
      "</div></div>"
    );
  }

  function miniTimerMarkup() {
    return (
      '<div class="preview-widget">' +
      '<div class="flipclock flipclock--mini">' +
      '<div class="flip-card"><span class="flip-card__num" data-p="pth">00</span><div class="flip-card__seam"></div></div>' +
      '<div class="flip-card"><span class="flip-card__num" data-p="ptm">00</span><div class="flip-card__seam"></div></div>' +
      "</div>" +
      '<div class="flipclock__label" data-p="plabel">Timer</div>' +
      "</div>"
    );
  }

  function renderContentPreview(el, title, text, type) {
    el.dataset.mode = "content";
    const c = op.currentSettings().canvas || {};
    const showTitle = !!title && type !== "LYRIC";
    const pvFs = Math.round(Number(c.fontSize) || 96);
    const style =
      "--pv-fs:" +
      pvFs +
      ";--pv-lh:" +
      (c.lineHeight || 1.3) +
      ";--pv-align:" +
      (c.alignment || "center") +
      ";--pv-fw:" +
      (c.fontWeight || 700) +
      ";--pv-color:" +
      (c.color || "#f4f6fb") +
      ";--pv-margin:" +
      (Number(c.margin) || 48);
    el.innerHTML =
      '<div class="preview-slide" style="' +
      style +
      '">' +
      (showTitle ? '<span class="preview-title">' + op.esc(title) + "</span>" : "") +
      '<span class="preview-text">' +
      op.esc(text) +
      "</span></div>";
  }

  function renderClockPreview(el) {
    if (el.dataset.mode !== "clock") {
      el.dataset.mode = "clock";
      el.innerHTML = miniClockMarkup();
    }
    const tick = () => {
      const now = new Date();
      let h = now.getHours();
      const ampm = h >= 12 ? "PM" : "AM";
      h = h % 12 || 12;
      setPreviewNum(el, "pch", String(h).padStart(2, "0"));
      setPreviewNum(el, "pcm", String(now.getMinutes()).padStart(2, "0"));
      const ap = el.querySelector('[data-p="pampm"]');
      if (ap) ap.textContent = ampm;
    };
    tick();
    stopPreviewTick();
    previewTickId = window.setInterval(tick, 1000);
  }

  function renderTimerPreview(el) {
    if (el.dataset.mode !== "timer") {
      el.dataset.mode = "timer";
      el.innerHTML = miniTimerMarkup();
    }
    const label = el.querySelector('[data-p="plabel"]');
    if (label) label.textContent = state.timer.label || "Timer";
    const tick = () => {
      const remain = Math.max(0, Math.ceil((state.timer.end - Date.now()) / 1000));
      setPreviewNum(el, "pth", String(Math.floor(remain / 60)).padStart(2, "0"));
      setPreviewNum(el, "ptm", String(remain % 60).padStart(2, "0"));
    };
    tick();
    stopPreviewTick();
    previewTickId = window.setInterval(tick, 1000);
  }

  function updatePreviewZone() {
    const el = op.$("preview");
    const cfg = op.currentSettings().canvas || {};
    el.style.background = cfg.background || "#0b0c0f";
    if (state.displayMode === "timer" && state.timer.active) {
      renderTimerPreview(el);
      return;
    }
    if (state.displayMode === "clock") {
      renderClockPreview(el);
      return;
    }
    stopPreviewTick();
    if (state.preview && state.preview.text) {
      renderContentPreview(el, state.preview.title, state.preview.text, state.preview.type);
    } else {
      el.dataset.mode = "";
      el.innerHTML = '<span class="preview-logo">Nothing projected yet. Select or send content.</span>';
    }
  }

  function renderPreview(type, title, text) {
    state.preview = { title, text, type };
    updatePreviewZone();
  }

  function scrollLyrics(dir) {
    SP.comms.post({ type: "SCROLL", dir });
    const el = op.$("preview");
    if (el && el.scrollHeight > el.clientHeight) {
      el.scrollBy({ top: dir * Math.round(el.clientHeight * 0.4), behavior: "smooth" });
    }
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
    state.lastSent = {
      contentType: payload.contentType,
      title: payload.title,
      mainText: payload.mainText,
      nextText: payload.nextText,
      ctx
    };
    state.preview = { title: payload.title, text: payload.mainText, type: payload.contentType };
    state.displayMode = "content";
    state.canvasShown = true;
    if (op.currentSettings().showClock) {
      op.saveSettings({ showClock: false }, false);
      op.updateClockButtonLabel();
    }
    SP.comms.post(payload);
    renderNowShowing(ctx);
    updatePreviewZone();
    op.updateLiveButton();
    if (op.currentSettings().showUpNext && payload.nextText) {
      SP.comms.post({ type: "UP_NEXT", text: payload.nextText });
    }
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
      postRender(payload, { kind: "song", song: songLike, sectionIndex: sectionIndex || 0 });
    } else if (item.type === "scripture") {
      const payload = {
        type: "RENDER",
        contentType: "SCRIPTURE",
        title: item.title,
        mainText: (item.verses || []).join("\n"),
        nextText: null,
        styling: op.buildStyling(s)
      };
      postRender(payload, {
        kind: "scripture",
        ref: item.title,
        data: { verses: (item.verses || []).map((t) => ({ text: t })) }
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

  function cycleSection(dir) {
    const a = state.activeSong;
    if (!a || !a.song) return false;
    const sections = a.song.sections || [];
    if (sections.length < 2) return false;
    const idx = (a.sectionIndex + dir + sections.length) % sections.length;
    a.sectionIndex = idx;
    state.songSectionIndex = idx;
    if (a.serviceIndex >= 0 && state.service.items[a.serviceIndex]) {
      sendServiceItem(state.service.items[a.serviceIndex], idx);
    } else {
      op.sendSongAdhoc(a.song, idx);
    }
    return true;
  }

  function renderUpNext() {
    const idx =
      state.selectedIndex >= 0 && state.selectedIndex < state.service.items.length - 1
        ? state.selectedIndex + 1
        : state.service.items.length
          ? 0
          : -1;
    const next = idx >= 0 ? state.service.items[idx] : null;
    const line = next ? next.title + (next.subtitle ? " - " + next.subtitle : "") : "Nothing queued";
    op.$("upnext-line").textContent = line;
    op.$("upnext-detail").textContent = line;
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

  Object.assign(window.SP.op, {
    postRender,
    renderPreview,
    updatePreviewZone,
    renderNowShowing,
    renderSetlist,
    selectServiceItem,
    sendServiceItem,
    cycleSection,
    scrollLyrics,
    renderUpNext,
    editServiceItem,
    removeServiceItem,
    saveService,
    newService
  });
})();
