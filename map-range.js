/** Minimal Leaflet distance picker: you + radius + shop pins + slider + transport. */
window.BasketMapRange = (() => {
  const TRANSPORT = [
    { id: "walk", label: "Walk", perKm: 1.15 },
    { id: "bike", label: "Bike", perKm: 0.7 },
    { id: "bus", label: "Bus", perKm: 0.5 },
    { id: "drive", label: "Drive", perKm: 0.35 },
  ];

  const BEARINGS = {
    aldi: 28,
    lidl: 78,
    asda: 135,
    tesco: 198,
    sainsburys: 255,
    morrisons: 300,
    waitrose: 330,
  };

  const FALLBACK = { lat: 51.5074, lng: -0.1278 }; // London if no GPS yet

  function formatKm(km) {
    return km >= 10 ? `${Math.round(km)} km` : `${(+km).toFixed(km % 1 ? 1 : 0)} km`;
  }

  function destination(lat, lng, km, bearingDeg) {
    const R = 6371;
    const br = (bearingDeg * Math.PI) / 180;
    const φ1 = (lat * Math.PI) / 180;
    const λ1 = (lng * Math.PI) / 180;
    const δ = km / R;
    const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(br));
    const λ2 =
      λ1 +
      Math.atan2(Math.sin(br) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
    return { lat: (φ2 * 180) / Math.PI, lng: (((λ2 * 180) / Math.PI + 540) % 360) - 180 };
  }

  function tileUrl(theme) {
    // Free OSM tiles (no API key). Dark mode uses a slightly different style + CSS filter in the frame.
    return theme === "dark"
      ? "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
  }

  function create(container, opts) {
    if (!window.L) throw new Error("Leaflet not loaded");

    let maxKm = opts.maxKm ?? 5;
    let transport = opts.transport ?? "walk";
    let location = opts.location || FALLBACK;
    let distances = { ...(opts.distances || {}) };
    let shops = opts.shops || [];
    let preferred = opts.preferred || {};
    let theme = opts.theme || "light";
    const onChange = opts.onChange || (() => {});

    container.innerHTML = `
      <div class="map-range">
        <div class="map-range-frame">
          <div class="map-range-map" role="img" aria-label="Map of shops near you"></div>
          <button type="button" class="map-locate" aria-label="Use my location" title="Use my location">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8">
              <circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>
            </svg>
          </button>
        </div>
        <div class="map-range-meta">
          <span class="map-range-label">Within</span>
          <strong class="map-range-value">${formatKm(maxKm)}</strong>
          <span class="map-range-count"></span>
        </div>
        <input class="map-range-slider" type="range" min="0.5" max="15" step="0.5" value="${Math.min(maxKm, 15)}" aria-label="How far will you go" />
        <div class="map-range-ticks" aria-hidden="true"><span>0.5</span><span>5</span><span>10</span><span>15 km</span></div>
        <div class="seg map-transport" role="group" aria-label="Transport">
          ${TRANSPORT.map(
            (t) =>
              `<button type="button" class="seg-btn${t.id === transport ? " is-on" : ""}" data-transport="${t.id}">${t.label}</button>`
          ).join("")}
        </div>
      </div>
    `;

    const mapEl = container.querySelector(".map-range-map");
    const slider = container.querySelector(".map-range-slider");
    const valueEl = container.querySelector(".map-range-value");
    const countEl = container.querySelector(".map-range-count");
    const locateBtn = container.querySelector(".map-locate");
    const transportSeg = container.querySelector(".map-transport");

    const map = L.map(mapEl, {
      zoomControl: false,
      attributionControl: false,
      dragging: true,
      scrollWheelZoom: false,
    }).setView([location.lat, location.lng], 13);

    let tiles = L.tileLayer(tileUrl(theme), { maxZoom: 18 }).addTo(map);
    let youMarker = null;
    let circle = null;
    const shopLayer = L.layerGroup().addTo(map);

    function inRangeShops() {
      return shops.filter((s) => {
        if (preferred && Object.values(preferred).some(Boolean) && preferred[s.id] === false) return false;
        const km = distances[s.id] ?? 2;
        return km <= maxKm;
      });
    }

    function rebuildMarkers() {
      shopLayer.clearLayers();
      const center = [location.lat, location.lng];

      if (youMarker) map.removeLayer(youMarker);
      youMarker = L.marker(center, {
        icon: L.divIcon({
          className: "map-pin map-pin--you",
          html: `<span class="map-pin-dot"></span><span class="map-pin-label">You</span>`,
          iconSize: [48, 36],
          iconAnchor: [24, 18],
        }),
        zIndexOffset: 500,
      }).addTo(map);

      if (circle) map.removeLayer(circle);
      circle = L.circle(center, {
        radius: maxKm * 1000,
        className: "map-radius",
        color: theme === "dark" ? "#e0c36a" : "#171614",
        weight: 1.5,
        opacity: 0.55,
        fillColor: theme === "dark" ? "#e0c36a" : "#171614",
        fillOpacity: 0.08,
      }).addTo(map);

      shops.forEach((s) => {
        const km = distances[s.id] ?? 2;
        const inside = km <= maxKm;
        const prefOff = preferred && Object.values(preferred).some(Boolean) && preferred[s.id] === false;
        if (prefOff) return;
        const pos = destination(location.lat, location.lng, km, BEARINGS[s.id] ?? 0);
        const short = s.name.replace(/’s$/, "").slice(0, 10);
        L.marker([pos.lat, pos.lng], {
          icon: L.divIcon({
            className: `map-pin map-pin--shop${inside ? "" : " is-out"}`,
            html: `<span class="map-pin-badge" style="--shop:${s.color}"></span><span class="map-pin-label">${short}</span>`,
            iconSize: [72, 34],
            iconAnchor: [36, 17],
          }),
        }).addTo(shopLayer);
      });

      const n = inRangeShops().length;
      countEl.textContent = n ? `· ${n} shop${n === 1 ? "" : "s"}` : "· no shops in range";
      valueEl.textContent = formatKm(maxKm);

      try {
        map.fitBounds(circle.getBounds(), { padding: [28, 28], maxZoom: 14, animate: false });
      } catch {
        /* ignore */
      }
      requestAnimationFrame(() => map.invalidateSize());
    }

    function emit() {
      onChange({ maxKm, transport, location, distances });
    }

    slider.addEventListener("input", () => {
      maxKm = Number(slider.value);
      rebuildMarkers();
      emit();
    });

    transportSeg.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-transport]");
      if (!btn) return;
      transport = btn.dataset.transport;
      transportSeg.querySelectorAll(".seg-btn").forEach((b) => {
        b.classList.toggle("is-on", b.dataset.transport === transport);
      });
      emit();
    });

    locateBtn.addEventListener("click", () => {
      if (!navigator.geolocation) return;
      locateBtn.classList.add("is-busy");
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          location = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          if (typeof opts.onLocate === "function") {
            const next = opts.onLocate(location);
            if (next?.distances) distances = next.distances;
          }
          locateBtn.classList.remove("is-busy");
          rebuildMarkers();
          emit();
        },
        () => locateBtn.classList.remove("is-busy"),
        { enableHighAccuracy: false, timeout: 8000 }
      );
    });

    rebuildMarkers();

    // Soft-ask location once when mounted if missing real coords
    if (!opts.location && opts.autoLocate !== false) {
      setTimeout(() => locateBtn.click(), 400);
    }

    return {
      update(next) {
        if (next.maxKm != null) {
          maxKm = next.maxKm;
          slider.value = String(Math.min(maxKm, 15));
        }
        if (next.transport) {
          transport = next.transport;
          transportSeg.querySelectorAll(".seg-btn").forEach((b) => {
            b.classList.toggle("is-on", b.dataset.transport === transport);
          });
        }
        if (next.location) location = next.location;
        if (next.distances) distances = { ...next.distances };
        if (next.shops) shops = next.shops;
        if (next.preferred) preferred = next.preferred;
        if (next.theme && next.theme !== theme) {
          theme = next.theme;
          map.removeLayer(tiles);
          tiles = L.tileLayer(tileUrl(theme), { maxZoom: 18 }).addTo(map);
        }
        rebuildMarkers();
      },
      invalidate() {
        map.invalidateSize();
        rebuildMarkers();
      },
      destroy() {
        map.remove();
        container.innerHTML = "";
      },
      get() {
        return { maxKm, transport, location, distances };
      },
    };
  }

  return { create, TRANSPORT, FALLBACK, destination, BEARINGS };
})();
