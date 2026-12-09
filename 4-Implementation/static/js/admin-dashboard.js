/* TerraRisk admin dashboard: charts, maps and the live service panel.
   Plain JavaScript + SVG (no chart library), so it works without any download. Maps use Leaflet when it is loaded.
   Data comes from the page itself (<script id="td-data">), the live panel from /admin/dashboard/live/. */
(function () {
  "use strict";

  var dataEl = document.getElementById("td-data");
  var root = document.getElementById("td");
  if (!dataEl || !root) return;
  var D = JSON.parse(dataEl.textContent);
  var NS = "http://www.w3.org/2000/svg";

  // ------------------------------------------------------------------ small helpers
  function css(name) { return getComputedStyle(root).getPropertyValue(name).trim(); }
  function isDark() { return css("color-scheme") === "dark"; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmt(n) { return Number(n).toLocaleString("en-US"); }
  function svg(tag, attrs, parent) {
    var node = document.createElementNS(NS, tag);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
  }
  function html(tag, cls, text, parent) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }
  function sum(a) { var t = 0; for (var i = 0; i < a.length; i++) t += a[i]; return t; }
  function max(a) { var m = 0; for (var i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; }

  /** A round axis for counts: returns {top, ticks}. Whole numbers only when the numbers are small. */
  function axis(maxValue) {
    if (maxValue <= 0) return { top: 4, ticks: [0, 1, 2, 3, 4] };
    var raw = maxValue / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = mag;
    var steps = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < steps.length; i++) { step = steps[i] * mag; if (step >= raw) break; }
    if (step < 1) step = 1;
    var top = Math.ceil(maxValue / step) * step, ticks = [];
    for (var v = 0; v <= top + 1e-9; v += step) ticks.push(v);
    return { top: top, ticks: ticks };
  }

  /** Top-rounded bar path (the end of the data is rounded, the base stays flat on the axis). */
  function topRounded(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, h, w / 2));
    return "M" + x + "," + (y + h) + " L" + x + "," + (y + r) + " Q" + x + "," + y + " " + (x + r) + "," + y + " L" + (x + w - r) + "," + y +
      " Q" + (x + w) + "," + y + " " + (x + w) + "," + (y + r) + " L" + (x + w) + "," + (y + h) + " Z";
  }

  // ------------------------------------------------------------------ tooltip
  function Tip(host) {
    var tip = html("div", "td-tip", null, host);
    tip.setAttribute("role", "status");
    return {
      show: function (clientX, clientY, title, rows) {
        tip.innerHTML = "";
        html("b", "", title, tip);
        rows.forEach(function (r) {
          var line = html("span", "", null, tip);
          var left = html("em", "", null, line);
          left.style.fontStyle = "normal";
          if (r.color) { var sw = html("i", "", null, left); sw.style.background = r.color; }
          left.appendChild(document.createTextNode(r.label));
          html("strong", "", r.value, line);
        });
        var box = host.getBoundingClientRect(), x = clientX - box.left + 14, y = clientY - box.top - 10;
        tip.classList.add("on");
        var w = tip.offsetWidth, h = tip.offsetHeight;
        if (x + w > box.width) x = clientX - box.left - w - 14;
        if (x < 0) x = 4;
        if (y + h > box.height) y = box.height - h - 4;
        if (y < 0) y = 4;
        tip.style.left = x + "px";
        tip.style.top = y + "px";
      },
      hide: function () { tip.classList.remove("on"); },
    };
  }

  function legend(host, items) {
    var box = html("div", "td-legend", null, host);
    items.forEach(function (it) {
      var s = html("span", "", null, box);
      var sw = html("i", "", null, s);
      sw.style.background = it.color;
      s.appendChild(document.createTextNode(it.label));
    });
    return box;
  }

  function tableView(host, data, extraTotal) {
    var wrap = html("div", "td-table-scroll", null, host);
    var t = html("table", "td-data-table", null, wrap);
    var head = html("tr", "", null, html("thead", "", null, t));
    html("th", "", "Day", head);
    data.series.forEach(function (s) { html("th", "", s.name, head); });
    if (extraTotal && data.series.length > 1) html("th", "", "Total", head);
    var body = html("tbody", "", null, t);
    for (var i = data.labels.length - 1; i >= 0; i--) {
      var tr = html("tr", "", null, body), total = 0;
      html("td", "", data.labels[i], tr);
      data.series.forEach(function (s) { html("td", "", fmt(s.values[i]), tr); total += s.values[i]; });
      if (extraTotal && data.series.length > 1) html("td", "", fmt(total), tr);
    }
  }

  // ------------------------------------------------------------------ charts
  var views = {};      // id -> {draw(width), table: bool}

  function colors(names) { return names.map(function (n) { return css(n); }); }

  /** Stacked columns per day. */
  function stackedBars(host, data, palette, opts) {
    var W = Math.max(280, host.clientWidth), H = (opts && opts.height) || 220;
    var m = { l: 34, r: 6, t: 8, b: 26 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
    var n = data.labels.length, totals = [];
    for (var i = 0; i < n; i++) { var t = 0; data.series.forEach(function (s) { t += s.values[i]; }); totals.push(t); }
    var ax = axis(max(totals));
    var surface = css("--surface");
    if (data.series.length > 1) legend(host, data.series.map(function (s, k) { return { label: s.name, color: palette[k] }; }));
    var holder = html("div", "", null, host);
    holder.style.position = "relative";
    var el = svg("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H }, holder);
    var grid = svg("g", { "class": "chart-grid" }, el), labels = svg("g", { "class": "chart-axis" }, el);
    ax.ticks.forEach(function (v) {
      var y = m.t + ih - v / ax.top * ih;
      svg("line", { x1: m.l, x2: W - m.r, y1: y, y2: y }, grid);
      var tx = svg("text", { x: m.l - 6, y: y + 4, "text-anchor": "end" }, labels);
      tx.textContent = fmt(v);
    });
    var band = iw / n, bw = Math.max(3, Math.min(22, band * 0.62));
    var every = Math.max(1, Math.ceil(46 / band));
    var tip = Tip(holder);
    for (var d = 0; d < n; d++) {
      var cx = m.l + band * d + band / 2, x = cx - bw / 2, base = m.t + ih, topIndex = -1;
      data.series.forEach(function (s, k) { if (s.values[d] > 0) topIndex = k; });
      data.series.forEach(function (s, k) {
        var v = s.values[d];
        if (!v) return;
        var h = v / ax.top * ih, y = base - h, gap = k > 0 ? 2 : 0;   // 2px surface gap between stacked fills
        var hh = Math.max(1, h - gap);
        var seg = k === topIndex ? svg("path", { d: topRounded(x, y, bw, hh, 4) }, el) : svg("rect", { x: x, y: y, width: bw, height: hh }, el);
        seg.setAttribute("class", "bar-seg");
        seg.setAttribute("fill", palette[k]);
        base = y;
      });
      if ((n - 1 - d) % every === 0) {
        var lx = svg("text", { x: cx, y: H - 8, "text-anchor": "middle" }, labels);
        lx.textContent = data.labels[d];
      }
      var hit = svg("rect", { "class": "bar-hit", x: m.l + band * d, y: m.t, width: band, height: ih }, el);
      (function (idx) {
        function show(ev) {
          var rows = data.series.map(function (s, k) { return { label: s.name, value: fmt(s.values[idx]), color: palette[k] }; });
          if (data.series.length > 1) rows.push({ label: "Total", value: fmt(totals[idx]) });
          tip.show(ev.clientX, ev.clientY, data.labels[idx], rows);
        }
        hit.addEventListener("mousemove", show);
        hit.addEventListener("mouseleave", tip.hide);
      })(d);
    }
    svg("g", { "class": "chart-base" }, el).appendChild(svg("line", { x1: m.l, x2: W - m.r, y1: m.t + ih, y2: m.t + ih }));
    if (!sum(totals)) {
      var empty = svg("text", { x: W / 2, y: m.t + ih / 2, "text-anchor": "middle", fill: css("--muted"), "font-size": 13 }, el);
      empty.textContent = (opts && opts.empty) || "Nothing recorded in this period yet";
    }
  }

  /** Lines with a hover crosshair and direct labels at the line ends. */
  function lines(host, data, palette) {
    var W = Math.max(280, host.clientWidth), H = 220;
    var m = { l: 34, r: 66, t: 10, b: 26 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
    var n = data.labels.length, all = [];
    data.series.forEach(function (s) { all = all.concat(s.values); });
    var ax = axis(max(all));
    var surface = css("--surface");
    legend(host, data.series.map(function (s, k) { return { label: s.name, color: palette[k] }; }));
    var holder = html("div", "", null, host);
    holder.style.position = "relative";
    var el = svg("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H }, holder);
    var grid = svg("g", { "class": "chart-grid" }, el), labels = svg("g", { "class": "chart-axis" }, el);
    function X(i) { return m.l + (n === 1 ? iw / 2 : iw * i / (n - 1)); }
    function Y(v) { return m.t + ih - v / ax.top * ih; }
    ax.ticks.forEach(function (v) {
      svg("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }, grid);
      var tx = svg("text", { x: m.l - 6, y: Y(v) + 4, "text-anchor": "end" }, labels);
      tx.textContent = fmt(v);
    });
    var every = Math.max(1, Math.ceil(50 / (iw / Math.max(1, n - 1))));
    for (var i = 0; i < n; i++) {
      if ((n - 1 - i) % every !== 0) continue;
      var lx = svg("text", { x: X(i), y: H - 8, "text-anchor": i === 0 ? "start" : "middle" }, labels);
      lx.textContent = data.labels[i];
    }
    svg("g", { "class": "chart-base" }, el).appendChild(svg("line", { x1: m.l, x2: W - m.r, y1: m.t + ih, y2: m.t + ih }));
    var ends = [];
    data.series.forEach(function (s, k) {
      var pts = s.values.map(function (v, i) { return X(i) + "," + Y(v); }).join(" ");
      svg("polyline", { points: pts, fill: "none", stroke: palette[k], "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, el);
      ends.push({ y: Y(s.values[n - 1]), k: k });
    });
    ends.sort(function (a, b) { return a.y - b.y; });
    for (var e = 1; e < ends.length; e++) if (ends[e].y - ends[e - 1].y < 13) ends[e].y = ends[e - 1].y + 13;   // keep end labels apart
    ends.forEach(function (it) {
      var tx = svg("text", { x: W - m.r + 8, y: it.y + 4, fill: css("--ink-2"), "font-size": 11 }, el);
      tx.textContent = data.series[it.k].name;
    });
    if (!sum(all)) {
      var empty = svg("text", { x: W / 2, y: m.t + ih / 2, "text-anchor": "middle", fill: css("--muted"), "font-size": 13 }, el);
      empty.textContent = "No sign-ins recorded yet";
    }
    var cross = svg("line", { y1: m.t, y2: m.t + ih, stroke: css("--axis"), "stroke-width": 1, visibility: "hidden" }, el);
    var dots = data.series.map(function (s, k) { return svg("circle", { r: 4.5, fill: palette[k], stroke: surface, "stroke-width": 2, visibility: "hidden" }, el); });
    var tip = Tip(holder);
    var hit = svg("rect", { x: m.l, y: m.t, width: iw, height: ih, fill: "transparent" }, el);
    hit.addEventListener("mousemove", function (ev) {
      var box = el.getBoundingClientRect(), px = ev.clientX - box.left;
      var idx = Math.max(0, Math.min(n - 1, Math.round((px - m.l) / iw * (n - 1))));
      cross.setAttribute("x1", X(idx)); cross.setAttribute("x2", X(idx)); cross.setAttribute("visibility", "visible");
      data.series.forEach(function (s, k) { dots[k].setAttribute("cx", X(idx)); dots[k].setAttribute("cy", Y(s.values[idx])); dots[k].setAttribute("visibility", "visible"); });
      tip.show(ev.clientX, ev.clientY, data.labels[idx], data.series.map(function (s, k) { return { label: s.name, value: fmt(s.values[idx]), color: palette[k] }; }));
    });
    hit.addEventListener("mouseleave", function () {
      cross.setAttribute("visibility", "hidden");
      dots.forEach(function (d) { d.setAttribute("visibility", "hidden"); });
      tip.hide();
    });
  }

  /** Ring chart with the total in the middle and a labelled list next to it. */
  function donut(host, rows, palette, unit) {
    var total = sum(rows.map(function (r) { return r.value; }));
    var size = 150, cx = size / 2, cy = size / 2, R = 70, r = 46;
    var wrap = html("div", "td-donut", null, host);
    var holder = html("div", "", null, wrap);
    holder.style.position = "relative";
    var el = svg("svg", { width: size, height: size, viewBox: "0 0 " + size + " " + size, role: "img", "aria-label": rows.map(function (x) { return x.label + " " + x.value; }).join(", ") }, holder);
    var tip = Tip(holder);
    function arc(a0, a1) {
      var large = a1 - a0 > Math.PI ? 1 : 0;
      function p(rad, a) { return (cx + rad * Math.sin(a)).toFixed(2) + "," + (cy - rad * Math.cos(a)).toFixed(2); }
      return "M" + p(R, a0) + " A" + R + "," + R + " 0 " + large + " 1 " + p(R, a1) + " L" + p(r, a1) + " A" + r + "," + r + " 0 " + large + " 0 " + p(r, a0) + " Z";
    }
    if (!total) {
      svg("circle", { cx: cx, cy: cy, r: (R + r) / 2, fill: "none", stroke: css("--grid"), "stroke-width": R - r }, el);
    } else {
      var a = 0, live = rows.filter(function (x) { return x.value > 0; });
      rows.forEach(function (row, k) {
        if (!row.value) return;
        var sweep = row.value / total * Math.PI * 2, node;
        if (live.length === 1) {
          node = svg("circle", { cx: cx, cy: cy, r: (R + r) / 2, fill: "none", stroke: palette[k], "stroke-width": R - r }, el);
        } else {
          node = svg("path", { d: arc(a, a + sweep - 0.02), fill: palette[k], stroke: css("--surface"), "stroke-width": 2, "stroke-linejoin": "round" }, el);
        }
        node.addEventListener("mousemove", function (ev) { tip.show(ev.clientX, ev.clientY, row.label, [{ label: unit, value: fmt(row.value) + " (" + Math.round(row.value / total * 100) + "%)", color: palette[k] }]); });
        node.addEventListener("mouseleave", tip.hide);
        a += sweep;
      });
    }
    var big = svg("text", { x: cx, y: cy + 4, "text-anchor": "middle", fill: css("--ink"), "font-size": 22, "font-weight": 700 }, el);
    big.textContent = fmt(total);
    var small = svg("text", { x: cx, y: cy + 20, "text-anchor": "middle", fill: css("--muted"), "font-size": 11 }, el);
    small.textContent = unit;
    var list = html("ul", "", null, wrap);
    rows.forEach(function (row, k) {
      var li = html("li", "", null, list);
      var sw = html("i", "", null, li); sw.style.background = palette[k];
      html("span", "", row.label, li);
      html("b", "", fmt(row.value), li);
      html("em", "", total ? Math.round(row.value / total * 100) + "%" : "-", li);
    });
  }

  /** Weekday x hour grid, one blue ramp from light (few) to dark (many). */
  function heatmap(host, data) {
    var W = Math.max(320, host.clientWidth), m = { l: 36, r: 4, t: 4, b: 22 };
    var cw = (W - m.l - m.r) / 24, ch = Math.max(16, Math.min(26, cw)), H = m.t + ch * 7 + m.b;
    var top = max([].concat.apply([], data.grid));
    var ramp = ["--ramp-1", "--ramp-2", "--ramp-3", "--ramp-4", "--ramp-5", "--ramp-6"].map(css), zero = css("--ramp-0");
    var holder = html("div", "", null, host); holder.style.position = "relative";
    var el = svg("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H }, holder);
    var labels = svg("g", { "class": "chart-axis" }, el), tip = Tip(holder);
    data.days.forEach(function (name, r) {
      var tx = svg("text", { x: m.l - 8, y: m.t + r * ch + ch / 2 + 4, "text-anchor": "end" }, labels); tx.textContent = name;
      for (var h = 0; h < 24; h++) {
        var v = data.grid[r][h], step = v && top ? Math.min(5, Math.floor(v / top * 6 - 1e-9)) : -1;
        var cell = svg("rect", { "class": "heat-cell", x: m.l + h * cw, y: m.t + r * ch, width: cw, height: ch, rx: 3, fill: step < 0 ? zero : ramp[Math.max(0, step)] }, el);
        (function (day, hour, count) {
          cell.addEventListener("mousemove", function (ev) { tip.show(ev.clientX, ev.clientY, day + " " + (hour < 10 ? "0" : "") + hour + ":00 UTC", [{ label: "Sign-ins", value: fmt(count) }]); });
          cell.addEventListener("mouseleave", tip.hide);
        })(name, h, v);
      }
    });
    for (var h2 = 0; h2 < 24; h2 += 3) {
      var hx = svg("text", { x: m.l + h2 * cw + cw / 2, y: H - 6, "text-anchor": "middle" }, labels);
      hx.textContent = (h2 < 10 ? "0" : "") + h2 + "h";
    }
    var key = html("div", "td-legend", null, host);
    key.style.marginTop = "6px";
    html("span", "", top ? "Fewer" : "No sign-ins yet", key);
    if (top) {
      [zero].concat(ramp).forEach(function (c) { var s = html("span", "", null, key), i = html("i", "", null, s); i.style.background = c; });
      html("span", "", "More (up to " + fmt(top) + " per hour slot)", key);
    }
  }

  function sparklines() {
    var nodes = root.querySelectorAll("svg[data-spark]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i], vals = el.getAttribute("data-spark").split(",").map(Number), n = vals.length;
      if (n < 2 || !sum(vals)) { el.style.display = "none"; continue; }
      var top = max(vals), pts = vals.map(function (v, k) { return (k / (n - 1) * 120).toFixed(1) + "," + (26 - (v / top) * 22).toFixed(1); });
      el.innerHTML = "";
      svg("polygon", { points: "0,28 " + pts.join(" ") + " 120,28", fill: css("--s1"), "fill-opacity": 0.12 }, el);
      svg("polyline", { points: pts.join(" "), fill: "none", stroke: css("--s1"), "stroke-width": 2, "vector-effect": "non-scaling-stroke", "stroke-linejoin": "round", "stroke-linecap": "round" }, el);
    }
  }

  // ------------------------------------------------------------------ chart registry (redraw on resize / theme change)
  function chartDefs() {
    var cat = colors(["--s1", "--s2", "--s3"]);
    return {
      growth: { data: D.growth, draw: function (h) { stackedBars(h, D.growth, cat, { empty: "No users have joined in this period" }); }, total: true },
      analyses: { data: D.analyses, draw: function (h) { stackedBars(h, D.analyses, cat, { empty: "No analyses in this period" }); }, total: true },
      logins: { data: D.logins, draw: function (h) { lines(h, D.logins, colors(["--s1", "--bad"])); }, total: false },
      events: { data: D.events.chart, draw: function (h) { stackedBars(h, D.events.chart, colors(["--bad", "--warn"]), { height: 200, empty: "No errors or warnings. All quiet." }); }, total: true },
    };
  }
  var state = { tables: {} };

  function renderCharts() {
    var defs = chartDefs();
    Object.keys(defs).forEach(function (key) {
      var host = document.getElementById("chart-" + key);
      if (!host) return;
      host.innerHTML = "";
      if (state.tables[key]) tableView(host, defs[key].data, defs[key].total); else defs[key].draw(host);
    });
    var risk = document.getElementById("chart-risk");
    if (risk) { risk.innerHTML = ""; donut(risk, D.risk_mix, colors(["--good", "--warn", "--bad"]), "analyses"); }
    var heat = document.getElementById("chart-heat");
    if (heat) { heat.innerHTML = ""; heatmap(heat, D.heatmap); }
    sparklines();
  }

  var buttons = root.querySelectorAll("button[data-table]");
  for (var b = 0; b < buttons.length; b++) {
    buttons[b].addEventListener("click", function (ev) {
      var key = ev.currentTarget.getAttribute("data-table");
      state.tables[key] = !state.tables[key];
      ev.currentTarget.setAttribute("aria-pressed", state.tables[key] ? "true" : "false");
      ev.currentTarget.textContent = state.tables[key] ? "Chart" : "Table";
      renderCharts();
    });
  }

  // ------------------------------------------------------------------ maps (Leaflet + free Esri light/dark base maps)
  var maps = [];
  var TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/";
  function tileUrls() {
    var d = isDark() ? "Dark" : "Light";
    return [TILES + "Canvas/World_" + d + "_Gray_Base/MapServer/tile/{z}/{y}/{x}", TILES + "Canvas/World_" + d + "_Gray_Reference/MapServer/tile/{z}/{y}/{x}"];
  }
  function baseMap(id) {
    var node = document.getElementById(id);
    if (!node || !window.L) return null;
    var map = L.map(node, { zoomControl: true, scrollWheelZoom: false, worldCopyJump: true, minZoom: 1, maxZoom: 14 }).setView([25, 15], 2);
    var urls = tileUrls();
    var base = L.tileLayer(urls[0], { maxNativeZoom: 16, attribution: "Tiles &copy; Esri" }).addTo(map);
    var ref = L.tileLayer(urls[1], { maxNativeZoom: 16 }).addTo(map);
    maps.push({ base: base, ref: ref });
    map.on("focus", function () { map.scrollWheelZoom.enable(); });
    map.on("blur", function () { map.scrollWheelZoom.disable(); });
    return { map: map, node: node, note: node.querySelector(".td-map-note") };
  }
  function initMaps() {
    if (!window.L) return;
    var a = baseMap("map-logins");
    if (a) {
      var cities = D.geo.cities;
      if (!cities.length) {
        if (a.note) a.note.textContent = "No located sign-ins yet. Cities appear here as people sign in from a public IP address.";
      } else {
        if (a.note) a.note.remove();
        var top = max(cities.map(function (c) { return c.logins; })), bounds = [];
        cities.forEach(function (c) {
          var radius = 5 + Math.sqrt(c.logins / top) * 16;
          L.circleMarker([c.lat, c.lng], { radius: radius, color: "#ffffff", weight: 2, fillColor: "#2a78d6", fillOpacity: 0.6 })
            .bindTooltip("<b>" + esc(c.city || "Unknown city") + (c.country ? ", " + esc(c.country) : "") + "</b><br>" + fmt(c.logins) + " sign-in" + (c.logins === 1 ? "" : "s") + " · " + fmt(c.users) + " user" + (c.users === 1 ? "" : "s"))
            .addTo(a.map);
          bounds.push([c.lat, c.lng]);
        });
        if (bounds.length === 1) a.map.setView(bounds[0], 6); else a.map.fitBounds(bounds, { padding: [30, 30], maxZoom: 6 });
      }
    }
    var p = baseMap("map-parcels");
    if (p) {
      var pts = D.places.points, tone = { low: "#0ca30c", medium: "#fab219", high: "#d03b3b" };
      if (!pts.length) {
        if (p.note) p.note.textContent = "No analysed parcels yet.";
      } else {
        if (p.note) p.note.remove();
        var bb = [];
        pts.forEach(function (q) {
          L.circleMarker([q.lat, q.lng], { radius: 7, color: "#ffffff", weight: 2, fillColor: tone[q.level] || "#2a78d6", fillOpacity: 0.85 })
            .bindTooltip("<b>" + esc(q.name || "Parcel") + "</b><br>Risk " + Math.round(q.score) + "% · " + esc({ low: "low", medium: "moderate", high: "high" }[q.level] || ""))
            .addTo(p.map);
          bb.push([q.lat, q.lng]);
        });
        if (bb.length === 1) p.map.setView(bb[0], 8); else p.map.fitBounds(bb, { padding: [30, 30], maxZoom: 8 });
      }
    }
  }
  function retheme() {
    renderCharts();
    var urls = tileUrls();
    maps.forEach(function (m) { m.base.setUrl(urls[0]); m.ref.setUrl(urls[1]); });
  }

  // ------------------------------------------------------------------ live services + server
  var SERVICE_INFO = {
    analysis: "Runs the whole analysis (calls the others)", satellite: "Satellite images and indices", risk: "Risk score and models",
    advisory: "Written advice (Gemini or templates)", report: "PDF certificate", billing: "Plans, balances, payments",
    geocode: "Place names", chatbot: "Help assistant",
  };
  var CRITICAL = { satellite: 1, risk: 1, billing: 1 };
  function duration(s) {
    if (s == null) return "-";
    var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    return d ? d + "d " + h + "h" : h ? h + "h " + m + "m" : m + "m " + (s % 60) + "s";
  }
  function checkValue(v) {
    if (v !== null && typeof v === "object") return Object.keys(v).map(function (k) { return k + " " + v[k]; }).join(", ");
    return String(v);
  }
  function pill(kind, text) { return '<span class="td-pill ' + kind + '">' + text + "</span>"; }
  function meter(label, pct, text) {
    var tone = pct >= 90 ? "bad" : pct >= 75 ? "warn" : "";
    return '<div class="td-meter"><div><span>' + esc(label) + "</span><b>" + esc(text) + '</b></div><div class="td-meter-bar"><i class="' + tone + '" style="width:' + Math.max(2, Math.min(100, pct)) + '%"></i></div></div>';
  }
  function renderLive(data) {
    var rows = data.services.map(function (s) {
      var status = !s.up ? pill("bad", "&#10007; Down") : s.status === "ok" ? pill("ok", "&#10003; Running") : pill("warn", "&#9888; Degraded");
      var checks = Object.keys(s.checks || {}).map(function (k) { return esc(k) + ": " + esc(checkValue(s.checks[k])); }).join(", ");
      var detail = !s.up ? esc(s.error || "") : (s.last_error ? "Last error: " + esc(s.last_error) : esc(checks || s.version || ""));
      var crit = CRITICAL[s.name] ? ' <small title="The analysis cannot run without this service">required</small>' : "";
      return "<tr><td><b>" + esc(s.name) + "</b>" + crit + "<br><small>" + esc(SERVICE_INFO[s.name] || "") + "</small></td><td>" + status + "</td><td>" + esc(s.ms) + " ms</td><td>" +
        (s.requests == null ? "-" : fmt(s.requests)) + "</td><td>" + (s.errors == null ? "-" : fmt(s.errors)) + "</td><td>" + (s.avg_ms == null ? "-" : esc(s.avg_ms) + " ms") +
        '</td><td class="td-up">' + duration(s.uptime_s) + "</td><td><small>" + detail + "</small></td></tr>";
    });
    document.querySelector("#svc-table tbody").innerHTML = rows.join("");
    var sys = data.system, box = document.getElementById("sys"), out = "";
    out += sys.cpu == null ? '<p class="td-empty">CPU and memory are not available on this machine.</p>' : meter("CPU", sys.cpu, sys.cpu + "%") + meter("Memory", sys.mem_pct, sys.mem_used_gb + " / " + sys.mem_total_gb + " GB");
    out += '<div class="td-meter"><div><span>Database</span><b>' + (data.database.ok ? pill("ok", "&#10003; Connected") : pill("bad", "&#10007; Not reachable")) + "</b></div><small>" + esc(data.database.vendor) + "</small></div>";
    out += '<div class="td-meter"><div><span>Website running for</span><b>' + esc(sys.uptime) + "</b></div></div>";
    out += '<div class="td-meter"><div><span>Services are called</span><b>' + esc(data.mode === "http" ? "over HTTP (separate containers)" : "inside this process (development)") + "</b></div></div>";
    box.innerHTML = out;
    // the services know best what they run on: show it in the header chips
    data.services.forEach(function (s) {
      var checksOf = s.checks || {};
      if (s.name === "satellite" && s.up && checksOf.mode) document.getElementById("chip-data").textContent = checksOf.mode === "demo" ? "Demo data" : "Live satellite data";
      if (s.name === "advisory" && s.up && checksOf.gemini) document.getElementById("chip-advice").textContent = "Advice: " + (/templates/.test(checksOf.gemini) ? "Templates" : "Gemini");
    });
    var up = data.services.filter(function (s) { return s.up; }).length;
    var dot = document.getElementById("live-dot");
    dot.classList.remove("stale");
    dot.textContent = up + "/" + data.services.length + " up";
  }
  var timer = null, busy = false;
  function poll() {
    if (busy) return;
    busy = true;
    fetch(D.liveUrl, { credentials: "same-origin", headers: { Accept: "application/json" } })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(renderLive)
      .catch(function () {
        var dot = document.getElementById("live-dot");
        dot.classList.add("stale"); dot.textContent = "offline";
        document.querySelector("#svc-table tbody").innerHTML = '<tr><td colspan="8" class="td-empty">Could not reach the website to check the services. Retrying...</td></tr>';
      })
      .then(function () { busy = false; });
  }
  function schedule() { clearInterval(timer); timer = setInterval(function () { if (!document.hidden) poll(); }, 15000); }
  var refresh = document.getElementById("live-refresh");
  if (refresh) refresh.addEventListener("click", poll);

  // ------------------------------------------------------------------ go
  var resizeTimer = null, lastWidth = root.clientWidth;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (root.clientWidth !== lastWidth) { lastWidth = root.clientWidth; renderCharts(); } }, 150);
  });
  if (window.matchMedia) {
    var mq = window.matchMedia("(prefers-color-scheme: dark)");
    (mq.addEventListener ? mq.addEventListener.bind(mq, "change") : mq.addListener.bind(mq))(retheme);
  }
  new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  renderCharts();
  initMaps();
  poll();
  schedule();
})();
