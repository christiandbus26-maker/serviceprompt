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
    const importBtn = op.$("btn-import-item");
    if (importBtn) importBtn.classList.toggle("btn-accent", tab === "scripture");
    if (tab === "songs") {
      setFooterBtn(op.$("btn-new-item"), true, "New song", "plus");
      setFooterBtn(op.$("btn-import-item"), true, "Import", "download");
      setFooterBtn(op.$("btn-export-item"), true, "Export", "upload");
    } else if (tab === "scripture") {
      setFooterBtn(op.$("btn-new-item"), false);
      setFooterBtn(op.$("btn-import-item"), true, "Import Bible Translation", "book");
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
    if (tab === "scripture") syncScriptureLoading();
    if (tab === "songs") renderLibrary();
    if (tab === "plans" && op.renderPlans) op.renderPlans();
  }

  // Replay the latest bible-seed snapshot whenever the Scripture tab opens so a
  // first-launch seeding pass that started earlier is still visible here.
  function syncScriptureLoading() {
    const seed = op.getScriptureSeed ? op.getScriptureSeed() : null;
    if (!seed) return;
    if (seed.active || seed.value > 0 || seed.state === "ready" || seed.state === "error") {
      showScriptureLoading(seed);
    } else {
      showScriptureLoading(null);
    }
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

  // Re-render the library and, if the active search filter would hide the
  // given song, clear the filter so the freshly saved song is visible.
  function ensureSongVisibleInLibrary(song) {
    const q = (state.search || "").toLowerCase();
    const title = (song.title || "").toLowerCase();
    const artist = (song.artist || "").toLowerCase();
    const matches = !q || title.includes(q) || artist.includes(q);
    if (!matches) {
      state.search = "";
      const si = op.$("lib-search");
      if (si) si.value = "";
    }
    renderLibrary();
  }

  function filteredSongs() {
    const q = state.search.toLowerCase();
    return state.songs.filter(
      (s) => !q || s.title.toLowerCase().includes(q) || (s.artist || "").toLowerCase().includes(q)
    );
  }

  function renderLibrary() {
    const list = op.$("lib-list");
    // Render even when the Songs tab is hidden so the list is never stale
    // after a save performed from another section (e.g. the Plan editor).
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
        '<button class="icon-btn" data-act="export" title="Export" data-icon="upload"></button>' +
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
      if (act === "export") exportSingleSong(song);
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

  function songExportShape(s) {
    return { title: s.title, artist: s.artist || "", sections: s.sections || [] };
  }

  async function exportSingleSong(song) {
    const safe = (song.title || "song").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
    try {
      op.progressStart("Exporting song...");
      op.progressUpdate(30, song.title);
      await op.nextFrame();
      const ok = await op.saveJson("serviceprompt-song-" + safe + ".json", {
        app: "ServicePrompt",
        type: "songs",
        version: 1,
        exportedAt: new Date().toISOString(),
        songs: [songExportShape(song)]
      });
      op.progressUpdate(ok ? 100 : 0, ok ? "Done" : "");
      if (ok) op.toast('Exported "' + song.title + '"', "ok");
    } finally {
      op.progressEnd();
    }
  }

  async function exportSongs() {
    const songs = await SP.store.db.songs.toArray();
    if (!songs.length) {
      op.toast("No songs to export", "err");
      return;
    }
    const ok = await op.confirmDialog(
      "You are about to export your entire song library (" + songs.length + " songs). Continue?",
      "Export song library"
    );
    if (!ok) return;
    try {
      op.progressStart("Exporting song library...");
      op.progressUpdate(15, songs.length + " songs");
      await op.nextFrame();
      op.progressUpdate(55, "Preparing file...");
      await op.nextFrame();
      const saved = await op.saveJson("serviceprompt-songs.json", {
        app: "ServicePrompt",
        type: "songs",
        version: 1,
        exportedAt: new Date().toISOString(),
        songs: songs.map(songExportShape)
      });
      op.progressUpdate(saved ? 100 : 0, saved ? "Done" : "");
      if (saved) op.toast("Exported " + songs.length + " songs", "ok");
    } finally {
      op.progressEnd();
    }
  }

  function normalizeImportedSong(s) {
    return {
      title: String(s.title || "").trim(),
      artist: String(s.artist || "").trim(),
      sections: (s.sections || []).map((x) => ({
        label: x.label || "Section",
        lines: Array.isArray(x.lines) ? x.lines : String(x.lines || "").split(/\r?\n/).filter(Boolean)
      }))
    };
  }

  function songKey(s) {
    return (s.title || "").trim().toLowerCase() + "|" + (s.artist || "").trim().toLowerCase();
  }

  async function importSongs() {
    const data = await op.pickJson();
    if (!data) return;
    const list = Array.isArray(data) ? data : data.songs || [];
    if (!list.length) {
      op.toast("No songs found in that file", "err");
      return;
    }
    const incoming = list.filter((s) => s && s.title).map(normalizeImportedSong);
    if (!incoming.length) {
      op.toast("No valid songs in that file", "err");
      return;
    }

    const existing = await SP.store.db.songs.toArray();
    const byKey = new Map();
    existing.forEach((s) => byKey.set(songKey(s), s));
    const duplicates = incoming.filter((s) => byKey.has(songKey(s)));

    let mode = "skip";
    if (duplicates.length) {
      const choice = await op.choiceDialog(
        duplicates.length + " of " + incoming.length + " song(s) already exist in your library. " +
          "Choose Override to replace the existing songs with the imported versions, or Skip to keep your current songs and only add new ones.",
        "Duplicate songs found"
      );
      if (choice === null) return;
      mode = choice;
    }

    try {
      op.progressStart("Importing songs...");
      op.progressUpdate(0, "0 / " + incoming.length);
      await op.nextFrame();
      let added = 0;
      let updated = 0;
      let skipped = 0;
      for (let i = 0; i < incoming.length; i++) {
        const s = incoming[i];
        const k = songKey(s);
        const ex = byKey.get(k);
        if (ex && ex.id != null) {
          if (mode === "override") {
            await SP.store.db.songs.update(ex.id, {
              title: s.title,
              artist: s.artist,
              sections: s.sections,
              updatedAt: Date.now()
            });
            updated++;
          } else {
            skipped++;
          }
        } else {
          const id = await SP.store.db.songs.add({
            title: s.title,
            artist: s.artist,
            sections: s.sections,
            updatedAt: Date.now()
          });
          byKey.set(k, { id, title: s.title, artist: s.artist });
          added++;
        }
        if (i % 3 === 0 || i === incoming.length - 1) {
          op.progressUpdate(((i + 1) / incoming.length) * 100, i + 1 + " / " + incoming.length);
          await op.nextFrame();
        }
      }
      await loadSongs();
      renderLibrary();
      op.toast("Imported " + added + ", updated " + updated + ", skipped " + skipped, "ok");
    } finally {
      op.progressEnd();
    }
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
    GNT: "Good News Translation",
    NIRV: "New International Reader's Version",
    ADB: "Ang Dating Biblia",
    ASND: "Ang Salita ng Diyos",
    MBB: "Magandang Balita Biblia"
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

  /* ---------- Bible library loading progress ---------- */

  function showScriptureLoading(progress) {
    const box = op.$("scripture-loading");
    if (!box) return;
    if (!progress) {
      box.hidden = true;
      box.classList.remove("is-ready", "is-error");
      return;
    }
    box.hidden = false;
    const pct = Math.max(0, Math.min(100, Math.round((Number(progress.value) || 0) * 100)));
    const stateName = progress.state || "loading";
    box.classList.toggle("is-ready", stateName === "ready");
    box.classList.toggle("is-error", stateName === "error");
    const fill = box.querySelector(".scripture-loading__fill");
    if (fill) fill.style.width = pct + "%";
    const pctEl = box.querySelector(".scripture-loading__percent");
    if (pctEl) pctEl.textContent = pct + "%";
    const textEl = box.querySelector(".scripture-loading__text");
    if (textEl && progress.text) textEl.textContent = progress.text;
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
      ensureSongVisibleInLibrary({ title: draft.title, artist: draft.artist });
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
      ensureSongVisibleInLibrary({ title: draft.title, artist: draft.artist });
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

  function defaultTranslationName(code) {
    return TRANSLATION_NAMES[String(code).toUpperCase()] || code;
  }

  function openRenameTranslation() {
    const code = op.$("translation-select").value;
    if (!code) return;
    const names = (op.currentSettings() && op.currentSettings().translations) || {};
    op.$("rename-translation-code").value = code;
    op.$("rename-translation-name").value = names[code] || defaultTranslationName(code);
    op.openModalById("rename-translation-modal");
    setTimeout(() => op.$("rename-translation-name").focus(), 40);
  }

  async function applyTranslationName(code, name) {
    const clean = String(name || "").trim();
    const translations = Object.assign({}, (op.currentSettings() && op.currentSettings().translations) || {});
    if (!clean || clean === defaultTranslationName(code)) delete translations[code];
    else translations[code] = clean;
    await op.saveSettings({ translations });
    await loadTranslations();
    op.closeModals();
    op.toast("Bible name updated", "ok");
  }

  async function saveRenameTranslation() {
    const code = op.$("rename-translation-code").value;
    if (!code) return;
    await applyTranslationName(code, op.$("rename-translation-name").value);
  }

  async function resetRenameTranslation() {
    const code = op.$("rename-translation-code").value;
    if (!code) return;
    await applyTranslationName(code, defaultTranslationName(code));
  }

  function bindScripturePickers() {
    op.$("btn-edit-translation").addEventListener("click", openRenameTranslation);
    op.$("btn-rename-translation-save").addEventListener("click", saveRenameTranslation);
    op.$("btn-rename-translation-reset").addEventListener("click", resetRenameTranslation);
    op.$("rename-translation-name").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        saveRenameTranslation();
      }
    });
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
    openRenameTranslation,
    populateBooks,
    fetchScripture,
    renderChapterPicker,
    renderVersePicker,
    showScriptureLoading,
    resetScripturePickers,
    setScriptureSelection,
    scriptureSend,
    scriptureAddToService,
    scripturePreview,
    noteSend,
    renderSectionEditor,
    addSection,
    openSongModal,
    saveSongFromModal,
    addSongToService
  });
})();
