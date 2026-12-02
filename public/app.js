import { THEMES } from "./words.js";
import {
  STORAGE_KEY,
  MAX_WORDS,
  MAX_WORD_LENGTH,
  normalizeWords,
  generateGame,
  getWinningLines,
  getRemaining,
  toggleCell,
  boardIdentity,
  boardCode,
  encodeGame,
  decodeGame,
  readSave,
} from "./core.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
let storage;
try {
  storage = window.localStorage;
} catch {
  /* Storage can be disabled by browser settings. */
}
const saved = readSave(storage);
let customWords = saved.customWords;
let game = saved.game;
let storageAvailable = saved.available;
let storageWarningShown = !saved.available;
let toastTimer;
let confettiTimer;
let editorOptions;

function showToast(message) {
  clearTimeout(toastTimer);
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  toastTimer = setTimeout(() => {
    $("#toast").hidden = true;
  }, 4500);
}

function updateStorageStatus() {
  const status = $("#save-status");
  status.replaceChildren();
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.classList.add("icon");
  icon.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", storageAvailable ? "#i-check" : "#i-info");
  icon.append(use);
  status.append(
    icon,
    storageAvailable
      ? "Progression sauvegardée sur cet appareil"
      : "Sauvegarde indisponible dans ce navigateur",
  );
}

function persist() {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ game, customWords }));
    storageAvailable = true;
  } catch {
    storageAvailable = false;
    if (!storageWarningShown) {
      storageWarningShown = true;
      showToast(
        "Le navigateur bloque la sauvegarde. Garde cet onglet ouvert pour conserver ta partie.",
      );
    }
  }
  updateStorageStatus();
}

function poolFor(theme) {
  return theme === "custom" ? customWords : THEMES[theme].words;
}

function userMarks() {
  return game.marked.length - Number(game.free);
}

function renderControls() {
  $("#theme").value = game.theme;
  $$("[data-size]").forEach((button) =>
    button.setAttribute(
      "aria-pressed",
      String(Number(button.dataset.size) === game.size),
    ),
  );
  $("#free-center").checked = game.free;
  $("#words-hint").textContent =
    `Minimum ${game.size * game.size - Number(game.free)} termes pour cette grille ${game.size} × ${game.size}. Maximum ${MAX_WORDS} termes de ${MAX_WORD_LENGTH} caractères.`;
}

function renderBoard() {
  renderControls();
  $("#board-theme").textContent = THEMES[game.theme].label;
  $("#board-code").textContent = `#${boardCode(game)}`;
  const heading = $("#bingo-heading");
  heading.dataset.size = String(game.size);
  heading.replaceChildren(
    ...(game.size === 5 ? ["B", "I", "N", "G", "O"] : ["B", "S", "!"]).map(
      (letter) => {
        const span = document.createElement("span");
        span.textContent = letter;
        return span;
      },
    ),
  );
  const board = $("#board");
  board.dataset.size = String(game.size);
  board.setAttribute(
    "aria-label",
    `Grille de ${game.size} par ${game.size}, ${THEMES[game.theme].label}`,
  );
  board.replaceChildren(
    ...game.cells.map((word, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cell";
      button.dataset.index = String(index);
      button.title = word;
      if (game.free && index === Math.floor(game.cells.length / 2)) {
        button.classList.add("joker");
        button.innerHTML =
          '<svg class="icon joker-star" aria-hidden="true"><use href="#i-spark"/></svg><span>JOKER</span>';
        button.setAttribute("aria-label", "Joker : case centrale offerte");
        button.disabled = true;
      } else {
        const label = document.createElement("span");
        label.textContent = word;
        button.append(label);
        const icon = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "svg",
        );
        icon.classList.add("icon", "cell-tick");
        icon.setAttribute("aria-hidden", "true");
        const use = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "use",
        );
        use.setAttribute("href", "#i-check");
        icon.append(use);
        button.append(icon);
      }
      button.addEventListener("click", () => markCell(index));
      return button;
    }),
  );
  updateProgress();
}

function updateProgress() {
  const lines = getWinningLines(game);
  const winning = new Set(lines.flat());
  const marked = new Set(game.marked);
  $$(".cell").forEach((button) => {
    const index = Number(button.dataset.index);
    button.setAttribute("aria-pressed", String(marked.has(index)));
    button.classList.toggle("winning", winning.has(index));
  });
  $("#marked-count").textContent = String(userMarks()).padStart(2, "0");
  $("#total-count").textContent = String(game.cells.length - Number(game.free));
  $("#bingo-count").textContent = String(lines.length);
  $("#progress").max = game.cells.length - Number(game.free);
  $("#progress").value = userMarks();
  $("#progress").textContent =
    `${userMarks()} sur ${game.cells.length - Number(game.free)}`;
  const remaining = getRemaining(game);
  $("#next-line").textContent =
    remaining === 0
      ? "Une belle création de valeur."
      : `À ${remaining} case${remaining > 1 ? "s" : ""} de la gloire.`;
  $("#reset").disabled = userMarks() === 0;
}

function markCell(index) {
  const previous = new Set(getWinningLines(game).map((line) => line.join(",")));
  game = toggleCell(game, index);
  persist();
  updateProgress();
  const lines = getWinningLines(game);
  $("#announcement").textContent =
    `${game.cells[index]} ${game.marked.includes(index) ? "coché" : "décoché"}. ${userMarks()} termes débusqués. ${lines.length} bingo${lines.length > 1 ? "s" : ""}.`;
  if (lines.some((line) => !previous.has(line.join(",")))) {
    $("#win-description").textContent =
      lines.length > 1
        ? `${lines.length} lignes complètes. L’excellence opérationnelle est en toi.`
        : "Une ligne complète. Une belle démonstration de synergie.";
    $("#win-dialog").showModal();
    celebrate();
  }
}

function celebrate() {
  clearTimeout(confettiTimer);
  const container = $("#confetti");
  container.replaceChildren();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (let i = 0; i < 45; i++) {
    const piece = document.createElement("span");
    piece.style.setProperty("--x", `${Math.random() * 100}%`);
    piece.style.setProperty(
      "--c",
      ["#b79af8", "#d8f78a", "#7754e8", "#f4a8cc"][i % 4],
    );
    piece.style.setProperty("--duration", `${2.5 + Math.random() * 2}s`);
    piece.style.setProperty("--delay", `${Math.random() * 0.5}s`);
    piece.style.setProperty("--drift", `${Math.random() * 180 - 90}px`);
    container.append(piece);
  }
  confettiTimer = setTimeout(() => container.replaceChildren(), 5500);
}

function confirmChange({
  title = "On repart de zéro ?",
  description = "Ta grille et tes cases cochées seront remplacées.",
  action = "C’est parti",
} = {}) {
  if (!userMarks()) return Promise.resolve(true);
  const dialog = $("#confirm-dialog");
  $("#confirm-title").textContent = title;
  $("#confirm-description").textContent = description;
  $("#confirm-action").textContent = action;
  dialog.returnValue = "cancel";
  return new Promise((resolve) => {
    dialog.addEventListener(
      "close",
      () => resolve(dialog.returnValue === "confirm"),
      { once: true },
    );
    dialog.showModal();
  });
}

function applyGame(
  nextGame,
  message = "Nouvelle grille, nouveau potentiel de synergie.",
) {
  game = nextGame;
  // The fragment represents a shared board. Remove it when creating another board.
  history.replaceState(null, "", location.pathname + location.search);
  persist();
  renderBoard();
  showToast(message);
}

async function newGame(options = {}) {
  const config = {
    size: game.size,
    theme: game.theme,
    free: game.free,
    ...options,
  };
  const availableWords = poolFor(config.theme).filter(
    (word) => !config.free || word.toLocaleUpperCase("fr") !== "JOKER",
  );
  if (
    config.theme === "custom" &&
    availableWords.length < config.size * config.size - Number(config.free)
  ) {
    openEditor(config);
    return;
  }
  if (!(await confirmChange())) return;
  applyGame(generateGame({ ...config, words: poolFor(config.theme) }));
}

function updateWordCounter() {
  const count = normalizeWords($("#custom-words").value).length;
  $("#word-counter").textContent =
    `${count} terme${count > 1 ? "s" : ""} unique${count > 1 ? "s" : ""}`;
  $("#words-error").textContent = "";
}

function openEditor(options = {}) {
  editorOptions = {
    size: game.size,
    theme: "custom",
    free: game.free,
    ...options,
  };
  $("#custom-words").value = customWords.join("\n");
  $("#words-hint").textContent =
    `Minimum ${editorOptions.size * editorOptions.size - Number(editorOptions.free)} termes pour cette grille ${editorOptions.size} × ${editorOptions.size}. Maximum ${MAX_WORDS} termes de ${MAX_WORD_LENGTH} caractères.`;
  updateWordCounter();
  $("#words-dialog").showModal();
}

$("#new-game").addEventListener("click", () => newGame());
$("#theme").addEventListener("change", (event) => {
  const theme = event.target.value;
  renderControls();
  newGame({ theme });
});
$$("[data-size]").forEach((button) =>
  button.addEventListener("click", () => {
    const size = Number(button.dataset.size);
    if (game.size !== size) newGame({ size });
  }),
);
$("#free-center").addEventListener("change", (event) => {
  const free = event.target.checked;
  renderControls();
  newGame({ free });
});
$("#reset").addEventListener("click", async () => {
  if (
    !(await confirmChange({
      title: "Un petit retour à zéro ?",
      description:
        "Les mots restent en place. Seules tes coches seront effacées.",
      action: "Tout décocher",
    }))
  )
    return;
  game = {
    ...game,
    marked: game.free ? [Math.floor(game.cells.length / 2)] : [],
  };
  persist();
  updateProgress();
  showToast("Même grille. Une nouvelle chance de briller.");
});

$("#edit-words").addEventListener("click", () => openEditor());
$("#custom-words").addEventListener("input", updateWordCounter);
$("#words-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const raw = $("#custom-words")
    .value.split(/\r?\n/)
    .map((word) => word.trim())
    .filter(Boolean);
  const words = normalizeWords(raw).filter(
    (word) => !editorOptions.free || word.toLocaleUpperCase("fr") !== "JOKER",
  );
  const needed =
    editorOptions.size * editorOptions.size - Number(editorOptions.free);
  if (raw.some((word) => word.length > MAX_WORD_LENGTH)) {
    $("#words-error").textContent =
      `Un terme dépasse ${MAX_WORD_LENGTH} caractères. Raccourcis-le avant de continuer.`;
    return;
  }
  const uniqueCount = new Set(
    raw.map((word) => word.normalize("NFC").toLocaleLowerCase("fr")),
  ).size;
  if (uniqueCount > MAX_WORDS) {
    $("#words-error").textContent =
      `Ta liste dépasse ${MAX_WORDS} termes différents. Garde tes meilleures pépites.`;
    return;
  }
  if (words.length < needed) {
    $("#words-error").textContent =
      `Encore ${needed - words.length} terme${needed - words.length > 1 ? "s" : ""} différent${needed - words.length > 1 ? "s" : ""} pour remplir la grille.`;
    return;
  }
  if (!(await confirmChange())) return;
  customWords = words;
  $("#words-dialog").close();
  applyGame(
    generateGame({ ...editorOptions, theme: "custom", words }),
    "Ta liste est enregistrée. Place au jargon maison.",
  );
});

$("#share").addEventListener("click", () => {
  const url = new URL(location.href);
  url.hash = `g=${encodeGame(game)}`;
  $("#share-url").value = url.href;
  $("#copy-link").textContent = "Copier le lien";
  $("#share-dialog").showModal();
});
$("#share-url").addEventListener("click", (event) => event.target.select());
$("#copy-link").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("#share-url").value);
    $("#copy-link").textContent = "Lien copié !";
  } catch {
    $("#share-url").focus();
    $("#share-url").select();
    $("#copy-link").textContent = "Sélectionné : Ctrl/Cmd + C";
  }
});

$("#help-button").addEventListener("click", () =>
  $("#help-dialog").showModal(),
);
$("#about-button").addEventListener("click", () =>
  $("#about-dialog").showModal(),
);
$$("[data-close]").forEach((button) =>
  button.addEventListener("click", () => button.closest("dialog").close()),
);
$$("dialog").forEach((dialog) =>
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      dialog.close("cancel");
  }),
);

function loadSharedBoard() {
  const fragment = location.hash.slice(1);
  if (!fragment.startsWith("g=")) return false;
  const shared = decodeGame(fragment.slice(2));
  if (!shared) {
    showToast(
      "Ce lien de grille est incomplet ou invalide. Ta partie actuelle est conservée.",
    );
    return false;
  }
  if (!game || boardIdentity(shared) !== boardIdentity(game)) {
    game = shared;
    // Keep an imported personal board playable when asking for a new random grid.
    if (game.theme === "custom")
      customWords = normalizeWords([
        ...game.cells.filter(
          (_, index) =>
            !game.free || index !== Math.floor(game.cells.length / 2),
        ),
        ...customWords,
      ]);
    showToast("Grille reçue ! Tes coches restent personnelles.");
  }
  return true;
}

loadSharedBoard();
if (!game)
  game = generateGame({
    size: 5,
    theme: "classic",
    words: poolFor("classic"),
    free: false,
  });
renderBoard();
persist();
if (!saved.available)
  showToast(
    "Sauvegarde bloquée par ton navigateur. La partie fonctionne tant que cet onglet reste ouvert.",
  );
window.addEventListener("hashchange", () => {
  // A received link opens a board immediately, just as a fresh navigation does.
  if (loadSharedBoard()) {
    persist();
    renderBoard();
  }
});
