(function () {
  "use strict";

  const op = window.SP.op;
  const state = op.state;
  const esc = op.esc;

  /* ---------- Tab + footer wiring ---------- */

  function setFooterBtn(btn, visible, label, icon) {
    btn.style.display = visible ? "inline-flex" : "none";
    if (!visible) return;
    const labelNode = btn.querySelector(".btn-label");
    const iconNode = btn.querySelector("[data-icon]");
    if (labelNode) labelNode.textContent = label;
    if (iconNode && iconNode.getAttribute("data-icon") !== icon) {
      iconNode.setAttribute("data-icon", icon);
      iconNode.innerHTML = "";
      iconNode.removeAttribute("data-icon-ready");
      SP.icons.inject(iconNode.parentElement);
    }
  }

  function updateFooter(tab) {
    const footer = document.querySelector(".col-left .col-footer");
    if (tab === "plans") {
      footer.style.display = "none";
      return;
    }
    footer.style.display = "flex";
    if (tab === "songs") {
      setFooterBtn(op.$("btn-new-item"), true, "New song", "plus");
      setFooterBtn(op.$("btn-import-item"), true, "Import", "upload");
      setFooterBtn(op.$("btn-export-item"), true, "Export", "download");
    } else if (tab === "scripture") {
      setFooterBtn(op.$("btn-new-item"), false);
      setFooterBtn(op.$("btn-import-item"), true, "Import Bible", "book");
      setFooterBtn(op.$("btn-export-item"), false);
    } else {
      setFooterBtn(op.$("btn-new-item"), true, "New note", "plus");
      setFooterBtn(op.$("btn-import-item"), false);
      setFooterBtn(op.$("btn-export-item"), false);
    }
  }

  function renderTab(tab) {
    op.$("lib-list").style.display = tab === "songs" ? "flex" : "none";
    const searchWrap = op.$("lib-search").parentElement;
    if (searchWrap) searchWrap.style.display = tab === "songs" ? "block" : "none";
    op.$("scripture-pick").style.display = tab === "scripture" ? "flex" : "none";
    op.$("note-editor").style.display = tab === "notes" ? "flex" : "none";
    op.$("plans-pane").style.display = tab === "plans" ? "flex" : "none";
    updateFooter(tab);
    if (tab === "songs") renderLibrary();
    if (tab === "plans" && op.renderPlans) op.renderPlans();
  }

  function onFooterNew() {
    if (state.tab === "songs") openSongModal(null, "library");
    else if (state.tab === "notes") op.$("note-text").focus();
  }

  function onFooterImport() {
    if (state.tab === "songs") importSongs();
    else if (state.tab === "scripture") op.openModalById("import-modal");
  }

  function onFooterExport() {
    if (state.tab === "songs") exportSongs();
  }

  /* ---------- Songs ---------- */

  async function loadSongs() {
    state.songs = await SP.store.db.songs.orderBy("title").toArray();
  }

  function filteredSongs() {
    const q = state.search.toLowerCase();
    return state.songs.filter(
      (s) => !q || s.title.toLowerCase().includes(q) || (s.artist || "").toLowerCase().includes(q)
    );
  }

  function renderLibrary() {
    const list = op.$("lib-list");
    if (state.tab !== "songs") return;

    const songs = filteredSongs();
    if (!songs.length) {
      list.innerHTML =
        '<div class="empty"><span class="icon" data-icon="music"></span><span class="empty-title">No songs yet</span><span>Click New song to add your first song, or Import a song file.</span></div>';
      SP.icons.inject(list);
      return;
    }
    list.innerHTML = "";
    songs.forEach((song) => {
      const row = document.createElement("div");
      row.className = "list-item";
      row.dataset.id = song.id;
      row.innerHTML =
        '<span class="icon" data-icon="music"></span>' +
        '<div class="grow"><div class="title">' +
        esc(song.title) +
        '</div><div class="sub">' +
        esc(song.artist || "Unknown artist") +
        " &middot; " +
        (song.sections || []).length +
        " sections</div></div>" +
        '<div class="actions">' +
        '<button class="icon-btn" data-act="add" title="Add to service plan" data-icon="playlist-add"></button>' +
        '<button class="icon-btn" data-act="edit" title="Edit song" data-icon="pencil"></button>' +
        '<button class="icon-btn" data-act="del" title="Delete song" data-icon="trash"></button>' +
        "</div>";
      list.appendChild(row);
    });
    SP.icons.inject(list);
  }

  async function deleteSong(song) {
    const ok = await op.confirmDialog('Delete "' + song.title + '" from the library?', "Delete song");
    if (!ok) return;
    await SP.store.db.songs.delete(song.id);
    await loadSongs();
    renderLibrary();
    op.toast("Song deleted", "ok");
  }

  function bindLibraryDelegation() {
    op.$("lib-list").addEventListener("click", (e) => {
      const row = e.target.closest(".list-item");
      if (!row) return;
      const song = state.songs.find((s) => s.id == row.dataset.id);
      if (!song) return;
      const actEl = e.target.closest("[data-act]");
      if (!actEl) {
        selectSongForProjection(song, 0);
        return;
      }
      const act = actEl.dataset.act;
      if (act === "add") addSongToService(song);
      else if (act === "edit") openSongModal(song, "library");
      else if (act === "del") deleteSong(song);
    });
  }

  function sectionText(song, i) {
    const sections = song.sections || [];
    const sec = sections[i];
    if (!sec) return "";
    return Array.isArray(sec.lines) ? sec.lines.join("\n") : String(sec.lines || "");
  }

  function selectSongForProjection(song, sectionIndex) {
    sendSongAdhoc(song, sectionIndex);
  }

  function buildStyling(s) {
    const c = s.canvas || {};
    return {
      fontSize: c.fontSize,
      fontFamily: c.fontFamily,
      alignment: c.alignment,
      margin: c.margin,
      lineHeight: c.lineHeight,
      fontWeight: c.fontWeight,
      color: c.color
    };
  }

  function sendSongAdhoc(song) {
    const payload = op.buildSongPayload(song);
    state.activeSong = { song, sectionIndex: 0, serviceIndex: -1 };
    state.activeScripture = null;
    op.postRender(payload, { kind: "song", song, sectionIndex: 0 });
  }

  /* ---------- Song import / export ---------- */

  async function exportSongs() {
    const songs = await SP.store.db.songs.toArray();
    if (!songs.length) {
      op.toast("No songs to export", "err");
      return;
    }
    await op.saveJson("serviceprompt-songs.json", {
      app: "ServicePrompt",
      type: "songs",
      version: 1,
      exportedAt: new Date().toISOString(),
      songs: songs.map((s) => ({ title: s.title, artist: s.artist || "", sections: s.sections || [] }))
    });
    op.toast("Exported " + songs.length + " songs", "ok");
  }

  async function importSongs() {
    const data = await op.pickJson();
    if (!data) return;
    const list = Array.isArray(data) ? data : data.songs || [];
    if (!list.length) {
      op.toast("No songs found in that file", "err");
      return;
    }
    let added = 0;
    for (const s of list) {
      if (!s || !s.title) continue;
      const sections = (s.sections || []).map((x) => ({
        label: x.label || "Section",
        lines: Array.isArray(x.lines) ? x.lines : String(x.lines || "").split(/\r?\n/).filter(Boolean)
      }));
      await SP.store.db.songs.add({
        title: s.title,
        artist: s.artist || "",
        sections,
        updatedAt: Date.now()
      });
      added++;
    }
    await loadSongs();
    renderLibrary();
    op.toast("Imported " + added + " songs", "ok");
  }

  /* ---------- Scripture ---------- */

  const TRANSLATION_NAMES = {
    KJV: "King James Version",
    NKJV: "New King James Version",
    WEB: "World English Bible",
    ASV: "American Standard Version",
    NIV: "New International Version",
    ESV: "English Standard Version",
    NASB: "New American Standard Bible",
    NLT: "New Living Translation",
    AMP: "Amplified Bible",
    MSG: "The Message",
    YLT: "Young's Literal Translation",
    RSV: "Revised Standard Version",
    CSB: "Christian Standard Bible",
    HCSB: "Holman Christian Standard Bible",
    NET: "NET Bible",
    BBE: "Bible in Basic English",
    DBY: "Darby Bible",
    LEB: "Lexham English Bible",
    GNT: "Good News Translation"
  };

  let scriptureChapter = 1;
  let scriptureVerse = 1;

  async function loadTranslations() {
    const codes = await SP.store.listTranslations();
    state.translations = codes.filter((c) => c);
    const names = (op.currentSettings() && op.currentSettings().translations) || {};
    const select = op.$("translation-select");
    select.innerHTML = "";
    state.translations.forEach((code) => {
      const opt = document.createElement("option");
      opt.value = code;
      const full = names[code] || TRANSLATION_NAMES[String(code).toUpperCase()] || "";
      opt.textContent = full && full !== code ? full + " (" + code + ")" : code;
      select.appendChild(opt);
    });
  }

  function populateBooks() {
    const sel = op.$("book-select");
    sel.innerHTML = "";
    SP.store.BOOKS.forEach((name, i) => {
      const opt = document.createElement("option");
      opt.value = i + 1;
      opt.textContent = name;
      sel.appendChild(opt);
    });
  }

  function closeNumPanels() {
    ["chapter-panel", "verse-panel"].forEach((id) => {
      const p = op.$(id);
      if (p) p.hidden = true;
    });
  }

  function toggleNumPanel(id) {
    const panel = op.$(id);
    if (!panel) return;
    const willOpen = panel.hidden;
    closeNumPanels();
    if (willOpen) panel.hidden = false;
  }

  function buildNumGrid(panelId, max, current, onPick) {
    const panel = op.$(panelId);
    panel.innerHTML = "";
    for (let n = 1; n <= max; n++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "num-picker__num" + (n === current ? " active" : "");
      b.textContent = n;
      b.addEventListener("click", () => onPick(n));
      panel.appendChild(b);
    }
  }

  async function renderChapterPicker() {
    const translation = op.$("translation-select").value;
    const book = op.$("book-select").value;
    let max = 1;
    if (translation && book) {
      try {
        max = (await SP.store.maxChapter(translation, book)) || 1;
      } catch (e) {
        max = 1;
      }
    }
    if (scriptureChapter > max) scriptureChapter = max;
    if (scriptureChapter < 1) scriptureChapter = 1;
    op.$("chapter-value").textContent = scriptureChapter;
    buildNumGrid("chapter-panel", max, scriptureChapter, (n) => {
      scriptureChapter = n;
      scriptureVerse = 1;
      op.$("chapter-value").textContent = n;
      closeNumPanels();
      renderVersePicker();
    });
  }

  async function renderVersePicker() {
    const translation = op.$("translation-select").value;
    const book = op.$("book-select").value;
    let max = 1;
    if (translation && book) {
      try {
        max = (await SP.store.maxVerse(translation, book, scriptureChapter)) || 1;
      } catch (e) {
        max = 1;
      }
    }
    if (scriptureVerse > max) scriptureVerse = max;
    if (scriptureVerse < 1) scriptureVerse = 1;
    op.$("verse-value").textContent = scriptureVerse;
    buildNumGrid("verse-panel", max, scriptureVerse, (n) => {
      scriptureVerse = n;
      op.$("verse-value").textContent = n;
      closeNumPanels();
    });
  }

  async function resetScripturePickers() {
    scriptureChapter = 1;
    scriptureVerse = 1;
    await renderChapterPicker();
    await renderVersePicker();
  }

  async function setScriptureSelection(translation, book, chapter, verse) {
    if (translation) op.$("translation-select").value = translation;
    if (book) op.$("book-select").value = book;
    scriptureChapter = Number(chapter) || 1;
    scriptureVerse = Number(verse) || 1;
    await renderChapterPicker();
    await renderVersePicker();
  }

  async function fetchScripture() {
    const translation = op.$("translation-select").value;
    const book = op.$("book-select").value;
    const chapter = scriptureChapter;
    const verse = scriptureVerse;
    const verses = await SP.store.getVerses(translation, book, chapter, verse, verse);
    return { translation, book, chapter, from: verse, to: verse, verses };
  }

  function refString(res) {
    const bookName = SP.store.BOOKS[Number(res.book) - 1] || res.book;
    const code = res.translation ? String(res.translation).toUpperCase() : "";
    return bookName + " " + res.chapter + ":" + res.from + (code ? " (" + code + ")" : "");
  }

  async function scriptureSend() {
    const res = await fetchScripture();
    if (!res.verses.length) {
      op.toast("No verses found for that reference", "err");
      return;
    }
    const ok = await op.showScripture({
      translation: res.translation,
      book: Number(res.book),
      chapter: Number(res.chapter),
      verse: Number(res.from),
      serviceIndex: -1
    });
    if (!ok) {
      op.toast("No verses found for that reference", "err");
      return;
    }
    op.commitPreview();
  }

  function scriptureAddToService() {
    fetchScripture().then((res) => {
      if (!res.verses.length) {
        op.toast("No verses found for that reference", "err");
        return;
      }
      const ref = refString(res);
      state.service.items.push({
        id: SP.store.makeId(),
        type: "scripture",
        title: ref,
        subtitle: ref,
        translation: res.translation,
        book: Number(res.book),
        chapter: Number(res.chapter),
        from: Number(res.from),
        to: Number(res.to),
        verses: res.verses.map((v) => v.text)
      });
      op.renderSetlist();
      op.renderUpNext();
      op.toast("Added scripture to service plan", "ok");
    });
  }

  async function scripturePreview() {
    const res = await fetchScripture();
    const out = op.$("scripture-results");
    if (!res.verses.length) {
      out.textContent = "No verses found for that reference.";
      return;
    }
    out.innerHTML = "";
    res.verses.forEach((v) => {
      const line = document.createElement("div");
      line.innerHTML = '<span class="ref">' + v.verse + "</span> " + esc(v.text);
      out.appendChild(line);
    });
    await op.showScripture({
      translation: res.translation,
      book: Number(res.book),
      chapter: Number(res.chapter),
      verse: Number(res.from),
      serviceIndex: -1
    });
  }

  /* ---------- Notes ---------- */

  function noteSend() {
    const text = op.$("note-text").value.trim();
    if (!text) {
      op.toast("Type an announcement first", "err");
      return;
    }
    const payload = {
      type: "RENDER",
      contentType: "ANNOUNCEMENT",
      title: "Announcement",
      mainText: text,
      nextText: null,
      styling: buildStyling(op.currentSettings())
    };
    op.postRender(payload, { kind: "note", text });
  }

  function noteAddToService() {
    const text = op.$("note-text").value.trim();
    if (!text) {
      op.toast("Type an announcement first", "err");
      return;
    }
    state.service.items.push({
      id: SP.store.makeId(),
      type: "announcement",
      title: "Announcement",
      subtitle: "Note",
      text
    });
    op.renderSetlist();
    op.renderUpNext();
    op.toast("Added to service plan", "ok");
  }

  /* ---------- Song editor modal ---------- */

  function readSectionsFromDom() {
    return Array.from(op.$("sections-editor").querySelectorAll(".section-block")).map((block) => {
      const label = block.querySelector(".sec-label").value.trim() || "Section";
      const lines = block
        .querySelector(".sec-lines")
        .value.split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length);
      return { label, lines };
    });
  }

  function renderSectionEditor() {
    const box = op.$("sections-editor");
    box.innerHTML = "";
    const sections = window.__songDraft.sections;
    sections.forEach((sec, i) => {
      const block = document.createElement("div");
      block.className = "section-block";
      block.innerHTML =
        '<div class="section-block-head">' +
        '<input type="text" class="sec-label" value="' +
        esc(sec.label) +
        '" placeholder="Section label" />' +
        '<button class="icon-btn" data-sec-del="' +
        i +
        '" title="Remove section" data-icon="x"></button>' +
        "</div>" +
        '<textarea class="sec-lines" placeholder="Lyrics, one line per slide line">' +
        esc(Array.isArray(sec.lines) ? sec.lines.join("\n") : sec.lines || "") +
        "</textarea>";
      box.appendChild(block);
    });
    SP.icons.inject(box);
    box.querySelectorAll("[data-sec-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window.__songDraft.sections = readSectionsFromDom();
        window.__songDraft.sections.splice(Number(btn.dataset.secDel), 1);
        renderSectionEditor();
      });
    });
  }

  function addSection() {
    window.__songDraft.sections = readSectionsFromDom();
    window.__songDraft.sections.push({ label: "Section " + (window.__songDraft.sections.length + 1), lines: [] });
    renderSectionEditor();
    const blocks = op.$("sections-editor").querySelectorAll(".section-block");
    const last = blocks[blocks.length - 1];
    if (last) last.querySelector(".sec-label").focus();
  }

  function openSongModal(song, source) {
    const isNew = !song;
    const draft = {
      title: song ? song.title : "",
      artist: song ? song.artist || "" : "",
      sections: song
        ? (song.sections || []).map((x) => ({ label: x.label, lines: Array.from(x.lines || []) }))
        : [{ label: "Verse 1", lines: [] }]
    };
    window.__songDraft = draft;
    window.__songSource = source;
    window.__songRef = song || null;

    op.$("song-modal-title").textContent = isNew ? "New Song" : "Edit Song";
    op.$("song-title").value = draft.title;
    op.$("song-artist").value = draft.artist;
    op.$("btn-song-service-only").style.display = source === "service" && song ? "inline-flex" : "none";
    op.$("btn-song-save-new").style.display = isNew ? "none" : "inline-flex";

    renderSectionEditor();
    op.openModalById("song-modal");
  }

  function collectSongDraft() {
    const draft = window.__songDraft;
    draft.title = op.$("song-title").value.trim();
    draft.artist = op.$("song-artist").value.trim();
    draft.sections = readSectionsFromDom().filter((sec) => sec.lines.length);
    return draft;
  }

  function addSongToService(song) {
    state.service.items.push({
      id: SP.store.makeId(),
      type: "song",
      songId: song.id,
      title: song.title,
      artist: song.artist,
      subtitle: (song.sections || []).length + " sections",
      sections: (song.sections || []).map((x) => ({ label: x.label, lines: Array.from(x.lines || []) }))
    });
    op.renderSetlist();
    op.renderUpNext();
    op.toast('Added "' + song.title + '" to service plan', "ok");
  }

  async function saveSongFromModal(mode) {
    const draft = collectSongDraft();
    if (!draft.title) {
      op.toast("Song needs a title", "err");
      return;
    }
    const source = window.__songSource;
    const ref = window.__songRef;

    if (mode === "new") {
      const id = await SP.store.db.songs.add({
        title: draft.title,
        artist: draft.artist,
        sections: draft.sections,
        updatedAt: Date.now()
      });
      await loadSongs();
      renderLibrary();
      op.toast("Song saved to library", "ok");
      const song = { id, title: draft.title, artist: draft.artist, sections: draft.sections };
      if (state.songEditContext) {
        state.service.items[state.songEditContext.index] = Object.assign(
          {},
          state.service.items[state.songEditContext.index],
          { songId: id, title: draft.title, artist: draft.artist, sections: draft.sections }
        );
        state.songEditContext = null;
        op.renderSetlist();
      } else if (source !== "service") {
        addSongToService(song);
      }
    } else if (mode === "serviceonly") {
      if (state.songEditContext) {
        const item = state.service.items[state.songEditContext.index];
        item.title = draft.title;
        item.artist = draft.artist;
        item.sections = draft.sections;
        item.subtitle = draft.sections.length + " sections";
        state.songEditContext = null;
        op.renderSetlist();
        op.renderUpNext();
        op.toast("Changes saved to this service only", "ok");
      }
    } else {
      if (ref && ref.id) {
        await SP.store.db.songs.update(ref.id, {
          title: draft.title,
          artist: draft.artist,
          sections: draft.sections,
          updatedAt: Date.now()
        });
      } else {
        await SP.store.db.songs.add({
          title: draft.title,
          artist: draft.artist,
          sections: draft.sections,
          updatedAt: Date.now()
        });
      }
      await loadSongs();
      renderLibrary();
      if (state.songEditContext) {
        const item = state.service.items[state.songEditContext.index];
        item.title = draft.title;
        item.artist = draft.artist;
        item.sections = draft.sections;
        item.subtitle = draft.sections.length + " sections";
        state.songEditContext = null;
        op.renderSetlist();
      }
      op.toast("Song updated in library", "ok");
    }
    op.closeModals();
  }

  function bindScripturePickers() {
    op.$("chapter-trigger").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleNumPanel("chapter-panel");
    });
    op.$("verse-trigger").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleNumPanel("verse-panel");
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".num-picker")) closeNumPanels();
    });
    op.$("translation-select").addEventListener("change", () => resetScripturePickers());
    op.$("book-select").addEventListener("change", () => resetScripturePickers());
  }

  bindLibraryDelegation();
  bindScripturePickers();

  Object.assign(window.SP.op, {
    renderTab,
    onFooterNew,
    onFooterImport,
    onFooterExport,
    loadSongs,
    renderLibrary,
    sectionText,
    selectSongForProjection,
    sendSongAdhoc,
    buildStyling,
    exportSongs,
    importSongs,
    loadTranslations,
    populateBooks,
    fetchScripture,
    renderChapterPicker,
    renderVersePicker,
    resetScripturePickers,
    setScriptureSelection,
    scriptureSend,
    scriptureAddToService,
    scripturePreview,
    noteSend,
    noteAddToService,
    renderSectionEditor,
    addSection,
    openSongModal,
    saveSongFromModal,
    addSongToService
  });
})();
