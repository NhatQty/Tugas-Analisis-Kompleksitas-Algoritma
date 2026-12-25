"use strict";

/* =========================================================
   CineFind — frontend application
   Semua data film berasal dari backend Go (/api/search, /api/stats, /api/benchmark)
   ========================================================= */

const $ = (id) => document.getElementById(id);

/* ---------------- utils ---------------- */
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function fmtNs(v) {
  if (v == null || isNaN(v)) return "—";
  if (v >= 1e6) return (v / 1e6).toFixed(2) + " ms";
  if (v >= 1e3) return (v / 1e3).toFixed(1) + " µs";
  if (v > 0) return (Math.round(v * 10) / 10) + " ns";
  return "<1 ns";
}

function show(el, on) { if (el) el.classList.toggle("hidden", !on); }

function setLoading(showing, loadingEl, btn) {
  show(loadingEl, showing);
  if (btn) btn.disabled = showing;
}

async function fetchJSON(url, signal) {
  const res = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) {
    let msg = "Terjadi kesalahan pada server";
    try { const j = await res.json(); if (j.error) msg = j.error; } catch (_) { /* ignore */ }
    throw new Error(msg);
  }
  return res.json();
}

async function mapPool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, worker);
  await Promise.all(workers);
  return out;
}

const nf = new Intl.NumberFormat("id-ID");
const fmtInt = (n) => nf.format(n);

/* ---------------- reveal on scroll ---------------- */
const revealObs = new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    if (e.isIntersecting) {
      e.target.classList.add("in");
      revealObs.unobserve(e.target);
    }
  });
}, { threshold: 0.06, rootMargin: "0px 0px -40px 0px" });

function revealScan(root) {
  (root || document).querySelectorAll("[data-reveal]").forEach((el) => {
    if (el.dataset.observed) return;
    el.dataset.observed = "1";
    revealObs.observe(el);
  });
}

/* ---------------- poster artwork (dekoratif) ---------------- */
const PALETTES = [
  ["#0D4A43", "#00C2A8"],
  ["#133B4E", "#2E7FA8"],
  ["#4A2431", "#FF6B6B"],
  ["#3E3123", "#D9A05B"],
  ["#2C2A45", "#7B78C4"],
  ["#1C3B2E", "#3FA37A"],
  ["#3E2536", "#C4699B"],
  ["#1F3038", "#5B7C88"],
];

function paletteFor(id) {
  const p = PALETTES[Math.abs(id | 0) % PALETTES.length];
  return `linear-gradient(155deg, ${p[0]} 0%, ${p[1]} 130%)`;
}

function shortTitle(t) {
  return String(t).replace(/\s*\(\d{4}\)\s*$/, "").trim();
}

function genreLine(g) {
  const list = String(g || "").split("|").filter(Boolean);
  if (!list.length) return "—";
  return list.slice(0, 3).join(" · ") + (list.length > 3 ? " …" : "");
}

function genreTags(g) {
  return String(g || "").split("|").filter(Boolean);
}

const ARROW_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13M13 6l6 6-6 6"/></svg>';

function movieCardEl(m, delay) {
  const a = document.createElement("a");
  a.className = "movie-card enter";
  a.href = "#/movie/" + m.movieId;
  if (delay != null) a.style.animationDelay = Math.min(delay * 28, 420) + "ms";
  a.innerHTML = `
    <div class="poster" style="--g:${paletteFor(m.movieId)}">
      <span class="poster-id">#${m.movieId}</span>
      <div class="poster-title"><span class="rule"></span>${esc(shortTitle(m.title))}</div>
      <div class="poster-genres">${esc(genreLine(m.genres))}</div>
      <div class="poster-hover">Lihat detail ${ARROW_SVG}</div>
    </div>
    <div class="movie-card-info">
      <h3>${esc(m.title)}</h3>
      <p>${esc(genreLine(m.genres))}</p>
    </div>`;
  return a;
}

function skeletonCards(n, target) {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < n; i++) {
    const d = document.createElement("div");
    d.className = "movie-card skeleton-card";
    d.innerHTML = `
      <div class="poster"></div>
      <div class="skeleton skeleton-line"></div>
      <div class="skeleton skeleton-line short"></div>`;
    frag.appendChild(d);
  }
  target.innerHTML = "";
  target.appendChild(frag);
}

/* ---------------- stats ---------------- */
let STATS = null;

async function loadStats() {
  try {
    STATS = await fetchJSON("/api/stats");
  } catch (_) {
    STATS = null;
  }

  const badge = $("datasetBadge");
  if (STATS) {
    badge.innerHTML = `<b>${fmtInt(STATS.datasetSize)}</b> film · ${esc(STATS.searchMethod)}`;
    $("heroStatSize").textContent = fmtInt(STATS.datasetSize);
    $("labSize").value = `${fmtInt(STATS.datasetSize)} film · terurut ascending`;
  } else {
    badge.textContent = "dataset tidak termuat";
    $("labSize").value = "tidak tersedia";
  }

  carouselReady = true;
  if (carouselRequested) loadCarousel();
}

/* ---------------- navbar ---------------- */
const nav = $("nav");
const navLinks = $("navLinks");
const navToggle = $("navToggle");

function onScroll() {
  nav.classList.toggle("scrolled", window.scrollY > 24);
}
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

navToggle.addEventListener("click", () => {
  const open = navLinks.classList.toggle("open");
  navToggle.classList.toggle("open", open);
  navToggle.setAttribute("aria-expanded", String(open));
});

navLinks.addEventListener("click", (e) => {
  if (e.target.tagName === "A") {
    navLinks.classList.remove("open");
    navToggle.classList.remove("open");
    navToggle.setAttribute("aria-expanded", "false");
  }
});

$("navSearchBtn").addEventListener("click", () => {
  location.hash = "#/search";
  setTimeout(() => $("movieIdInput").focus(), 120);
});

/* ---------------- router ---------------- */
const VIEWS = {
  home: $("view-home"),
  explore: $("view-explore"),
  search: $("view-search"),
  lab: $("view-lab"),
  benchmark: $("view-benchmark"),
  movie: $("view-movie"),
};
const TITLES = {
  home: "CineFind — Streaming & Pencarian Film Binary Search",
  explore: "Explore — CineFind",
  search: "Search — CineFind",
  lab: "Algorithm Lab — CineFind",
  benchmark: "Benchmark — CineFind",
  movie: "Detail Film — CineFind",
};

let currentView = "home";

function parseRoute() {
  const raw = location.hash.replace(/^#/, "");
  const path = raw.startsWith("/") ? raw : "/";
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "movie" && parts[1]) return { view: "movie", id: parseInt(parts[1], 10), path };
  if (parts[0] === "explore") return { view: "explore", path };
  if (parts[0] === "search") return { view: "search", path };
  if (parts[0] === "lab") return { view: "lab", path };
  if (parts[0] === "benchmark") return { view: "benchmark", path };
  return { view: "home", path: "/" };
}

function setActiveNav(path) {
  document.querySelectorAll(".nav-links a").forEach((a) => {
    const r = a.dataset.route;
    const active = r === "/" ? path === "/" : path.startsWith(r);
    a.classList.toggle("active", active);
  });
}

function render() {
  const route = parseRoute();
  const prev = currentView;
  currentView = route.view;

  Object.entries(VIEWS).forEach(([name, el]) => el.classList.toggle("active", name === route.view));
  setActiveNav(route.path);
  document.title = TITLES[route.view];

  if (route.view === "home") {
    mountCatalog($("homeCatalogHost"));
    renderGenreGrid();
    ensureHero();
    ensureCarousel();
  } else if (route.view === "explore") {
    mountCatalog($("exploreCatalogHost"));
  } else if (route.view === "movie") {
    renderMovie(route.id);
  } else if (route.view === "lab") {
    setTimeout(() => { if (!$("labId").value) $("labId").focus(); }, 200);
  }

  if (prev !== route.view || route.view === "movie") {
    window.scrollTo({ top: 0, behavior: "auto" });
  }
  revealScan();
  onScroll();
}

window.addEventListener("hashchange", render);

/* ---------------- hero ---------------- */
let heroLoaded = false;

async function ensureHero() {
  if (heroLoaded) return;
  heroLoaded = true;
  try {
    let found = null;
    for (const id of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const d = await fetchJSON(`/api/search?movieId=${id}&algo=iterative`);
      if (d.found) { found = d; break; }
    }
    if (!found) return;
    $("heroTitle").textContent = shortTitle(found.title) || found.title;
    $("heroId").textContent = "movieId " + found.movieId;
    $("heroGenres").innerHTML = genreTags(found.genres)
      .map((g) => `<span class="genre">${esc(g)}</span>`).join("");
    $("heroMeta").querySelector(".sep").classList.remove("hidden");
    const chip = document.querySelector(".hero-chip");
    if (chip) chip.innerHTML = `<span class="dot"></span> Featured · movieId ${found.movieId}`;
  } catch (_) {
    /* hero tetap tampil tanpa data film */
  }
}

/* ---------------- featured carousel ---------------- */
let carouselRequested = false;
let carouselStarted = false;
let carouselReady = false;
let carouselLoading = false;

async function ensureCarousel() {
  carouselRequested = true;
  if (!carouselStarted) {
    carouselStarted = true;
    skeletonCards(7, $("homeCarousel"));
  }
  if (carouselReady) loadCarousel();
}

async function loadCarousel() {
  if (!carouselRequested || carouselLoading) return;
  carouselLoading = true;
  const size = STATS ? STATS.datasetSize : 1000;
  const count = 24;
  const ids = [];
  for (let i = 0; i < count; i++) {
    ids.push(1 + Math.floor((i * (size - 1)) / count));
  }
  try {
    const results = await mapPool(ids, 8, async (id) => {
      try {
        const d = await fetchJSON(`/api/search?movieId=${id}&algo=iterative`);
        return d.found ? { movieId: d.movieId, title: d.title, genres: d.genres } : null;
      } catch (_) { return null; }
    });
    const movies = results.filter(Boolean);
    const box = $("homeCarousel");
    box.innerHTML = "";
    if (!movies.length) {
      box.innerHTML = `<p class="muted">Belum ada film yang dapat dimuat.</p>`;
      return;
    }
    movies.forEach((m, i) => box.appendChild(movieCardEl(m, i)));
  } catch (_) {
    /* biarkan skeleton */
  } finally {
    carouselLoading = false;
  }
}

$("carouselPrev").addEventListener("click", () => {
  $("homeCarousel").scrollBy({ left: -620, behavior: "smooth" });
});
$("carouselNext").addEventListener("click", () => {
  $("homeCarousel").scrollBy({ left: 620, behavior: "smooth" });
});

/* =========================================================
   CATALOG — komponen tunggal, dipindah antar Home & Explore
   ========================================================= */
const catalog = {
  root: $("catalogRoot"),
  host: null,
  movies: [],
  seen: new Set(),
  cursor: 1,
  loading: false,
  emptyStreak: 0,
  done: false,
  started: false,
  page: 1,
  pageSize: 18,
  query: "",
  genre: "all",
  sort: "id-asc",
  genreCounts: [],

  start() {
    if (this.started) return;
    this.started = true;
    skeletonCards(this.pageSize, $("catGrid"));
    $("catMeta").innerHTML = `<span class="loading"><span class="spinner"></span> Memuat film dari backend…</span>`;
    this.loadMore();

    $("catQuery").addEventListener("input", () => {
      this.query = $("catQuery").value.trim().toLowerCase();
      this.page = 1;
      this.render();
    });
    $("catSort").addEventListener("change", () => {
      this.sort = $("catSort").value;
      this.page = 1;
      this.render();
    });
    $("catLoadMore").addEventListener("click", () => this.loadMore());
    $("catGenres").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-genre]");
      if (!btn) return;
      this.genre = btn.dataset.genre;
      this.page = 1;
      this.render();
    });
    $("catPager").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-page]");
      if (!btn) return;
      const p = parseInt(btn.dataset.page, 10);
      if (p >= 1 && p <= this.totalPages()) {
        this.page = p;
        this.render();
        $("catGrid").scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  },

  async loadMore() {
    if (this.loading || this.done) return;
    this.loading = true;
    const btn = $("catLoadMore");
    btn.disabled = true;
    btn.textContent = "Memuat…";

    const start = this.cursor;
    const ids = [];
    for (let i = 0; i < 48; i++) ids.push(start + i);
    this.cursor += 48;

    const results = await mapPool(ids, 10, async (id) => {
      if (this.seen.has(id)) return null;
      this.seen.add(id);
      try {
        const d = await fetchJSON(`/api/search?movieId=${id}&algo=iterative`);
        return d.found ? { movieId: d.movieId, title: d.title, genres: d.genres } : null;
      } catch (_) { return null; }
    });

    const added = results.filter(Boolean);
    this.movies.push(...added);
    this.movies.sort((a, b) => a.movieId - b.movieId);

    if (added.length === 0) {
      this.emptyStreak++;
      if (this.emptyStreak >= 8 || this.cursor > 500000) this.done = true;
    } else {
      this.emptyStreak = 0;
    }

    this.loading = false;
    btn.disabled = this.done;
    btn.textContent = this.done ? "Seluruh rentang sudah dimuat" : "Muat lebih banyak film";
    this.recomputeGenres();
    this.render();
  },

  recomputeGenres() {
    const map = new Map();
    this.movies.forEach((m) => {
      genreTags(m.genres).forEach((g) => map.set(g, (map.get(g) || 0) + 1));
    });
    this.genreCounts = [...map.entries()].sort((a, b) => b[1] - a[1]);
  },

  filtered() {
    const q = this.query;
    let list = this.movies.filter((m) => {
      if (this.genre !== "all" && !genreTags(m.genres).includes(this.genre)) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        String(m.movieId).includes(q) ||
        String(m.genres).toLowerCase().includes(q)
      );
    });
    const s = this.sort;
    list.sort((a, b) => {
      if (s === "id-desc") return b.movieId - a.movieId;
      if (s === "title-asc") return a.title.localeCompare(b.title, "id");
      if (s === "title-desc") return b.title.localeCompare(a.title, "id");
      return a.movieId - b.movieId;
    });
    return list;
  },

  totalPages() {
    return Math.max(1, Math.ceil(this.filtered().length / this.pageSize));
  },

  setGenre(g) {
    this.genre = g;
    this.page = 1;
    this.render();
  },

  render() {
    const list = this.filtered();
    const pages = this.totalPages();
    if (this.page > pages) this.page = pages;
    const from = (this.page - 1) * this.pageSize;
    const slice = list.slice(from, from + this.pageSize);

    // chips genre
    const chips = [`<button class="chip${this.genre === "all" ? " active" : ""}" data-genre="all">Semua</button>`];
    this.genreCounts.slice(0, 18).forEach(([g, c]) => {
      chips.push(
        `<button class="chip${this.genre === g ? " active" : ""}" data-genre="${esc(g)}">${esc(g)} <span style="opacity:.65">· ${c}</span></button>`
      );
    });
    $("catGenres").innerHTML = chips.join("");

    // meta
    $("catMeta").innerHTML =
      `<span><b>${fmtInt(list.length)}</b> film cocok</span>` +
      `<span>·</span><span><b>${fmtInt(this.movies.length)}</b> termuat dari backend</span>` +
      `<span>·</span><span>Halaman <b>${this.page}</b> / <b>${pages}</b></span>`;

    // grid
    const grid = $("catGrid");
    grid.innerHTML = "";
    slice.forEach((m, i) => grid.appendChild(movieCardEl(m, i)));
    show($("catEmpty"), slice.length === 0);
    grid.classList.toggle("hidden", slice.length === 0);

    // pager
    this.renderPager(pages);
  },

  renderPager(pages) {
    const el = $("catPager");
    if (pages <= 1) { el.innerHTML = ""; return; }
    const p = this.page;
    const items = [];
    const push = (v, label, active, disabled) =>
      items.push(`<button data-page="${v}" class="${active ? "active" : ""}" ${disabled ? "disabled" : ""}>${label}</button>`);

    push(p - 1, "‹", false, p <= 1);
    const nums = [];
    if (pages <= 6) {
      for (let i = 1; i <= pages; i++) nums.push(i);
    } else {
      nums.push(1);
      let s = Math.max(2, p - 1);
      let e = Math.min(pages - 1, p + 1);
      if (s > 2) nums.push("…");
      for (let i = s; i <= e; i++) nums.push(i);
      if (e < pages - 1) nums.push("…");
      nums.push(pages);
    }
    nums.forEach((n) => {
      if (n === "…") { items.push(`<span class="gap">…</span>`); return; }
      push(n, String(n), n === p, false);
    });
    push(p + 1, "›", false, p >= pages);
    el.innerHTML = items.join("");
  },
};

function mountCatalog(host) {
  if (catalog.root.parentElement !== host) host.appendChild(catalog.root);
  catalog.root.classList.remove("hidden");
  catalog.start();
}

/* genre tiles (home) — dihitung dari film yang sudah dimuat */
const GENRE_TINTS = [
  "rgba(0,194,168,.22)", "rgba(255,107,107,.2)", "rgba(46,127,168,.26)",
  "rgba(217,160,91,.2)", "rgba(123,120,196,.24)", "rgba(63,163,122,.22)",
];

function renderGenreGrid() {
  const grid = $("genreGrid");
  if (!catalog.genreCounts.length) {
    grid.innerHTML = `<div class="skeleton" style="height:78px"></div>
      <div class="skeleton" style="height:78px"></div>
      <div class="skeleton" style="height:78px"></div>
      <div class="skeleton" style="height:78px"></div>`;
    return;
  }
  grid.innerHTML = "";
  catalog.genreCounts.slice(0, 12).forEach(([g, c], i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "genre-tile";
    b.style.setProperty("--tg", GENRE_TINTS[i % GENRE_TINTS.length]);
    b.innerHTML = `<span class="g-name">${esc(g)}</span><span class="g-count">${fmtInt(c)} film termuat</span>`;
    b.addEventListener("click", () => {
      catalog.setGenre(g);
      $("homeCatalogSection").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    grid.appendChild(b);
  });
}

const _origRender = catalog.render.bind(catalog);
catalog.render = function () {
  _origRender();
  if (currentView === "home") renderGenreGrid();
};

/* =========================================================
   SEARCH
   ========================================================= */
let searchTimer = null;
let searchAbort = null;

async function runSearch() {
  const raw = $("movieIdInput").value.trim();
  show($("searchError"), false);
  show($("searchNotFound"), false);
  show($("searchResult"), false);
  show($("compareBox"), false);
  if (raw === "") return;

  const id = Number(raw);
  if (!Number.isInteger(id) || id < 0) {
    $("searchError").textContent = "movieId harus berupa angka positif.";
    show($("searchError"), true);
    return;
  }

  if (searchAbort) searchAbort.abort();
  searchAbort = new AbortController();
  setLoading(true, $("searchLoading"), $("searchBtn"));

  try {
    const algo = $("algoSelect").value;
    const data = await fetchJSON(
      `/api/search?movieId=${encodeURIComponent(id)}&algo=${encodeURIComponent(algo)}`,
      searchAbort.signal
    );
    renderSearch(data, id);
  } catch (err) {
    if (err.name === "AbortError") return;
    $("searchError").textContent = err.message;
    show($("searchError"), true);
  } finally {
    setLoading(false, $("searchLoading"), $("searchBtn"));
  }
}

function renderSearch(data, requestedId) {
  if (data.algo === "both") {
    const b = data.both;
    const row = (name, h) => `<tr>
      <td>${name}</td>
      <td>${h.found ? '<span class="win">Ya</span>' : "Tidak"}</td>
      <td class="num">${h.found ? h.movieId : "—"}</td>
      <td>${h.found ? esc(h.title) : "—"}</td>
      <td class="num">${esc(fmtNs(h.elapsedNs))}</td>
    </tr>`;
    $("compareBody").innerHTML = row("Iteratif", b.iterative) + row("Rekursif", b.recursive);
    $("compareSame").textContent = b.same
      ? "Kedua algoritma memberikan hasil yang sama."
      : "Perbedaan hasil antar algoritma — periksa implementasi!";
    $("compareSame").style.color = b.same ? "var(--ok)" : "var(--err)";
    show($("compareBox"), true);

    if (b.iterative.found) {
      fillSearchResult(b.iterative, "Iteratif & Rekursif",
        `iteratif ${fmtNs(b.iterative.elapsedNs)} · rekursif ${fmtNs(b.recursive.elapsedNs)}`);
      show($("searchResult"), true);
    } else {
      show($("searchNotFound"), true);
    }
    return;
  }

  if (!data.found) {
    show($("searchNotFound"), true);
    return;
  }
  fillSearchResult(data, data.algo === "recursive" ? "Rekursif" : "Iteratif", fmtNs(data.elapsedNs));
  show($("searchResult"), true);
}

function fillSearchResult(hit, algoLabel, timeLabel) {
  $("resultMovieId").textContent = "movieId " + hit.movieId;
  $("resultAlgo").textContent = algoLabel;
  $("resultTime").textContent = timeLabel;
  $("resultTitle").textContent = hit.title;
  $("resultGenres").innerHTML = genreTags(hit.genres)
    .map((g) => `<span class="genre">${esc(g)}</span>`).join("");
  $("resultDetailLink").setAttribute("href", "#/movie/" + hit.movieId);
}

$("searchBtn").addEventListener("click", runSearch);
$("movieIdInput").addEventListener("keydown", (e) => { if (e.key === "Enter") runSearch(); });
$("movieIdInput").addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(runSearch, 320);
});
$("resultLabLink").addEventListener("click", () => {
  const id = $("resultMovieId").textContent.replace("movieId ", "").trim();
  if (id) $("labId").value = id;
});

/* =========================================================
   ALGORITHM LAB
   ========================================================= */
let labAlgo = "iterative";
let labTrace = { steps: [], idx: 0, target: null };
let labPlayTimer = null;
let labTraces = { iterative: [], recursive: [] };

$("labAlgoSeg").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-algo]");
  if (!btn) return;
  labAlgo = btn.dataset.algo;
  [...$("labAlgoSeg").children].forEach((b) => b.classList.toggle("active", b === btn));
});

$("cmpTraceSeg").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-trace]");
  if (!btn) return;
  [...$("cmpTraceSeg").children].forEach((b) => b.classList.toggle("active", b === btn));
  const steps = labTraces[btn.dataset.trace] || [];
  setTrace(steps, labTrace.target);
});

async function runLab() {
  const raw = $("labId").value.trim();
  show($("labError"), false);
  show($("labNotFound"), false);
  show($("labResult"), false);
  show($("labCompare"), false);
  show($("vizBox"), false);
  stopPlay();

  if (raw === "") {
    $("labError").textContent = "Masukkan movieId terlebih dahulu.";
    show($("labError"), true);
    return;
  }
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 0) {
    $("labError").textContent = "movieId harus berupa angka positif.";
    show($("labError"), true);
    return;
  }

  setLoading(true, $("labLoading"), $("labRunBtn"));
  try {
    if (labAlgo === "both") {
      const [it, rec] = await Promise.all([
        fetchJSON(`/api/search?movieId=${id}&algo=iterative&trace=1`),
        fetchJSON(`/api/search?movieId=${id}&algo=recursive&trace=1`),
      ]);
      labTraces = { iterative: it.steps || [], recursive: rec.steps || [] };
      renderLabCompare(it, rec, id);
      show($("labCompare"), true);
      show($("vizBox"), true);
      setTrace(labTraces.iterative, id);
    } else {
      const data = await fetchJSON(`/api/search?movieId=${id}&algo=${labAlgo}&trace=1`);
      renderLabSingle(data, id);
      show($("labResult"), true);
      show($("vizBox"), true);
      setTrace(data.steps || [], id);
      if (!data.found) show($("labNotFound"), true);
    }
  } catch (err) {
    $("labError").textContent = err.message;
    show($("labError"), true);
  } finally {
    setLoading(false, $("labLoading"), $("labRunBtn"));
  }
}

function comparisonCount(steps) {
  return steps.filter((s) => s.mid !== undefined && s.mid !== null).length;
}

function renderLabSingle(data, id) {
  $("labStatus").textContent = data.found ? "Ditemukan" : "Tidak ditemukan";
  $("labStatus").className = data.found ? "pill" : "pill coral";
  $("labAlgoLabel").textContent = labAlgo === "recursive" ? "Rekursif" : "Iteratif";
  $("labTime").textContent = "running time " + fmtNs(data.elapsedNs);
  $("labTitle").textContent = data.found ? data.title : "Target tidak ada dalam dataset";
  $("labGenres").innerHTML = data.found
    ? genreTags(data.genres).map((g) => `<span class="genre">${esc(g)}</span>`).join("")
    : "";
  $("labMovieId").textContent = data.found ? data.movieId : "—";
  $("labElapsed").textContent = fmtNs(data.elapsedNs);
  $("labComparisons").textContent = comparisonCount(data.steps || []);
}

function renderLabCompare(it, rec, id) {
  const fill = (prefix, d) => {
    $(prefix + "Status").textContent = d.found ? "Ditemukan" : "Tidak ditemukan";
    $(prefix + "Status").className = "v" + (d.found ? "" : "");
    $(prefix + "Status").style.color = d.found ? "var(--accent)" : "var(--accent-2)";
    $(prefix + "Id").textContent = d.found ? d.movieId : "—";
    $(prefix + "Title").textContent = d.found ? d.title : "—";
    $(prefix + "Time").textContent = fmtNs(d.elapsedNs);
    $(prefix + "Steps").textContent = comparisonCount(d.steps || []);
  };
  fill("cmpIter", it);
  fill("cmpRec", rec);

  const same = (it.found === rec.found) && (!it.found || it.movieId === rec.movieId);
  $("cmpVerdict").innerHTML = same
    ? `Kedua algoritma menemukan hasil yang sama untuk <b>movieId ${id}</b> —
       iteratif ${esc(fmtNs(it.elapsedNs))} vs rekursif ${esc(fmtNs(rec.elapsedNs))}.`
    : `Hasil kedua algoritma berbeda untuk <b>movieId ${id}</b> — periksa implementasi.`;
  $("cmpVerdict").style.color = same ? "var(--ok)" : "var(--err)";
}

/* ---- visualisasi langkah ---- */
function datasetSize() {
  if (STATS && STATS.datasetSize) return STATS.datasetSize;
  let max = 1;
  labTrace.steps.forEach((s) => {
    if (s.high != null && s.high + 1 > max) max = s.high + 1;
    if (s.low != null && s.low + 1 > max) max = s.low + 1;
  });
  return max;
}

function setTrace(steps, target) {
  labTrace = { steps, idx: 0, target };
  $("vizStepTotal").textContent = steps.length;
  $("vizMaxLabel").textContent = "index " + fmtInt(Math.max(0, datasetSize() - 1));

  const body = $("vizTableBody");
  body.innerHTML = steps.map((s, i) => {
    const midCell = s.midValue !== undefined && s.mid !== undefined
      ? `${s.midValue}${s.midTitle ? ` <span class="muted">(${esc(s.midTitle)})</span>` : ""}`
      : "—";
    return `<tr class="clickable${i === 0 ? " row-active" : ""}" data-step="${i}">
      <td class="num">${s.step}</td>
      <td class="num">${s.low}</td>
      <td class="num">${s.mid !== undefined ? s.mid : "—"}</td>
      <td class="num">${s.high}</td>
      <td>${midCell}</td>
      <td>${esc(s.decision)}</td>
    </tr>`;
  }).join("");

  updateViz();
}

$("vizTableBody").addEventListener("click", (e) => {
  const tr = e.target.closest("tr[data-step]");
  if (!tr) return;
  labTrace.idx = parseInt(tr.dataset.step, 10);
  stopPlay();
  updateViz();
});

function updateViz() {
  const steps = labTrace.steps;
  if (!steps.length) return;
  const i = Math.min(labTrace.idx, steps.length - 1);
  const s = steps[i];
  const N = datasetSize();
  const denom = Math.max(1, N - 1);
  const pct = (v) => Math.max(0, Math.min(100, (v / denom) * 100));

  const lo = pct(s.low);
  const hi = pct(s.high);
  const range = $("vizRange");
  range.style.left = lo + "%";
  range.style.width = Math.max(0, hi - lo) + "%";
  range.classList.remove("disabled");

  const midEl = $("vizMid");
  if (s.mid !== undefined && s.mid !== null) {
    midEl.classList.remove("disabled");
    midEl.style.left = pct(s.mid) + "%";
    $("vizMidVal").textContent = fmtInt(s.mid);
  } else {
    midEl.classList.add("disabled");
    $("vizMidVal").textContent = "—";
  }

  $("vizLow").textContent = fmtInt(s.low);
  $("vizHigh").textContent = fmtInt(s.high);
  $("vizStepNow").textContent = i + 1;

  $("vizDecision").innerHTML = s.midValue !== undefined && s.mid !== undefined
    ? `nilai[mid] = <b>${s.midValue}</b>${s.midTitle ? ` (${esc(s.midTitle)})` : ""} → ${esc(s.decision)}`
    : esc(s.decision);

  [...$("vizTableBody").children].forEach((tr, ri) => {
    tr.classList.toggle("row-active", ri === i);
  });

  $("vizPrev").disabled = i <= 0;
  $("vizNext").disabled = i >= steps.length - 1;
}

$("vizPrev").addEventListener("click", () => {
  if (labTrace.idx > 0) { labTrace.idx--; stopPlay(); updateViz(); }
});
$("vizNext").addEventListener("click", () => {
  if (labTrace.idx < labTrace.steps.length - 1) { labTrace.idx++; stopPlay(); updateViz(); }
});
$("vizReset").addEventListener("click", () => {
  labTrace.idx = 0; stopPlay(); updateViz();
});
$("vizPlay").addEventListener("click", () => {
  if (labPlayTimer) { stopPlay(); return; }
  if (labTrace.idx >= labTrace.steps.length - 1) labTrace.idx = 0;
  $("vizPlay").textContent = "Jeda";
  labPlayTimer = setInterval(() => {
    if (labTrace.idx >= labTrace.steps.length - 1) { stopPlay(); return; }
    labTrace.idx++;
    updateViz();
  }, 750);
});
function stopPlay() {
  if (labPlayTimer) clearInterval(labPlayTimer);
  labPlayTimer = null;
  $("vizPlay").textContent = "Putar";
}

$("labRunBtn").addEventListener("click", runLab);
$("labId").addEventListener("keydown", (e) => { if (e.key === "Enter") runLab(); });

/* =========================================================
   BENCHMARK
   ========================================================= */
let lastBench = null;

async function runBenchmark() {
  show($("benchError"), false);
  show($("benchResult"), false);
  const iters = $("benchIters").value;
  const sizes = $("benchSizes").value.trim();
  setLoading(true, $("benchLoading"), $("benchBtn"));
  try {
    const report = await fetchJSON(`/api/benchmark?iterations=${encodeURIComponent(iters)}&sizes=${encodeURIComponent(sizes)}`);
    lastBench = report;
    show($("benchResult"), true);
    renderBenchmark(report);
    revealScan($("benchResult"));
  } catch (err) {
    $("benchError").textContent = err.message;
    show($("benchError"), true);
  } finally {
    setLoading(false, $("benchLoading"), $("benchBtn"));
  }
}

function rowsFor(report, caseName) {
  const bySize = new Map();
  report.results.filter((r) => r.case === caseName).forEach((r) => {
    if (!bySize.has(r.size)) bySize.set(r.size, {});
    bySize.get(r.size)[r.algo] = r;
  });
  return [...bySize.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([size, m]) => ({ size, it: m.iterative, rec: m.recursive }));
}

function renderBenchmark(report) {
  const caseName = $("benchCase").value;

  // summary
  $("benchSummary").innerHTML = [
    ["Ukuran dataset", fmtInt(report.datasetSize), false],
    ["Iterasi", fmtInt(report.iterations), false],
    ["Putaran / ukuran", report.rounds, false],
    ["Durasi pengukuran", fmtInt(report.durationMs) + " ms", true],
    ["Skenario", caseName === "best" ? "Best case (target di tengah)" : caseName === "hit" ? "Ditemukan (hit)" : "Tidak ditemukan (miss)", false],
  ].map(([k, v, a]) => `<div class="summary-tile"><div class="k">${k}</div><div class="v${a ? " accent" : ""}">${v}</div></div>`).join("");

  // size chips
  const row = $("benchSizesRow");
  row.hidden = false;
  row.innerHTML = `<span class="lbl">Ukuran dataset</span>` +
    report.sizes.map((s) => `<span class="size-chip">${fmtInt(s)}</span>`).join("");

  renderBenchTable(report, caseName);
  renderBenchCharts(report, caseName);

  $("benchCaption").textContent =
    `Skenario ${caseName === "best" ? "best" : caseName === "hit" ? "hit" : "miss"} · ${fmtInt(report.iterations)} iterasi × ${report.rounds} putaran per ukuran · ` +
    `sumber data: GET /api/benchmark`;
}

function renderBenchTable(report, caseName) {
  const rows = rowsFor(report, caseName);
  $("benchBody").innerHTML = rows.map((r) => {
    const itWins = r.it.avgNs <= r.rec.avgNs;
    return `<tr>
      <td class="num">${fmtInt(r.size)}</td>
      <td class="num ${itWins ? "win" : ""}">${esc(fmtNs(r.it.avgNs))}</td>
      <td class="num ${itWins ? "" : "win"}">${esc(fmtNs(r.rec.avgNs))}</td>
      <td class="num muted">${esc(fmtNs(r.it.totalNs))}</td>
      <td class="num muted">${esc(fmtNs(r.rec.totalNs))}</td>
    </tr>`;
  }).join("");
}

/* ---- charts ---- */
function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function createBarChart(canvas) {
  const ctx = canvas.getContext("2d");
  let data = null;
  let hover = -1;
  let geo = null;

  function draw() {
    if (!data || !data.labels.length) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const padL = 78, padR = 16, padT = 14, padB = 50;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    if (plotW <= 40 || plotH <= 40) return;

    let maxV = 0;
    data.labels.forEach((_, i) => {
      data.series.forEach((s) => { maxV = Math.max(maxV, s.values[i] || 0); });
    });
    maxV = (maxV || 1) * 1.18;

    // grid + y labels
    ctx.font = '11px Inter, "Segoe UI", sans-serif';
    ctx.textBaseline = "middle";
    for (let i = 0; i <= 4; i++) {
      const y = padT + plotH - (plotH * i) / 4;
      ctx.strokeStyle = "rgba(244,241,234,0.07)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillStyle = "#A8B4B8";
      ctx.textAlign = "right";
      ctx.fillText(data.fmt((maxV * i) / 4), padL - 10, y);
    }

    // y axis title
    ctx.save();
    ctx.translate(14, padT + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#A8B4B8";
    ctx.textAlign = "center";
    ctx.font = '10.5px Inter, "Segoe UI", sans-serif';
    ctx.fillText(data.yLabel, 0, 0);
    ctx.restore();

    const n = data.labels.length;
    const groupW = plotW / n;
    const gap = data.series.length > 4 ? 3 : 5;
    const barW = Math.max(3, Math.min(30, (groupW * 0.86 - (data.series.length - 1) * gap) / data.series.length));

    // hover highlight
    if (hover >= 0 && hover < n) {
      const hx = padL + groupW * hover;
      ctx.fillStyle = "rgba(244,241,234,0.04)";
      roundRectPath(ctx, hx + 2, padT, groupW - 4, plotH, 8);
      ctx.fill();
    }

    data.labels.forEach((label, i) => {
      const cx = padL + groupW * i + groupW / 2;
      const totalW = data.series.length * barW + (data.series.length - 1) * gap;
      let x = cx - totalW / 2;

      data.series.forEach((s) => {
        const v = s.values[i] || 0;
        const bh = Math.max(2, (v / maxV) * plotH);
        ctx.fillStyle = s.color;
        ctx.globalAlpha = hover === -1 || hover === i ? 1 : 0.42;
        roundRectPath(ctx, x, padT + plotH - bh, barW, bh, 4);
        ctx.fill();
        ctx.globalAlpha = 1;
        x += barW + gap;
      });

      ctx.fillStyle = "#A8B4B8";
      ctx.textAlign = "center";
      ctx.font = '11px Inter, "Segoe UI", sans-serif';
      ctx.fillText(fmtInt(label), cx, padT + plotH + 20);
    });

    ctx.fillStyle = "rgba(168,180,184,.75)";
    ctx.font = '10.5px Inter, "Segoe UI", sans-serif';
    ctx.fillText("ukuran dataset", padL + plotW / 2, padT + plotH + 40);

    geo = { padL, padT, plotW, plotH, groupW, n };

    // tooltip
    if (hover >= 0 && hover < n) {
      const lines = data.series.map((s) => `${s.name}: ${data.fmt(s.values[hover] || 0)}`);
      ctx.font = '12px Inter, "Segoe UI", sans-serif';
      let tw = 0;
      lines.forEach((l) => { tw = Math.max(tw, ctx.measureText(l).width); });
      tw = Math.max(tw, ctx.measureText("Ukuran " + fmtInt(data.labels[hover])).width) + 28;
      const th = 34 + lines.length * 18;

      let tx = padL + groupW * hover + groupW / 2 + 16;
      if (tx + tw > w - 8) tx = padL + groupW * hover + groupW / 2 - tw - 16;
      const ty = padT + 8;

      ctx.fillStyle = "rgba(10,16,21,0.96)";
      roundRectPath(ctx, tx, ty, tw, th, 10);
      ctx.fill();
      ctx.strokeStyle = "rgba(244,241,234,0.14)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = "#F4F1EA";
      ctx.font = '600 12px Inter, "Segoe UI", sans-serif';
      ctx.fillText("Ukuran " + fmtInt(data.labels[hover]), tx + 14, ty + 18);

      ctx.font = '12px Inter, "Segoe UI", sans-serif';
      lines.forEach((l, li) => {
        ctx.fillStyle = data.series[li].color;
        ctx.fillRect(tx + 14, ty + 32 + li * 18 - 8, 8, 8);
        ctx.fillStyle = "#DDE5E8";
        ctx.fillText(l, tx + 28, ty + 32 + li * 18);
      });
    }
  }

  canvas.addEventListener("mousemove", (e) => {
    if (!geo) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const i = Math.floor((x - geo.padL) / geo.groupW);
    const next = i >= 0 && i < geo.n ? i : -1;
    if (next !== hover) { hover = next; draw(); }
  });
  canvas.addEventListener("mouseleave", () => { if (hover !== -1) { hover = -1; draw(); } });

  if (window.ResizeObserver) {
    new ResizeObserver(() => draw()).observe(canvas.parentElement);
  } else {
    window.addEventListener("resize", draw);
  }

  return { setData(d) { data = d; hover = -1; draw(); } };
}

function createLineChart(canvas) {
  const ctx = canvas.getContext("2d");
  let data = null;
  let hover = -1;
  let geo = null;

  function draw() {
    if (!data || !data.labels.length) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const padL = 78, padR = 16, padT = 14, padB = 50;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    if (plotW <= 40 || plotH <= 40) return;

    let maxV = 0;
    data.labels.forEach((_, i) => {
      data.series.forEach((s) => { maxV = Math.max(maxV, s.values[i] || 0); });
    });
    maxV = (maxV || 1) * 1.18;

    const n = data.labels.length;
    const stepX = n > 1 ? plotW / (n - 1) : 0;
    const xAt = (i) => (n > 1 ? padL + stepX * i : padL + plotW / 2);
    const yAt = (v) => padT + plotH - (v / maxV) * plotH;

    ctx.font = '11px Inter, "Segoe UI", sans-serif';
    ctx.textBaseline = "middle";
    for (let i = 0; i <= 4; i++) {
      const y = padT + plotH - (plotH * i) / 4;
      ctx.strokeStyle = "rgba(244,241,234,0.07)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillStyle = "#A8B4B8";
      ctx.textAlign = "right";
      ctx.fillText(data.fmt((maxV * i) / 4), padL - 10, y);
    }

    ctx.save();
    ctx.translate(14, padT + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#A8B4B8";
    ctx.textAlign = "center";
    ctx.font = '10.5px Inter, "Segoe UI", sans-serif';
    ctx.fillText(data.yLabel, 0, 0);
    ctx.restore();

    if (hover >= 0 && hover < n) {
      const hx = xAt(hover);
      ctx.fillStyle = "rgba(244,241,234,0.04)";
      ctx.fillRect(Math.max(padL, hx - stepX / 2), padT, Math.min(stepX, plotW), plotH);
      ctx.strokeStyle = "rgba(244,241,234,0.18)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, padT);
      ctx.lineTo(hx, padT + plotH);
      ctx.stroke();
    }

    data.series.forEach((s) => {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2.2;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      data.labels.forEach((_, i) => {
        const x = xAt(i);
        const y = yAt(s.values[i] || 0);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      data.labels.forEach((_, i) => {
        const x = xAt(i);
        const y = yAt(s.values[i] || 0);
        ctx.beginPath();
        ctx.arc(x, y, hover === i ? 4.5 : 3, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.fill();
        ctx.strokeStyle = "#101820";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });
    });

    data.labels.forEach((label, i) => {
      ctx.fillStyle = hover === i ? "#F4F1EA" : "#A8B4B8";
      ctx.textAlign = "center";
      ctx.font = '11px Inter, "Segoe UI", sans-serif';
      ctx.fillText(fmtInt(label), xAt(i), padT + plotH + 20);
    });

    ctx.fillStyle = "rgba(168,180,184,.75)";
    ctx.font = '10.5px Inter, "Segoe UI", sans-serif';
    ctx.fillText("ukuran dataset", padL + plotW / 2, padT + plotH + 40);

    geo = { padL, padT, plotW, plotH, stepX, n };

    if (hover >= 0 && hover < n) {
      const lines = data.series.map((s) => `${s.name}: ${data.fmt(s.values[hover] || 0)}`);
      ctx.font = '12px Inter, "Segoe UI", sans-serif';
      let tw = 0;
      lines.forEach((l) => { tw = Math.max(tw, ctx.measureText(l).width); });
      tw = Math.max(tw, ctx.measureText("Ukuran " + fmtInt(data.labels[hover])).width) + 28;
      const th = 34 + lines.length * 18;

      let tx = xAt(hover) + 16;
      if (tx + tw > w - 8) tx = xAt(hover) - tw - 16;
      const ty = padT + 8;

      ctx.fillStyle = "rgba(10,16,21,0.96)";
      roundRectPath(ctx, tx, ty, tw, th, 10);
      ctx.fill();
      ctx.strokeStyle = "rgba(244,241,234,0.14)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = "#F4F1EA";
      ctx.font = '600 12px Inter, "Segoe UI", sans-serif';
      ctx.fillText("Ukuran " + fmtInt(data.labels[hover]), tx + 14, ty + 18);

      ctx.font = '12px Inter, "Segoe UI", sans-serif';
      lines.forEach((l, li) => {
        ctx.fillStyle = data.series[li].color;
        ctx.fillRect(tx + 14, ty + 32 + li * 18 - 8, 8, 8);
        ctx.fillStyle = "#DDE5E8";
        ctx.fillText(l, tx + 28, ty + 32 + li * 18);
      });
    }
  }

  canvas.addEventListener("mousemove", (e) => {
    if (!geo) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const i = geo.stepX > 0 ? Math.round((x - geo.padL) / geo.stepX) : 0;
    const next = i >= 0 && i < geo.n ? i : -1;
    if (next !== hover) { hover = next; draw(); }
  });
  canvas.addEventListener("mouseleave", () => { if (hover !== -1) { hover = -1; draw(); } });

  if (window.ResizeObserver) {
    new ResizeObserver(() => draw()).observe(canvas.parentElement);
  } else {
    window.addEventListener("resize", draw);
  }

  return { setData(d) { data = d; hover = -1; draw(); } };
}

const chartAvg = createBarChart($("chartAvg"));
const chartTotal = createBarChart($("chartTotal"));
const chartCases = createLineChart($("chartCases"));

function renderBenchCharts(report, caseName) {
  const rows = rowsFor(report, caseName);
  const labels = rows.map((r) => r.size);
  const iterColor = "#00C2A8";
  const recColor = "#FF6B6B";

  chartAvg.setData({
    labels,
    yLabel: "ns / pencarian",
    fmt: fmtNs,
    series: [
      { name: "Iteratif", color: iterColor, values: rows.map((r) => r.it.avgNs) },
      { name: "Rekursif", color: recColor, values: rows.map((r) => r.rec.avgNs) },
    ],
  });
  chartTotal.setData({
    labels,
    yLabel: "total waktu",
    fmt: fmtNs,
    series: [
      { name: "Iteratif", color: iterColor, values: rows.map((r) => r.it.totalNs) },
      { name: "Rekursif", color: recColor, values: rows.map((r) => r.rec.totalNs) },
    ],
  });

  const bestRows = rowsFor(report, "best");
  const avgRows = rowsFor(report, "hit");
  const worstRows = rowsFor(report, "miss");

  function nsBySize(list, key) {
    return labels.map((size) => {
      const found = list.find((r) => r.size === size);
      if (!found) return 0;
      const data = found[key];
      return data ? data.avgNs : 0;
    });
  }

  chartCases.setData({
    labels,
    yLabel: "ns / pencarian",
    fmt: fmtNs,
    series: [
      { name: "Best iteratif", color: "#00C2A8", values: nsBySize(bestRows, "it") },
      { name: "Best rekursif", color: "#7BE8D8", values: nsBySize(bestRows, "rec") },
      { name: "Avg iteratif", color: "#F4F1EA", values: nsBySize(avgRows, "it") },
      { name: "Avg rekursif", color: "#A8B4B8", values: nsBySize(avgRows, "rec") },
      { name: "Worst iteratif", color: "#FF6B6B", values: nsBySize(worstRows, "it") },
      { name: "Worst rekursif", color: "#FFA8A8", values: nsBySize(worstRows, "rec") },
    ],
  });
}

$("benchBtn").addEventListener("click", runBenchmark);
$("benchCase").addEventListener("change", () => {
  if (lastBench) renderBenchmark(lastBench);
});

/* =========================================================
   MOVIE DETAIL
   ========================================================= */
async function renderMovie(id) {
  const host = $("movieView");
  if (!Number.isInteger(id) || id < 0) {
    host.innerHTML = notFoundHTML("movieId tidak valid.");
    return;
  }

  host.innerHTML = `
    <div class="detail-backdrop" style="--db:${paletteFor(id)}">
      <div class="container">
        <a class="back-link" href="#/explore">← Kembali ke katalog</a>
        <div style="height:150px"></div>
      </div>
    </div>
    <div class="container">
      <div class="empty-state" style="margin-top:-60px;position:relative">
        <span class="loading" style="justify-content:center"><span class="spinner"></span> Memuat detail film…</span>
      </div>
    </div>`;

  try {
    const data = await fetchJSON(`/api/search?movieId=${id}&algo=both`);
    if (!data.found) {
      host.innerHTML = notFoundHTML(`Film dengan movieId ${id} tidak ditemukan dalam dataset.`);
      return;
    }
    const it = data.both.iterative;
    const rec = data.both.recursive;
    const yearMatch = String(data.title).match(/\((\d{4})\)/);
    const tags = genreTags(data.genres);

    host.innerHTML = `
      <div class="detail-backdrop" style="--db:${paletteFor(id)}">
        <div class="container">
          <a class="back-link" href="#/explore">← Kembali ke katalog</a>
          <div style="height:170px"></div>
        </div>
      </div>
      <div class="container detail-body">
        <div class="detail-poster" style="--g:${paletteFor(id)}">
          <span class="poster-id">#${data.movieId}</span>
          <div class="poster-title"><span class="rule"></span>${esc(shortTitle(data.title))}</div>
          <div class="poster-genres">${esc(genreLine(data.genres))}</div>
        </div>
        <div class="detail-info">
          <span class="eyebrow">Movie Detail</span>
          <h1>${esc(data.title)}</h1>
          <div class="detail-meta">
            <span class="pill">movieId ${data.movieId}</span>
            ${yearMatch ? `<span class="pill ghost">Tahun ${yearMatch[1]}</span>` : ""}
            <span class="pill ghost">Ditemukan via binary search</span>
          </div>
          <div class="genres" style="margin-top:18px">
            ${tags.map((g) => `<span class="genre">${esc(g)}</span>`).join("")}
          </div>

          <p class="detail-note">
            Data diambil langsung dari endpoint <b>/api/search</b> backend CineFind.
            Dataset MovieLens hanya memuat movieId, judul, dan genre — karena itu CineFind
            tidak menampilkan rating, sinopsis, maupun poster resmi yang tidak tersedia.
          </p>

          <div class="detail-section-title">Metrik pencarian (pengukuran aktual)</div>
          <div class="result-stats">
            <div class="stat-tile"><div class="k">Iteratif</div><div class="v accent num">${esc(fmtNs(it.elapsedNs))}</div></div>
            <div class="stat-tile"><div class="k">Rekursif</div><div class="v coral num">${esc(fmtNs(rec.elapsedNs))}</div></div>
            <div class="stat-tile"><div class="k">Status</div><div class="v">${it.found ? "Ditemukan" : "Tidak"}</div></div>
            <div class="stat-tile"><div class="k">Algoritma</div><div class="v" style="font-size:17px">Iteratif &amp; Rekursif</div></div>
          </div>

          <div class="result-actions">
            <button class="btn btn-primary" id="detailLabBtn" type="button">Uji di Algorithm Lab</button>
            <a class="btn btn-ghost" href="#/search">Cari movieId lain</a>
          </div>
        </div>
      </div>`;

    $("detailLabBtn").addEventListener("click", () => {
      $("labId").value = data.movieId;
      location.hash = "#/lab";
      setTimeout(runLab, 260);
    });
    revealScan(host);
  } catch (err) {
    host.innerHTML = notFoundHTML(err.message);
  }
}

function notFoundHTML(msg) {
  return `
    <div class="container page-head">
      <span class="eyebrow">Movie Detail</span>
      <h1>Film tidak ditemukan</h1>
      <p>${esc(msg)}</p>
      <div class="result-actions">
        <a class="btn btn-primary" href="#/explore">Kembali ke katalog</a>
        <a class="btn btn-ghost" href="#/">Ke beranda</a>
      </div>
    </div>`;
}

/* =========================================================
   INIT
   ========================================================= */
function init() {
  revealScan();
  render();
  loadStats();
  renderGenreGrid();
}

init();
