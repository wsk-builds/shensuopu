(() => {
  const atlas = window.ATLAS;
  const branches = atlas.branches.filter((b) => b.id !== "origin");
  const nodes = atlas.nodes.slice().sort((a, b) => a.date.localeCompare(b.date));
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));

  const START = new Date("2023-06-20T00:00:00Z");
  const END = new Date("2026-09-10T00:00:00Z");
  const DAY = 86400000;
  const PX = 4.35;
  const LEFT = 128;
  const RIGHT = 200;
  const TOP = 64;
  const BOTTOM = 36;

  const els = {
    chips: document.getElementById("chips"),
    legend: document.getElementById("legend"),
    viewport: document.getElementById("viewport"),
    canvas: document.getElementById("canvas"),
    years: document.getElementById("years"),
    wires: document.getElementById("wires"),
    nodes: document.getElementById("nodes"),
    hover: document.getElementById("hovercard"),
    layer: document.getElementById("dossier-layer"),
    dossier: document.getElementById("dossier"),
    scrim: document.getElementById("scrim"),
    search: document.getElementById("search"),
    jump: document.getElementById("jump-latest"),
    reset: document.getElementById("reset-view"),
    source: document.getElementById("source-note"),
  };

  const branchMeta = Object.fromEntries(atlas.branches.map((b) => [b.id, b]));
  const state = {
    filter: "all",
    query: "",
    openId: null,
    hoverId: null,
    layout: null,
  };

  const kindLabel = {
    milestone: "里程碑",
    release: "正式发布",
    upgrade: "能力升级",
    research: "研究发布",
  };

  const linkKind = {
    official: "官方文档",
    x: "官方 X",
    github: "GitHub",
    hf: "Hugging Face",
    paper: "论文 / 报告",
  };

  function dateX(iso) {
    const t = new Date(iso + "T00:00:00Z") - START;
    return LEFT + (t / DAY) * PX;
  }

  function canvasWidth() {
    return dateX(END.toISOString().slice(0, 10)) + RIGHT;
  }

  function parseHash() {
    return decodeURIComponent(location.hash.replace(/^#/, "")).trim();
  }

  function matches(node) {
    if (state.filter !== "all" && node.branch !== state.filter && node.branch !== "origin") {
      return false;
    }
    if (!state.query) return true;
    const q = state.query.toLowerCase();
    return [node.name, node.short, node.teaser, node.date, node.branch]
      .join(" ")
      .toLowerCase()
      .includes(q);
  }

  function visibleNodes() {
    return nodes.filter((n) => n.branch === "origin" || matches(n));
  }

  function layout() {
    const w = canvasWidth();
    const h = Math.max(els.viewport.clientHeight, 420);
    const rowH = (h - TOP - BOTTOM) / branches.length;
    const yOf = {};
    branches.forEach((b, i) => {
      yOf[b.id] = TOP + rowH * i + rowH / 2;
    });
    const rootY = TOP + (h - TOP - BOTTOM) / 2;
    const rootX = 72;
    const positions = {};
    for (const node of nodes) {
      if (node.branch === "origin") {
        positions[node.id] = { x: rootX, y: rootY };
        continue;
      }
      positions[node.id] = {
        x: dateX(node.date) + (node.xNudge || 0),
        y: yOf[node.branch],
      };
    }
    for (const b of branches) {
      const list = nodes
        .filter((n) => n.branch === b.id)
        .sort((a, c) => positions[a.id].x - positions[c.id].x);
      for (let i = 1; i < list.length; i++) {
        const prev = positions[list[i - 1].id];
        const cur = positions[list[i].id];
        const need =
          list[i].kind === "milestone" || list[i - 1].kind === "milestone" ? 54 : 40;
        if (cur.x - prev.x < need) cur.x = prev.x + need;
      }
    }
    state.layout = { w, h, rowH, yOf, rootX, rootY, positions };
    return state.layout;
  }

  function ns(tag) {
    return document.createElementNS("http://www.w3.org/2000/svg", tag);
  }

  function drawWires(L) {
    const svg = els.wires;
    svg.setAttribute("width", L.w);
    svg.setAttribute("height", L.h);
    svg.setAttribute("viewBox", `0 0 ${L.w} ${L.h}`);
    svg.replaceChildren();

    const trunk = ns("path");
    trunk.setAttribute("class", "wire-trunk");
    trunk.setAttribute("stroke-width", "2.2");
    trunk.setAttribute("d", `M ${L.rootX + 22} ${L.rootY} H ${LEFT - 8}`);
    svg.appendChild(trunk);

    for (const b of branches) {
      const y = L.yOf[b.id];
      const dim = state.filter !== "all" && state.filter !== b.id;
      const onBranch = nodes.filter((n) => n.branch === b.id);
      const xs = onBranch.map((n) => L.positions[n.id].x);
      const x0 = Math.min(...xs);
      const x1 = Math.max(...xs);

      const fork = ns("path");
      fork.setAttribute("class", "wire-fork");
      fork.setAttribute("stroke-width", dim ? "1" : "1.6");
      fork.setAttribute("opacity", dim ? "0.18" : "0.85");
      fork.setAttribute(
        "d",
        `M ${LEFT - 8} ${L.rootY} C ${LEFT + 36} ${L.rootY}, ${LEFT + 12} ${y}, ${x0 - 18} ${y}`
      );
      svg.appendChild(fork);

      const rail = ns("path");
      rail.setAttribute("class", "wire-rail");
      rail.setAttribute("stroke", b.hue);
      rail.setAttribute("stroke-width", dim ? "1.1" : "1.8");
      rail.setAttribute("opacity", dim ? "0.16" : "0.55");
      rail.setAttribute("d", `M ${x0 - 18} ${y} H ${x1 + 28}`);
      svg.appendChild(rail);
    }

    for (const node of nodes) {
      if (!node.from) continue;
      const p1 = L.positions[node.id];
      for (const src of node.from) {
        const p0 = L.positions[src];
        if (!p0 || !p1) continue;
        const dim =
          state.filter !== "all" &&
          node.branch !== state.filter &&
          byId[src].branch !== state.filter &&
          node.branch !== "origin";
        const path = ns("path");
        path.setAttribute("class", "wire-link");
        path.setAttribute("stroke", branchMeta[node.branch].hue);
        path.setAttribute("stroke-width", "1.1");
        path.setAttribute("opacity", dim ? "0.08" : "0.32");
        const mx = (p0.x + p1.x) / 2;
        path.setAttribute("d", `M ${p0.x} ${p0.y} C ${mx} ${p0.y}, ${mx} ${p1.y}, ${p1.x} ${p1.y}`);
        svg.appendChild(path);
      }
    }
  }

  function renderYears(L) {
    els.years.replaceChildren();
    for (const year of [2024, 2025, 2026]) {
      const iso = `${year}-01-01`;
      const x = dateX(iso);
      if (x < 160) continue;
      const mark = document.createElement("div");
      mark.className = "year-mark";
      mark.style.left = x + "px";
      mark.innerHTML = `<b>${year}</b>`;
      els.years.appendChild(mark);
    }
    const now = document.createElement("div");
    now.className = "year-mark now-mark";
    now.style.left = dateX("2026-08-13") + "px";
    now.innerHTML = "<b>今天</b>";
    els.years.appendChild(now);
  }

  function renderLegend(L) {
    els.legend.replaceChildren(
      ...branches.map((b) => {
        const d = document.createElement("div");
        d.className = "rail-label" + (state.filter !== "all" && state.filter !== b.id ? " is-dim" : "");
        d.style.setProperty("--hue", b.hue);
        d.style.top = L.yOf[b.id] + "px";
        d.innerHTML = `<strong>${b.name}</strong><span>${b.en}</span>`;
        return d;
      })
    );
  }

  function renderChips() {
    const all = [{ id: "all", name: "全部分枝", hue: "#e8d5a3" }, ...branches];
    els.chips.replaceChildren(
      ...all.map((b) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "chip";
        btn.style.setProperty("--hue", b.hue);
        btn.setAttribute("aria-pressed", String(state.filter === b.id));
        btn.innerHTML = `<i></i>${b.name}`;
        btn.addEventListener("click", () => {
          state.filter = b.id;
          render();
          if (b.id !== "all") {
            const list = nodes.filter((n) => n.branch === b.id);
            if (list.length) reveal(list[list.length - 1].id);
          } else {
            els.viewport.scrollTo({ left: 0, behavior: "smooth" });
          }
        });
        return btn;
      })
    );
  }

  function renderNodes(L) {
    els.nodes.replaceChildren();
    for (const node of nodes) {
      const p = L.positions[node.id];
      const btn = document.createElement("button");
      const meta = branchMeta[node.branch];
      const hit = matches(node) || node.branch === "origin";
      btn.type = "button";
      btn.className = [
        "node",
        node.kind,
        node.branch === "origin" ? "origin-node" : "",
        node.latest ? "latest" : "",
        node.branch === "coding" || node.branch === "science" || node.branch === "infra" ? "above" : "",
        hit ? "" : "is-dim",
        state.openId === node.id ? "is-open" : "",
      ]
        .filter(Boolean)
        .join(" ");
      btn.style.left = p.x + "px";
      btn.style.top = p.y + "px";
      btn.style.setProperty("--hue", meta.hue);
      btn.dataset.id = node.id;
      btn.setAttribute("aria-label", `${node.name}，${node.date}`);
      btn.innerHTML = `<span class="halo"></span><span class="orb"></span><span class="caption">${node.short}</span>`;
      btn.addEventListener("pointerenter", (e) => showHover(node, e.currentTarget));
      btn.addEventListener("pointerleave", hideHover);
      btn.addEventListener("focus", (e) => showHover(node, e.currentTarget));
      btn.addEventListener("blur", hideHover);
      btn.addEventListener("click", () => openDossier(node.id));
      els.nodes.appendChild(btn);
    }
  }

  function showHover(node, anchor) {
    if (window.matchMedia("(hover: none)").matches) return;
    state.hoverId = node.id;
    const meta = branchMeta[node.branch];
    els.hover.hidden = false;
    els.hover.style.setProperty("--hue", meta.hue);
    els.hover.innerHTML = `
      <div class="when"><span>${node.date}</span><span class="tag">${meta.name} · ${kindLabel[node.kind]}</span></div>
      <h3>${node.name}</h3>
      <p>${node.teaser}</p>
      <div class="cta">点击打开完整档案 ↗</div>
    `;
    requestAnimationFrame(() => placeHover(anchor));
    document.querySelectorAll(".node").forEach((n) => n.classList.toggle("is-hit", n.dataset.id === node.id));
  }

  function placeHover(anchor) {
    const r = anchor.getBoundingClientRect();
    const card = els.hover.getBoundingClientRect();
    let left = r.left + r.width / 2 - card.width / 2;
    let top = r.top - card.height - 14;
    if (top < 12) top = r.bottom + 14;
    if (top < 168) top = r.bottom + 16;
    left = Math.max(12, Math.min(left, window.innerWidth - card.width - 12));
    if (top + card.height > window.innerHeight - 12) {
      top = Math.max(12, window.innerHeight - card.height - 12);
    }
    els.hover.style.left = left + "px";
    els.hover.style.top = top + "px";
  }

  function hideHover() {
    state.hoverId = null;
    els.hover.hidden = true;
    document.querySelectorAll(".node.is-hit").forEach((n) => n.classList.remove("is-hit"));
  }

  function openDossier(id) {
    const node = byId[id];
    if (!node) return;
    state.openId = id;
    hideHover();
    els.layer.hidden = false;
    document.body.style.overflow = "hidden";
    history.replaceState(null, "", "#" + id);
    paintDossier(node);
    document.querySelectorAll(".node").forEach((n) => n.classList.toggle("is-open", n.dataset.id === id));
    const focusable = els.dossier.querySelector(".close-x");
    if (focusable) focusable.focus();
  }

  function closeDossier() {
    state.openId = null;
    els.layer.hidden = true;
    document.body.style.overflow = "";
    if (parseHash()) history.replaceState(null, "", location.pathname + location.search);
    document.querySelectorAll(".node.is-open").forEach((n) => n.classList.remove("is-open"));
  }

  function neighbors(node) {
    const list = nodes.filter((n) => n.branch === node.branch);
    const i = list.findIndex((n) => n.id === node.id);
    return { prev: list[i - 1], next: list[i + 1] };
  }

  function paintDossier(node) {
    const meta = branchMeta[node.branch];
    const { prev, next } = neighbors(node);
    els.dossier.style.setProperty("--hue", meta.hue);
    els.dossier.innerHTML = `
      <div class="dossier-top">
        <span class="tag">${meta.name} / ${meta.en} · ${kindLabel[node.kind]}</span>
        <button class="close-x" type="button" aria-label="关闭">×</button>
      </div>
      <h2 id="dossier-title">${node.name}</h2>
      <p class="when">${node.date}${node.latest ? " · 当前最新官方升级" : ""}</p>
      <p class="lede">${node.lede}</p>
      <div class="prose">${node.paragraphs.map((p) => `<p>${p}</p>`).join("")}</div>
      ${
        node.specs?.length
          ? `<dl class="specs">${node.specs
              .map((s) => `<div><dt>${s.k}</dt><dd>${s.v}</dd></div>`)
              .join("")}</dl>`
          : ""
      }
      ${
        node.highlights?.length
          ? `<ul class="bullets">${node.highlights.map((h) => `<li>${h}</li>`).join("")}</ul>`
          : ""
      }
      <div class="links-block">
        <h3>出处与延伸阅读</h3>
        ${node.links
          .map(
            (l) => `
          <a class="link-card" href="${l.url}" target="_blank" rel="noopener noreferrer">
            <small>${linkKind[l.kind] || "来源"}</small>
            <strong>${l.label}</strong>
            <span>${l.url}</span>
          </a>`
          )
          .join("")}
      </div>
      <div class="pager">
        <button type="button" data-go="${prev ? prev.id : ""}" ${prev ? "" : "disabled"}>
          <em>同一分枝 · 更早</em>${prev ? prev.short : "已到起点"}
        </button>
        <button type="button" data-go="${next ? next.id : ""}" ${next ? "" : "disabled"}>
          <em>同一分枝 · 更晚</em>${next ? next.short : "已到最新"}
        </button>
      </div>
    `;
    els.dossier.querySelector(".close-x").addEventListener("click", closeDossier);
    els.dossier.querySelectorAll("[data-go]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.dataset.go) openDossier(btn.dataset.go);
      });
    });
    els.dossier.scrollTop = 0;
  }

  function reveal(id, instant) {
    const L = state.layout || layout();
    const p = L.positions[id];
    if (!p) return;
    const left = p.x - els.viewport.clientWidth * 0.58;
    els.viewport.scrollTo({ left: Math.max(0, left), behavior: instant ? "auto" : "smooth" });
  }

  function render() {
    const L = layout();
    els.canvas.style.width = L.w + "px";
    els.canvas.style.height = L.h + "px";
    renderYears(L);
    drawWires(L);
    renderLegend(L);
    renderChips();
    renderNodes(L);
  }

  function bindPan() {
    let dragging = false;
    let sx = 0;
    let sl = 0;
    els.viewport.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".node")) return;
      dragging = true;
      sx = e.clientX;
      sl = els.viewport.scrollLeft;
      els.viewport.classList.add("is-dragging");
      els.viewport.setPointerCapture(e.pointerId);
    });
    els.viewport.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      els.viewport.scrollLeft = sl - (e.clientX - sx);
    });
    const stop = () => {
      dragging = false;
      els.viewport.classList.remove("is-dragging");
    };
    els.viewport.addEventListener("pointerup", stop);
    els.viewport.addEventListener("pointercancel", stop);
    els.viewport.addEventListener(
      "wheel",
      (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          els.viewport.scrollLeft += e.deltaY;
          e.preventDefault();
        }
      },
      { passive: false }
    );
  }

  function step(dir) {
    const list = visibleNodes();
    if (!list.length) return;
    const current = state.openId || state.hoverId || list[list.length - 1].id;
    const i = Math.max(0, list.findIndex((n) => n.id === current));
    const next = list[Math.min(list.length - 1, Math.max(0, i + dir))];
    if (state.openId) openDossier(next.id);
    else {
      reveal(next.id);
      const btn = document.querySelector(`.node[data-id="${next.id}"]`);
      if (btn) {
        btn.focus();
        showHover(next, btn);
      }
    }
  }

  function boot() {
    els.source.textContent = atlas.meta.sourceNote;
    render();
    bindPan();

    els.search.addEventListener("input", () => {
      state.query = els.search.value.trim();
      render();
      const hit = nodes.find((n) => matches(n) && n.branch !== "origin");
      if (state.query && hit) reveal(hit.id);
    });
    els.jump.addEventListener("click", () => {
      const latest = nodes.find((n) => n.latest) || nodes[nodes.length - 1];
      reveal(latest.id);
      openDossier(latest.id);
    });
    els.reset.addEventListener("click", () => {
      state.filter = "all";
      state.query = "";
      els.search.value = "";
      render();
      els.viewport.scrollTo({ left: 0, behavior: "smooth" });
    });
    els.scrim.addEventListener("click", closeDossier);

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeDossier();
      if (e.key === "/" && document.activeElement !== els.search) {
        e.preventDefault();
        els.search.focus();
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        step(1);
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        step(-1);
      }
    });

    window.addEventListener("resize", () => {
      const keep = els.viewport.scrollLeft;
      render();
      els.viewport.scrollLeft = keep;
    });

    window.addEventListener("hashchange", () => {
      const id = parseHash();
      if (id && byId[id]) openDossier(id);
    });

    const bootId = parseHash();
    requestAnimationFrame(() => {
      if (bootId && byId[bootId]) {
        reveal(bootId, true);
        openDossier(bootId);
      } else {
        els.viewport.scrollTo({ left: 0, top: 0 });
      }
    });
  }

  boot();
})();
