export function pageKind(url) {
  if (/^\/\d+\/carcassonne(?:\/|$)/i.test(url.pathname)) return "single";
  if (url.pathname === "/gamestats") {
    const gameId = url.searchParams.get("game_id");
    return gameId === null || gameId === "1" ? "list" : null;
  }
  if (url.pathname === "/player")
    return url.searchParams.get("section") === "lastresults" ? "list" : null;
  if (["/table", "/tableview", "/gamereview"].includes(url.pathname))
    return "single";
  return null;
}

export function tableIdFromLink(link, base) {
  try {
    const url = new URL(link.getAttribute("href"), base);
    if (
      url.protocol !== "https:" ||
      !/(^|\.)boardgamearena\.com$/.test(url.hostname)
    )
      return null;
    if (!["/table", "/tableview", "/gamereview"].includes(url.pathname))
      return null;
    const id = url.searchParams.get("table");
    return /^[1-9]\d*$/.test(id ?? "") ? id : null;
  } catch {
    return null;
  }
}

function gameIdentity(root, base) {
  const identities = new Set();
  const visibleText = (root.textContent ?? "").replace(/\s+/g, " ").toLowerCase();
  if (/\bcarcassonne\b/.test(visibleText)) identities.add("carcassonne");
  for (const node of [
    root,
    ...root.querySelectorAll(
      "[data-game-id], [data-game-name], a[href*='gamepanel'], [class*='tablewithgame_']",
    ),
  ]) {
    const marker = `${node.id ?? ""} ${node.className ?? ""}`.toLowerCase();
    if (marker.includes("carcassonne")) identities.add("carcassonne");
    if (node.hasAttribute("data-game-id"))
      identities.add(
        node.getAttribute("data-game-id") === "1" ? "carcassonne" : "other",
      );
    if (node.hasAttribute("data-game-name"))
      identities.add(node.getAttribute("data-game-name"));
    if (node.matches("a[href*='gamepanel']")) {
      try {
        const url = new URL(node.getAttribute("href"), base);
        if (url.pathname === "/gamepanel" && url.searchParams.has("game"))
          identities.add(url.searchParams.get("game"));
      } catch {
        /* Ignore malformed site links. */
      }
    }
    const href = node.getAttribute("href") ?? "";
    if (/carcassonne/i.test(href)) identities.add("carcassonne");
    for (const name of node.classList) {
      if (name.startsWith("tablewithgame_"))
        identities.add(name.slice("tablewithgame_".length));
    }
  }
  if (!identities.size) return null;
  return identities.size === 1 && identities.has("carcassonne");
}

// A row/card may contain several links to the same game. Never climb into a
// container holding different tables: that could label a neighbouring game.
function gameRow(anchor, root, tableId, base) {
  let row = anchor;
  for (
    let parent = anchor.parentElement;
    parent && parent !== root;
    parent = parent.parentElement
  ) {
    const ids = new Set(
      [...parent.querySelectorAll("a[href]")]
        .map((a) => tableIdFromLink(a, base))
        .filter(Boolean),
    );
    if (ids.size !== 1 || !ids.has(tableId)) break;
    row = parent;
    if (
      parent.matches(
        "tr, [role='row'], [data-table-id], .gameresult, .game_result, .gamestats_game",
      )
    )
      break;
  }
  return row;
}

function playerList(row, base, replayPage = false) {
  // Replay pages offer a viewpoint link for each player. Prefer these over
  // profile links elsewhere on the page (for example, in comments or logs).
  let links = replayPage ? [...row.querySelectorAll(".choosePlayerLink")] : [];
  if (!links.length) links = [...row.querySelectorAll("a[href]")].filter((link) => {
    try {
      const url = new URL(link.getAttribute("href"), base);
      return url.pathname === "/player" && /^[1-9]\d*$/.test(url.searchParams.get("id") ?? "");
    } catch {
      return false;
    }
  });
  if (!links.length) return null;
  // Find the shared player container without depending on BGA's layout classes.
  let list = links[0].parentElement;
  while (list !== row && !links.every((link) => list.contains(link)))
    list = list.parentElement;
  const table = list.closest("table");
  if (table && row.contains(table)) list = table;
  return list;
}

export function findTargets(document, url) {
  const kind = pageKind(url);
  if (!kind) return [];
  const root =
    (url.pathname === "/player"
      ? document.querySelector("#pagesection_lastresults")
      : null) ??
    document.querySelector("#main-content, #maincontent, main") ??
    document.body;
  if (!root) return [];
  if (kind === "single") {
    const tableId = url.searchParams.get("table");
    if (!/^[1-9]\d*$/.test(tableId ?? "")) return [];
    const module = root.querySelector("#table-module") ?? root;
    const carcassonneGameFrame = /^\/\d+\/carcassonne(?:\/|$)/i.test(url.pathname);
    const tableviewCarcassonne = (url.pathname === "/tableview" || carcassonneGameFrame) &&
      /\bcarcassonne\b/i.test(
        `${url.pathname} ${document.title} ${document.querySelector('meta[property="og:title"]')?.getAttribute("content") ?? ""}`,
      );
    if (!gameIdentity(module, url) && !tableviewCarcassonne) return [];
    const replayPage = url.pathname === "/gamereview";
    const players = replayPage ? playerList(module, url, true) : null;
    const replayPlayers = players !== module ? players : null;
    const replay =
      root.querySelector("#reviewgame") ??
      [...root.querySelectorAll("a[href*='gamereview']")].find(
        (a) => tableIdFromLink(a, url) === tableId,
      );
    const playAgain =
      (url.pathname === "/tableview" || carcassonneGameFrame
        ? root.querySelector("#generalactions #createNew_btn")
        : null) ??
      [...root.querySelectorAll("button, a, [role='button'], .cursor-pointer")].find((node) =>
      /^play again$/i.test((node.textContent ?? "").replace(/\s+/g, " ").trim()),
      );
    const anchor = replayPlayers ??
      (url.pathname === "/tableview" || carcassonneGameFrame
        ? playAgain ?? replay
        : replay ?? playAgain) ??
      root.querySelector("h1, h2, #pagemaintitletext");
    return anchor ? [{ anchor, tableId, playerList: replayPlayers, replayPage }] : [];
  }
  const targets = [];
  const seen = new Set();
  for (const anchor of root.querySelectorAll("a[href]")) {
    if (anchor.closest("[data-amz-replay-importer], #expected_table_banners"))
      continue;
    const tableId = tableIdFromLink(anchor, url);
    if (!tableId) continue;
    const row = gameRow(anchor, root, tableId, url);
    if (seen.has(row)) continue;
    const identity = gameIdentity(row, url);
    // Filtered history may omit the game name in each row. An explicit row
    // identity always takes precedence, including during dynamic navigation.
    const isCarcassonne = identity ??
      (url.pathname === "/gamestats" && url.searchParams.get("game_id") === "1");
    if (!isCarcassonne) continue;
    seen.add(row);
    targets.push({
      anchor,
      row,
      recentResult: url.pathname === "/player",
      resultFooter: url.pathname === "/player"
        ? anchor.closest(".postcontent")?.querySelector(":scope > .postfooter")
        : null,
      playerList: url.pathname === "/player" ? playerList(row, url) : null,
      tableId,
    });
  }
  return targets;
}
