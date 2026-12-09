/* Platform page: search places, draw a boundary or pin, show the buffer ring, send it to /api/analyze/.

   MAP LAYERS (item "place names like Google Maps"):
   - Default: Esri satellite photos + Esri place-name and road labels on top ("Satellite + labels"), free, no key.
   - Also: satellite only, OpenStreetMap streets.
   - If the server has GOOGLE_MAPS_API_KEY, Google's satellite + labels tiles appear as an extra layer and become the default.

   PERFORMANCE NOTES (why this file looks the way it does):
   - The buffer ring is a polygon of 90 points, not L.circle. A 5 km circle at street zoom is tens of
     thousands of pixels wide; Leaflet cannot clip a circle, so the browser has to draw it entirely.
     A polygon is clipped to the screen, so it stays fast at any zoom.
   - Satellite tiles only exist up to zoom 17. Past that, Leaflet stretches the zoom-17 tiles
     (maxNativeZoom) instead of requesting tiles that do not exist (grey squares and slow loading).
   - No CSS filters or shadows on map layers. */
(() => {
  const cfg = JSON.parse(document.getElementById("platform-config").textContent);
  const $ = (id) => document.getElementById(id);

  const map = L.map("map", {
    zoomControl: false, worldCopyJump: true, maxZoom: 20, zoomSnap: 1, wheelDebounceTime: 60, wheelPxPerZoomLevel: 90,
  }).setView([20, 0], 3);
  L.control.zoom({ position: "bottomleft" }).addTo(map);

  // ---------------------------------------------------------------- base maps
  const tileOptions = { maxZoom: 20, updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 2 };
  const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
  const imagery = () => L.tileLayer(`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, { ...tileOptions, maxNativeZoom: 17, attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics" });
  const places = () => L.tileLayer(`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, { ...tileOptions, maxNativeZoom: 17, attribution: "Labels &copy; Esri" });
  const roads = () => L.tileLayer(`${ESRI}/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`, { ...tileOptions, maxNativeZoom: 17 });

  const hybrid = L.layerGroup([imagery(), roads(), places()]);
  const satelliteOnly = imagery();
  const streets = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { ...tileOptions, maxNativeZoom: 19, attribution: "&copy; OpenStreetMap contributors" });

  const bases = { "Satellite + place names": hybrid, "Satellite only": satelliteOnly, "Streets": streets };
  hybrid.addTo(map);
  const layerControl = L.control.layers(bases, {}, { position: "topright" }).addTo(map);

  // Optional Google tiles (the server only offers them when GOOGLE_MAPS_API_KEY is set and Google answered)
  fetch(cfg.mapConfigUrl, { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).then((conf) => {
    if (!conf || !conf.google) return;
    const google = L.tileLayer(conf.google.tiles, { ...tileOptions, maxZoom: 20, attribution: conf.google.attribution });
    layerControl.addBaseLayer(google, "Google (satellite + labels)");
    if (map.hasLayer(hybrid)) { map.removeLayer(hybrid); google.addTo(map); }
  }).catch(() => { /* Google is optional */ });

  // ---------------------------------------------------------------- drawing
  map.pm.addControls({
    position: "topleft", drawMarker: true, drawPolygon: true, drawRectangle: true,
    drawPolyline: false, drawCircle: false, drawCircleMarker: false, drawText: false,
    cutPolygon: false, rotateMode: false, dragMode: false, editMode: true, removalMode: true,
  });
  map.pm.setPathOptions({ color: "#facc15", fillColor: "#facc15", fillOpacity: 0.15, weight: 3 });  // yellow outline, same as the report pictures

  let shape = null;
  let ring = null;
  let place = null;      // {name, region, country, country_code} of the drawn area (from the geocode service)
  let placeTimer = null;

  const bufferKm = () => parseFloat($("buffer").value);
  const centerOf = (layer) => (layer.getLatLng ? layer.getLatLng() : layer.getBounds().getCenter());

  // points of a circle on the globe: "start here, go radius metres in every direction"
  function ringPoints(center, radiusM, steps = 90) {
    const R = 6378137, d = radiusM / R, lat1 = (center.lat * Math.PI) / 180, lng1 = (center.lng * Math.PI) / 180;
    const pts = [];
    for (let i = 0; i < steps; i++) {
      const bearing = (i / steps) * 2 * Math.PI;
      const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(bearing));
      const lng2 = lng1 + Math.atan2(Math.sin(bearing) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
      pts.push([(lat2 * 180) / Math.PI, (lng2 * 180) / Math.PI]);
    }
    return pts;
  }

  function drawRing() {
    if (ring) { ring.remove(); ring = null; }
    if (!shape) return;
    ring = L.polygon(ringPoints(centerOf(shape), bufferKm() * 1000), {
      color: "#22d3ee", weight: 2, fillColor: "#22d3ee", fillOpacity: 0.08, interactive: false, smoothFactor: 2,
    }).addTo(map);
  }

  const placeLabel = (p) => (p ? [p.name, p.country].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(", ") : "");

  function showPlace() {
    const box = $("place-name");
    const label = placeLabel(place);
    if (shape) {
      shape.unbindTooltip();
      if (place && place.name) shape.bindTooltip(place.name, { permanent: true, direction: "top", className: "pf-tip", offset: [0, -4] });
    }
    $("nickname").placeholder = place && place.name ? `Name (default: ${place.name})` : "Parcel nickname (optional)";
    if (!shape) { box.hidden = true; return; }
    box.hidden = false;
    box.replaceChildren();
    if (label) {
      box.textContent = "📍 " + label;
      if (place.region && place.region !== place.name) { const s = document.createElement("small"); s.textContent = place.region; box.appendChild(s); }
    } else {
      box.textContent = "📍 Finding the place name…";
    }
  }

  // ask the geocode service what this spot is called (waits until the user stops dragging)
  function lookupPlace() {
    clearTimeout(placeTimer);
    if (!shape) { place = null; showPlace(); return; }
    place = null; showPlace();
    const c = centerOf(shape);
    placeTimer = setTimeout(async () => {
      try {
        const res = await fetch(`${cfg.reverseUrl}?lat=${c.lat.toFixed(5)}&lng=${c.lng.toFixed(5)}`, { credentials: "same-origin" });
        const data = res.ok ? await res.json() : null;
        if (!shape || centerOf(shape).lat !== c.lat) return;      // the user moved on
        place = data && (data.name || data.country) ? data : null;
        if (!place) $("place-name").textContent = "📍 No name found for this spot (open land or water).";
        else showPlace();
      } catch { $("place-name").textContent = ""; $("place-name").hidden = true; }
    }, 500);
  }

  function refreshUi() {
    $("buffer-value").textContent = bufferKm();
    $("run-btn").disabled = !shape;
    const status = $("run-status");
    status.classList.remove("error");
    status.textContent = shape ? "Ready to analyze the drawn area and its upstream risks." : "Draw a boundary or drop a pin to begin.";
  }

  const moved = () => { drawRing(); lookupPlace(); };
  map.on("pm:create", (e) => {
    if (shape) shape.remove();
    shape = e.layer;
    shape.on("pm:edit", moved);        // polygon / rectangle edited
    shape.on("pm:dragend", moved);     // pin moved
    drawRing();
    lookupPlace();
    refreshUi();
  });
  map.on("pm:remove", (e) => {
    if (e.layer === shape) { shape = null; place = null; drawRing(); showPlace(); refreshUi(); }
  });
  $("buffer").addEventListener("input", () => { drawRing(); $("buffer-value").textContent = bufferKm(); });

  // ---------------------------------------------------------------- place search with suggestions
  const input = $("search-input"), list = $("search-results");
  let hits = [], active = -1, searchTimer = null, searchSeq = 0, marker = null;

  function closeList() { list.hidden = true; list.replaceChildren(); input.setAttribute("aria-expanded", "false"); active = -1; }

  function render(items, message) {
    list.replaceChildren();
    if (!items.length) {
      const li = document.createElement("li"); li.className = "pf-none"; li.textContent = message || "No place found. Try another spelling.";
      list.appendChild(li);
    }
    items.forEach((hit, i) => {
      const li = document.createElement("li");
      li.setAttribute("role", "option"); li.setAttribute("aria-selected", String(i === active));
      const b = document.createElement("b"); b.textContent = hit.short || hit.display.split(",")[0];
      const s = document.createElement("small"); s.textContent = hit.display;
      li.append(b, s);
      li.addEventListener("mousedown", (e) => { e.preventDefault(); choose(hit); });
      list.appendChild(li);
    });
    list.hidden = false; input.setAttribute("aria-expanded", "true");
  }

  async function search(query, commit) {
    const seq = ++searchSeq;
    const res = await fetch(`${cfg.searchUrl}?q=${encodeURIComponent(query)}${commit ? "&commit=1" : ""}`, { credentials: "same-origin" });
    const data = await res.json().catch(() => ({}));
    if (seq !== searchSeq) return null;                // an older request finished late
    if (!res.ok) { render([], data.detail || "Search is unavailable right now. Pan the map manually."); return null; }
    return data.results || [];
  }

  function choose(hit) {
    closeList();
    input.value = hit.short || hit.display;
    if (hit.bbox && hit.bbox.length === 4) map.flyToBounds([[hit.bbox[0], hit.bbox[1]], [hit.bbox[2], hit.bbox[3]]], { maxZoom: 16, duration: 1 });
    else map.flyTo([hit.lat, hit.lng], 14, { duration: 1 });
    if (marker) marker.remove();
    marker = L.marker([hit.lat, hit.lng], { interactive: false }).addTo(map).bindTooltip(hit.short || hit.display, { permanent: true, direction: "top", className: "pf-tip", offset: [-14, -26] });
    search(hit.short || input.value.trim(), true).catch(() => {});   // log the choice for the admin "most searched places" chart (server cache makes it free)
  }

  input.addEventListener("input", () => {
    clearTimeout(searchTimer);
    const q = input.value.trim();
    if (q.length < 2) { closeList(); return; }
    searchTimer = setTimeout(async () => {
      try { hits = await search(q, false); } catch { return; }
      if (hits) { active = -1; render(hits); }
    }, 300);
  });
  input.addEventListener("keydown", (e) => {
    if (list.hidden || !hits.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length;
      render(hits);
    } else if (e.key === "Escape") closeList();
  });
  input.addEventListener("blur", () => setTimeout(closeList, 150));
  $("search-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    if (active >= 0 && hits[active]) { choose(hits[active]); return; }
    try {
      const found = await search(q, true);
      if (found && found.length) choose(found[0]);
      else if (found) render([], "No place found. Try another spelling.");
    } catch { $("run-status").textContent = "Search is unavailable right now. Pan the map manually."; }
  });

  // ---------------------------------------------------------------- run the analysis
  const status = $("run-status");
  function showError(message, upgradeUrl) {
    status.classList.add("error");
    status.textContent = message + " ";
    if (upgradeUrl) {
      const link = document.createElement("a");
      link.href = upgradeUrl; link.textContent = "See plans";
      status.appendChild(link);
    }
  }
  const firstError = (data) => {
    if (data.detail) return data.detail;
    const key = Object.keys(data)[0];
    return key ? `${key}: ${[].concat(data[key]).join(" ")}` : "The request failed. Please try again.";
  };

  $("run-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!shape) return;
    status.classList.remove("error");
    $("run-btn").disabled = true;
    status.textContent = "Reading satellite data. This can take a few seconds…";
    try {
      const res = await fetch(cfg.analyzeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRFToken": document.querySelector("[name=csrfmiddlewaretoken]").value },
        body: JSON.stringify({ geometry: shape.toGeoJSON().geometry, buffer_km: bufferKm(), nickname: $("nickname").value.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        showError(firstError(data), data.upgrade_url);
        $("run-btn").disabled = false;
        return;
      }
      window.location.href = data.redirect;
    } catch (err) {
      showError("Could not reach the server. Check your connection and try again.");
      $("run-btn").disabled = false;
    }
  });

  refreshUi();
})();
