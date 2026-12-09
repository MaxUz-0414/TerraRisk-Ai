/* Chat assistant. Appears on every page. Messages are kept in sessionStorage so the
   conversation continues when the user opens another page. */
(() => {
  const root = document.getElementById("chat");
  if (!root) return;

  const $ = (id) => document.getElementById(id);
  const launcher = $("chat-launcher"), panel = $("chat-panel"), log = $("chat-log");
  const chips = $("chat-chips"), form = $("chat-form"), input = $("chat-input"), sendBtn = $("chat-send");
  const STORE = "terrarisk-chat-v1";
  const FIRST_CHIPS = ["How do I start?", "What does the risk score mean?", "How does pricing work?", "Contact support"];
  const GREETING = "Hi! I'm the TerraRisk assistant. Ask me how the map, risk scores, PDF reports or plans work.";

  let state = { open: false, messages: [], chips: FIRST_CHIPS };
  try { state = { ...state, ...JSON.parse(sessionStorage.getItem(STORE) || "{}") }; } catch { /* ignore */ }
  const save = () => { try { sessionStorage.setItem(STORE, JSON.stringify(state)); } catch { /* ignore */ } };

  // ---- drawing ----
  function addBubble(msg) {
    const el = document.createElement("div");
    el.className = `msg ${msg.who}`;
    el.textContent = msg.text;                       // textContent: never inject HTML
    log.appendChild(el);
    if (msg.links && msg.links.length) {
      const row = document.createElement("div");
      row.className = "msg-links";
      msg.links.forEach((l) => {
        const a = document.createElement("a");
        a.href = l.url; a.textContent = l.label;
        row.appendChild(a);
      });
      log.appendChild(row);
    }
  }
  function renderChips(list) {
    chips.replaceChildren();
    (list || []).forEach((text) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "chip"; b.textContent = text;
      b.addEventListener("click", () => send(text));
      chips.appendChild(b);
    });
  }
  const scrollDown = () => { log.scrollTop = log.scrollHeight; };

  function renderAll() {
    log.replaceChildren();
    if (!state.messages.length) state.messages.push({ who: "bot", text: GREETING, links: [] });
    state.messages.forEach(addBubble);
    renderChips(state.chips);
    scrollDown();
  }

  function setOpen(open) {
    state.open = open;
    panel.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
    if (open) { scrollDown(); setTimeout(() => input.focus(), 50); }
    save();
  }

  // ---- talking to the server ----
  function showTyping() {
    const t = document.createElement("div");
    t.className = "typing"; t.id = "chat-typing";
    t.innerHTML = "<span></span><span></span><span></span>";   // fixed markup, no user data
    log.appendChild(t); scrollDown();
  }
  const hideTyping = () => { const t = $("chat-typing"); if (t) t.remove(); };

  async function send(text) {
    text = text.trim();
    if (!text || sendBtn.disabled) return;
    const mine = { who: "user", text };
    state.messages.push(mine); addBubble(mine); renderChips([]); input.value = "";
    sendBtn.disabled = true; showTyping();

    let reply;
    try {
      const res = await fetch(root.dataset.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRFToken": root.querySelector("[name=csrfmiddlewaretoken]").value },
        body: JSON.stringify({ message: text }),
      });
      const data = await res.json();
      reply = { who: "bot", text: data.reply || "Sorry, something went wrong.", links: data.links || [] };
      state.chips = res.ok ? (data.suggestions || []) : [];
    } catch {
      reply = { who: "bot", text: "I can't reach the server right now. Please check your connection and try again.", links: [] };
      state.chips = [];
    }
    await new Promise((r) => setTimeout(r, 350));             // a short pause feels more natural
    hideTyping();
    state.messages.push(reply); addBubble(reply); renderChips(state.chips);
    state.messages = state.messages.slice(-40);               // keep the history small
    sendBtn.disabled = false; scrollDown(); save(); input.focus();
  }

  // ---- events ----
  launcher.addEventListener("click", () => setOpen(panel.hidden));
  $("chat-close").addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) setOpen(false); });
  form.addEventListener("submit", (e) => { e.preventDefault(); send(input.value); });
  document.querySelectorAll("[data-open-chat]").forEach((el) =>
    el.addEventListener("click", (e) => { e.preventDefault(); setOpen(true); }));

  renderAll();
  panel.hidden = !state.open;
  launcher.setAttribute("aria-expanded", String(state.open));
})();
