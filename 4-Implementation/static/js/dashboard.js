/* Results page: satellite tabs and charts. Data arrives from Django through json_script (#chart-data). */
(() => {
  const LEGENDS = {
    truecolor: "Your land from above. With live data this is a sharp satellite photo (Esri World Imagery). The yellow line is your boundary.",
    ndvi: "Plant health (Sentinel-2) drawn on the photo. Dark green = dense healthy vegetation, yellow/red = sparse or dry ground.",
    heat: "Land surface temperature (Landsat) drawn on the photo. Red = hot, blue = cool.",
    water: "Blue = open water, or ground within a few metres of the nearest channel, which floods first.",
  };

  // ---- satellite tabs (each picture is made on first click, then cached on the server)
  const tabs = document.querySelectorAll("#sat-tabs .rs-tab");
  const img = document.getElementById("sat-img");
  const legend = document.getElementById("sat-legend");
  const show = (tab) => {
    tabs.forEach((t) => t.setAttribute("aria-selected", t === tab ? "true" : "false"));
    img.removeAttribute("data-ready");
    img.onload = () => img.setAttribute("data-ready", "1");
    img.src = tab.dataset.src;
    if (legend) legend.textContent = LEGENDS[tab.dataset.layer] || "";
  };
  tabs.forEach((t) => t.addEventListener("click", () => show(t)));
  if (tabs.length && img) show(tabs[0]);

  // ---- charts
  const node = document.getElementById("chart-data");
  if (!node || typeof Chart === "undefined") return;
  const data = JSON.parse(node.textContent);

  Chart.defaults.color = "#94a3b8";
  Chart.defaults.borderColor = "rgba(255,255,255,.08)";
  Chart.defaults.font.family = '"Plus Jakarta Sans", system-ui, sans-serif';

  const options = (min, max) => ({
    responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
    scales: { y: { min, max } },
    plugins: { legend: { position: "bottom", labels: { boxWidth: 12 } } },
  });
  const line = (color, extra = {}) => ({ borderColor: color, backgroundColor: color, tension: 0.4, pointRadius: 0, borderWidth: 2, ...extra });
  const canvas = (name) => document.getElementById("chart-" + name);

  const make = {
    ndvi() {
      const s = data.ndvi || {};
      const colors = ["#a78bfa", "#38bdf8", "#4ade80"];
      const years = Object.keys(s.years || {});
      return { type: "line", data: { labels: s.labels, datasets: years.map((y, i) => ({ label: y, data: s.years[y], ...line(colors[i % 3]) })) }, options: options(0, 1) };
    },
    lst() {
      const s = data.lst || {};
      return { type: "line", data: { labels: s.labels, datasets: [
        { label: "Average", data: s.average, ...line("#38bdf8", { backgroundColor: "rgba(56,189,248,.15)", fill: true }) },
        { label: "Earlier years", data: s.historic, ...line("#fb923c", { borderDash: [5, 4] }) },
      ] }, options: options() };
    },
    rain() {
      const s = data.rain || {};
      return { type: "bar", data: { labels: s.labels, datasets: [
        { type: "bar", label: "Last 12 months", data: s.current, backgroundColor: "#38bdf8", borderRadius: 4 },
        { type: "line", label: "Normal", data: s.average, ...line("#fbbf24") },
      ] }, options: options(0) };
    },
  };

  (data.charts || []).forEach((name) => {
    const el = canvas(name);
    if (el && make[name]) new Chart(el, make[name]());
  });
})();
