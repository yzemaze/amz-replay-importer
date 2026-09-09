import { findTargets } from "./pages.js";
import { fetchReplay } from "./replay.js";

const controls = new Map();
const columns = new Map();
let busy = false;
const OPEN_MODE_KEY = "reviewOpenMode";

async function reviewOpenMode() {
  try {
    const storage = (globalThis.browser ?? globalThis.chrome)?.storage?.local;
    const values = await storage?.get(OPEN_MODE_KEY);
    return values?.[OPEN_MODE_KEY] === "current" ? "current" : "new-tab";
  } catch {
    return "new-tab";
  }
}

function updateColumns(targets) {
  const tables = new Set(
    targets.filter(({ row }) => row?.matches("tr"))
      .map(({ row }) => row.closest("table"))
      .filter(Boolean),
  );
  const rows = new Set();
  for (const table of tables) {
    for (const row of table.querySelectorAll("tr")) {
      if (row.closest("table") !== table || row.closest("tfoot")) continue;
      const cells = [...row.children].filter((cell) =>
        cell.matches("td, th") && !cell.hasAttribute("data-carcassonne-lab-column"));
      if (!cells.length) continue;
      rows.add(row);
      let column = columns.get(row);
      if (!column || column.parentElement !== row) {
        column?.remove();
        const heading = cells.every((cell) => cell.matches("th"));
        column = document.createElement(heading ? "th" : "td");
        column.setAttribute("data-carcassonne-lab-column", "");
        if (heading) {
          column.setAttribute("scope", "col");
          column.textContent = "Carcassonne Lab";
        }
        columns.set(row, column);
      }
      if (row.lastElementChild !== column) row.append(column);
    }
  }
  for (const [row, column] of columns) {
    if (!rows.has(row)) {
      column.remove();
      columns.delete(row);
    }
  }
}

function placeControl(wrapper, target) {
  const outerLink = target.anchor.parentElement?.closest("a");
  const column = columns.get(target.row);
  wrapper.classList.toggle("carcassonne-lab-player-control", Boolean(target.recentResult || target.replayPage));
  wrapper.classList.toggle("carcassonne-lab-replay-control", Boolean(target.replayPage));
  wrapper.classList.toggle("carcassonne-lab-list-control", Boolean(target.row && !target.recentResult && !column && !target.row.closest("a")));
  const players = target.playerList;
  if (column) {
    if (wrapper.parentElement !== column) column.append(wrapper);
  } else if (target.resultFooter && !target.resultFooter.closest("a")) {
    // Share the players' indented content area, above the date/comment line.
    // Keep outside .postmessage, which BGA can clip with max-height/overflow.
    if (target.resultFooter.previousElementSibling !== wrapper)
      target.resultFooter.before(wrapper);
  } else if (players && players !== target.row && !players.closest("a")) {
    if (players.nextElementSibling !== wrapper) players.after(wrapper);
  } else if (target.row && !target.row.closest("a")) {
    if (target.row.lastElementChild !== wrapper) target.row.append(wrapper);
  } else {
    // Link-shaped cards need an independent, keyboard-accessible control.
    const anchor = outerLink ?? target.anchor;
    if (anchor.nextElementSibling !== wrapper) anchor.after(wrapper);
  }
}

function createControl(target) {
  const wrapper = document.createElement("span");
  wrapper.dataset.carcassonneLab = target.tableId;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "carcassonne-lab-review";
  if (target.anchor.classList.contains("bgabutton")) {
    wrapper.classList.add("carcassonne-lab-native");
    button.classList.add("bgabutton", "bgabutton_gray");
  }
  button.textContent = target.label;
  button.title = `Review Carcassonne game #${target.tableId} in Carcassonne Lab`;
  const status = document.createElement("span");
  status.className = "carcassonne-lab-status";
  status.setAttribute("role", "status");
  wrapper.append(button, status);
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (busy) {
      status.textContent = "Wait for the current replay to finish loading.";
      return;
    }
    busy = true;
    button.disabled = true;
    button.textContent = "Loading…";
    status.replaceChildren();
    const mode = await reviewOpenMode();
    // Reserve the tab during the user gesture, before any asynchronous fetch.
    let tab;
    try {
      if (mode === "new-tab") tab = window.open("about:blank", "_blank");
      const url = await fetchReplay(target.tableId, {
        document,
        fetch: window.fetch.bind(window),
      });
      // Firefox exposes a restricted WindowProxy here: assigning the window's
      // location is allowed, while touching opener, document, or Location
      // methods can throw a cross-origin permission error.
      if (mode === "current") window.location.href = url;
      else if (tab && !tab.closed) tab.location = url;
      else {
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Open review in Lab";
        status.append(link);
      }
    } catch (error) {
      if (tab && !tab.closed) tab.close();
      status.textContent =
        error instanceof Error
          ? error.message
          : "Could not load this replay. Try again.";
    } finally {
      busy = false;
      button.disabled = false;
      button.textContent = target.label;
    }
  });
  return wrapper;
}

function update() {
  const targets = findTargets(document, new URL(location.href));
  updateColumns(targets);
  const active = new Map(targets.map((target) => [target.anchor, target]));
  for (const [anchor, control] of controls) {
    const target = active.get(anchor);
    if (
      !active.has(anchor) ||
      !control.isConnected ||
      (columns.has(target?.row) && control.parentElement !== columns.get(target.row)) ||
      control.dataset.carcassonneLab !== target?.tableId
    ) {
      control.remove();
      controls.delete(anchor);
    }
  }
  for (const target of targets) {
    if (!controls.has(target.anchor))
      controls.set(target.anchor, createControl(target));
    placeControl(controls.get(target.anchor), target);
  }
}

let scheduled;
function schedule() {
  if (scheduled) return;
  scheduled = setTimeout(() => {
    scheduled = undefined;
    update();
  }, 150);
}
const observer = new MutationObserver((records) => {
  if (
    records.some((record) => {
      if (
        record.target.nodeType === 1 &&
        record.target.closest("[data-carcassonne-lab], [data-carcassonne-lab-column]")
      )
        return false;
      if (record.type === "childList") {
        return [...record.addedNodes, ...record.removedNodes].some(
          (node) =>
            node.nodeType === 1 && !node.matches("[data-carcassonne-lab], [data-carcassonne-lab-column]"),
        );
      }
      return true;
    })
  )
    schedule();
});
observer.observe(document.documentElement, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["href", "class", "data-game-id", "data-game-name"],
});
window.addEventListener("popstate", schedule);
window.addEventListener("hashchange", schedule);
update();
