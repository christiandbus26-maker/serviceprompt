(function () {
  "use strict";

  const op = window.SP.op;
  const state = op.state;
  const esc = op.esc;

  function songsFromItems(items) {
    const seen = new Set();
    const out = [];
    (items || []).forEach((it) => {
      if (it.type !== "song") return;
      const key = (it.title || "").toLowerCase() + "|" + (it.artist || "").toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ title: it.title, artist: it.artist || "", sections: it.sections || [] });
    });
    return out;
  }

  async function ensureLibrarySongs(songs) {
    if (!songs || !songs.length) return;
    const existing = await SP.store.db.songs.toArray();
    const map = new Map();
    existing.forEach((s) => map.set((s.title || "").toLowerCase() + "|" + (s.artist || "").toLowerCase(), s.id));
    for (const s of songs) {
      if (!s || !s.title) continue;
      const key = (s.title || "").toLowerCase() + "|" + (s.artist || "").toLowerCase();
      if (map.has(key)) continue;
      const id = await SP.store.db.songs.add({
        title: s.title,
        artist: s.artist || "",
        sections: s.sections || [],
        updatedAt: Date.now()
      });
      map.set(key, id);
    }
  }

  async function ensureSongsFromItems(items) {
    await ensureLibrarySongs(songsFromItems(items));
    const existing = await SP.store.db.songs.toArray();
    const map = new Map();
    existing.forEach((s) => map.set((s.title || "").toLowerCase() + "|" + (s.artist || "").toLowerCase(), s.id));
    (items || []).forEach((item) => {
      if (item.type !== "song") return;
      const key = (item.title || "").toLowerCase() + "|" + (item.artist || "").toLowerCase();
      if (map.has(key)) item.songId = map.get(key);
    });
  }

  async function renderPlans() {
    state.plans = await SP.store.db.services.orderBy("updatedAt").reverse().toArray();
    const list = op.$("plans-list");
    if (!state.plans.length) {
      list.innerHTML =
        '<div class="empty"><span class="icon" data-icon="list-check"></span><span class="empty-title">No service plans yet</span><span>Click New to build one, or Import a plan file.</span></div>';
      SP.icons.inject(list);
      return;
    }
    list.innerHTML = "";
    state.plans.forEach((plan) => {
      const row = document.createElement("div");
      row.className = "list-item plan-item" + (plan.id === state.service.id ? " current" : "");
      row.dataset.planId = plan.id;
      const count = (plan.items || []).length;
      let dateTxt = "";
      try {
        dateTxt = new Date(plan.date || plan.updatedAt || Date.now()).toLocaleDateString();
      } catch (e) {
        dateTxt = "";
      }
      row.innerHTML =
        '<div class="grow"><div class="title">' +
        esc(plan.name || "Untitled service") +
        '</div><div class="sub">' +
        (dateTxt ? esc(dateTxt) + " &middot; " : "") +
        count +
        ' items</div></div>' +
        '<span class="plan-count">' +
        count +
        "</span>" +
        '<div class="actions">' +
        '<button class="icon-btn" data-plan-act="edit" title="Edit plan" data-icon="pencil"></button>' +
        '<button class="icon-btn" data-plan-act="export" title="Export plan" data-icon="upload"></button>' +
        '<button class="icon-btn" data-plan-act="copy" title="Duplicate plan" data-icon="copy"></button>' +
        '<button class="icon-btn" data-plan-act="del" title="Delete plan" data-icon="trash"></button>' +
        "</div>";
      list.appendChild(row);
    });
    SP.icons.inject(list);
  }

  function openPlan(id) {
    const plan = state.plans.find((p) => p.id === id);
    if (!plan) return;
    state.service = {
      id: plan.id,
      name: plan.name || "Today's Service",
      items: JSON.parse(JSON.stringify(plan.items || []))
    };
    state.selectedIndex = -1;
    state.songSectionIndex = 0;
    op.setPlanTitle(state.service.name);
    op.renderSetlist();
    op.renderUpNext();
    renderPlans();
    op.toast('Opened "' + state.service.name + '"', "ok");
  }

  async function duplicatePlan(id) {
    const plan = state.plans.find((p) => p.id === id);
    if (!plan) return;
    const copy = {
      name: (plan.name || "Service") + " (copy)",
      date: new Date().toISOString(),
      items: JSON.parse(JSON.stringify(plan.items || [])),
      updatedAt: Date.now()
    };
    await SP.store.db.services.add(copy);
    await renderPlans();
    op.toast("Plan duplicated", "ok");
  }

  async function deletePlan(id) {
    const plan = state.plans.find((p) => p.id === id);
    if (!plan) return;
    const ok = await op.confirmDialog('Delete service plan "' + (plan.name || "Untitled") + '"?', "Delete plan");
    if (!ok) return;
    await SP.store.db.services.delete(id);
    if (state.service.id === id) {
      state.service = { id: null, name: "Today's Service", items: [] };
      op.setPlanTitle("Today's Service");
      op.renderSetlist();
      op.renderUpNext();
    }
    await renderPlans();
    op.toast("Plan deleted", "ok");
  }

  function exportPayload(plans) {
    const items = [];
    plans.forEach((p) => (p.items || []).forEach((it) => items.push(it)));
    return {
      app: "ServicePrompt",
      type: plans.length > 1 ? "service-plans" : "service-plan",
      version: 1,
      exportedAt: new Date().toISOString(),
      plans: plans.map((p) => ({ name: p.name, date: p.date, items: p.items || [] })),
      songs: songsFromItems(items)
    };
  }

  async function exportPlan(id) {
    const plan = state.plans.find((p) => p.id === id);
    if (!plan) return;
    const safe = (plan.name || "service").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
    await op.saveJson("serviceprompt-" + safe + ".json", exportPayload([plan]));
    op.toast("Plan exported", "ok");
  }

  async function exportAllPlans() {
    const plans = await SP.store.db.services.orderBy("updatedAt").reverse().toArray();
    if (!plans.length) {
      op.toast("No plans to export", "err");
      return;
    }
    await op.saveJson("serviceprompt-service-plans.json", exportPayload(plans));
    op.toast("Exported " + plans.length + " plans", "ok");
  }

  async function importPlan() {
    const data = await op.pickJson();
    if (!data) return;
    let plansIn = [];
    if (Array.isArray(data)) plansIn = data;
    else if (Array.isArray(data.plans)) plansIn = data.plans;
    else if (data.plan) plansIn = [data.plan];
    if (!plansIn.length) {
      op.toast("No service plans found in that file", "err");
      return;
    }

    if (data.songs && data.songs.length) await ensureLibrarySongs(data.songs);

    let added = 0;
    for (const p of plansIn) {
      const items = JSON.parse(JSON.stringify(p.items || []));
      await ensureSongsFromItems(items);
      await SP.store.db.services.add({
        name: p.name || "Imported Service",
        date: p.date || new Date().toISOString(),
        items,
        updatedAt: Date.now()
      });
      added++;
    }
    await op.loadSongs();
    op.renderLibrary();
    await renderPlans();
    op.toast("Imported " + added + " plan" + (added === 1 ? "" : "s"), "ok");
  }

  op.$("plans-list").addEventListener("click", (e) => {
    const row = e.target.closest(".list-item");
    if (!row) return;
    const id = Number(row.dataset.planId);
    const actEl = e.target.closest("[data-plan-act]");
    if (!actEl) {
      openPlan(id);
      return;
    }
    const act = actEl.dataset.planAct;
    const plan = state.plans.find((p) => p.id === id);
    if (act === "edit") openPlanModal(plan);
    else if (act === "export") exportPlan(id);
    else if (act === "copy") duplicatePlan(id);
    else if (act === "del") deletePlan(id);
  });

  /* ---------- Create / Edit Plan modal ---------- */

  let planDraft = null;
  let planDragIdx = null;

  function planTypeIcon(t) {
    return t === "song" ? "music" : t === "scripture" ? "book" : "speakerphone";
  }

  function songToPlanItem(song) {
    return {
      id: SP.store.makeId(),
      type: "song",
      songId: song.id,
      title: song.title,
      artist: song.artist || "",
      subtitle: (song.sections || []).length + " sections",
      sections: (song.sections || []).map((x) => ({ label: x.label, lines: Array.from(x.lines || []) }))
    };
  }

  function openPlanModal(plan) {
    planDraft = {
      id: plan ? plan.id : null,
      mode: plan ? "edit" : "create",
      name: plan ? plan.name || "" : "",
      items: plan ? JSON.parse(JSON.stringify(plan.items || [])) : []
    };
    op.$("plan-modal-title").textContent = plan ? "Edit Plan" : "Create Plan";
    op.$("btn-plan-save").textContent = plan ? "Save Plan" : "Create Plan";
    op.$("plan-name-input").value = planDraft.name;
    op.$("plan-song-search").value = "";
    if (op.$("plan-announcement")) op.$("plan-announcement").value = "";
    ensurePlanPickers().then(resetPlanScripture);
    renderPlanDraftItems();
    renderPlanSongResults();
    op.openModalById("plan-modal");
    op.$("plan-name-input").focus();
  }

  function renderPlanDraftItems() {
    const box = op.$("plan-items");
    if (!planDraft || !planDraft.items.length) {
      box.innerHTML = '<div class="setlist-empty">No items yet. Add songs, scripture, or announcements below.</div>';
      return;
    }
    box.innerHTML = planDraft.items
      .map((it, i) => {
        return (
          '<div class="list-item" draggable="true" data-plan-item="' + i + '">' +
          '<span class="grip" data-icon="grip-vertical"></span>' +
          '<span class="type-chip" data-icon="' + planTypeIcon(it.type) + '"></span>' +
          '<div class="grow"><div class="title">' +
          esc(it.title) +
          '</div><div class="sub">' +
          esc(it.subtitle || "") +
          "</div></div>" +
          '<button class="icon-btn" data-plan-item-del="' + i + '" title="Remove" data-icon="trash"></button>' +
          "</div>"
        );
      })
      .join("");
    SP.icons.inject(box);
  }

  function renderPlanSongResults() {
    const list = op.$("plan-song-results");
    const hint = op.$("plan-song-hint");
    const q = (op.$("plan-song-search").value || "").trim().toLowerCase();
    if (!q) {
      list.innerHTML = "";
      if (hint) hint.hidden = false;
      return;
    }
    if (hint) hint.hidden = true;
    const songs = (state.songs || []).filter(
      (s) => (s.title || "").toLowerCase().includes(q) || (s.artist || "").toLowerCase().includes(q)
    );
    if (!songs.length) {
      list.innerHTML =
        '<div class="empty" style="padding:16px"><span>No songs match "' + esc(q) + '".</span></div>';
      return;
    }
    list.innerHTML = songs
      .slice(0, 60)
      .map((s) => {
        return (
          '<div class="list-item" data-song-add="' + s.id + '">' +
          '<span class="icon" data-icon="music"></span>' +
          '<div class="grow"><div class="title">' +
          esc(s.title) +
          '</div><div class="sub">' +
          esc(s.artist || "Unknown artist") +
          "</div></div>" +
          '<button class="icon-btn" data-song-add="' + s.id + '" title="Add to plan" data-icon="plus"></button>' +
          "</div>"
        );
      })
      .join("");
    SP.icons.inject(list);
  }

  function addSongToPlanDraft(songId) {
    if (!planDraft) return;
    const song = (state.songs || []).find((s) => s.id == songId);
    if (!song) return;
    planDraft.items.push(songToPlanItem(song));
    renderPlanDraftItems();
  }

  let planChapter = 1;
  let planFrom = 1;
  let planTo = 1;

  async function ensurePlanPickers() {
    const bookSel = op.$("plan-book");
    if (bookSel && !bookSel.options.length) {
      SP.store.BOOKS.forEach((name, i) => {
        const o = document.createElement("option");
        o.value = i + 1;
        o.textContent = name;
        bookSel.appendChild(o);
      });
    }
    const trSel = op.$("plan-translation");
    if (trSel && !trSel.options.length) {
      let codes = [];
      try {
        codes = await SP.store.listTranslations();
      } catch (e) {
        codes = [];
      }
      codes.filter(Boolean).forEach((code) => {
        const o = document.createElement("option");
        o.value = code;
        o.textContent = code;
        trSel.appendChild(o);
      });
    }
  }

  function closePlanPickers() {
    ["plan-chapter-panel", "plan-from-panel", "plan-to-panel"].forEach((id) => {
      const p = op.$(id);
      if (p) p.hidden = true;
    });
  }

  function togglePlanPicker(id) {
    const panel = op.$(id);
    if (!panel) return;
    const open = panel.hidden;
    closePlanPickers();
    if (open) panel.hidden = false;
  }

  function buildPlanGrid(panelId, max, current, onPick) {
    const panel = op.$(panelId);
    if (!panel) return;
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

  async function renderPlanChapterPicker() {
    const translation = op.$("plan-translation").value;
    const book = op.$("plan-book").value;
    let max = 1;
    if (translation && book) {
      try {
        max = (await SP.store.maxChapter(translation, book)) || 1;
      } catch (e) {
        max = 1;
      }
    }
    planChapter = Math.max(1, Math.min(planChapter, max));
    op.$("plan-chapter-value").textContent = planChapter;
    buildPlanGrid("plan-chapter-panel", max, planChapter, (n) => {
      planChapter = n;
      planFrom = 1;
      planTo = 1;
      op.$("plan-chapter-value").textContent = n;
      closePlanPickers();
      renderPlanVersePickers();
    });
  }

  async function renderPlanVersePickers() {
    const translation = op.$("plan-translation").value;
    const book = op.$("plan-book").value;
    let max = 1;
    if (translation && book) {
      try {
        max = (await SP.store.maxVerse(translation, book, planChapter)) || 1;
      } catch (e) {
        max = 1;
      }
    }
    planFrom = Math.max(1, Math.min(planFrom, max));
    planTo = Math.max(planFrom, Math.min(planTo, max));
    op.$("plan-from-value").textContent = planFrom;
    op.$("plan-to-value").textContent = planTo;
    buildPlanGrid("plan-from-panel", max, planFrom, (n) => {
      planFrom = n;
      if (planTo < planFrom) planTo = planFrom;
      closePlanPickers();
      renderPlanVersePickers();
    });
    buildPlanGrid("plan-to-panel", max, planTo, (n) => {
      planTo = Math.max(planFrom, n);
      closePlanPickers();
      renderPlanVersePickers();
    });
  }

  async function resetPlanScripture() {
    planChapter = 1;
    planFrom = 1;
    planTo = 1;
    await renderPlanChapterPicker();
    await renderPlanVersePickers();
  }

  async function addScriptureToPlanDraft() {
    if (!planDraft) return;
    await ensurePlanPickers();
    const translation = op.$("plan-translation").value;
    const book = Number(op.$("plan-book").value) || 1;
    const chapter = planChapter;
    const from = planFrom;
    const to = Math.max(from, planTo);
    if (!translation) {
      op.toast("No Bible translation available", "err");
      return;
    }
    let rows = [];
    try {
      rows = await SP.store.getVerses(translation, book, chapter, from, to);
    } catch (e) {
      rows = [];
    }
    if (!rows.length) {
      op.toast("Verse not found", "err");
      return;
    }
    const bookName = SP.store.BOOKS[book - 1] || book;
    const code = String(translation).toUpperCase();
    const range = from === to ? String(from) : from + "-" + to;
    const ref = bookName + " " + chapter + ":" + range + (code ? " (" + code + ")" : "");
    planDraft.items.push({
      id: SP.store.makeId(),
      type: "scripture",
      title: ref,
      subtitle: ref,
      translation,
      book,
      chapter,
      from,
      to,
      verses: rows.map((v) => v.text)
    });
    renderPlanDraftItems();
    op.toast("Scripture added", "ok");
  }

  function addAnnouncementToPlanDraft() {
    if (!planDraft) return;
    const el = op.$("plan-announcement");
    const text = (el.value || "").trim();
    if (!text) {
      op.toast("Type an announcement first", "err");
      return;
    }
    planDraft.items.push({
      id: SP.store.makeId(),
      type: "announcement",
      title: "Announcement",
      subtitle: "Note",
      text
    });
    el.value = "";
    renderPlanDraftItems();
    op.toast("Announcement added", "ok");
  }

  async function savePlanModal() {
    if (!planDraft) return;
    const name = op.$("plan-name-input").value.trim();
    if (!name) {
      op.toast("Plan needs a name", "err");
      return;
    }
    const items = JSON.parse(JSON.stringify(planDraft.items));
    const existing = planDraft.id ? state.plans.find((p) => p.id === planDraft.id) : null;
    const record = {
      name,
      date: (existing && existing.date) || new Date().toISOString(),
      items,
      updatedAt: Date.now()
    };
    let id = planDraft.id;
    if (id) await SP.store.db.services.update(id, record);
    else id = await SP.store.db.services.add(record);

    state.service = { id, name, items: JSON.parse(JSON.stringify(items)) };
    state.selectedIndex = -1;
    state.songSectionIndex = 0;
    op.setPlanTitle(name);
    const nameInput = op.$("service-name-input");
    if (nameInput) nameInput.value = name;
    op.renderSetlist();
    await renderPlans();
    op.closeModals();
    op.toast(existing ? "Plan updated" : "Plan created", "ok");
  }

  const planItemsEl = op.$("plan-items");
  op.$("btn-plan-save").addEventListener("click", savePlanModal);
  if (op.$("btn-plan-add-scripture")) {
    op.$("btn-plan-add-scripture").addEventListener("click", addScriptureToPlanDraft);
  }
  if (op.$("btn-plan-add-announcement")) {
    op.$("btn-plan-add-announcement").addEventListener("click", addAnnouncementToPlanDraft);
  }
  op.$("plan-song-search").addEventListener("input", renderPlanSongResults);
  op.$("plan-chapter-trigger").addEventListener("click", (e) => {
    e.stopPropagation();
    togglePlanPicker("plan-chapter-panel");
  });
  op.$("plan-from-trigger").addEventListener("click", (e) => {
    e.stopPropagation();
    togglePlanPicker("plan-from-panel");
  });
  op.$("plan-to-trigger").addEventListener("click", (e) => {
    e.stopPropagation();
    togglePlanPicker("plan-to-panel");
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".num-picker")) closePlanPickers();
  });
  op.$("plan-book").addEventListener("change", resetPlanScripture);
  op.$("plan-translation").addEventListener("change", resetPlanScripture);
  op.$("plan-song-results").addEventListener("click", (e) => {
    const el = e.target.closest("[data-song-add]");
    if (el) addSongToPlanDraft(el.dataset.songAdd);
  });
  planItemsEl.addEventListener("click", (e) => {
    const del = e.target.closest("[data-plan-item-del]");
    if (!del || !planDraft) return;
    planDraft.items.splice(Number(del.dataset.planItemDel), 1);
    renderPlanDraftItems();
  });
  planItemsEl.addEventListener("dragstart", (e) => {
    const row = e.target.closest("[data-plan-item]");
    if (!row) return;
    planDragIdx = Number(row.dataset.planItem);
    try {
      e.dataTransfer.setData("text/plain", String(planDragIdx));
    } catch (err) {
      /* ignore */
    }
    row.classList.add("dragging");
  });
  planItemsEl.addEventListener("dragover", (e) => {
    const row = e.target.closest("[data-plan-item]");
    if (!row) return;
    e.preventDefault();
    planItemsEl.querySelectorAll(".drop-target").forEach((r) => r.classList.remove("drop-target"));
    if (Number(row.dataset.planItem) !== planDragIdx) row.classList.add("drop-target");
  });
  planItemsEl.addEventListener("drop", (e) => {
    const row = e.target.closest("[data-plan-item]");
    if (!row || !planDraft) return;
    e.preventDefault();
    const to = Number(row.dataset.planItem);
    if (planDragIdx === null || planDragIdx === to) return;
    const moved = planDraft.items.splice(planDragIdx, 1)[0];
    planDraft.items.splice(to, 0, moved);
    planDragIdx = null;
    renderPlanDraftItems();
  });
  planItemsEl.addEventListener("dragend", () => {
    planDragIdx = null;
    planItemsEl.querySelectorAll(".dragging,.drop-target").forEach((r) => r.classList.remove("dragging", "drop-target"));
  });

  Object.assign(window.SP.op, {
    renderPlans,
    openPlan,
    duplicatePlan,
    deletePlan,
    exportPlan,
    exportAllPlans,
    importPlan,
    openPlanModal,
    renderPlanDraftItems,
    renderPlanSongResults,
    addSongToPlanDraft,
    addScriptureToPlanDraft,
    addAnnouncementToPlanDraft,
    savePlanModal
  });
})();
