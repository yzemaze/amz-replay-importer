// Lab URL protocol v0. Keep this small, independently publishable adapter in
// sync with the application's codec using the fixed URL example in each
// project's tests; neither project needs the other's checkout to run tests.
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE64 =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const COLORS = {
  "000000": "black",
  "0000ff": "blue",
  "008000": "green",
  ff0000: "red",
  ffa500: "yellow",
};
export const LAB_URL = "https://www.carcassonnelab.com/";

function integer(value, min, max) {
  const n = Number(value);
  if (
    value === "" ||
    value == null ||
    !Number.isInteger(n) ||
    n < min ||
    n > max
  ) {
    throw new Error("This replay contains unsupported tile or move data.");
  }
  return n;
}

export function replayUrl(logs, appUrl = LAB_URL, archivePlayers = []) {
  if (!Array.isArray(logs)) throw new Error("BGA did not return replay logs.");
  const events = logs.flatMap((line) =>
    Array.isArray(line.data) ? line.data : [],
  );
  const tiles = [15];
  const moves = [];
  const players = new Map();
  for (const event of events) {
    if (event.type !== "playTile" && event.type !== "playPartisan") continue;
    const move = event.args;
    if (!move) throw new Error("This replay contains incomplete move data.");
    if (event.type === "playPartisan") {
      if (!moves.length)
        throw new Error("This replay starts with an unsupported move.");
      moves.at(-1).meeple = integer(move.pos, 0, 9);
      continue;
    }
    // The notification type identifies the placement. Do not require a
    // redundant piece label; validate the actual tile and move fields below.
    if (move.player_id == null) {
      throw new Error("This replay contains a tile placement with missing player data.");
    }
    const id = String(move.player_id);
    if (!players.has(id)) players.set(id, String(move.player_name ?? ""));
    tiles.push(integer(move.type, 1, 24));
    moves.push({
      col: integer(move.x, -55, 55),
      row: integer(move.y, -55, 55),
      rotation: integer(move.ori, 1, 4) - 1,
      meeple: 0,
    });
  }
  if (!moves.length)
    throw new Error(
      "No Carcassonne moves were found. Choose a completed base-game replay.",
    );
  let stack = 0n;
  for (const tile of tiles) stack = stack * 24n + BigInt(tile - 1);
  let octal = stack.toString(8);
  if (octal.length % 2) octal = "0" + octal;
  let encodedStack = "";
  for (let i = 0; i < octal.length; i += 2)
    encodedStack += BASE64[parseInt(octal.slice(i, i + 2), 8)];
  const encodedMoves = moves
    .map(
      (move) =>
        ALPHABET[Math.abs(move.col)] +
        ALPHABET[Math.abs(move.row)] +
        ALPHABET[
          move.rotation + (move.col < 0 ? 16 : 0) + (move.row < 0 ? 32 : 0)
        ] +
        move.meeple,
    )
    .join("");
  const colors = new Map();
  function setColor(id, value) {
    const color = COLORS[String(value ?? "").trim().replace(/^#/, "").toLowerCase()];
    if (id != null && color) colors.set(String(id), color);
  }
  for (const event of events) {
    const results = event.args?.args?.result;
    if (event.type !== "gameStateChange" || !Array.isArray(results)) continue;
    for (const player of results) {
      setColor(player.player ?? player.id, player.color);
    }
  }
  // BGA's replay viewer reads these records alongside the logs. They carry
  // colors even when no final gameStateChange result is present. Match IDs,
  // not array positions: Lab's player order follows the first tile placements.
  if (Array.isArray(archivePlayers)) {
    for (const player of archivePlayers) {
      if (player) setColor(player.id, player.color);
    }
  }
  const names = [...players.values()].map(encodeURIComponent).join(",");
  // Lab uses these color names to select meeple images. Empty colors make
  // imported meeples invisible when an archive omits the final player colors.
  // Reserve known colors first so fallback colors do not duplicate them.
  const usedColors = new Set([...players.keys()].map((id) => colors.get(id)));
  const fallbackColors = ["red", "blue", "green", "yellow", "black"].filter(
    (color) => !usedColors.has(color),
  );
  const encodedColors = [...players.keys()]
    .map((id) => colors.get(id) || fallbackColors.shift() || "red")
    .join(",");
  return `${appUrl}#/0/0/${encodedStack}/${encodedMoves}?players=${names}&colors=${encodedColors}`;
}

export async function fetchReplay(tableId, { document, fetch }) {
  if (!/^[1-9]\d*$/.test(tableId)) throw new Error("Invalid BGA table number.");
  // Read only inline configuration; never evaluate page scripts or send a BGA
  // session token/cookie to Lab. Isolated content scripts use same-origin fetch.
  const token = [...document.querySelectorAll("script:not([src])")]
    .map(
      (script) =>
        script.textContent.match(/requestToken["']?\s*:\s*["']([^"']+)/)?.[1],
    )
    .find(Boolean);
  const headers = { "X-Requested-With": "XMLHttpRequest" };
  if (token) headers["X-Request-Token"] = token;
  async function request(path) {
    const response = await fetch(path, {
      credentials: "same-origin",
      headers,
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok)
      throw new Error(
        `BGA returned HTTP ${response.status}. Try reloading BGA.`,
      );
    try {
      return await response.json();
    } catch {
      throw new Error(
        "BGA did not return a replay. Sign in to BGA and try again.",
      );
    }
  }
  const path = `/archive/archive/logs.html?table=${tableId}&translated=true`;
  let response = await request(path);
  if (
    String(response.status) === "0" &&
    String(response.error).includes("Cannot find gamenotifs log file")
  ) {
    const archive = await request(
      `/gamereview/gamereview/requestTableArchive.html?table=${tableId}`,
    );
    if (String(archive.status) === "0")
      throw new Error(archive.error || "BGA could not prepare this archive.");
    response = await request(path);
  }
  if (String(response.status) === "0")
    throw new Error(
      response.error ||
        response.data?.error ||
        "BGA rejected this replay request.",
    );
  return replayUrl(response.data?.logs, LAB_URL, response.data?.players);
}
