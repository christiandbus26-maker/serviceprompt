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
        '<button class="icon-btn" data-plan-act="open" title="Open plan" data-icon="folder-open"></button>' +
        '<button class="icon-btn" data-plan-act="export" title="Export plan" data-icon="download"></button>' +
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
    op.$("service-name-input").value = state.service.name;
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
      op.$("service-name-input").value = "Today's Service";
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
    if (act === "open") openPlan(id);
    else if (act === "export") exportPlan(id);
    else if (act === "copy") duplicatePlan(id);
    else if (act === "del") deletePlan(id);
  });

  Object.assign(window.SP.op, {
    renderPlans,
    openPlan,
    duplicatePlan,
    deletePlan,
    exportPlan,
    exportAllPlans,
    importPlan
  });
})();
