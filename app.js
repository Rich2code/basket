(() => {
  const { shops, defaultDistances, catalog, clubMult } = window.BASKET_DATA;
  const STORAGE_KEY = "basket.v3";

  const $ = (sel, root = document) => root.querySelector(sel);
  const TRANSPORT = window.BasketMapRange?.TRANSPORT || [];

  const defaults = () => ({
    items: [],
    preferred: Object.fromEntries(shops.map((s) => [s.id, true])),
    clubs: Object.fromEntries(shops.filter((s) => s.club).map((s) => [s.id, false])),
    location: null,
    distances: { ...defaultDistances },
    theme: "system", // light | dark | system
    maxKm: 5,
    transport: "walk", // walk | bike | bus | drive
    tripStyle: "one", // one | split
    onboarded: false,
    receiptShopId: null,
  });

  const state = migrate(load()) || defaults();

  const els = {
    app: $("#app"),
    onboard: $("#onboard"),
    onboardTitle: $("#onboard-title"),
    onboardCopy: $("#onboard-copy"),
    onboardBody: $("#onboard-body"),
    onboardNext: $("#onboard-next"),
    onboardBack: $("#onboard-back"),
    onboardDots: $("#onboard-dots"),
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
    shopsContent: $("#shops-content"),
    receiptContent: $("#receipt-content"),
    shopPrefs: $("#shop-prefs"),
    clubPrefs: $("#club-prefs"),
    locateStatus: $("#locate-status"),
    themeSeg: $("#theme-seg"),
    styleSeg: $("#style-seg"),
    settingsMapRange: $("#settings-map-range"),
    resetFreshBtn: $("#reset-fresh-btn"),
    themeColor: document.querySelector('meta[name="theme-color"]'),
    onboardCard: document.querySelector(".onboard-card"),
  };

  let onboardStep = 0;
  let onboardDraft = null;
  let settingsMap = null;
  let onboardMap = null;

  function loadPrev() {
    try {
      return (
        localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem("basket.v2") ||
        localStorage.getItem("basket.v1")
      );
    } catch {
      return null;
    }
  }

  function load() {
    try {
      const raw = loadPrev();
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function migrate(data) {
    if (!data) return null;
    const base = defaults();
    return {
      ...base,
      ...data,
      preferred: { ...base.preferred, ...(data.preferred || {}) },
      clubs: { ...base.clubs, ...(data.clubs || {}) },
      distances: { ...base.distances, ...(data.distances || {}) },
    };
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

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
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

  function resolvedTheme() {
    if (state.theme === "system") {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return state.theme;
  }

  function applyTheme() {
    const t = resolvedTheme();
    document.documentElement.setAttribute("data-theme", t);
    if (els.themeColor) els.themeColor.setAttribute("content", t === "dark" ? "#0e0e0c" : "#efeee9");
    settingsMap?.update({ theme: t });
    onboardMap?.update({ theme: t });
  }

  function resetFresh() {
    if (settingsMap) {
      settingsMap.destroy();
      settingsMap = null;
    }
    if (onboardMap) {
      onboardMap.destroy();
      onboardMap = null;
    }
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem("basket.v2");
      localStorage.removeItem("basket.v1");
    } catch {
      /* ignore */
    }
    const fresh = defaults();
    Object.keys(state).forEach((k) => delete state[k]);
    Object.assign(state, fresh);
    applyTheme();
    closeSheet("settings-sheet");
    closeSheet("shops-sheet");
    closeSheet("receipt-sheet");
    render();
    startOnboard(true);
  }

  function mapOpts(onChange, { autoLocate = false } = {}) {
    return {
      maxKm: Math.min(state.maxKm, 15),
      transport: state.transport || "walk",
      location: state.location,
      distances: state.distances,
      shops,
      preferred: state.preferred,
      theme: resolvedTheme(),
      autoLocate,
      onLocate(loc) {
        shuffleDistancesFromLocation(loc.lat, loc.lng);
        state.location = loc;
        save();
        updateLocateStatus();
        return { distances: state.distances };
      },
      onChange(next) {
        onChange(next);
      },
    };
  }

  function ensureSettingsMap() {
    if (!els.settingsMapRange || !window.BasketMapRange) return;
    if (settingsMap) {
      settingsMap.update({
        maxKm: Math.min(state.maxKm, 15),
        transport: state.transport,
        location: state.location,
        distances: state.distances,
        preferred: state.preferred,
        theme: resolvedTheme(),
      });
      requestAnimationFrame(() => settingsMap.invalidate());
      return;
    }
    settingsMap = window.BasketMapRange.create(
      els.settingsMapRange,
      mapOpts((next) => {
        state.maxKm = next.maxKm;
        state.transport = next.transport;
        if (next.location) state.location = next.location;
        if (next.distances) state.distances = next.distances;
        save();
        updateLocateStatus();
        renderSummary();
      })
    );
  }

  function activeShops() {
    const preferredOn = shops.filter((s) => state.preferred[s.id]);
    const pool = preferredOn.length ? preferredOn : shops;
    return pool.filter((s) => {
      const km = state.distances[s.id] ?? defaultDistances[s.id] ?? 2;
      return km <= state.maxKm;
    });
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
    const mode = TRANSPORT.find((t) => t.id === state.transport);
    const perKm = mode?.perKm ?? 0.45;
    return km * perKm;
  }

  function cheapestElsewhere(catalogItem, excludeShopId) {
    let best = null;
    for (const s of shops) {
      if (s.id === excludeShopId) continue;
      const km = state.distances[s.id] ?? defaultDistances[s.id] ?? 2;
      if (km > state.maxKm) continue;
      if (state.preferred && Object.values(state.preferred).some(Boolean) && !state.preferred[s.id]) continue;
      const price = unitPrice(catalogItem, s.id);
      if (price == null) continue;
      if (!best || price < best.price) best = { shop: s, price };
    }
    return best;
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

    let candidates = activeShops();
    if (!candidates.length) {
      // If max distance wiped everyone, fall back to preferred/all so UI isn't empty
      const preferredOn = shops.filter((s) => state.preferred[s.id]);
      candidates = preferredOn.length ? preferredOn : shops;
    }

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
      const inRange = km <= state.maxKm;

      return { shop, basket, covered, km, score, clubOn, lines, inRange };
    });

    rankings.sort((a, b) => {
      if (a.inRange !== b.inRange) return a.inRange ? -1 : 1;
      return a.score - b.score || a.km - b.km;
    });

    const perItem = matched.map(({ item, cat }) => {
      let best = null;
      for (const shop of candidates) {
        const price = unitPrice(cat, shop.id);
        if (price == null) continue;
        const km = state.distances[shop.id] ?? defaultDistances[shop.id] ?? 2;
        if (km > state.maxKm) continue;
        if (!best || price < best.price) {
          best = { shop, price, clubOn: !!(state.clubs[shop.id] && shop.club) };
        }
      }
      // fallback if none in range
      if (!best) {
        for (const shop of candidates) {
          const price = unitPrice(cat, shop.id);
          if (price == null) continue;
          if (!best || price < best.price) {
            best = { shop, price, clubOn: !!(state.clubs[shop.id] && shop.club) };
          }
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
        if (state.tripStyle === "split") {
          const row = bestById.get(item.id);
          if (row?.best) {
            meta = `Best at <strong>${row.best.shop.name}</strong> · ${money(row.best.price)}`;
          }
        } else {
          const top = rec?.rankings?.find((r) => r.covered > 0);
          const line = top?.lines?.find((l) => l.text === item.text);
          if (top && line) {
            meta = `At <strong>${top.shop.name}</strong> · ${money(line.price)}`;
          } else {
            const row = bestById.get(item.id);
            if (row?.best) meta = `${money(row.best.price)}`;
          }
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

    if (!total) els.summary.textContent = "Nothing yet — add what you need.";
    else if (!open) els.summary.textContent = "All done. Nice one.";
    else if (done) els.summary.textContent = `${open} left · ${done} checked`;
    else els.summary.textContent = `${open} item${open === 1 ? "" : "s"} to get`;

    els.dock.hidden = total === 0;
    els.clearDone.hidden = done === 0;

    if (open > 0) {
      const rec = buildRecommendations();
      const top = rec.rankings.find((r) => r.covered > 0);
      if (top) {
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
    const top = rec.rankings.find((r) => r.covered > 0);
    const parts = [];

    if (!rec.openCount) {
      parts.push(`<p class="unknown-note">Nothing left on the list. Add items to compare shops.</p>`);
      els.shopsContent.innerHTML = parts.join("");
      return;
    }

    if (top) {
      parts.push(`
        <div class="rec-best">
          <p class="label">Best overall</p>
          <p class="shop-name">${escapeHtml(top.shop.name)}</p>
          <div class="totals">
            <span>Basket <strong>${money(top.basket)}</strong></span>
            <span>${top.km.toFixed(1)} km away</span>
            ${top.clubOn ? "<span>Clubcard on</span>" : ""}
            <span>${top.covered}/${rec.matched.length} priced</span>
            ${!top.inRange ? "<span>Outside max distance</span>" : ""}
          </div>
          <div class="rec-actions">
            <button type="button" class="pill-btn" data-receipt="${top.shop.id}">Receipt</button>
          </div>
        </div>
      `);
    }

    if (state.tripStyle === "split" && rec.perItem.length) {
      parts.push(`<p class="section-title">Per item (split trip)</p><div class="rec-list">`);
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
    } else if (top) {
      parts.push(`<p class="section-title">At ${escapeHtml(top.shop.name)}</p><div class="rec-list">`);
      for (const line of top.lines) {
        parts.push(`
          <div class="rec-row">
            <div class="left">
              <span class="name">${escapeHtml(line.text)}</span>
              <div class="sub">${escapeHtml(line.label)}</div>
            </div>
            <div class="right">
              <div class="price">${money(line.price)}</div>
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
              <div class="rank-sub">${r.km.toFixed(1)} km · ${r.covered} items${r.clubOn ? " · club" : ""}${r.inRange ? "" : " · far"}</div>
            </div>
            <div>
              <div class="rank-total">${money(r.basket)}</div>
              <button type="button" class="text-link" data-receipt="${r.shop.id}" style="font-size:0.75rem">Receipt</button>
            </div>
          </div>
        `);
      });
      parts.push(`</div>`);
    }

    if (rec.unknown.length) {
      const names = rec.unknown.map((u) => escapeHtml(u.text)).join(", ");
      parts.push(`<p class="unknown-note">No demo price for: ${names}.</p>`);
    }

    if (!rec.matched.length) {
      parts.push(`<p class="unknown-note">Try milk, eggs, pasta, chicken — demo prices kick in once we recognise them.</p>`);
    }

    els.shopsContent.innerHTML = parts.join("");
  }

  function renderReceipt(shopId) {
    const shop = shops.find((s) => s.id === shopId) || buildRecommendations().rankings[0]?.shop;
    if (!shop) {
      els.receiptContent.innerHTML = `<p class="unknown-note">Nothing to print yet.</p>`;
      return;
    }

    const open = state.items.filter((i) => !i.done);
    const lines = [];
    const savingsRows = [];
    let total = 0;
    let couldSave = 0;
    let skipped = 0;

    for (const item of open) {
      const cat = matchCatalog(item.text);
      if (!cat) {
        skipped += 1;
        lines.push({ text: item.text, price: null, note: null });
        continue;
      }
      const price = unitPrice(cat, shop.id);
      if (price == null) {
        skipped += 1;
        lines.push({ text: item.text, price: null, note: null });
        continue;
      }
      total += price;
      const alt = cheapestElsewhere(cat, shop.id);
      let note = null;
      if (alt && alt.price < price - 0.005) {
        const diff = +(price - alt.price).toFixed(2);
        couldSave += diff;
        note = `was ${money(alt.price)} at ${alt.shop.name}`;
        savingsRows.push({
          text: cat.label,
          paid: price,
          alt: alt.price,
          shopName: alt.shop.name,
          diff,
        });
      }
      lines.push({ text: cat.label, price, note });
    }

    const now = new Date();
    const stamp = now.toLocaleString(undefined, {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
    const clubOn = !!(state.clubs[shop.id] && shop.club);
    const km = state.distances[shop.id] ?? defaultDistances[shop.id] ?? 2;

    const lineHtml = lines
      .map((l) => {
        const price = l.price == null ? "—" : money(l.price);
        const extra = l.note ? `<div class="was-cheaper">${escapeHtml(l.note)}</div>` : "";
        return `<li><span><span class="qty">1×</span>${escapeHtml(l.text)}${extra}</span><span>${price}</span></li>`;
      })
      .join("");

    const saveHtml =
      savingsRows.length > 0
        ? `<div class="receipt-save">
            <p class="receipt-save-title">Cheaper elsewhere</p>
            ${savingsRows
              .map(
                (r) => `
              <div class="receipt-save-row">
                <span>${escapeHtml(r.text)} · ${escapeHtml(r.shopName)} ${money(r.alt)}</span>
                <strong>−${money(r.diff)}</strong>
              </div>`
              )
              .join("")}
            <div class="receipt-save-total">
              <span>Could save by splitting</span>
              <span class="gain">${money(couldSave)}</span>
            </div>
          </div>`
        : `<div class="receipt-save"><p class="receipt-save-title">Best prices in range for this basket</p></div>`;

    els.receiptContent.innerHTML = `
      <article class="receipt">
        <header class="receipt-head">
          <p class="receipt-shop">${escapeHtml(shop.name)}</p>
          <p class="receipt-meta">${escapeHtml(stamp)} · ~${km.toFixed(1)} km${clubOn ? ` · ${escapeHtml(shop.clubName || "Club")}` : ""}</p>
        </header>
        <ul class="receipt-lines">${lineHtml || "<li><span>Empty basket</span><span>—</span></li>"}</ul>
        <div class="receipt-foot">
          <div class="receipt-total"><span>TOTAL</span><span>${money(total)}</span></div>
          ${saveHtml}
          ${skipped ? `<p class="receipt-meta" style="margin-top:8px">${skipped} item${skipped === 1 ? "" : "s"} without a demo price</p>` : ""}
        </div>
        <p class="receipt-thanks">Thank you · Basket demo</p>
      </article>
    `;
  }

  function setSegActive(root, attr, value) {
    root.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.classList.toggle("is-on", btn.getAttribute(attr) === String(value));
    });
  }

  function renderSettings() {
    setSegActive(els.themeSeg, "data-theme", state.theme);
    setSegActive(els.styleSeg, "data-style", state.tripStyle);
    ensureSettingsMap();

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
    if (!els.locateStatus) return;
    const mode = TRANSPORT.find((t) => t.id === state.transport)?.label || state.transport;
    if (state.location) {
      els.locateStatus.textContent = `Location on · ${mode} · within ${state.maxKm} km`;
    } else {
      els.locateStatus.textContent = `Using default map area · ${mode} · within ${state.maxKm} km — tap the crosshair for GPS.`;
    }
  }

  function openSheet(id) {
    const el = document.getElementById(id);
    el.hidden = false;
    document.body.style.overflow = "hidden";
    if (id === "shops-sheet") renderShopsSheet();
    if (id === "settings-sheet") {
      renderSettings();
      requestAnimationFrame(() => settingsMap?.invalidate());
    }
    if (id === "receipt-sheet") renderReceipt(state.receiptShopId);
  }

  function closeSheet(id) {
    document.getElementById(id).hidden = true;
    const anyOpen = ["shops-sheet", "settings-sheet", "receipt-sheet"].some(
      (sid) => !document.getElementById(sid).hidden
    );
    if (!anyOpen) document.body.style.overflow = "";
  }

  function openReceipt(shopId) {
    state.receiptShopId = shopId;
    save();
    openSheet("receipt-sheet");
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

  /* -------- Onboarding -------- */
  const ONBOARD_STEPS = [
    {
      title: "How far will you go?",
      copy: "Your pin, a growing circle, the big shops. Slide distance and pick how you get there.",
      map: true,
      render() {
        return `<div id="onboard-map-range"></div>`;
      },
      bind(root) {
        const mount = root.querySelector("#onboard-map-range");
        if (!mount || !window.BasketMapRange) return;
        if (onboardMap) {
          onboardMap.destroy();
          onboardMap = null;
        }
        // sync draft from live state location/distances
        onboardMap = window.BasketMapRange.create(
          mount,
          {
            maxKm: Math.min(onboardDraft.maxKm, 15),
            transport: onboardDraft.transport || "walk",
            location: state.location,
            distances: state.distances,
            shops,
            preferred: onboardDraft.preferred,
            theme: resolvedTheme(),
            autoLocate: !state.location,
            onLocate(loc) {
              shuffleDistancesFromLocation(loc.lat, loc.lng);
              state.location = loc;
              save();
              return { distances: state.distances };
            },
            onChange(next) {
              onboardDraft.maxKm = next.maxKm;
              onboardDraft.transport = next.transport;
              if (next.location) state.location = next.location;
              if (next.distances) state.distances = next.distances;
            },
          }
        );
        requestAnimationFrame(() => onboardMap?.invalidate());
      },
      valid: () => onboardDraft.maxKm != null && !!onboardDraft.transport,
    },
    {
      title: "Which shops do you use?",
      copy: "Pick the ones you’ll actually go to. You can change this later.",
      render() {
        return `<div class="choice-grid">${shops
          .map(
            (s) => `
          <button type="button" class="choice${onboardDraft.preferred[s.id] ? " is-on" : ""}" data-ob-shop="${s.id}">
            ${escapeHtml(s.name)}
          </button>`
          )
          .join("")}</div>`;
      },
      bind(root) {
        root.querySelectorAll("[data-ob-shop]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const id = btn.dataset.obShop;
            onboardDraft.preferred[id] = !onboardDraft.preferred[id];
            renderOnboard();
          });
        });
      },
      valid: () => Object.values(onboardDraft.preferred).some(Boolean),
    },
    {
      title: "Any clubcards?",
      copy: "We’ll use loyalty prices when they’re on.",
      render() {
        const clubShops = shops.filter((s) => s.club);
        return `<div class="choice-grid">${clubShops
          .map(
            (s) => `
          <button type="button" class="choice${onboardDraft.clubs[s.id] ? " is-on" : ""}" data-ob-club="${s.id}">
            ${escapeHtml(s.name)}<small>${escapeHtml(s.clubName)}</small>
          </button>`
          )
          .join("")}
          <button type="button" class="choice" data-ob-skip-clubs>None / skip</button>
        </div>`;
      },
      bind(root) {
        root.querySelectorAll("[data-ob-club]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const id = btn.dataset.obClub;
            onboardDraft.clubs[id] = !onboardDraft.clubs[id];
            renderOnboard();
          });
        });
        root.querySelector("[data-ob-skip-clubs]")?.addEventListener("click", () => {
          Object.keys(onboardDraft.clubs).forEach((id) => {
            onboardDraft.clubs[id] = false;
          });
          finishOnboard();
        });
      },
      valid: () => true,
    },
    {
      title: "One shop or split?",
      copy: "One shop = simplest trip. Split = cheapest place per item.",
      render() {
        return `<div class="choice-grid">
          <button type="button" class="choice${onboardDraft.tripStyle === "one" ? " is-on" : ""}" data-ob-style="one">
            One shop<small>Best overall basket</small>
          </button>
          <button type="button" class="choice${onboardDraft.tripStyle === "split" ? " is-on" : ""}" data-ob-style="split">
            Split trip<small>Cheapest shop per item</small>
          </button>
        </div>`;
      },
      bind(root) {
        root.querySelectorAll("[data-ob-style]").forEach((btn) => {
          btn.addEventListener("click", () => {
            onboardDraft.tripStyle = btn.dataset.obStyle;
            renderOnboard();
          });
        });
      },
      valid: () => !!onboardDraft.tripStyle,
    },
  ];

  function startOnboard(force = false) {
    if (state.onboarded && !force) {
      els.onboard.hidden = true;
      return;
    }
    onboardStep = 0;
    onboardDraft = {
      maxKm: state.maxKm ?? 5,
      transport: state.transport || "walk",
      preferred: { ...state.preferred },
      clubs: { ...state.clubs },
      tripStyle: state.tripStyle || "one",
    };
    // default all shops on for first-time preferred if somehow empty
    if (!Object.values(onboardDraft.preferred).some(Boolean)) {
      shops.forEach((s) => {
        onboardDraft.preferred[s.id] = true;
      });
    }
    els.onboard.hidden = false;
    renderOnboard();
  }

  function renderOnboard() {
    const step = ONBOARD_STEPS[onboardStep];
    if (onboardMap && !step.map) {
      onboardMap.destroy();
      onboardMap = null;
    }
    els.onboardCard?.classList.toggle("is-map", !!step.map);
    els.onboardTitle.textContent = step.title;
    els.onboardCopy.textContent = step.copy;
    els.onboardBody.innerHTML = step.render();
    step.bind(els.onboardBody);
    els.onboardBack.hidden = onboardStep === 0;
    els.onboardNext.textContent = onboardStep === ONBOARD_STEPS.length - 1 ? "Done" : "Continue";
    els.onboardNext.disabled = !step.valid();
    els.onboardDots.innerHTML = ONBOARD_STEPS.map(
      (_, i) => `<span class="${i === onboardStep ? "is-on" : ""}"></span>`
    ).join("");
  }

  function finishOnboard() {
    state.maxKm = onboardDraft.maxKm;
    state.transport = onboardDraft.transport || "walk";
    state.preferred = { ...onboardDraft.preferred };
    state.clubs = { ...onboardDraft.clubs };
    state.tripStyle = onboardDraft.tripStyle;
    state.onboarded = true;
    save();
    if (onboardMap) {
      onboardMap.destroy();
      onboardMap = null;
    }
    els.onboard.hidden = true;
    els.onboardCard?.classList.remove("is-map");
    render();
    renderSettings();
  }

  els.onboardNext.addEventListener("click", () => {
    const step = ONBOARD_STEPS[onboardStep];
    if (!step.valid()) return;
    if (onboardStep >= ONBOARD_STEPS.length - 1) {
      finishOnboard();
      return;
    }
    onboardStep += 1;
    renderOnboard();
  });

  els.onboardBack.addEventListener("click", () => {
    if (onboardStep === 0) return;
    onboardStep -= 1;
    renderOnboard();
  });

  /* -------- Events -------- */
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

  els.shopsContent.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-receipt]");
    if (!btn) return;
    openReceipt(btn.dataset.receipt);
  });

  els.shopPrefs.addEventListener("click", (e) => {
    const t = e.target.closest("[data-shop]");
    if (!t) return;
    const id = t.dataset.shop;
    state.preferred[id] = !state.preferred[id];
    save();
    t.setAttribute("aria-checked", state.preferred[id] ? "true" : "false");
    settingsMap?.update({ preferred: state.preferred });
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

  els.themeSeg.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-theme]");
    if (!btn) return;
    state.theme = btn.dataset.theme;
    save();
    applyTheme();
    renderSettings();
  });

  els.styleSeg.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-style]");
    if (!btn) return;
    state.tripStyle = btn.dataset.style;
    save();
    renderSettings();
    render();
  });

  els.resetFreshBtn.addEventListener("click", () => {
    resetFresh();
  });

  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (state.theme === "system") applyTheme();
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  applyTheme();
  startOnboard();
  render();
  renderSettings();
})();
