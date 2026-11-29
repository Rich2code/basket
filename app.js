(() => {
  const { shops, defaultDistances, catalog, clubMult } = window.BASKET_DATA;
  const STORAGE_KEY = "basket.v3";
  const OLD_KEYS = ["basket.v2", "basket.v1"];
  const THEMES = new Set(["light", "dark", "system"]);
  const TRIP_STYLES = new Set(["one", "split"]);
  const LIST_SORTS = new Set(["added", "az", "za"]);
  const SORT_LABELS = { added: "Newest", az: "A–Z", za: "Z–A" };

  const $ = (sel, root = document) => root.querySelector(sel);
  const TRANSPORT = window.BasketMapRange?.TRANSPORT || [
    { id: "walk", label: "Walk", perKm: 1.15 },
    { id: "bike", label: "Bike", perKm: 0.7 },
    { id: "bus", label: "Bus", perKm: 0.5 },
    { id: "drive", label: "Drive", perKm: 0.35 },
  ];
  const TRANSPORT_IDS = new Set(TRANSPORT.map((t) => t.id));

  const defaults = () => ({
    items: [],
    preferred: Object.fromEntries(shops.map((s) => [s.id, true])),
    clubs: Object.fromEntries(shops.filter((s) => s.club).map((s) => [s.id, false])),
    location: null,
    distances: { ...defaultDistances },
    theme: "system",
    maxKm: 5,
    transport: "walk",
    tripStyle: "one",
    onboarded: false,
    receiptShopId: null,
    clientId: null,
    displayName: "",
    roomId: null,
    listSort: "added", // added | az | za — checked always sink to bottom
    history: [], // recent item texts for suggestions
  });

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
    suggestMenu: $("#suggest-menu"),
    summary: $("#summary-text"),
    winnerCard: $("#winner-card"),
    dock: $("#dock"),
    dockMeta: $("#dock-meta"),
    whereBtn: $("#where-btn"),
    clearDone: $("#clear-done-btn"),
    settingsBtn: $("#settings-btn"),
    receiptContent: $("#receipt-content"),
    shopPrefs: $("#shop-prefs"),
    clubPrefs: $("#club-prefs"),
    locateStatus: $("#locate-status"),
    themeSeg: $("#theme-seg"),
    styleSeg: $("#style-seg"),
    settingsMapRange: $("#settings-map-range"),
    resetFreshBtn: $("#reset-fresh-btn"),
    inviteBtn: $("#invite-btn"),
    inviteContent: $("#invite-content"),
    collabLine: $("#collab-line"),
    listEyebrow: $("#list-eyebrow"),
    displayNameInput: $("#display-name-input"),
    syncStatusCopy: $("#sync-status-copy"),
    openInviteBtn: $("#open-invite-btn"),
    leaveListBtn: $("#leave-list-btn"),
    filterBtn: $("#filter-btn"),
    filterMenu: $("#filter-menu"),
    filterLabel: $("#filter-label"),
    themeColor: document.querySelector('meta[name="theme-color"]'),
    onboardCard: document.querySelector(".onboard-card"),
  };

  let collabMembers = [];
  let collabStatus = { message: "Solo list", kind: "info" };
  let inviteBusy = false;

  let onboardStep = 0;
  let onboardDraft = null;
  let settingsMap = null;
  let onboardMap = null;

  function readRaw() {
    try {
      return localStorage.getItem(STORAGE_KEY) || OLD_KEYS.map((k) => localStorage.getItem(k)).find(Boolean) || null;
    } catch {
      return null;
    }
  }

  function load() {
    try {
      const raw = readRaw();
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data && typeof data === "object" ? data : null;
    } catch {
      return null;
    }
  }

  function clearOldKeys() {
    try {
      OLD_KEYS.forEach((k) => localStorage.removeItem(k));
    } catch {
      /* ignore */
    }
  }

  function normKey(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function sanitizeItems(items) {
    if (!Array.isArray(items)) return [];
    return items
      .filter((it) => it && typeof it === "object" && typeof it.text === "string" && it.text.trim())
      .map((it) => ({
        id: typeof it.id === "string" && it.id ? it.id : uid(),
        text: String(it.text).trim().replace(/\s+/g, " ").slice(0, 80),
        done: !!it.done,
        createdAt: Number(it.createdAt) || Date.now(),
        createdBy: typeof it.createdBy === "string" ? it.createdBy : null,
        createdByName: typeof it.createdByName === "string" ? it.createdByName : null,
      }));
  }

  function sanitizeLocation(loc) {
    if (!loc || typeof loc !== "object") return null;
    const lat = Number(loc.lat);
    const lng = Number(loc.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat, lng };
  }

  function sanitize(data) {
    const base = defaults();
    const src = data && typeof data === "object" ? data : {};
    const preferred = { ...base.preferred };
    const clubs = { ...base.clubs };
    const distances = { ...base.distances };

    shops.forEach((s) => {
      if (typeof src.preferred?.[s.id] === "boolean") preferred[s.id] = src.preferred[s.id];
      if (typeof src.distances?.[s.id] === "number" && Number.isFinite(src.distances[s.id])) {
        distances[s.id] = Math.max(0.1, Math.min(50, +src.distances[s.id].toFixed(1)));
      }
    });
    shops.filter((s) => s.club).forEach((s) => {
      if (typeof src.clubs?.[s.id] === "boolean") clubs[s.id] = src.clubs[s.id];
    });

    let maxKm = Number(src.maxKm);
    if (!Number.isFinite(maxKm)) maxKm = base.maxKm;
    // Old "Any" was 99 — clamp to map range
    if (maxKm > 15) maxKm = 15;
    maxKm = Math.max(0.5, Math.min(15, maxKm));

    const transport = TRANSPORT_IDS.has(src.transport) ? src.transport : base.transport;
    const theme = THEMES.has(src.theme) ? src.theme : base.theme;
    const tripStyle = TRIP_STYLES.has(src.tripStyle) ? src.tripStyle : base.tripStyle;
    const receiptShopId =
      typeof src.receiptShopId === "string" && shops.some((s) => s.id === src.receiptShopId)
        ? src.receiptShopId
        : null;

    const clientId =
      typeof src.clientId === "string" && src.clientId.trim()
        ? src.clientId.trim().slice(0, 40)
        : null;
    const displayName =
      typeof src.displayName === "string" ? src.displayName.trim().slice(0, 24) : "";
    const roomId = typeof src.roomId === "string" && src.roomId.trim() ? src.roomId.trim() : null;
    const listSort = LIST_SORTS.has(src.listSort) ? src.listSort : base.listSort;
    const history = Array.isArray(src.history)
      ? src.history
          .filter((t) => typeof t === "string" && t.trim())
          .map((t) => t.trim().replace(/\s+/g, " ").slice(0, 80))
          .filter((t, i, arr) => arr.findIndex((x) => normKey(x) === normKey(t)) === i)
          .slice(0, 40)
      : [];

    return {
      items: sanitizeItems(src.items),
      preferred,
      clubs,
      location: sanitizeLocation(src.location),
      distances,
      theme,
      maxKm,
      transport,
      tripStyle,
      onboarded: !!src.onboarded,
      receiptShopId,
      clientId,
      displayName,
      roomId,
      listSort,
      history,
    };
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      clearOldKeys();
      return true;
    } catch (err) {
      console.warn("Basket: could not save to localStorage", err);
      return false;
    }
  }

  function replaceState(next) {
    const clean = sanitize(next);
    Object.keys(defaults()).forEach((key) => {
      state[key] = clean[key];
    });
    save();
  }

  // Boot: load → sanitize → persist so we always own a clean v3 blob
  const state = sanitize(load() || defaults());
  if (!state.clientId) state.clientId = `c_${uid()}`;
  if (!state.history.length && state.items.length) {
    state.history = state.items
      .map((i) => i.text)
      .filter((t, i, arr) => arr.findIndex((x) => normKey(x) === normKey(t)) === i)
      .slice(0, 40);
  }
  save();

  function isLive() {
    return !!window.BasketSync?.isLive?.();
  }

  function publishLive() {
    if (!isLive() || window.BasketSync.isApplyingRemote()) return;
    window.BasketSync.publishItems(state.items);
  }

  function updateCollabChrome() {
    const live = isLive();
    const names = collabMembers.map((m) => m.name).filter(Boolean);
    if (els.listEyebrow) {
      els.listEyebrow.textContent = live ? "Shared list" : "Your list";
    }
    if (els.collabLine) {
      if (live) {
        els.collabLine.hidden = false;
        const people = names.length ? names.join(" · ") : "Connecting…";
        els.collabLine.textContent = `${people} · ${collabStatus.message || "Live"}`;
      } else {
        els.collabLine.hidden = true;
        els.collabLine.textContent = "";
      }
    }
    if (els.syncStatusCopy) {
      els.syncStatusCopy.textContent = live
        ? `Live invite · ${collabStatus.message || "connected"}`
        : "Solo on this device — tap Invite to share live.";
    }
    if (els.leaveListBtn) els.leaveListBtn.hidden = !live;
    if (els.displayNameInput && document.activeElement !== els.displayNameInput) {
      els.displayNameInput.value = state.displayName || "";
    }
  }

  async function startInvite() {
    if (inviteBusy) return;
    const nameInput = $("#invite-name", els.inviteContent);
    const name = (nameInput?.value || state.displayName || "Host").trim().slice(0, 24) || "Host";
    state.displayName = name;
    save();
    inviteBusy = true;
    collabStatus = { message: "Starting invite…", kind: "info" };
    renderInvite();
    try {
      const res = await window.BasketSync.startHost({ clientId: state.clientId, name });
      state.roomId = res.roomId;
      save();
      collabStatus = { message: "Invite link ready — keep this tab open", kind: "info" };
      updateCollabChrome();
      renderInvite();
    } catch (err) {
      collabStatus = { message: err?.message || "Couldn’t start invite", kind: "error" };
      renderInvite();
    } finally {
      inviteBusy = false;
    }
  }

  let pendingJoinId = null;

  function renderInvite() {
    if (!els.inviteContent) return;
    const live = isLive();
    const roomId = window.BasketSync?.getRoomId?.() || state.roomId;
    const url = roomId ? window.BasketSync.inviteUrl(roomId) : "";
    const role = window.BasketSync?.getRole?.();

    // Guest landing: confirm name then join
    if (pendingJoinId && !live) {
      els.inviteContent.innerHTML = `
        <p class="settings-copy">You’ve been invited to a live Basket list.</p>
        <label class="field-label" for="invite-name">Your name</label>
        <input class="text-input" id="invite-name" type="text" maxlength="24" value="${escapeHtml(state.displayName || "")}" placeholder="e.g. Alex" />
        <div class="invite-actions">
          <button type="button" class="pill-btn" id="invite-join-btn"${inviteBusy ? " disabled" : ""}>Join list</button>
        </div>
        <p class="fine-print">The host needs to keep their Basket tab open.</p>
        <p class="settings-status" id="invite-status">${escapeHtml(collabStatus.message || "")}</p>
      `;
      $("#invite-join-btn", els.inviteContent)?.addEventListener("click", () => confirmJoin());
      return;
    }

    if (!live) {
      els.inviteContent.innerHTML = `
        <p class="settings-copy">Create a live invite link. Friends open it and share the same list while you keep this tab open.</p>
        <label class="field-label" for="invite-name">Your name</label>
        <input class="text-input" id="invite-name" type="text" maxlength="24" value="${escapeHtml(state.displayName || "")}" placeholder="e.g. Rich" />
        <div class="invite-actions">
          <button type="button" class="pill-btn" id="invite-start-btn"${inviteBusy ? " disabled" : ""}>Create invite link</button>
        </div>
        <p class="fine-print">No accounts. Works peer-to-peer. Everyone should keep Basket open while shopping.</p>
        <p class="settings-status" id="invite-status">${escapeHtml(collabStatus.message || "")}</p>
      `;
      $("#invite-start-btn", els.inviteContent)?.addEventListener("click", () => startInvite());
      return;
    }

    const memberHtml = collabMembers.length
      ? `<ul class="member-list">${collabMembers
          .map((m) => `<li>${escapeHtml(m.name || "Friend")}${m.clientId === state.clientId ? " (you)" : ""}</li>`)
          .join("")}</ul>`
      : "";

    els.inviteContent.innerHTML = `
      <p class="settings-copy">${role === "host" ? "You’re hosting. Keep this tab open." : "You’re on a live shared list."}</p>
      <label class="field-label">Invite link</label>
      <div class="invite-link-row">
        <input class="text-input" id="invite-link" type="text" readonly value="${escapeHtml(url)}" />
        <button type="button" class="pill-btn" id="invite-copy-btn">Copy</button>
      </div>
      ${memberHtml}
      <p class="settings-status">${escapeHtml(collabStatus.message || "Live")}</p>
      <div class="invite-actions">
        <button type="button" class="pill-btn ghost" id="invite-leave-btn">Leave / stop sharing</button>
      </div>
    `;
    $("#invite-copy-btn", els.inviteContent)?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(url);
        collabStatus = { message: "Link copied", kind: "info" };
        renderInvite();
      } catch {
        $("#invite-link", els.inviteContent)?.select();
      }
    });
    $("#invite-leave-btn", els.inviteContent)?.addEventListener("click", () => leaveInvite());
  }

  async function confirmJoin() {
    if (!pendingJoinId || inviteBusy) return;
    const nameInput = $("#invite-name", els.inviteContent);
    const name = (nameInput?.value || state.displayName || "Friend").trim().slice(0, 24) || "Friend";
    state.displayName = name;
    save();
    inviteBusy = true;
    collabStatus = { message: "Joining…", kind: "info" };
    renderInvite();
    try {
      const res = await window.BasketSync.joinHost(pendingJoinId, {
        clientId: state.clientId,
        name: state.displayName,
      });
      pendingJoinId = null;
      state.roomId = res.roomId;
      save();
      collabStatus = { message: "Joined live list", kind: "info" };
      updateCollabChrome();
      renderInvite();
      render();
    } catch (err) {
      collabStatus = { message: err?.message || "Join failed", kind: "error" };
      renderInvite();
    } finally {
      inviteBusy = false;
    }
  }

  async function joinFromQuery() {
    const params = new URLSearchParams(location.search);
    const joinId = params.get("join");
    if (!joinId || !window.BasketSync) return;
    pendingJoinId = joinId;
    try {
      history.replaceState({}, "", location.pathname + location.hash);
    } catch {
      /* ignore */
    }
    collabStatus = { message: "Enter your name to join", kind: "info" };
    // Skip / finish blocking onboarding for invitees
    if (!state.onboarded) {
      state.onboarded = true;
      save();
      els.onboard.hidden = true;
      els.onboard.setAttribute("aria-hidden", "true");
    }
    openSheet("invite-sheet");
    renderInvite();
  }

  function leaveInvite() {
    window.BasketSync?.leave?.();
    pendingJoinId = null;
    state.roomId = null;
    collabMembers = [];
    collabStatus = { message: "Solo list", kind: "info" };
    save();
    updateCollabChrome();
    renderInvite();
    render();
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

  // Fast lookup over the huge catalog (exact + prefix buckets)
  const catalogIndex = (() => {
    const exact = new Map();
    const byPrefix = new Map();
    const staples = catalog.slice(0, 80);
    for (const item of catalog) {
      const names = [item.key, item.label, ...(item.aliases || [])]
        .map((x) => normalize(String(x || "")))
        .filter(Boolean);
      for (const name of names) {
        if (!exact.has(name)) exact.set(name, item);
        const p = name.slice(0, 3);
        if (p.length < 2) continue;
        let bucket = byPrefix.get(p);
        if (!bucket) {
          bucket = [];
          byPrefix.set(p, bucket);
        }
        bucket.push({ name, item });
      }
    }
    return { exact, byPrefix, staples };
  })();

  function matchCatalog(text) {
    const n = normalize(text);
    if (!n) return null;
    const exact = catalogIndex.exact.get(n);
    if (exact) return exact;

    const pool = [];
    const seen = new Set();
    const addBucket = (p) => {
      const bucket = catalogIndex.byPrefix.get(p);
      if (!bucket) return;
      for (const row of bucket) {
        const id = row.item.key + "|" + row.name;
        if (seen.has(id)) continue;
        seen.add(id);
        pool.push(row);
      }
    };
    addBucket(n.slice(0, 3));
    if (n.length >= 4) addBucket(n.slice(0, 4));

    // Always check curated staples for short everyday queries
    for (const item of catalogIndex.staples) {
      for (const raw of [item.key, item.label, ...(item.aliases || [])]) {
        const name = normalize(String(raw || ""));
        if (!name) continue;
        const id = item.key + "|" + name;
        if (seen.has(id)) continue;
        seen.add(id);
        pool.push({ name, item });
      }
    }

    let best = null;
    let bestScore = 0;
    for (const { name, item } of pool) {
      if (!(n === name || n.includes(name) || name.includes(n) || name.startsWith(n) || n.startsWith(name))) {
        continue;
      }
      const score =
        name.length / Math.max(n.length, name.length) +
        (n === name ? 2 : name.startsWith(n) || n.startsWith(name) ? 1 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    return bestScore >= 0.34 ? best : null;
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
    leaveInvite();
    if (settingsMap) {
      settingsMap.destroy();
      settingsMap = null;
      if (els.settingsMapRange) els.settingsMapRange.innerHTML = "";
    }
    if (onboardMap) {
      onboardMap.destroy();
      onboardMap = null;
    }
    try {
      localStorage.removeItem(STORAGE_KEY);
      OLD_KEYS.forEach((k) => localStorage.removeItem(k));
    } catch {
      /* ignore */
    }
    replaceState(defaults());
    if (!state.clientId) state.clientId = `c_${uid()}`;
    save();
    applyTheme();
    closeSheet("settings-sheet");
    closeSheet("receipt-sheet");
    closeSheet("invite-sheet");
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
        const clean = sanitizeLocation(loc) || loc;
        shuffleDistancesFromLocation(clean.lat, clean.lng);
        state.location = clean;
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
        if (Number.isFinite(next.maxKm)) state.maxKm = Math.max(0.5, Math.min(15, next.maxKm));
        if (TRANSPORT_IDS.has(next.transport)) state.transport = next.transport;
        if (next.location) state.location = sanitizeLocation(next.location) || state.location;
        if (next.distances && typeof next.distances === "object") {
          state.distances = { ...state.distances, ...next.distances };
        }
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

  function sortedItemsForView() {
    const items = Array.isArray(state.items) ? [...state.items] : [];
    const open = items.filter((i) => !i.done);
    const done = items.filter((i) => i.done);
    const byText = (a, b) => a.text.localeCompare(b.text, undefined, { sensitivity: "base" });
    if (state.listSort === "az") open.sort(byText);
    else if (state.listSort === "za") open.sort((a, b) => byText(b, a));
    // "added" keeps current array order (newest-first from unshift)
    // Checked always sink to the bottom (same relative order as open group)
    if (state.listSort === "az") done.sort(byText);
    else if (state.listSort === "za") done.sort((a, b) => byText(b, a));
    return [...open, ...done];
  }

  function updateFilterChrome() {
    if (els.filterLabel) els.filterLabel.textContent = SORT_LABELS[state.listSort] || "Newest";
    if (els.filterMenu) {
      els.filterMenu.querySelectorAll("[data-sort]").forEach((btn) => {
        btn.classList.toggle("is-on", btn.dataset.sort === state.listSort);
        btn.setAttribute("aria-selected", btn.dataset.sort === state.listSort ? "true" : "false");
      });
    }
  }

  function deleteItem(id) {
    state.items = state.items.filter((x) => x.id !== id);
    save();
    publishLive();
    render();
  }

  function bindSwipe(li, item) {
    let startX = 0;
    let startY = 0;
    let dx = 0;
    let tracking = false;
    let horizontal = null;
    const threshold = 88;

    const face = li.querySelector(".item-face");
    if (!face) return;

    const onStart = (x, y) => {
      startX = x;
      startY = y;
      dx = 0;
      tracking = true;
      horizontal = null;
      face.style.transition = "none";
    };
    const onMove = (x, y, e) => {
      if (!tracking) return;
      const ox = x - startX;
      const oy = y - startY;
      if (horizontal == null && (Math.abs(ox) > 8 || Math.abs(oy) > 8)) {
        horizontal = Math.abs(ox) > Math.abs(oy);
      }
      if (!horizontal) return;
      if (e?.cancelable) e.preventDefault();
      dx = Math.min(0, ox);
      face.style.transform = `translateX(${dx}px)`;
      li.classList.toggle("is-swiping", dx < -12);
    };
    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      face.style.transition = "transform 0.2s ease";
      if (dx <= -threshold) {
        face.style.transform = "translateX(-120%)";
        setTimeout(() => deleteItem(item.id), 160);
      } else {
        face.style.transform = "";
        li.classList.remove("is-swiping");
      }
      dx = 0;
      horizontal = null;
    };

    li.addEventListener(
      "touchstart",
      (e) => {
        const t = e.changedTouches[0];
        if (t) onStart(t.clientX, t.clientY);
      },
      { passive: true }
    );
    li.addEventListener(
      "touchmove",
      (e) => {
        const t = e.changedTouches[0];
        if (t) onMove(t.clientX, t.clientY, e);
      },
      { passive: false }
    );
    li.addEventListener("touchend", onEnd);
    li.addEventListener("touchcancel", onEnd);
  }

  function toggleItem(item, li) {
    if (!item.done) {
      const openBelow = [...els.list.querySelectorAll(".item:not(.is-done)")].indexOf(li);
      const openLeft = state.items.filter((i) => !i.done).length;
      const steps = Math.max(0, openLeft - openBelow - 1);
      const sink = steps * (li.offsetHeight + 8);
      li.style.setProperty("--sink", `${sink}px`);
      li.classList.add("is-sinking");
      setTimeout(() => {
        item.done = true;
        save();
        publishLive();
        render();
      }, 340);
      return;
    }
    item.done = false;
    save();
    publishLive();
    render();
  }

  function renderList() {
    if (!Array.isArray(state.items)) state.items = [];
    const items = sortedItemsForView();
    els.list.innerHTML = "";
    els.empty.hidden = state.items.length > 0;
    els.empty.setAttribute("aria-hidden", state.items.length > 0 ? "true" : "false");
    updateFilterChrome();
    const rec = state.items.some((i) => !i.done) ? buildRecommendations() : null;
    const bestById = new Map((rec?.perItem || []).map((p) => [p.item.id, p]));
    const topShop = rec?.rankings?.find((r) => r.covered > 0) || null;

    items.forEach((item, index) => {
      const li = document.createElement("li");
      li.className = `item${item.done ? " is-done" : ""}`;
      li.style.animationDelay = `${Math.min(index, 8) * 0.03}s`;

      let meta = "";
      if (!item.done) {
        const cat = matchCatalog(item.text);
        if (cat) {
          if (state.tripStyle === "split") {
            const row = bestById.get(item.id);
            if (row?.best) meta = `${money(row.best.price)} · ${escapeHtml(row.best.shop.name)}`;
          } else if (topShop) {
            const line = topShop.lines?.find((l) => l.text === item.text);
            if (line) meta = `${money(line.price)}`;
            else {
              const row = bestById.get(item.id);
              if (row?.best) meta = `${money(row.best.price)}`;
            }
          } else {
            const row = bestById.get(item.id);
            if (row?.best) meta = `${money(row.best.price)}`;
          }
        }
        if (item.createdByName && isLive()) {
          meta = meta ? `${meta} · ${escapeHtml(item.createdByName)}` : escapeHtml(item.createdByName);
        }
      }

      li.innerHTML = `
        <div class="item-delete-bg" aria-hidden="true">Delete</div>
        <div class="item-face">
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
        </div>
      `;
      li.querySelector(".item-name").textContent = item.text;

      li.addEventListener("click", (e) => {
        if (li.classList.contains("is-sinking")) return;
        const btn = e.target.closest("[data-act]");
        if (!btn) return;
        const act = btn.dataset.act;
        if (act === "toggle") toggleItem(item, li);
        else if (act === "delete") deleteItem(item.id);
      });

      bindSwipe(li, item);
      els.list.appendChild(li);
    });
  }

  function renderSummary() {
    const total = state.items.length;
    const open = state.items.filter((i) => !i.done).length;
    const done = total - open;
    const rec = open > 0 ? buildRecommendations() : null;
    const top = rec?.rankings?.find((r) => r.covered > 0) || null;

    if (!total) els.summary.textContent = "Nothing yet — add what you need.";
    else if (!open) els.summary.textContent = "All done. Nice one.";
    else if (done) els.summary.textContent = `${open} left · ${done} checked`;
    else els.summary.textContent = `${open} item${open === 1 ? "" : "s"} to get`;

    els.dock.hidden = total === 0;
    els.clearDone.hidden = done === 0;
    if (els.winnerCard) {
      if (top) {
        els.winnerCard.hidden = false;
        els.winnerCard.innerHTML = `
          <span class="winner-dot" style="--shop:${top.shop.color}"></span>
          <span>Best · <strong>${escapeHtml(top.shop.name)}</strong> · ~${money(top.basket)}</span>
        `;
      } else {
        els.winnerCard.hidden = true;
        els.winnerCard.innerHTML = "";
      }
    }

    if (open > 0) {
      if (top) {
        const count = rec.rankings.filter((r) => r.covered > 0).length;
        els.dockMeta.textContent = `${top.shop.name} looks best overall · ${count > 1 ? "tap to compare" : `~${money(top.basket)}`}`;
      } else {
        els.dockMeta.textContent = "Add known groceries for price tips";
      }
    } else {
      els.dockMeta.textContent = "List clear — add more anytime";
    }
  }

  function mapsLinkForShop(shop) {
    const q = state.location
      ? `${shop.name} near ${state.location.lat},${state.location.lng}`
      : `${shop.name} supermarket UK`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  }

  function rememberHistory(text) {
    const trimmed = text.trim().replace(/\s+/g, " ");
    if (!trimmed) return;
    const key = normKey(trimmed);
    state.history = [trimmed, ...(state.history || []).filter((t) => normKey(t) !== key)].slice(0, 40);
  }

  function suggestionHits(query) {
    const q = normalize(query);
    const onList = new Set(state.items.map((i) => normalize(i.text)));
    const hits = [];

    for (const text of state.history || []) {
      const n = normalize(text);
      if (!n || onList.has(n)) continue;
      if (!q || n.includes(q) || q.includes(n)) {
        hits.push({ text, kind: "Recent", score: q ? (n.startsWith(q) ? 30 : 20) : 18 });
      }
    }

    const poolItems = new Set(catalogIndex.staples);
    if (q.length >= 2) {
      const bucket = catalogIndex.byPrefix.get(q.slice(0, 3)) || [];
      for (const row of bucket.slice(0, 80)) poolItems.add(row.item);
    } else {
      catalog.slice(0, 40).forEach((item) => poolItems.add(item));
    }

    for (const item of poolItems) {
      const names = [item.label, item.key, ...(item.aliases || [])];
      let best = 0;
      for (const name of names) {
        const n = normalize(name);
        if (!n) continue;
        if (!q) {
          best = Math.max(best, 8);
          continue;
        }
        if (n === q) best = Math.max(best, 40);
        else if (n.startsWith(q) || normalize(item.label).startsWith(q)) best = Math.max(best, 28);
        else if (n.includes(q) || q.includes(n)) best = Math.max(best, 16);
      }
      if (best && !onList.has(normalize(item.label))) {
        hits.push({ text: item.label, kind: "Catalog", score: best });
      }
    }

    hits.sort((a, b) => b.score - a.score || a.text.localeCompare(b.text));
    const seen = new Set();
    return hits
      .filter((h) => {
        const k = normalize(h.text);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 8);
  }

  function hideSuggestions() {
    if (!els.suggestMenu) return;
    els.suggestMenu.hidden = true;
    els.suggestMenu.innerHTML = "";
  }

  function renderSuggestions() {
    if (!els.suggestMenu || !els.input) return;
    const q = els.input.value.trim();
    const hits = suggestionHits(q);
    if (!hits.length || document.activeElement !== els.input) {
      hideSuggestions();
      return;
    }
    els.suggestMenu.hidden = false;
    els.suggestMenu.innerHTML = hits
      .map(
        (h) => `
      <button type="button" class="suggest-option" role="option" data-suggest="${escapeHtml(h.text)}">
        <span>${escapeHtml(h.text)}</span>
        <small>${escapeHtml(h.kind)}</small>
      </button>`
      )
      .join("");
  }

  function renderReceipt(shopId) {
    const rec = buildRecommendations();
    const ranked = rec.rankings.filter((r) => r.covered > 0);
    const shop =
      shops.find((s) => s.id === shopId) ||
      ranked[0]?.shop ||
      null;

    if (!shop || !rec.openCount) {
      els.receiptContent.innerHTML = `<p class="unknown-note">Add a few items to your list first — then your receipt shows up here.</p>`;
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
    const bestId = ranked[0]?.shop.id;
    const vsBest =
      bestId && bestId !== shop.id
        ? ranked[0].basket
        : null;
    const extraVsBest =
      vsBest != null ? +(total - vsBest).toFixed(2) : 0;

    const menuHtml = ranked
      .map((r, i) => {
        const selected = r.shop.id === shop.id;
        const delta = +(r.basket - (ranked[0]?.basket || 0)).toFixed(2);
        const totalDelta = +(r.score - (ranked[0]?.score || 0)).toFixed(2);
        const deltaLabel = i === 0 ? "best overall" : totalDelta > 0 ? `+${money(totalDelta)} overall` : money(totalDelta);
        return `
          <button type="button" class="shop-menu-item${selected ? " is-on" : ""}" data-pick-shop="${r.shop.id}" role="option" aria-selected="${selected}">
            <span class="shop-menu-left">
              <span class="rank-dot" style="background:${r.shop.color}"></span>
              <span>
                <strong>${escapeHtml(r.shop.name)}</strong>
                <small>#${i + 1} overall · ${r.km.toFixed(1)} km${r.clubOn ? " · club" : ""}</small>
              </span>
            </span>
            <span class="shop-menu-right">
              <strong>${money(r.basket)}</strong>
              <small>${deltaLabel}</small>
            </span>
          </button>`;
      })
      .join("");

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

    const vsBestHtml =
      extraVsBest > 0.004
        ? `<p class="receipt-vs">£${extraVsBest.toFixed(2)} more than ${escapeHtml(ranked[0].shop.name)}</p>`
        : shop.id === bestId
          ? `<p class="receipt-vs is-best">Best overall in your range</p>`
          : "";

    const heroHtml =
      ranked[0]
        ? `<div class="receipt-best-banner">
            <p class="receipt-best-label">Best overall right now</p>
            <div class="receipt-best-row">
              <strong>${escapeHtml(ranked[0].shop.name)}</strong>
              <span>${money(ranked[0].basket)} · ${ranked[0].km.toFixed(1)} km</span>
            </div>
          </div>`
        : "";

    els.receiptContent.innerHTML = `
      ${heroHtml}
      <div class="shop-switch">
        <button type="button" class="shop-switch-btn" id="shop-switch-btn" aria-expanded="false" aria-haspopup="listbox">
          <span class="shop-switch-name">${escapeHtml(shop.name)}</span>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
        </button>
        <div class="shop-menu" id="shop-menu" role="listbox" hidden>
          <p class="shop-menu-label">Compare shops</p>
          ${menuHtml || `<p class="unknown-note">No priced shops in range.</p>`}
        </div>
      </div>

      <article class="receipt">
        <header class="receipt-head">
          <p class="receipt-shop">${escapeHtml(shop.name)}</p>
          <p class="receipt-meta">${escapeHtml(stamp)} · ~${km.toFixed(1)} km${clubOn ? ` · ${escapeHtml(shop.clubName || "Club")}` : ""}</p>
          ${vsBestHtml}
        </header>
        <ul class="receipt-lines">${lineHtml || "<li><span>Empty basket</span><span>—</span></li>"}</ul>
        <div class="receipt-foot">
          <div class="receipt-total"><span>TOTAL</span><span>${money(total)}</span></div>
          ${saveHtml}
          ${skipped ? `<p class="receipt-meta" style="margin-top:8px">${skipped} item${skipped === 1 ? "" : "s"} without a demo price</p>` : ""}
        </div>
        <p class="receipt-thanks">Thank you · Basket demo</p>
      </article>

      <a class="nav-shop-btn" href="${escapeHtml(mapsLinkForShop(shop))}" target="_blank" rel="noopener noreferrer">
        Navigate to ${escapeHtml(shop.name)}
      </a>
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
    if (!el) return;
    el.hidden = false;
    document.body.style.overflow = "hidden";
    if (id === "settings-sheet") {
      renderSettings();
      updateCollabChrome();
      requestAnimationFrame(() => settingsMap?.invalidate());
    }
    if (id === "receipt-sheet") renderReceipt(state.receiptShopId);
    if (id === "invite-sheet") renderInvite();
  }

  function closeSheet(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.hidden = true;
    const anyOpen = ["settings-sheet", "receipt-sheet", "invite-sheet"].some(
      (sid) => !document.getElementById(sid)?.hidden
    );
    if (!anyOpen) document.body.style.overflow = "";
  }

  function openBestReceipt() {
    const rec = buildRecommendations();
    const top = rec.rankings.find((r) => r.covered > 0);
    openReceipt(top?.shop.id || state.receiptShopId || null);
  }

  function openReceipt(shopId) {
    state.receiptShopId = shopId || null;
    save();
    openSheet("receipt-sheet");
  }

  function render() {
    renderList();
    renderSummary();
    updateCollabChrome();
  }

  function autocorrectText(text) {
    const cat = matchCatalog(text);
    if (!cat) return text;
    const n = normalize(text);
    const names = [cat.key, cat.label, ...(cat.aliases || [])].map(normalize);
    if (names.includes(n)) return cat.label;
    return text;
  }

  function addItem(text) {
    const trimmed = text.trim().replace(/\s+/g, " ");
    if (!trimmed) return;
    const finalText = autocorrectText(trimmed);
    state.items.unshift({
      id: uid(),
      text: finalText,
      done: false,
      createdAt: Date.now(),
      createdBy: state.clientId,
      createdByName: state.displayName || null,
    });
    rememberHistory(finalText);
    hideSuggestions();
    save();
    publishLive();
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
              const clean = sanitizeLocation(loc) || loc;
              shuffleDistancesFromLocation(clean.lat, clean.lng);
              state.location = clean;
              save();
              return { distances: state.distances };
            },
            onChange(next) {
              if (Number.isFinite(next.maxKm)) onboardDraft.maxKm = Math.max(0.5, Math.min(15, next.maxKm));
              if (TRANSPORT_IDS.has(next.transport)) onboardDraft.transport = next.transport;
              if (next.location) state.location = sanitizeLocation(next.location) || state.location;
              if (next.distances && typeof next.distances === "object") {
                state.distances = { ...state.distances, ...next.distances };
              }
              // Keep GPS / distance durable even if onboarding isn't finished
              save();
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
      els.onboard.setAttribute("aria-hidden", "true");
      return;
    }
    els.onboard.setAttribute("aria-hidden", "false");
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
    replaceState({
      ...state,
      maxKm: onboardDraft.maxKm,
      transport: onboardDraft.transport || "walk",
      preferred: { ...onboardDraft.preferred },
      clubs: { ...onboardDraft.clubs },
      tripStyle: onboardDraft.tripStyle,
      onboarded: true,
    });
    if (onboardMap) {
      onboardMap.destroy();
      onboardMap = null;
    }
    els.onboard.hidden = true;
    els.onboard.setAttribute("aria-hidden", "true");
    els.onboardCard?.classList.remove("is-map");
    render();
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

  els.input?.addEventListener("input", () => renderSuggestions());
  els.input?.addEventListener("focus", () => renderSuggestions());
  els.input?.addEventListener("blur", () => {
    setTimeout(() => hideSuggestions(), 120);
  });
  els.suggestMenu?.addEventListener("mousedown", (e) => e.preventDefault());
  els.suggestMenu?.addEventListener("click", (e) => {
    const opt = e.target.closest("[data-suggest]");
    if (!opt) return;
    addItem(opt.dataset.suggest);
    els.input.value = "";
    els.input.focus();
  });

  els.whereBtn.addEventListener("click", () => openBestReceipt());
  els.settingsBtn.addEventListener("click", () => openSheet("settings-sheet"));
  els.inviteBtn?.addEventListener("click", () => openSheet("invite-sheet"));
  els.winnerCard?.addEventListener("click", () => openBestReceipt());

  function closeFilterMenu() {
    if (!els.filterMenu) return;
    els.filterMenu.hidden = true;
    els.filterBtn?.setAttribute("aria-expanded", "false");
  }

  els.filterBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!els.filterMenu) return;
    const open = els.filterMenu.hidden;
    els.filterMenu.hidden = !open;
    els.filterBtn.setAttribute("aria-expanded", open ? "true" : "false");
  });

  els.filterMenu?.addEventListener("click", (e) => {
    const opt = e.target.closest("[data-sort]");
    if (!opt) return;
    const next = opt.dataset.sort;
    if (!LIST_SORTS.has(next)) return;
    state.listSort = next;
    save();
    closeFilterMenu();
    render();
  });

  document.addEventListener("click", (e) => {
    if (!els.filterMenu || els.filterMenu.hidden) return;
    if (e.target.closest(".filter-wrap")) return;
    closeFilterMenu();
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("[data-open-best-receipt]")) return;
    openBestReceipt();
  });
  els.openInviteBtn?.addEventListener("click", () => openSheet("invite-sheet"));
  els.leaveListBtn?.addEventListener("click", () => leaveInvite());
  els.displayNameInput?.addEventListener("change", () => {
    state.displayName = els.displayNameInput.value.trim().slice(0, 24);
    save();
  });

  els.clearDone.addEventListener("click", () => {
    state.items = state.items.filter((i) => !i.done);
    save();
    publishLive();
    render();
  });

  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => closeSheet(btn.dataset.close));
  });

  els.receiptContent.addEventListener("click", (e) => {
    const toggle = e.target.closest("#shop-switch-btn");
    if (toggle) {
      const menu = $("#shop-menu", els.receiptContent);
      const open = menu?.hidden;
      if (menu) menu.hidden = !open;
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      return;
    }
    const pick = e.target.closest("[data-pick-shop]");
    if (pick) {
      openReceipt(pick.dataset.pickShop);
    }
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

  if (window.BasketSync) {
    window.BasketSync.setHandlers({
      getItems: () => state.items,
      onItems: (items) => {
        state.items = sanitizeItems(items);
        save();
        render();
      },
      onMembers: (list) => {
        collabMembers = Array.isArray(list) ? list : [];
        updateCollabChrome();
        if (!document.getElementById("invite-sheet")?.hidden) renderInvite();
      },
      onStatus: (info) => {
        collabStatus = info || collabStatus;
        updateCollabChrome();
        if (!document.getElementById("invite-sheet")?.hidden) renderInvite();
      },
    });
  }

  applyTheme();
  startOnboard();
  render();
  // Join invite links after first paint
  setTimeout(() => {
    joinFromQuery().catch(() => {});
  }, 50);
  // Don't init the settings map until Settings opens (hidden Leaflet maps break sizing)
})();
