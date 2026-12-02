(function () {
  "use strict";

  const op = window.SP.op;
  const state = op.state;

  /* ---------- Progress overlay ---------- */

  function progressStart(label) {
    const ov = op.$("progress-overlay");
    if (!ov) return;
    const l = op.$("progress-label");
    if (l) l.textContent = label || "Working...";
    const s = op.$("progress-sub");
    if (s) s.textContent = "";
    progressUpdate(0, "");
    ov.hidden = false;
  }

  function progressUpdate(pct, text) {
    const f = op.$("progress-fill");
    if (f) f.style.width = Math.max(0, Math.min(100, Math.round(pct))) + "%";
    if (text != null) {
      const s = op.$("progress-sub");
      if (s) s.textContent = text;
    }
  }

  function progressEnd() {
    const ov = op.$("progress-overlay");
    if (ov) ov.hidden = true;
  }

  // Yield to the browser so the progress bar can actually paint.
  function nextFrame() {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }

  /* ---------- File helpers ---------- */

  function pickLocalFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      if (accept) input.accept = accept;
      input.style.position = "fixed";
      input.style.left = "-9999px";
      document.body.appendChild(input);
      let done = false;
      const finish = (val) => {
        if (done) return;
        done = true;
        resolve(val);
        input.remove();
      };
      input.addEventListener("change", () => {
        finish(input.files && input.files[0] ? input.files[0] : null);
      });
      window.addEventListener(
        "focus",
        () => {
          setTimeout(() => {
            if (!done && (!input.files || !input.files.length)) finish(null);
          }, 400);
        },
        { once: true }
      );
      input.click();
    });
  }

  function readFileText(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = reject;
      r.readAsText(file);
    });
  }

  function readFileDataUrl(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }

  async function saveJson(defaultName, obj) {
    const json = JSON.stringify(obj, null, 2);
    if (SP.comms.isTauri()) {
      try {
        const path = await SP.comms.invoke("pick_save_path", { defaultName });
        if (!path) return false;
        await SP.comms.invoke("save_text_file", { path, content: json });
        return true;
      } catch (e) {
        op.toast("Could not save file", "err");
        return false;
      }
    }
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = defaultName;
    a.click();
    URL.revokeObjectURL(url);
    return true;
  }

  async function pickJson() {
    let content = null;
    if (SP.comms.isTauri()) {
      try {
        const path = await SP.comms.invoke("pick_open_path");
        if (!path) return null;
        content = await SP.comms.invoke("read_file_text", { path });
      } catch (e) {
        op.toast("Could not read file", "err");
        return null;
      }
    } else {
      const f = await pickLocalFile(".json,application/json");
      if (!f) return null;
      content = await readFileText(f);
    }
    try {
      return JSON.parse(content);
    } catch (e) {
      op.toast("Invalid JSON file", "err");
      return null;
    }
  }

  /* ---------- Settings modal ---------- */

  function renderLogoPreview() {
    const el = op.$("logo-preview");
    if (state.logo) {
      el.innerHTML = '<img src="' + state.logo + '" alt="Church logo" />';
    } else {
      el.innerHTML = '<span class="empty-txt">No logo uploaded</span>';
    }
  }

  function markSwatches() {
    const s = op.currentSettings();
    const accent = (s.accent || "").toLowerCase();
    const color = ((s.canvas && s.canvas.color) || "").toLowerCase();
    const bg = ((s.canvas && s.canvas.background) || "").toLowerCase();
    document.querySelectorAll("#bg-swatches .accent-swatch").forEach((sw) => {
      sw.classList.toggle("active", sw.dataset.bg.toLowerCase() === bg);
    });
    document.querySelectorAll("#accent-swatches .accent-swatch").forEach((sw) => {
      sw.classList.toggle("active", sw.dataset.accent.toLowerCase() === accent);
    });
    document.querySelectorAll("#text-swatches .accent-swatch").forEach((sw) => {
      sw.classList.toggle("active", sw.dataset.color.toLowerCase() === color);
    });
    document.querySelectorAll("#set-weight button").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.weight) === Number(s.canvas.fontWeight || 700));
    });
    document.querySelectorAll("#set-alignment button").forEach((b) => {
      b.classList.toggle("active", b.dataset.align === (s.canvas.alignment || "center"));
    });
  }

  function openSettingsModal() {
    const s = op.currentSettings();
    op.$("set-accent").value = s.accent || "#7c6fff";
    op.$("set-font-family").value = s.canvas.fontFamily;
    op.$("set-font-size").value = s.canvas.fontSize;
    op.$("set-font-size-val").textContent = s.canvas.fontSize + "px";
    op.$("set-line-height").value = Math.round(s.canvas.lineHeight * 10);
    op.$("set-line-height-val").textContent = s.canvas.lineHeight.toFixed(1);
    op.$("set-margin").value = s.canvas.margin;
    op.$("set-margin-val").textContent = s.canvas.margin + "px";
    op.$("set-text-color").value = s.canvas.color || "#f4f6fb";
    op.$("set-canvas-bg").value = s.canvas.background || "#0b0c0f";
    op.$("set-animations").checked = !!s.animations;
    markSwatches();
    renderLogoPreview();
    op.openModalById("settings-modal");
  }

  function syncSettingsControls() {
    const s = op.currentSettings();
    op.$("set-font-size-val").textContent = s.canvas.fontSize + "px";
    op.$("set-line-height-val").textContent = s.canvas.lineHeight.toFixed(1);
    op.$("set-margin-val").textContent = s.canvas.margin + "px";
  }

  function readAlignment() {
    const active = document.querySelector("#set-alignment button.active");
    return active ? active.dataset.align : "center";
  }

  function readWeight() {
    const active = document.querySelector("#set-weight button.active");
    return active ? Number(active.dataset.weight) : 700;
  }

  function applySettingsFromControls() {
    const accent = op.$("set-accent").value;
    const color = op.$("set-text-color").value;
    const background = op.$("set-canvas-bg").value;
    op.saveSettings(
      {
        accent,
        canvas: {
          fontFamily: op.$("set-font-family").value,
          fontSize: Number(op.$("set-font-size").value),
          fontWeight: readWeight(),
          alignment: readAlignment(),
          margin: Number(op.$("set-margin").value),
          lineHeight: Number(op.$("set-line-height").value) / 10,
          color,
          background
        },
        animations: op.$("set-animations").checked
      },
      true
    ).then(() => {
      syncSettingsControls();
      markSwatches();
    });
  }

  function applyAccentChoice(hex) {
    op.$("set-accent").value = hex;
    applySettingsFromControls();
  }

  function applyTextColorChoice(hex) {
    op.$("set-text-color").value = hex;
    applySettingsFromControls();
  }

  function applyBgChoice(hex) {
    op.$("set-canvas-bg").value = hex;
    applySettingsFromControls();
  }

  /* ---------- Logo ---------- */

  async function uploadLogo() {
    const f = await pickLocalFile("image/*");
    if (!f) return;
    const dataUrl = await readFileDataUrl(f);
    state.logo = dataUrl;
    await SP.store.setLogo(dataUrl);
    renderLogoPreview();
    SP.comms.post({ type: "LOGO", dataUrl });
    SP.comms.previewPost({ type: "LOGO", dataUrl });
    op.toast("Logo uploaded", "ok");
  }

  async function removeLogo() {
    await SP.store.clearLogo();
    state.logo = null;
    renderLogoPreview();
    SP.comms.post({ type: "LOGO", dataUrl: null });
    SP.comms.previewPost({ type: "LOGO", dataUrl: null });
    op.toast("Logo removed", "ok");
  }

  /* ---------- Backup ---------- */

  async function exportBackup() {
    const data = {
      app: "ServicePrompt",
      version: 1,
      exportedAt: new Date().toISOString(),
      songs: await SP.store.db.songs.toArray(),
      services: await SP.store.db.services.toArray(),
      settings: await SP.store.db.settings.toArray(),
      media: await SP.store.db.media.toArray(),
      scriptures: await SP.store.db.scriptures.toArray()
    };
    const date = new Date().toISOString().slice(0, 10);
    const ok = await saveJson("serviceprompt-backup-" + date + ".json", data);
    if (ok) op.toast("Backup saved", "ok");
  }

  async function importBackup() {
    const data = await pickJson();
    if (!data) return;
    const proceed = await op.confirmDialog("Restore this backup into the app?", "Restore backup");
    if (!proceed) return;
    const overwrite = await op.confirmDialog(
      "Replace all current songs, plans and Bibles with the backup? Choose Cancel to merge instead.",
      "Merge or overwrite"
    );
    try {
      const db = SP.store.db;
      await db.transaction("rw", db.songs, db.services, db.settings, db.media, db.scriptures, async () => {
        if (overwrite) {
          await db.songs.clear();
          await db.services.clear();
          await db.media.clear();
          await db.scriptures.clear();
        }
        if (data.songs && data.songs.length) await db.songs.bulkPut(data.songs);
        if (data.services && data.services.length) await db.services.bulkPut(data.services);
        if (data.media && data.media.length) await db.media.bulkPut(data.media);
        if (data.scriptures && data.scriptures.length) await db.scriptures.bulkPut(data.scriptures);
        if (data.settings && data.settings.length) await db.settings.bulkPut(data.settings);
      });
      await op.reloadSettings();
      op.applyTheme();
      await op.loadSongs();
      op.renderLibrary();
      await op.renderPlans();
      const logo = await SP.store.getLogo();
      state.logo = logo ? logo.dataUrl : null;
      op.toast(overwrite ? "Data restored" : "Backup merged", "ok");
    } catch (e) {
      op.toast("Restore failed", "err");
    }
  }

  /* ---------- Bible import ---------- */

  async function pickImportFile() {
    if (SP.comms.isTauri()) {
      try {
        const path = await SP.comms.invoke("pick_bible_file");
        if (!path) return;
        state.importPath = path;
        state.pendingImportFile = null;
        state.importFileName = path.split(/[\\/]/).pop();
        op.$("import-file").value = state.importFileName;
      } catch (e) {
        op.toast("Could not open file dialog", "err");
      }
    } else {
      const f = await pickLocalFile(".json,.xml,.usfm,.txt,.sqlite,.sqlite3,.db");
      if (!f) return;
      state.importPath = null;
      state.pendingImportFile = f;
      state.importFileName = f.name;
      op.$("import-file").value = f.name;
    }
  }

  async function startImport() {
    const code = op.$("import-code").value.trim().toUpperCase();
    const name = op.$("import-name").value.trim();
    if (!code) {
      op.toast("Enter a translation code", "err");
      return;
    }
    if (!state.importFileName && !state.importPath && !state.pendingImportFile) {
      op.toast("Choose a Bible file first", "err");
      return;
    }

    const startBtn = op.$("btn-import-start");
    const pickBtn = op.$("btn-import-pick");
    const spinner = op.$("import-spinner");
    const label = op.$("import-btn-label");
    const status = op.$("import-status");
    const statusText = op.$("import-status-text");

    const setLoading = (on, text) => {
      if (startBtn) {
        startBtn.disabled = on;
        startBtn.classList.toggle("is-loading", on);
      }
      if (pickBtn) pickBtn.disabled = on;
      if (spinner) spinner.hidden = !on;
      if (label) label.textContent = on ? "Importing..." : "Import";
      if (status) status.hidden = !on;
      if (statusText && text) statusText.textContent = text;
    };

    setLoading(true, "Reading file...");
    // Let the browser paint the loading state before heavy parsing.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    try {
      let rows;
      if (SP.comms.isTauri() && state.importPath) {
        const ext = state.importFileName.split(".").pop().toLowerCase();
        if (["sqlite", "sqlite3", "db"].includes(ext)) {
          rows = await SP.bibleImport.parseFile(state.importPath, null, code);
        } else {
          const content = await SP.comms.invoke("read_file_text", { path: state.importPath });
          rows = await SP.bibleImport.parseFile(state.importFileName, content, code);
        }
      } else if (state.pendingImportFile) {
        const f = state.pendingImportFile;
        const ext = f.name.split(".").pop().toLowerCase();
        if (["sqlite", "sqlite3", "db"].includes(ext)) {
          op.toast("sqlite import requires the desktop app", "err");
          return;
        }
        const content = await readFileText(f);
        rows = await SP.bibleImport.parseFile(f.name, content, code);
      }
      if (!rows || !rows.length) {
        op.toast("No verses parsed from that file", "err");
        return;
      }
      if (statusText) statusText.textContent = "Importing " + rows.length.toLocaleString() + " verses...";
      const count = await SP.store.importVerses(code, rows);
      await SP.settings.update({
        translations: Object.assign({}, op.currentSettings().translations, { [code]: name || code })
      });
      await op.loadTranslations();
      op.closeModals();
      op.toast(count + " verses imported as " + code, "ok");
    } catch (e) {
      console.error(e);
      op.toast("Import failed: " + (e && e.message ? e.message : e), "err");
    } finally {
      setLoading(false);
    }
  }

  Object.assign(window.SP.op, {
    progressStart,
    progressUpdate,
    progressEnd,
    nextFrame,
    pickLocalFile,
    readFileText,
    readFileDataUrl,
    saveJson,
    pickJson,
    openSettingsModal,
    syncSettingsControls,
    applySettingsFromControls,
    applyAccentChoice,
    applyTextColorChoice,
    applyBgChoice,
    renderLogoPreview,
    uploadLogo,
    removeLogo,
    exportBackup,
    importBackup,
    pickImportFile,
    startImport
  });
})();
