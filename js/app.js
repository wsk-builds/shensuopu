(() => {
  const atlas = window.ATLAS;
  const branches = atlas.branches.filter((b) => b.id !== "origin");
  const nodes = atlas.nodes.slice().sort((a, b) => a.date.localeCompare(b.date));
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));

  const START = new Date("2023-06-20T00:00:00Z");
  const END = new Date("2026-09-01T00:00:00Z");
  const WORLD = 2400;
  const OX = WORLD / 2;
  const OY = WORLD / 2;
  const R0 = 88;
  const R1 = 900;
  const MIN_K = 0.32;
  const MAX_K = 3.4;

  const ARM_DEG = {
    foundation: 28,
    reasoning: 80,
    coding: 130,
    multimodal: 178,
    science: 230,
    product: 284,
    infra: 336,
  };

  const els = {
    chips: document.getElementById("chips"),
    viewport: document.getElementById("viewport"),
    sky: document.getElementById("sky"),
    rings: document.getElementById("rings"),
    wires: document.getElementById("wires"),
    dust: document.getElementById("dust"),
    nodes: document.getElementById("nodes"),
    arms: document.getElementById("arm-labels"),
    hover: document.getElementById("hovercard"),
    layer: document.getElementById("dossier-layer"),
    dossier: document.getElementById("dossier"),
    scrim: document.getElementById("scrim"),
    search: document.getElementById("search"),
    jump: document.getElementById("jump-latest"),
    fit: document.getElementById("fit-view"),
    reset: document.getElementById("reset-view"),
    toggleRings: document.getElementById("toggle-rings"),
    minimap: document.getElementById("minimap"),
    years: document.getElementById("year-overlay"),
    source: document.getElementById("source-note"),
    status: document.getElementById("status"),
  };

  const YEAR_MARKS = [
    { iso: "2024-01-01", label: "2024" },
    { iso: "2025-01-01", label: "2025" },
    { iso: "2026-01-01", label: "2026" },
    { iso: "2026-08-13", label: "今天", now: true },
  ];

  const branchMeta = Object.fromEntries(atlas.branches.map((b) => [b.id, b]));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const state = {
    filter: "all",
    query: "",
    openId: null,
    hoverId: null,
    rings: true,
    layout: null,
    cam: { x: OX, y: OY, k: 0.55 },
    anim: null,
    suppressClick: false,
    lastFocus: null,
    searchTimer: null,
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

  function tOf(iso) {
    const raw = (new Date(iso + "T00:00:00Z") - START) / (END - START);
    return Math.max(0, Math.min(1, raw));
  }

  function radiusOf(iso) {
    return R0 + (R1 - R0) * Math.pow(tOf(iso), 0.88);
  }

  function polar(r, deg) {
    const a = (deg * Math.PI) / 180;
    return { x: OX + r * Math.cos(a), y: OY - r * Math.sin(a) };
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
    return [node.name, node.short, node.teaser, node.date, node.branch].join(" ").toLowerCase().includes(q);
  }

  function visibleNodes() {
    return nodes.filter((n) => n.branch === "origin" || matches(n));
  }

  function branchList(id) {
    return nodes.filter((n) => n.branch === id);
  }

  function isAdjacent(a, b) {
    if (a.branch !== b.branch) return false;
    const list = branchList(a.branch);
    const i = list.findIndex((n) => n.id === a.id);
    return list[i - 1]?.id === b.id || list[i + 1]?.id === b.id;
  }

  function kinOf(id) {
    const node = byId[id];
    const set = new Set([id]);
    if (!node) return set;
    (node.from || []).forEach((src) => set.add(src));
    for (const n of nodes) {
      if ((n.from || []).includes(id)) set.add(n.id);
    }
    const arm = branchList(node.branch);
    const i = arm.findIndex((n) => n.id === id);
    if (arm[i - 1]) set.add(arm[i - 1].id);
    if (arm[i + 1]) set.add(arm[i + 1].id);
    if (node.branch !== "origin") set.add("founding");
    return set;
  }

  function layout() {
    const positions = {};
    const angles = {};
    positions.founding = { x: OX, y: OY };
    angles.founding = 0;

    for (const b of branches) {
      const list = branchList(b.id);
      const base = ARM_DEG[b.id];
      const fan = Math.min(16, 4 + list.length * 0.7);
      list.forEach((node, i) => {
        const mid = (list.length - 1) / 2;
        const deg = base + (i - mid) * (fan / Math.max(1, list.length - 1 || 1));
        const r = radiusOf(node.date);
        angles[node.id] = deg;
        positions[node.id] = polar(r, deg);
      });
    }

    for (let pass = 0; pass < 8; pass++) {
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          if (a.branch === "origin" || b.branch === "origin") continue;
          const pa = positions[a.id];
          const pb = positions[b.id];
          const dx = pb.x - pa.x;
          const dy = pb.y - pa.y;
          const dist = Math.hypot(dx, dy);
          const need = a.kind === "milestone" || b.kind === "milestone" ? 56 : 40;
          if (dist >= need || dist === 0) continue;
          const sameArm = a.branch === b.branch;
          if (sameArm) {
            const sign = angles[b.id] >= angles[a.id] ? 1 : -1;
            angles[b.id] += sign * 1.2;
            angles[a.id] -= sign * 1.2;
            const ra = radiusOf(a.date);
            const rb = radiusOf(b.date);
            positions[a.id] = polar(ra, angles[a.id]);
            positions[b.id] = polar(rb, angles[b.id]);
          } else {
            const push = ((need - dist) / 2) * 0.6;
            const nx = dx / dist;
            const ny = dy / dist;
            const tryA = { x: pa.x - nx * push, y: pa.y - ny * push };
            const tryB = { x: pb.x + nx * push, y: pb.y + ny * push };
            const ra = radiusOf(a.date);
            const rb = radiusOf(b.date);
            angles[a.id] = (Math.atan2(OY - tryA.y, tryA.x - OX) * 180) / Math.PI;
            angles[b.id] = (Math.atan2(OY - tryB.y, tryB.x - OX) * 180) / Math.PI;
            positions[a.id] = polar(ra, angles[a.id]);
            positions[b.id] = polar(rb, angles[b.id]);
          }
        }
      }
    }

    state.layout = { positions, angles };
    return state.layout;
  }

  function ns(tag) {
    return document.createElementNS("http://www.w3.org/2000/svg", tag);
  }

  function applyCam() {
    const { x, y, k } = state.cam;
    const vw = els.viewport.clientWidth;
    const vh = els.viewport.clientHeight;
    if (!vw || !vh) return;
    els.sky.style.transform = `translate(${vw / 2 - x * k}px, ${vh / 2 - y * k}px) scale(${k})`;
    els.sky.classList.toggle("zoom-far", k < 0.62);
    els.sky.classList.toggle("zoom-near", k > 1.25);
    sizeNodes();
    placeYearLabels();
    drawMinimap();
  }

  function sizeNodes() {
    const k = Math.max(state.cam.k, 0.2);
    document.querySelectorAll(".node").forEach((n) => {
      n.style.setProperty("--k", String(k));
      n.style.transform = "translate(-50%, -50%)";
    });
  }

  function stopAnim() {
    if (state.anim) cancelAnimationFrame(state.anim);
    state.anim = null;
  }

  function flyTo(target, ms = 520) {
    stopAnim();
    const from = { ...state.cam };
    const to = {
      x: target.x ?? from.x,
      y: target.y ?? from.y,
      k: Math.max(MIN_K, Math.min(MAX_K, target.k ?? from.k)),
    };
    if (reduceMotion) {
      state.cam = to;
      applyCam();
      return;
    }
    const t0 = performance.now();
    const step = (now) => {
      const u = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - u, 3);
      state.cam.x = from.x + (to.x - from.x) * e;
      state.cam.y = from.y + (to.y - from.y) * e;
      state.cam.k = from.k + (to.k - from.k) * e;
      applyCam();
      if (u < 1) state.anim = requestAnimationFrame(step);
    };
    state.anim = requestAnimationFrame(step);
  }

  function fitAll() {
    const pts = Object.values(state.layout.positions);
    for (const b of branches) {
      const list = branchList(b.id);
      if (!list.length) continue;
      const last = list[list.length - 1];
      pts.push(polar(radiusOf(last.date) + 70, state.layout.angles[last.id]));
    }
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const pad = 110;
    const minx = Math.min(...xs);
    const maxx = Math.max(...xs);
    const miny = Math.min(...ys);
    const maxy = Math.max(...ys);
    const w = Math.max(400, maxx - minx + pad * 2);
    const h = Math.max(400, maxy - miny + pad * 2);
    const vw = els.viewport.clientWidth;
    const vh = els.viewport.clientHeight;
    const k = Math.max(MIN_K, Math.min(1.15, Math.min(vw / w, vh / h) * 0.9));
    flyTo({ x: (minx + maxx) / 2, y: (miny + maxy) / 2, k });
  }

  function reveal(id, extraK) {
    const p = state.layout.positions[id];
    if (!p) return;
    const dossierShift = state.openId ? Math.min(220, els.viewport.clientWidth * 0.18) : 0;
    flyTo({ x: p.x + dossierShift, y: p.y, k: extraK || Math.max(state.cam.k, 1.05) });
  }

  function drawRings() {
    const svg = els.rings;
    svg.setAttribute("width", WORLD);
    svg.setAttribute("height", WORLD);
    svg.setAttribute("viewBox", `0 0 ${WORLD} ${WORLD}`);
    svg.replaceChildren();
    svg.style.display = state.rings ? "" : "none";

    const mer = ns("line");
    mer.setAttribute("class", "meridian");
    mer.setAttribute("x1", OX);
    mer.setAttribute("y1", OY);
    mer.setAttribute("x2", OX);
    mer.setAttribute("y2", OY - R1 - 20);
    svg.appendChild(mer);

    for (const y of YEAR_MARKS) {
      const r = radiusOf(y.iso);
      const c = ns("circle");
      c.setAttribute("class", "ring" + (y.now ? " now" : ""));
      c.setAttribute("cx", OX);
      c.setAttribute("cy", OY);
      c.setAttribute("r", r);
      svg.appendChild(c);
    }

    const ghost = ns("circle");
    ghost.setAttribute("class", "ring ghost");
    ghost.setAttribute("id", "ghost-ring");
    ghost.setAttribute("cx", OX);
    ghost.setAttribute("cy", OY);
    ghost.setAttribute("r", 0);
    ghost.style.display = "none";
    svg.appendChild(ghost);
  }

  function placeYearLabels() {
    if (!els.years) return;
    els.years.style.display = state.rings ? "" : "none";
    if (!state.rings) {
      els.years.replaceChildren();
      return;
    }
    const vw = els.viewport.clientWidth;
    const vh = els.viewport.clientHeight;
    const { x, y, k } = state.cam;
    els.years.replaceChildren(
      ...YEAR_MARKS.map((mark) => {
        const r = radiusOf(mark.iso);
        const markPt = polar(r, 108);
        const sx = (markPt.x - x) * k + vw / 2;
        const sy = (markPt.y - y) * k + vh / 2;
        if (sx < 24 || sx > vw - 24 || sy < 8 || sy > vh - 8) return null;
        const el = document.createElement("span");
        el.className = "year-chip" + (mark.now ? " now" : "");
        el.style.left = sx + "px";
        el.style.top = sy + "px";
        el.textContent = mark.label;
        return el;
      }).filter(Boolean)
    );
  }

  function setGhost(iso) {
    const g = document.getElementById("ghost-ring");
    if (!g) return;
    if (!iso || !state.rings) {
      g.style.display = "none";
      return;
    }
    g.setAttribute("r", radiusOf(iso));
    g.style.display = "";
  }

  function drawWires() {
    const svg = els.wires;
    svg.setAttribute("width", WORLD);
    svg.setAttribute("height", WORLD);
    svg.setAttribute("viewBox", `0 0 ${WORLD} ${WORLD}`);
    svg.replaceChildren();
    const P = state.layout.positions;

    for (const b of branches) {
      const list = branchList(b.id);
      if (!list.length) continue;
      const dim = state.filter !== "all" && state.filter !== b.id;
      const pts = [P.founding, ...list.map((n) => P[n.id])];
      const d = pts
        .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(" ");
      const arm = ns("path");
      arm.setAttribute("class", "wire-arm");
      arm.setAttribute("stroke", b.hue);
      arm.setAttribute("stroke-width", dim ? "1" : "1.7");
      arm.setAttribute("opacity", dim ? "0.12" : "0.38");
      arm.dataset.arm = b.id;
      arm.setAttribute("d", d);
      svg.appendChild(arm);

      const first = ns("path");
      first.setAttribute("class", "wire-first");
      first.setAttribute("stroke-width", "1.1");
      first.setAttribute("d", `M ${OX} ${OY} L ${P[list[0].id].x} ${P[list[0].id].y}`);
      first.dataset.a = "founding";
      first.dataset.b = list[0].id;
      svg.appendChild(first);

      for (let i = 1; i < list.length; i++) {
        const a = list[i - 1];
        const c = list[i];
        const seg = ns("path");
        seg.setAttribute("class", "wire-seg");
        seg.setAttribute("stroke", b.hue);
        seg.setAttribute("stroke-width", "2");
        seg.setAttribute("opacity", dim ? "0.1" : "0.2");
        seg.setAttribute("d", `M ${P[a.id].x} ${P[a.id].y} L ${P[c.id].x} ${P[c.id].y}`);
        seg.dataset.a = a.id;
        seg.dataset.b = c.id;
        svg.appendChild(seg);
      }
    }

    for (const node of nodes) {
      for (const src of node.from || []) {
        if (!P[src] || isAdjacent(node, byId[src])) continue;
        const p0 = P[src];
        const p1 = P[node.id];
        const mx = (p0.x + p1.x) / 2;
        const my = (p0.y + p1.y) / 2;
        const vx = mx - OX;
        const vy = my - OY;
        const len = Math.hypot(vx, vy) || 1;
        const bow = 48;
        const cx = mx + (vx / len) * bow;
        const cy = my + (vy / len) * bow;
        const srcNode = byId[src];
        const dim =
          state.filter !== "all" &&
          node.branch !== state.filter &&
          srcNode?.branch !== state.filter;
        const kin = ns("path");
        kin.setAttribute("class", "wire-kin");
        kin.setAttribute("stroke-width", "1.25");
        kin.setAttribute("opacity", dim ? "0.06" : "0.9");
        kin.setAttribute("d", `M ${p0.x} ${p0.y} Q ${cx} ${cy} ${p1.x} ${p1.y}`);
        kin.dataset.a = src;
        kin.dataset.b = node.id;
        svg.appendChild(kin);
      }
    }
  }

  function lightWires(id) {
    const kin = id ? kinOf(id) : null;
    els.sky.classList.toggle("is-focus", Boolean(id));
    els.wires.querySelectorAll("path").forEach((p) => {
      const a = p.dataset.a;
      const b = p.dataset.b;
      const arm = p.dataset.arm;
      let lit = false;
      if (kin && a && b) lit = kin.has(a) && kin.has(b);
      if (kin && arm) {
        const list = branchList(arm);
        lit = list.some((n) => kin.has(n.id)) && (arm === byId[id]?.branch || id === "founding");
      }
      p.classList.toggle("is-lit", lit);
    });
    document.querySelectorAll(".node").forEach((n) => {
      n.classList.toggle("is-hit", n.dataset.id === id);
      n.classList.toggle("is-kin", Boolean(kin && kin.has(n.dataset.id) && n.dataset.id !== id));
    });
  }

  function seedDust() {
    els.dust.replaceChildren();
    for (let i = 0; i < 110; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 80 + Math.random() * 980;
      const s = document.createElement("i");
      s.style.left = OX + Math.cos(a) * r + "px";
      s.style.top = OY + Math.sin(a) * r + "px";
      s.style.opacity = String(0.08 + Math.random() * 0.28);
      s.style.width = s.style.height = 1 + Math.random() * 2 + "px";
      els.dust.appendChild(s);
    }
  }

  function renderChips() {
    const all = [{ id: "all", name: "整个星空", hue: "#e8d5a3" }, ...branches];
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
          if (b.id !== "all") {
            state.query = "";
            els.search.value = "";
            setStatus("");
          }
          render();
          if (b.id === "all") fitAll();
          else {
            const list = branchList(b.id);
            if (list.length) reveal(list[list.length - 1].id, 0.95);
          }
        });
        return btn;
      })
    );
  }

  function renderNodes() {
    const P = state.layout.positions;
    els.nodes.replaceChildren();
    for (const node of nodes) {
      const p = P[node.id];
      const meta = branchMeta[node.branch];
      const hit = matches(node) || node.branch === "origin";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = [
        "node",
        node.kind,
        node.branch === "origin" ? "origin-node" : "",
        node.latest ? "latest" : "",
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
      const outward = node.branch === "origin" ? { x: 0, y: 1 } : { x: p.x - OX, y: p.y - OY };
      const len = Math.hypot(outward.x, outward.y) || 1;
      const cx = (outward.x / len) * 22;
      const cy = (outward.y / len) * 22;
      btn.innerHTML = `<span class="hit"></span><span class="halo"></span><span class="orb"></span><span class="caption" style="transform:translate(calc(-50% + ${cx}px), ${cy}px)">${node.short}</span>`;
      btn.addEventListener("pointerenter", (e) => showHover(node, e.currentTarget));
      btn.addEventListener("pointerleave", hideHover);
      btn.addEventListener("focus", (e) => showHover(node, e.currentTarget));
      btn.addEventListener("blur", hideHover);
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (state.suppressClick) return;
        openDossier(node.id);
      });
      btn.addEventListener("dblclick", (e) => e.stopPropagation());
      els.nodes.appendChild(btn);
    }
  }

  function renderArmLabels() {
    const P = state.layout.positions;
    els.arms.replaceChildren();
    for (const b of branches) {
      const list = branchList(b.id);
      if (!list.length) continue;
      const last = list[list.length - 1];
      const p = P[last.id];
      const ang = state.layout.angles[last.id];
      const tagAt = polar(radiusOf(last.date) + 56, ang);
      const tag = document.createElement("div");
      tag.className = "arm-tag";
      tag.style.left = tagAt.x + "px";
      tag.style.top = tagAt.y + "px";
      tag.style.setProperty("--hue", b.hue);
      tag.textContent = b.en;
      els.arms.appendChild(tag);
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
    lightWires(node.id);
    setGhost(node.date);
  }

  function placeHover(anchor) {
    const r = anchor.getBoundingClientRect();
    const card = els.hover.getBoundingClientRect();
    let left = r.left + r.width / 2 - card.width / 2;
    let top = r.top - card.height - 14;
    if (top < 160) top = r.bottom + 16;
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
    if (!state.openId) lightWires(null);
    else lightWires(state.openId);
    setGhost(state.openId ? byId[state.openId].date : null);
  }

  function openDossier(id) {
    const node = byId[id];
    if (!node) return;
    if (!state.openId) state.lastFocus = document.activeElement;
    state.openId = id;
    hideHover();
    els.layer.hidden = false;
    document.querySelector(".stage")?.setAttribute("aria-hidden", "true");
    history.replaceState(null, "", "#" + id);
    paintDossier(node);
    lightWires(id);
    setGhost(node.date);
    document.querySelectorAll(".node").forEach((n) => n.classList.toggle("is-open", n.dataset.id === id));
    reveal(id, Math.max(state.cam.k, 1.12));
    els.dossier.querySelector(".close-x")?.focus();
  }

  function closeDossier() {
    state.openId = null;
    els.layer.hidden = true;
    document.querySelector(".stage")?.removeAttribute("aria-hidden");
    if (parseHash()) history.replaceState(null, "", location.pathname + location.search);
    document.querySelectorAll(".node.is-open").forEach((n) => n.classList.remove("is-open"));
    lightWires(null);
    setGhost(null);
    if (state.lastFocus && document.contains(state.lastFocus)) state.lastFocus.focus();
    state.lastFocus = null;
  }

  function neighbors(node) {
    const list = branchList(node.branch);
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
          ? `<dl class="specs">${node.specs.map((s) => `<div><dt>${s.k}</dt><dd>${s.v}</dd></div>`).join("")}</dl>`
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
          <em>同一星臂 · 更早</em>${prev ? prev.short : "已到起点"}
        </button>
        <button type="button" data-go="${next ? next.id : ""}" ${next ? "" : "disabled"}>
          <em>同一星臂 · 更晚</em>${next ? next.short : "已到最新"}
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
    els.dossier.onkeydown = (e) => {
      if (e.key !== "Tab") return;
      const items = [...els.dossier.querySelectorAll("a[href], button:not([disabled])")];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
  }

  function setStatus(text) {
    if (!els.status) return;
    if (!text) {
      els.status.hidden = true;
      els.status.textContent = "";
      return;
    }
    els.status.hidden = false;
    els.status.textContent = text;
  }

  function applySearch(q) {
    state.query = q;
    render();
    if (!q) {
      setStatus("");
      return;
    }
    const hits = nodes.filter((n) => matches(n) && n.branch !== "origin");
    if (!hits.length) {
      setStatus("没有匹配的星星");
      return;
    }
    setStatus(`${hits.length} 颗星 · Enter 打开第一颗`);
    reveal(hits[0].id);
  }

  function drawMinimap() {
    const c = els.minimap;
    const ctx = c.getContext("2d");
    const w = c.width;
    const h = c.height;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(255,255,255,0.03)";
    ctx.fill();
    const scale = (w / 2 - 10) / (R1 + 40);
    const map = (p) => ({
      x: w / 2 + (p.x - OX) * scale,
      y: h / 2 + (p.y - OY) * scale,
    });
    if (state.rings) {
      ctx.strokeStyle = "rgba(232,236,245,0.12)";
      ctx.lineWidth = 1;
      for (const iso of ["2024-01-01", "2025-01-01", "2026-01-01"]) {
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, radiusOf(iso) * scale, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    const P = state.layout?.positions || {};
    for (const node of nodes) {
      const p = map(P[node.id]);
      if (!p || !matches(node) && node.branch !== "origin") continue;
      ctx.fillStyle = branchMeta[node.branch].hue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, node.branch === "origin" ? 3.2 : node.kind === "milestone" ? 2.1 : 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    const vw = els.viewport.clientWidth / state.cam.k;
    const vh = els.viewport.clientHeight / state.cam.k;
    const tl = map({ x: state.cam.x - vw / 2, y: state.cam.y - vh / 2 });
    ctx.strokeStyle = "rgba(232,213,163,0.7)";
    ctx.strokeRect(tl.x, tl.y, vw * scale, vh * scale);
    ctx.restore();
  }

  function render() {
    layout();
    drawRings();
    drawWires();
    renderChips();
    renderNodes();
    renderArmLabels();
    applyCam();
    if (state.openId) lightWires(state.openId);
  }

  function zoomAt(mx, my, nextK) {
    const rect = els.viewport.getBoundingClientRect();
    const k = Math.max(MIN_K, Math.min(MAX_K, nextK));
    const wx = state.cam.x + (mx - rect.width / 2) / state.cam.k;
    const wy = state.cam.y + (my - rect.height / 2) / state.cam.k;
    state.cam.k = k;
    state.cam.x = wx - (mx - rect.width / 2) / k;
    state.cam.y = wy - (my - rect.height / 2) / k;
    applyCam();
  }

  function bindCamera() {
    let dragging = false;
    let sx = 0;
    let sy = 0;
    let cx = 0;
    let cy = 0;
    let moved = false;
    const pointers = new Map();
    let pinch = null;

    els.viewport.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".hud, .minimap")) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = {
          dist: Math.hypot(a.x - b.x, a.y - b.y),
          mx: (a.x + b.x) / 2,
          my: (a.y + b.y) / 2,
          k: state.cam.k,
        };
        dragging = false;
        stopAnim();
        return;
      }
      if (e.target.closest(".node")) return;
      dragging = true;
      moved = false;
      sx = e.clientX;
      sy = e.clientY;
      cx = state.cam.x;
      cy = state.cam.y;
      stopAnim();
      els.viewport.classList.add("is-dragging");
      els.viewport.setPointerCapture(e.pointerId);
    });
    els.viewport.addEventListener("pointermove", (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch.dist > 8) {
          const rect = els.viewport.getBoundingClientRect();
          zoomAt(pinch.mx - rect.left, pinch.my - rect.top, pinch.k * (dist / pinch.dist));
        }
        return;
      }
      if (!dragging) return;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (Math.hypot(dx, dy) > 4) moved = true;
      state.cam.x = cx - dx / state.cam.k;
      state.cam.y = cy - dy / state.cam.k;
      applyCam();
    });
    const stop = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (moved) state.suppressClick = true;
      dragging = false;
      els.viewport.classList.remove("is-dragging");
      setTimeout(() => {
        state.suppressClick = false;
      }, 40);
    };
    els.viewport.addEventListener("pointerup", stop);
    els.viewport.addEventListener("pointercancel", stop);

    els.viewport.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        stopAnim();
        const rect = els.viewport.getBoundingClientRect();
        const factor = e.deltaY > 0 ? 0.9 : 1.12;
        zoomAt(e.clientX - rect.left, e.clientY - rect.top, state.cam.k * factor);
      },
      { passive: false }
    );

    els.viewport.addEventListener("dblclick", (e) => {
      if (e.target.closest(".node") || state.suppressClick) return;
      const rect = els.viewport.getBoundingClientRect();
      zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.min(MAX_K, state.cam.k * 1.45));
    });

    els.minimap.addEventListener("click", (e) => {
      const r = els.minimap.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const scale = (els.minimap.width / 2 - 10) / (R1 + 40);
      const wx = OX + (x * (els.minimap.width / r.width) - els.minimap.width / 2) / scale;
      const wy = OY + (y * (els.minimap.height / r.height) - els.minimap.height / 2) / scale;
      flyTo({ x: wx, y: wy, k: state.cam.k });
    });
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
    seedDust();
    render();
    bindCamera();
    requestAnimationFrame(() => {
      const bootId = parseHash();
      if (bootId && byId[bootId]) openDossier(bootId);
      else fitAll();
    });

    els.search.addEventListener("input", () => {
      clearTimeout(state.searchTimer);
      const q = els.search.value.trim();
      state.searchTimer = setTimeout(() => applySearch(q), 120);
    });
    els.search.addEventListener("search", () => applySearch(els.search.value.trim()));
    els.search.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const hit = nodes.find((n) => matches(n) && n.branch !== "origin");
      if (hit) openDossier(hit.id);
    });
    els.jump.addEventListener("click", () => {
      const latest = nodes.find((n) => n.latest) || nodes[nodes.length - 1];
      openDossier(latest.id);
    });
    els.fit.addEventListener("click", () => {
      if (state.openId) closeDossier();
      state.filter = "all";
      state.query = "";
      els.search.value = "";
      setStatus("");
      render();
      fitAll();
    });
    els.reset.addEventListener("click", () => {
      if (state.openId) closeDossier();
      flyTo({ x: OX, y: OY, k: 1.15 });
    });
    els.toggleRings.addEventListener("click", () => {
      state.rings = !state.rings;
      els.toggleRings.setAttribute("aria-pressed", String(state.rings));
      drawRings();
      placeYearLabels();
      drawMinimap();
    });
    els.scrim.addEventListener("click", closeDossier);

    window.addEventListener("keydown", (e) => {
      const typing =
        e.target &&
        (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.isContentEditable);
      if (e.key === "Escape") {
        if (state.openId) {
          closeDossier();
          return;
        }
        if (state.query || els.search.value) {
          els.search.value = "";
          applySearch("");
          return;
        }
      }
      if (typing) return;
      if (e.key === "/" && document.activeElement !== els.search) {
        e.preventDefault();
        els.search.focus();
      }
      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        flyTo({ k: state.cam.k * 1.18 });
      }
      if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        flyTo({ k: state.cam.k * 0.84 });
      }
      if (e.key === "0") {
        e.preventDefault();
        fitAll();
      }
      if (e.key === "Home") {
        e.preventDefault();
        flyTo({ x: OX, y: OY, k: 1.15 });
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        step(1);
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        step(-1);
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        flyTo({ y: state.cam.y - 80 / state.cam.k, k: state.cam.k });
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        flyTo({ y: state.cam.y + 80 / state.cam.k, k: state.cam.k });
      }
    });

    window.addEventListener("resize", () => {
      applyCam();
    });
    window.addEventListener("hashchange", () => {
      const id = parseHash();
      if (id && byId[id]) openDossier(id);
      else if (state.openId) closeDossier();
    });
  }

  boot();
})();
