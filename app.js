(() => {
  const { shops, defaultDistances, catalog, clubMult } = window.BASKET_DATA;
  const STORAGE_KEY = "basket.v1";

  const $ = (sel, root = document) => root.querySelector(sel);

  const state = load() || {
    items: [],
    preferred: Object.fromEntries(shops.map((s) => [s.id, true])),
    clubs: Object.fromEntries(shops.filter((s) => s.club).map((s) => [s.id, false])),
    location: null,
    distances: { ...defaultDistances },
  };

  const els = {
    list: $("#list"),
    empty: $("#empty"),
    form: $("#add-form"),
    input: $("#item-input"),
    summary: $("#summary-text"),
    dock: $("#dock"),
    dockMeta: $("#dock-meta"),
    whereBtn: $("#where-btn"),
    clearDone: $("#clear-done-btn"),
    shopsBtn: $("#shops-btn"),
    settingsBtn: $("#settings-btn"),
    shopsSheet: $("#shops-sheet"),
    settingsSheet: $("#settings-sheet"),
    shopsContent: $("#shops-content"),
    shopPrefs: $("#shop-prefs"),
    clubPrefs: $("#club-prefs"),
    locateBtn: $("#locate-btn"),
    locateStatus: $("#locate-status"),
  };

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function uid() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function money(n) {
    return `£${n.toFixed(2)}`;
  }

  function normalize(s) {
    return s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  }

  function matchCatalog(text) {
    const n = normalize(text);
    if (!n) return null;

    let best = null;
    let bestScore = 0;

    for (const item of catalog) {
      const names = [item.key, item.label, ...(item.aliases || [])].map(normalize);
      for (const name of names) {
        if (!name) continue;
        if (n === name || n.includes(name) || name.includes(n)) {
          const score = name.length / Math.max(n.length, name.length) + (n === name ? 2 : 0);
          if (score > bestScore) {
            bestScore = score;
            best = item;
          }
        }
      }
    }
    return best;
  }

  function activeShops() {
    const preferredOn = shops.filter((s) => state.preferred[s.id]);
    return preferredOn.length ? preferredOn : shops;
  }

  function unitPrice(catalogItem, shopId) {
    const base = catalogItem.prices[shopId];
    if (base == null) return null;
    if (state.clubs[shopId] && clubMult[shopId]) {
      return +(base * clubMult[shopId]).toFixed(2);
    }
    return base;
  }

  function travelPenalty(km) {
    // Soft trip cost so nearby shops win ties / near-ties
    return km * 0.45;
  }

  function buildRecommendations() {
    const open = state.items.filter((i) => !i.done);
    const matched = [];
    const unknown = [];

    for (const item of open) {
      const cat = matchCatalog(item.text);
      if (cat) matched.push({ item, cat });
      else unknown.push(item);
    }

    const candidates = activeShops();
    const rankings = candidates.map((shop) => {
      let basket = 0;
      let covered = 0;
      const lines = [];

      for (const { item, cat } of matched) {
        const price = unitPrice(cat, shop.id);
        if (price == null) continue;
        basket += price;
        covered += 1;
        lines.push({ text: item.text, label: cat.label, price, shopId: shop.id });
      }

      const km = state.distances[shop.id] ?? defaultDistances[shop.id] ?? 2;
      const score = basket + travelPenalty(km);
      const clubOn = !!(state.clubs[shop.id] && shop.club);

      return { shop, basket, covered, km, score, clubOn, lines };
    });

    rankings.sort((a, b) => a.score - b.score || a.km - b.km);

    const perItem = matched.map(({ item, cat }) => {
      let best = null;
      for (const shop of candidates) {
        const price = unitPrice(cat, shop.id);
        if (price == null) continue;
        if (!best || price < best.price) {
          best = { shop, price, clubOn: !!(state.clubs[shop.id] && shop.club) };
        }
      }
      return { item, cat, best };
    });

    return { matched, unknown, rankings, perItem, openCount: open.length };
  }

  function renderList() {
    const items = state.items;
    els.list.innerHTML = "";
    els.empty.hidden = items.length > 0;
    const rec = items.some((i) => !i.done) ? buildRecommendations() : null;
    const bestById = new Map((rec?.perItem || []).map((p) => [p.item.id, p]));

    items.forEach((item, index) => {
      const cat = matchCatalog(item.text);
      const li = document.createElement("li");
      li.className = `item${item.done ? " is-done" : ""}`;
      li.style.animationDelay = `${Math.min(index, 8) * 0.03}s`;

      let meta = "";
      if (!item.done && cat) {
        const row = bestById.get(item.id);
        if (row?.best) {
          meta = `Best at <strong>${row.best.shop.name}</strong> · ${money(row.best.price)}`;
        }
      } else if (!item.done && !cat) {
        meta = "No price match yet";
      }

      li.innerHTML = `
        <button type="button" class="check" aria-label="${item.done ? "Mark not done" : "Mark done"}" data-act="toggle">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12.5 9.5 17 19 7"/></svg>
        </button>
        <button type="button" class="item-main" data-act="toggle">
          <span class="item-name"></span>
          ${meta ? `<span class="item-meta">${meta}</span>` : ""}
        </button>
        <button type="button" class="del-btn" data-act="delete" aria-label="Remove">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 7h12M10 11v6M14 11v6M9 7V5h6v2M8 7l1 12h6l1-12"/></svg>
        </button>
      `;
      li.querySelector(".item-name").textContent = item.text;

      li.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-act]");
        if (!btn) return;
        const act = btn.dataset.act;
        if (act === "toggle") {
          item.done = !item.done;
          save();
          render();
        } else if (act === "delete") {
          state.items = state.items.filter((x) => x.id !== item.id);
          save();
          render();
        }
      });

      els.list.appendChild(li);
    });
  }

  function renderSummary() {
    const total = state.items.length;
    const open = state.items.filter((i) => !i.done).length;
    const done = total - open;

    if (!total) {
      els.summary.textContent = "Nothing yet — add what you need.";
    } else if (!open) {
      els.summary.textContent = "All done. Nice one.";
    } else if (done) {
      els.summary.textContent = `${open} left · ${done} checked`;
    } else {
      els.summary.textContent = `${open} item${open === 1 ? "" : "s"} to get`;
    }

    els.dock.hidden = total === 0;
    els.clearDone.hidden = done === 0;

    if (open > 0) {
      const rec = buildRecommendations();
      const top = rec.rankings[0];
      if (top && top.covered > 0) {
        els.dockMeta.textContent = `${top.shop.name} looks best · ~${money(top.basket)}`;
      } else {
        els.dockMeta.textContent = "Add known groceries for price tips";
      }
    } else {
      els.dockMeta.textContent = "List clear — add more anytime";
    }
  }

  function renderShopsSheet() {
    const rec = buildRecommendations();
    const top = rec.rankings[0];
    const parts = [];

    if (!rec.openCount) {
      parts.push(`<p class="unknown-note">Nothing left on the list. Add items to compare shops.</p>`);
      els.shopsContent.innerHTML = parts.join("");
      return;
    }

    if (top && top.covered > 0) {
      parts.push(`
        <div class="rec-best">
          <p class="label">Best overall</p>
          <p class="shop-name">${escapeHtml(top.shop.name)}</p>
          <div class="totals">
            <span>Basket <strong>${money(top.basket)}</strong></span>
            <span>${top.km.toFixed(1)} km away</span>
            ${top.clubOn ? "<span>Clubcard on</span>" : ""}
            <span>${top.covered}/${rec.matched.length} priced</span>
          </div>
        </div>
      `);
    }

    if (rec.perItem.length) {
      parts.push(`<p class="section-title">Per item</p><div class="rec-list">`);
      for (const row of rec.perItem) {
        if (!row.best) continue;
        parts.push(`
          <div class="rec-row">
            <div class="left">
              <span class="name">${escapeHtml(row.item.text)}</span>
              <div class="sub">${escapeHtml(row.cat.label)}</div>
            </div>
            <div class="right">
              <div class="price">${money(row.best.price)}</div>
              <span class="badge">${escapeHtml(row.best.shop.name)}${row.best.clubOn ? " · club" : ""}</span>
            </div>
          </div>
        `);
      }
      parts.push(`</div>`);
    }

    if (rec.rankings.some((r) => r.covered > 0)) {
      parts.push(`<p class="section-title">All shops</p><div class="shop-rank">`);
      rec.rankings.forEach((r, i) => {
        if (!r.covered) return;
        parts.push(`
          <div class="rank-card${i === 0 ? " is-top" : ""}">
            <span class="rank-dot" style="background:${r.shop.color}"></span>
            <div>
              <div class="rank-name">${escapeHtml(r.shop.name)}</div>
              <div class="rank-sub">${r.km.toFixed(1)} km · ${r.covered} items${r.clubOn ? " · club" : ""}</div>
            </div>
            <div class="rank-total">${money(r.basket)}</div>
          </div>
        `);
      });
      parts.push(`</div>`);
    }

    if (rec.unknown.length) {
      const names = rec.unknown.map((u) => escapeHtml(u.text)).join(", ");
      parts.push(`<p class="unknown-note">No demo price for: ${names}. Still on your list — just not in the compare yet.</p>`);
    }

    if (!rec.matched.length) {
      parts.push(`<p class="unknown-note">Try common items like milk, eggs, pasta, chicken — demo prices kick in once we recognise them.</p>`);
    }

    els.shopsContent.innerHTML = parts.join("");
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderSettings() {
    els.shopPrefs.innerHTML = shops
      .map(
        (s) => `
      <li class="pref-row">
        <div class="pref-left">
          <span class="pref-swatch" style="background:${s.color}"></span>
          <span class="pref-name">${escapeHtml(s.name)}</span>
        </div>
        <button type="button" class="toggle" role="switch" aria-checked="${state.preferred[s.id] ? "true" : "false"}" data-shop="${s.id}" aria-label="Prefer ${escapeHtml(s.name)}"></button>
      </li>`
      )
      .join("");

    const clubShops = shops.filter((s) => s.club);
    els.clubPrefs.innerHTML = clubShops
      .map(
        (s) => `
      <li class="pref-row">
        <div class="pref-left">
          <span class="pref-swatch" style="background:${s.color}"></span>
          <div>
            <div class="pref-name">${escapeHtml(s.name)}</div>
            <div class="pref-sub">${escapeHtml(s.clubName)}</div>
          </div>
        </div>
        <button type="button" class="toggle" role="switch" aria-checked="${state.clubs[s.id] ? "true" : "false"}" data-club="${s.id}" aria-label="${escapeHtml(s.clubName)}"></button>
      </li>`
      )
      .join("");

    updateLocateStatus();
  }

  function updateLocateStatus() {
    if (state.location) {
      els.locateStatus.textContent = `Location on · demo distances near you (${state.location.lat.toFixed(2)}, ${state.location.lng.toFixed(2)})`;
    } else {
      els.locateStatus.textContent = "Location off — using default distances.";
    }
  }

  function openSheet(id) {
    const el = document.getElementById(id);
    el.hidden = false;
    document.body.style.overflow = "hidden";
    if (id === "shops-sheet") renderShopsSheet();
    if (id === "settings-sheet") renderSettings();
  }

  function closeSheet(id) {
    const el = document.getElementById(id);
    el.hidden = true;
    if ($("#shops-sheet").hidden && $("#settings-sheet").hidden) {
      document.body.style.overflow = "";
    }
  }

  function render() {
    renderList();
    renderSummary();
  }

  function addItem(text) {
    const trimmed = text.trim().replace(/\s+/g, " ");
    if (!trimmed) return;
    state.items.unshift({ id: uid(), text: trimmed, done: false, createdAt: Date.now() });
    save();
    render();
  }

  function shuffleDistancesFromLocation(lat, lng) {
    // Deterministic-ish shuffle from coords so nearby ranking feels personal without a maps API
    const seed = Math.abs(Math.sin(lat * 12.9898 + lng * 78.233) * 43758.5453);
    const next = (i) => {
      const x = Math.sin(seed + i * 19.19) * 10000;
      return x - Math.floor(x);
    };
    const distances = {};
    shops.forEach((s, i) => {
      const base = defaultDistances[s.id] ?? 2;
      distances[s.id] = +(Math.max(0.4, base * (0.7 + next(i) * 0.7))).toFixed(1);
    });
    state.distances = distances;
  }

  // Events
  els.form.addEventListener("submit", (e) => {
    e.preventDefault();
    addItem(els.input.value);
    els.input.value = "";
    els.input.focus();
  });

  els.whereBtn.addEventListener("click", () => openSheet("shops-sheet"));
  els.shopsBtn.addEventListener("click", () => openSheet("shops-sheet"));
  els.settingsBtn.addEventListener("click", () => openSheet("settings-sheet"));

  els.clearDone.addEventListener("click", () => {
    state.items = state.items.filter((i) => !i.done);
    save();
    render();
  });

  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => closeSheet(btn.dataset.close));
  });

  els.shopPrefs.addEventListener("click", (e) => {
    const t = e.target.closest("[data-shop]");
    if (!t) return;
    const id = t.dataset.shop;
    state.preferred[id] = !state.preferred[id];
    save();
    t.setAttribute("aria-checked", state.preferred[id] ? "true" : "false");
    renderSummary();
  });

  els.clubPrefs.addEventListener("click", (e) => {
    const t = e.target.closest("[data-club]");
    if (!t) return;
    const id = t.dataset.club;
    state.clubs[id] = !state.clubs[id];
    save();
    t.setAttribute("aria-checked", state.clubs[id] ? "true" : "false");
    renderSummary();
  });

  els.locateBtn.addEventListener("click", () => {
    if (!navigator.geolocation) {
      els.locateStatus.textContent = "Geolocation not supported on this browser.";
      return;
    }
    els.locateStatus.textContent = "Getting location…";
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        state.location = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        shuffleDistancesFromLocation(state.location.lat, state.location.lng);
        save();
        updateLocateStatus();
        renderSummary();
      },
      () => {
        els.locateStatus.textContent = "Couldn’t get location — keeping default distances.";
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  });

  // PWA
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  render();
  renderSettings();
})();
