const CACHE_KEY = "films-corpet-catalogue-v1";
const OFFLINE_KEY = "films-corpet-catalogue-offline-v1";
const THEME_KEY = "films-corpet-theme-v1";
const THEMES = new Set(["cinema", "nuit", "retro", "minimal", "pop", "foret", "rose", "mono"]);
const CACHE_TTL = 3 * 60 * 1000;
const state = { data: null, selectedMembers: new Set(), films: [], genres: [] };
const el = (id) => document.getElementById(id);
const touchInput = navigator.maxTouchPoints > 0 || (window.matchMedia && window.matchMedia("(pointer: coarse), (max-width: 600px)").matches);

function setupThemePicker() {
  const picker = el("theme-select");
  // Sans choix enregistré, on suit le système : sombre → « Séance de nuit », sinon « Cinéma classique ».
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  let theme = prefersDark ? "nuit" : "cinema";
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (THEMES.has(saved)) theme = saved;
  } catch { /* Le thème reste modifiable pendant cette session. */ }
  document.documentElement.dataset.theme = theme;
  picker.value = theme;
  picker.addEventListener("change", () => {
    const selected = THEMES.has(picker.value) ? picker.value : "cinema";
    document.documentElement.dataset.theme = selected;
    try { localStorage.setItem(THEME_KEY, selected); } catch { /* Le thème reste appliqué jusqu’à la fermeture. */ }
  });
}

setupThemePicker();

function loadJsonp(url) {
  return new Promise((resolve, reject) => {
    const callback = `__filmData_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement("script");
    const timer = setTimeout(() => finish(new Error("Le catalogue ne répond pas.")), 15000);
    function finish(error, value) {
      clearTimeout(timer);
      delete window[callback];
      script.remove();
      error ? reject(error) : resolve(value);
    }
    window[callback] = (value) => finish(null, value);
    script.onerror = () => finish(new Error("Impossible de charger les films depuis Google Sheets."));
    script.src = `${url}${url.includes("?") ? "&" : "?"}callback=${callback}`;
    document.head.appendChild(script);
  });
}

async function loadCatalogue() {
  const apiUrl = String(window.FILM_API_URL || "").trim();
  if (!apiUrl) {
    const response = await fetch("data/films.json");
    if (!response.ok) throw new Error("Aucun jeu de données local. Configurez la connexion Google Sheets ou placez data/films.json pour travailler hors ligne.");
    el("source-label").textContent = "Aperçu local";
    return response.json();
  }

  try {
    let cached = null;
    try { cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null"); } catch { /* Le cache de session est facultatif. */ }
    if (cached && Date.now() - cached.savedAt < CACHE_TTL) {
      el("source-label").textContent = "Feuille familiale";
      return cached.data;
    }
    const data = await loadJsonp(apiUrl);
    const saved = JSON.stringify({ savedAt: Date.now(), data });
    try { sessionStorage.setItem(CACHE_KEY, saved); } catch { /* Le cache de session est facultatif. */ }
    try { localStorage.setItem(OFFLINE_KEY, saved); } catch { /* Le cache hors ligne est facultatif. */ }
    el("source-label").textContent = "Feuille familiale";
    return data;
  } catch (error) {
    try {
      const cached = JSON.parse(localStorage.getItem(OFFLINE_KEY) || "null");
      if (cached?.data) {
        el("source-label").textContent = "Catalogue hors ligne";
        return cached.data;
      }
    } catch { /* Le cache a peut-être été effacé ou est illisible. */ }
    throw error;
  }
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function parseDuration(value) {
  const text = String(value || "").toLowerCase();
  const hours = text.match(/(\d+)\s*h/);
  const minutes = text.match(/(\d+)\s*(?:min|m\b)/);
  if (hours || minutes) return (hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0);
  const number = Number.parseInt(text, 10);
  return Number.isFinite(number) ? number : null;
}

function selectedVotes(film) {
  return [...state.selectedMembers].map((name) => ({ name, vote: film.votes?.[name] ?? null }));
}

function consensus(film) {
  const votes = selectedVotes(film);
  const veto = votes.some(({ vote }) => vote === -1);
  const absentWanted = (state.data?.members || []).some((name) => !state.selectedMembers.has(name) && film.votes?.[name] === 1);
  const yes = votes.filter(({ vote }) => vote === 1).length;
  const answered = votes.filter(({ vote }) => vote === 1 || vote === 0 || vote === -1).length;
  const absentNoMembers = (state.data?.members || []).filter((name) => !state.selectedMembers.has(name) && film.votes?.[name] === -1);
  const score = yes + absentNoMembers.length * 5;
  return { votes, veto, absentWanted, yes, answered, score, absentNoMembers, ratio: state.selectedMembers.size ? yes / state.selectedMembers.size : 0 };
}

function youngestSelectedMember() {
  return [...state.selectedMembers]
    .filter((name) => Number.isFinite(Number(state.data?.memberInfo?.[name]?.age)))
    .map((name) => ({ name, age: Number(state.data.memberInfo[name].age) }))
    .sort((a, b) => a.age - b.age)[0] || null;
}

function refreshAgeLimitLabel() {
  const automaticOption = el("age-filter").querySelector('option[value="auto"]');
  const youngest = youngestSelectedMember();
  if (!youngest && state.selectedMembers.size) automaticOption.textContent = "Auto · sans limite";
  else if (youngest) automaticOption.textContent = `Auto · max ${youngest.age} ans (${youngest.name})`;
  else automaticOption.textContent = "Auto · choisis quelqu’un";
}

function activeAgeLimit() {
  if (el("age-filter").value !== "auto") return Number(el("age-filter").value);
  return youngestSelectedMember()?.age ?? 99;
}

function renderPeople() {
  const list = el("people-list");
  list.classList.remove("skeleton-people");
  el("shortcut-hint").hidden = touchInput;
  list.innerHTML = state.data.members.map((name) => {
    const shortcut = name.trim().slice(0, 1).toLocaleUpperCase("fr");
    return `
      <button class="person-chip" type="button" aria-pressed="${state.selectedMembers.has(name)}" ${touchInput ? "" : `aria-keyshortcuts="${escapeHtml(shortcut)}"`} data-person="${escapeHtml(name)}">
        <span>${escapeHtml(name)}</span>${touchInput ? "" : `<kbd class="shortcut-key">${escapeHtml(shortcut)}</kbd>`}
      </button>`;
  }).join("");
  list.querySelectorAll("[data-person]").forEach((button) => button.addEventListener("click", () => toggleMember(button.dataset.person)));
}

function toggleMember(name) {
  if (state.selectedMembers.has(name)) state.selectedMembers.delete(name);
  else state.selectedMembers.add(name);
  const button = [...el("people-list").querySelectorAll("[data-person]")].find((item) => item.dataset.person === name);
  if (button) button.setAttribute("aria-pressed", String(state.selectedMembers.has(name)));
  refreshAgeLimitLabel();
  renderFilms();
}

function handleMemberShortcut(event) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || event.key.length !== 1) return;
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select, [contenteditable='true'], [role='textbox']"))) return;
  const key = event.key.toLocaleUpperCase("fr");
  const member = state.data.members.find((name) => name.trim().slice(0, 1).toLocaleUpperCase("fr") === key);
  if (!member) return;
  event.preventDefault();
  toggleMember(member);
}

function renderGenres() {
  const genres = [...new Set(state.films.map((film) => film.genre).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  el("genre-filter").innerHTML = '<option value="">Tous les genres</option>' + genres.map((genre) => `<option value="${escapeHtml(genre)}">${escapeHtml(genre)}</option>`).join("");
}

// Un visionnage compte si une personne présente y était; sans initiales, il compte pour tous.
function seenByPresent(film) {
  const initials = [...state.selectedMembers].map((name) => name.charAt(0).toLocaleUpperCase("fr"));
  return (film.views || []).filter(({ who }) => !who || initials.some((initial) => who.toLocaleUpperCase("fr").includes(initial)));
}

function isoDay(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// « Récemment » : depuis moins de six mois. Une date inconnue est ancienne.
function recentSince() {
  const now = new Date();
  const lastDay = new Date(now.getFullYear(), now.getMonth() - 5, 0).getDate();
  return isoDay(new Date(now.getFullYear(), now.getMonth() - 6, Math.min(now.getDate(), lastDay)));
}

function matchesWatched(film) {
  const filter = el("watched-filter").value;
  if (filter === "all") return true;
  const views = seenByPresent(film);
  if (filter === "never") return views.length === 0;
  const since = recentSince();
  const recent = views.some(({ date }) => date > since);
  return filter === "recent" ? recent : !recent;
}

function lastViewLabel(film) {
  const views = film.views || [];
  if (!views.length) return "";
  const last = views.reduce((best, view) => (view.date >= best.date ? view : best));
  const date = last.date ? ` le ${last.date.split("-").reverse().join("/")}` : "";
  return `<p class="last-view">Vu${date}${last.who ? ` par ${escapeHtml(last.who)}` : ""}</p>`;
}

function searchQuery() {
  return el("search").value.trim().toLocaleLowerCase("fr");
}

function matchesFilters(film) {
  // Chercher un titre le retrouve toujours, quels que soient les votes et les filtres.
  const query = searchQuery();
  if (query) return film.title.toLocaleLowerCase("fr").includes(query);
  const selected = consensus(film);
  if (selected.veto || selected.absentWanted || state.selectedMembers.size === 0) return false;
  if (film.age && film.age > activeAgeLimit()) return false;
  const maxDuration = Number(el("duration-filter").value);
  const duration = parseDuration(film.duration);
  if (duration !== null && duration > maxDuration) return false;
  if (el("genre-filter").value && film.genre !== el("genre-filter").value) return false;
  const bigScreen = state.data?.hasBigScreen ? el("big-screen-filter").value : "all";
  if (bigScreen === "only" && !film.bigScreen) return false;
  if (bigScreen === "without" && film.bigScreen) return false;
  return matchesWatched(film);
}

// Badges simplifiés (pas les logos officiels), dessinés ici pour rester disponibles hors ligne.
const STREAMING_LOGOS = [
  { pattern: /netflix/i, svg: '<svg class="streaming-logo" viewBox="0 0 16 16" aria-hidden="true"><rect width="16" height="16" rx="3" fill="#000"/><path d="M4 13V3h2.3l3.4 6.3V3H12v10H9.7L6.3 6.700V13z" fill="#e50914"/></svg>' },
  { pattern: /disney\s*\+/i, svg: '<svg class="streaming-logo" viewBox="0 0 16 16" aria-hidden="true"><rect width="16" height="16" rx="3" fill="#0b1d5c"/><path d="M2.500 4h3a4 4 0 0 1 0 8h-3zm1.8 1.700v4.600h1.200a2.300 2.300 0 0 0 0-4.600zM11.200 5.500h1.3v1.850h1.850v1.300H12.500v1.850h-1.300V8.650H9.350v-1.300h1.850z" fill="#fff"/></svg>' },
  { pattern: /amazon\s*prime/i, svg: '<svg class="streaming-logo" viewBox="0 0 16 16" aria-hidden="true"><rect width="16" height="16" rx="3" fill="#1399d6"/><path d="M6 3.500l5 3-5 3z" fill="#fff"/><path d="M3 11.500q5 2.800 10 0" fill="none" stroke="#fff" stroke-width="1.500" stroke-linecap="round"/></svg>' }
];

// Un service reconnu devient un logo, nommé au survol; tout autre texte reste affiché tel quel.
function availabilityBadges(value) {
  const logos = [], others = [];
  String(value || "").split(/[,;\/\n]/).map((part) => part.trim()).filter(Boolean).forEach((part) => {
    const matches = STREAMING_LOGOS.filter(({ pattern }) => pattern.test(part));
    if (!matches.length) others.push(part);
    matches.forEach(({ svg }) => logos.push(`<span class="streaming-badge" role="img" title="${escapeHtml(part)}" aria-label="${escapeHtml(part)}">${svg}</span>`));
  });
  const text = others.length ? `<span class="meta-pill availability">${escapeHtml(others.join(", "))}</span>` : "";
  return logos.join("") + text;
}

// Vignette seulement quand l'endpoint fournit une adresse https; sinon la fiche reste sans image.
function posterThumbnail(film) {
  if (!/^https:\/\//i.test(film.poster || "")) return "";
  return `<img class="film-poster" src="${escapeHtml(film.poster)}" alt="" loading="lazy" referrerpolicy="no-referrer" />`;
}

function renderFilmCard(film, index) {
  const { score, answered, absentNoMembers } = consensus(film);
  const voteDots = (state.data?.members || []).map((name) => {
    const vote = film.votes?.[name] ?? null;
    const present = state.selectedMembers.has(name);
    const type = vote === 1 ? "yes" : vote === -1 ? "no" : vote === 0 ? "neutral" : "";
    const feminine = state.data?.memberInfo?.[name]?.gender === "f";
    const attendance = present ? (feminine ? "présente" : "présent") : (feminine ? "absente" : "absent");
    const mark = vote === 1 ? "✓" : vote === -1 ? "×" : vote === 0 ? "·" : "?";
    const label = vote === 1 ? "oui" : vote === -1 ? "non" : vote === 0 ? "neutre" : "sans vote";
    let effect = "aucun effet sur le score";
    if (present && vote === -1) effect = "veto : le film est écarté";
    else if (present && vote === 1) effect = "+1 point";
    else if (!present && vote === -1) effect = "+5 points";
    else if (!present && vote === 1) effect = "le film attend une séance où cette personne sera présente";
    const explanation = `${name} · ${attendance} · ${label} · ${effect}`;
    return `<span class="vote-dot ${type} ${present ? "present" : "absent"}" title="${escapeHtml(explanation)}" aria-label="${escapeHtml(explanation)}" tabindex="0">${mark}</span>`;
  }).join("");
  const age = film.age ? `<span class="meta-pill age">PEGI ${escapeHtml(film.age)}</span>` : "";
  const runtime = film.duration ? `<span class="meta-pill">${escapeHtml(film.duration)}</span>` : "";
  const availability = availabilityBadges(film.availability);
  const bigScreen = film.bigScreen ? `<span class="meta-pill big-screen">🎬 Grand écran</span>` : "";
  const absenceBonus = absentNoMembers.length ? `<p class="absence-bonus">+${absentNoMembers.length * 5} pts · Absents (non) : ${absentNoMembers.map(escapeHtml).join(", ")}</p>` : "";
  const searching = Boolean(searchQuery());
  const topPick = index === 0 && !searching;
  const rank = searching ? "RECHERCHE" : topPick ? "NOTRE FAVORI" : `CHOIX N° ${index + 1}`;
  return `<article class="film-card ${topPick ? "top-pick" : ""}">
    <div class="film-card-top"><span class="rank">${rank}</span><span class="score-pill">Score ${score}${answered < state.selectedMembers.size ? " · vote partiel" : ""}</span></div>
    <div class="film-main">${posterThumbnail(film)}
      <div class="film-text"><h3>${escapeHtml(film.title)}</h3><p class="genre-label">${escapeHtml(film.genre || "Genre à préciser")}</p>
        <div class="film-meta">${age}${runtime}${bigScreen}${availability}</div></div>
    </div>${lastViewLabel(film)}${absenceBonus}
    <div class="card-bottom"><div class="votes" aria-label="Votes de la famille; survolez un rond pour voir la personne, sa présence et l’effet de son vote">${voteDots}</div>
    </div></article>`;
}

function renderFilms() {
  const candidates = state.films.filter(matchesFilters).sort((a, b) => {
    const first = consensus(a), second = consensus(b);
    return second.score - first.score || second.ratio - first.ratio || a.title.localeCompare(b.title, "fr");
  });
  const grid = el("film-grid");
  grid.classList.remove("skeleton-grid");
  // Pas de plafond : les films sans vote arrivent en fin de liste, ils doivent rester visibles.
  grid.innerHTML = candidates.map(renderFilmCard).join("");
  el("empty-state").hidden = candidates.length > 0;
  el("result-count").textContent = `${candidates.length} film${candidates.length > 1 ? "s" : ""} correspondent`;
  el("results-title").textContent = searchQuery() ? "Résultats de la recherche" : candidates.length ? "Les favoris de la famille" : "Un autre filtre ?";
  el("catalogue-meta").textContent = `${state.films.length} films au catalogue`;
  grid.querySelectorAll(".film-poster").forEach((image) => image.addEventListener("error", () => image.remove()));
}

function showError(error) {
  document.querySelector(".controls-panel").hidden = true;
  el("results-title").textContent = "Chargement impossible";
  el("film-grid").classList.remove("skeleton-grid");
  el("film-grid").innerHTML = `<div class="error-card">${escapeHtml(error.message || "Le catalogue n'a pas pu être chargé.")}</div>`;
  el("result-count").textContent = "";
  el("empty-state").hidden = true;
}

function setLoading(loading) {
  const controls = document.querySelector(".controls-panel");
  const results = document.querySelector(".results-section");
  controls.inert = loading;
  controls.setAttribute("aria-busy", String(loading));
  results.setAttribute("aria-busy", String(loading));
}

async function start() {
  setLoading(true);
  try {
    state.data = await loadCatalogue();
    const spreadsheetUrl = String(state.data.spreadsheetUrl || "");
    try {
      const url = new URL(spreadsheetUrl);
      if (url.protocol === "https:" && url.hostname === "docs.google.com" && url.pathname.startsWith("/spreadsheets/d/")) {
        const link = el("spreadsheet-link");
        link.href = url.href;
        link.hidden = false;
      }
    } catch { /* L'aperçu local ne fournit pas de lien vers un classeur. */ }
    state.films = state.data.films || [];
    // TMDB demande à être cité dès qu'une de ses images est affichée.
    if (state.films.some((film) => String(film.poster || "").startsWith("https://image.tmdb.org/"))) el("data-credit").hidden = false;
    state.selectedMembers = new Set(state.data.members || []);
    setLoading(false);
    renderPeople();
    el("big-screen-field").hidden = !state.data.hasBigScreen;
    renderGenres();
    refreshAgeLimitLabel();
    renderFilms();
    if (!touchInput) document.addEventListener("keydown", handleMemberShortcut);
    ["search", "age-filter", "duration-filter", "genre-filter", "watched-filter", "big-screen-filter"].forEach((id) => el(id).addEventListener(id === "search" ? "input" : "change", renderFilms));
    el("select-all").addEventListener("click", () => { state.selectedMembers = new Set(state.data.members); renderPeople(); refreshAgeLimitLabel(); renderFilms(); });
  } catch (error) { setLoading(false); showError(error); }
}

start();

let installPrompt = null;
const installButton = el("install-app");
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  installButton.hidden = false;
});
installButton.addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  installButton.hidden = true;
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  installButton.hidden = true;
});
