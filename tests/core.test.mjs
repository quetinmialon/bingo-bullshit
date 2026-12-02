import test from "node:test";
import assert from "node:assert/strict";
import {
  STORAGE_KEY,
  normalizeWords,
  generateGame,
  validateGame,
  getLines,
  getWinningLines,
  getRemaining,
  toggleCell,
  boardIdentity,
  boardCode,
  encodeGame,
  decodeGame,
  readSave,
} from "../public/core.js";
import { THEMES } from "../public/words.js";

const make = (options = {}) =>
  generateGame({ words: THEMES.classic.words, ...options });

test("3×3 and 5×5 boards contain the required number of unique terms from the selected pool", () => {
  for (const size of [3, 5])
    for (const theme of ["classic", "itil"]) {
      const game = make({ size, theme, words: THEMES[theme].words });
      assert.equal(game.cells.length, size * size);
      assert.equal(new Set(game.cells).size, size * size);
      assert.ok(game.cells.every((word) => THEMES[theme].words.includes(word)));
      assert.equal(game.marked.length, 0);
      assert.deepEqual(validateGame(game), game);
    }
});

test("generation shuffles the whole pool rather than just the selected cells", () => {
  const game = generateGame(
    { size: 3, words: Array.from({ length: 10 }, (_, i) => `Mot ${i}`) },
    () => 0,
  );
  assert.ok(game.cells.includes("Mot 9"));
  assert.ok(!game.cells.includes("Mot 0"));
});

test("custom terms are normalized and deduplicated without treating text as markup", () => {
  assert.deepEqual(
    normalizeWords("  Synergie\nsynergie\n\nÉlan\nE\u0301lan\n <img src=x> "),
    ["Synergie", "Élan", "<img src=x>"],
  );
  assert.deepEqual(normalizeWords(null), []);
  assert.deepEqual(normalizeWords([4, "x".repeat(101), "Valide"]), ["Valide"]);
  assert.equal(
    normalizeWords(Array.from({ length: 400 }, (_, i) => `Mot ${i}`)).length,
    300,
  );
});

test("insufficient terms and invalid configurations fail clearly", () => {
  assert.throws(() => make({ size: 4 }), /3 × 3/);
  assert.throws(() => make({ size: 5, words: ["Mot"] }), /25 termes/);
  assert.throws(() => make({ theme: "inconnu" }), /invalide/);
});

test("the free center is marked, unique and cannot be toggled", () => {
  for (const size of [3, 5]) {
    const game = make({
      size,
      free: true,
      words: [...THEMES.classic.words, "joker"],
    });
    const center = Math.floor((size * size) / 2);
    assert.equal(game.cells[center], "JOKER");
    assert.deepEqual(game.marked, [center]);
    assert.equal(toggleCell(game, center), game);
    assert.equal(
      new Set(game.cells.map((word) => word.toLowerCase())).size,
      size * size,
    );
    assert.deepEqual(validateGame(game), game);
  }
});

test("clicking the same cell twice restores the unmarked state", () => {
  const game = make();
  const marked = toggleCell(game, 4);
  assert.deepEqual(marked.marked, [4]);
  assert.deepEqual(toggleCell(marked, 4), game);
  assert.equal(toggleCell(game, -1), game);
  assert.equal(toggleCell(game, 25), game);
});

test("every row, column and diagonal wins for both sizes", () => {
  for (const size of [3, 5]) {
    const game = make({ size });
    const lines = getLines(size);
    assert.equal(lines.length, 2 * size + 2);
    for (const line of lines) {
      assert.equal(getWinningLines({ ...game, marked: line }).length, 1);
      assert.equal(
        getWinningLines({ ...game, marked: line.slice(1) }).length,
        0,
      );
    }
    const full = { ...game, marked: game.cells.map((_, i) => i) };
    assert.equal(getWinningLines(full).length, size * 2 + 2);
    assert.equal(getRemaining(full), 0);
  }
});

test("distance to bingo considers the closest line, including diagonals", () => {
  const game = make({ size: 5 });
  assert.equal(getRemaining(game), 5);
  assert.equal(getRemaining({ ...game, marked: [0, 6, 12, 18] }), 1);
  assert.equal(getRemaining({ ...game, marked: [4, 8, 12, 16, 20] }), 0);
});

test("shared boards preserve unicode vocabulary and exclude private progress", () => {
  for (const free of [false, true]) {
    const game = {
      ...make({ free }),
      marked: [0, 1, 2, ...(free ? [12] : [])],
    };
    const shared = decodeGame(encodeGame(game));
    assert.equal(boardIdentity(shared), boardIdentity(game));
    assert.equal(boardCode(shared), boardCode(game));
    assert.deepEqual(shared.marked, free ? [12] : []);
  }
});

test("broken or hostile share payloads never become a game", () => {
  for (const value of ["", "not_a_game", "💩", "x".repeat(20001), "e30", null])
    assert.equal(decodeGame(value), null);
  assert.equal(decodeGame(encodeGame({ ...make(), cells: ["Seul"] })), null);
});

test("saved state is validated and invalid marks are removed", () => {
  const game = make();
  assert.deepEqual(
    validateGame({ ...game, marked: [0, 0, -1, 25, "1", 1.5, 6] }).marked,
    [0, 6],
  );
  for (const invalid of [
    null,
    {},
    { ...game, version: 2 },
    { ...game, size: 8 },
    { ...game, free: "true" },
    { ...game, cells: Array(25).fill("Identique") },
    { ...game, cells: [...game.cells.slice(1), ""] },
  ]) {
    assert.equal(validateGame(invalid), null);
  }
});

test("valid local saves round-trip and corrupt or blocked storage is recoverable", () => {
  const game = toggleCell(make(), 3);
  const storage = {
    getItem(key) {
      assert.equal(key, STORAGE_KEY);
      return JSON.stringify({ game, customWords: ["Synergie", "synergie"] });
    },
  };
  assert.deepEqual(readSave(storage), {
    game,
    customWords: ["Synergie"],
    available: true,
  });
  assert.deepEqual(readSave({ getItem: () => "{oops" }), {
    game: null,
    customWords: [],
    available: true,
  });
  assert.deepEqual(
    readSave({
      getItem() {
        throw new Error("Blocked");
      },
    }),
    { game: null, customWords: [], available: false },
  );
  assert.deepEqual(readSave(undefined), {
    game: null,
    customWords: [],
    available: false,
  });
});
