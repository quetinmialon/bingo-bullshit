export const STORAGE_KEY = "bingo-bullshit:v1";
export const MAX_WORDS = 300;
export const MAX_WORD_LENGTH = 100;

export function normalizeWords(value) {
  const words = typeof value === "string" ? value.split(/\r?\n/) : value;
  if (!Array.isArray(words)) return [];
  const seen = new Set();
  return words
    .filter((word) => typeof word === "string")
    .map((word) => word.trim().normalize("NFC"))
    .filter((word) => {
      const key = word.toLocaleLowerCase("fr");
      if (!word || word.length > MAX_WORD_LENGTH || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_WORDS);
}

export function generateGame(
  { size = 5, theme = "classic", words, free = false },
  random = Math.random,
) {
  if (![3, 5].includes(size))
    throw new Error("Choisis une grille 3 × 3 ou 5 × 5.");
  if (
    !["classic", "itil", "custom"].includes(theme) ||
    typeof free !== "boolean"
  )
    throw new Error("Configuration de grille invalide.");
  const pool = normalizeWords(words).filter(
    (word) => !free || word.toLocaleUpperCase("fr") !== "JOKER",
  );
  const needed = size * size - Number(free);
  if (pool.length < needed)
    throw new Error(
      `Il faut au moins ${needed} termes différents pour cette grille.`,
    );
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const cells = pool.slice(0, needed);
  if (free) cells.splice(Math.floor((size * size) / 2), 0, "JOKER");
  return {
    version: 1,
    size,
    theme,
    free,
    cells,
    marked: free ? [Math.floor((size * size) / 2)] : [],
  };
}

export function validateGame(value) {
  if (
    !value ||
    value.version !== 1 ||
    ![3, 5].includes(value.size) ||
    !["classic", "itil", "custom"].includes(value.theme) ||
    typeof value.free !== "boolean"
  )
    return null;
  const count = value.size * value.size;
  if (
    !Array.isArray(value.cells) ||
    value.cells.length !== count ||
    value.cells.some(
      (word) =>
        typeof word !== "string" ||
        !word.trim() ||
        word.length > MAX_WORD_LENGTH,
    ) ||
    normalizeWords(value.cells).length !== count
  )
    return null;
  const center = Math.floor(count / 2);
  if (value.free && value.cells[center] !== "JOKER") return null;
  const marked = Array.isArray(value.marked)
    ? [
        ...new Set(
          value.marked.filter(
            (index) => Number.isInteger(index) && index >= 0 && index < count,
          ),
        ),
      ]
    : [];
  if (value.free && !marked.includes(center)) marked.push(center);
  return {
    version: 1,
    size: value.size,
    theme: value.theme,
    free: value.free,
    cells: [...value.cells],
    marked,
  };
}

export function getLines(size) {
  const lines = [];
  for (let i = 0; i < size; i++) {
    lines.push(Array.from({ length: size }, (_, j) => i * size + j));
    lines.push(Array.from({ length: size }, (_, j) => j * size + i));
  }
  lines.push(Array.from({ length: size }, (_, i) => i * size + i));
  lines.push(Array.from({ length: size }, (_, i) => (i + 1) * (size - 1)));
  return lines;
}

export function getWinningLines(game) {
  const marked = new Set(game.marked);
  return getLines(game.size).filter((line) =>
    line.every((index) => marked.has(index)),
  );
}

export function getRemaining(game) {
  const marked = new Set(game.marked);
  return Math.min(
    ...getLines(game.size).map(
      (line) => line.filter((index) => !marked.has(index)).length,
    ),
  );
}

export function toggleCell(game, index) {
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= game.cells.length ||
    (game.free && index === Math.floor(game.cells.length / 2))
  )
    return game;
  const marked = new Set(game.marked);
  if (marked.has(index)) marked.delete(index);
  else marked.add(index);
  return { ...game, marked: [...marked] };
}

export function boardIdentity(game) {
  return JSON.stringify([game.size, game.theme, game.free, game.cells]);
}

export function boardCode(game) {
  let hash = 2166136261;
  for (const char of boardIdentity(game))
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(-6);
}

export function encodeGame(game) {
  const bytes = new TextEncoder().encode(
    JSON.stringify({ ...game, marked: [] }),
  );
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export function decodeGame(encoded) {
  try {
    if (!encoded || encoded.length > 20000 || !/^[\w-]+$/.test(encoded))
      return null;
    const bytes = Uint8Array.from(
      atob(encoded.replaceAll("-", "+").replaceAll("_", "/")),
      (char) => char.charCodeAt(0),
    );
    const game = validateGame(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
    );
    return game
      ? {
          ...game,
          marked: game.free ? [Math.floor(game.cells.length / 2)] : [],
        }
      : null;
  } catch {
    return null;
  }
}

export function readSave(storage) {
  try {
    const data = JSON.parse(storage.getItem(STORAGE_KEY));
    return {
      game: validateGame(data?.game),
      customWords: normalizeWords(data?.customWords),
      available: true,
    };
  } catch {
    // Invalid JSON is recoverable; inaccessible browser storage is reported to the user.
    try {
      storage.getItem(STORAGE_KEY);
      return { game: null, customWords: [], available: true };
    } catch {
      return { game: null, customWords: [], available: false };
    }
  }
}
