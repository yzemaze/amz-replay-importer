import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { build } from "esbuild";
import { runInNewContext } from "node:vm";
import { findTargets, pageKind } from "../src/pages.js";
import { fetchReplay } from "../src/replay.js";
import { importUrl } from "../src/import-protocol.js";

const base = "https://boardgamearena.com";
const logs = [
  {
    data: [
      {
        type: "playTile",
        args: {
          piece: "tile",
          player_id: "10",
          player_name: "Pepe",
          type: "16",
          x: "1",
          y: "0",
          ori: "2",
        },
      },
      { type: "playPartisan", args: { piece: "partisan", pos: "3" } },
      {
        type: "playTile",
        args: {
          piece: "tile",
          player_id: 20,
          player_name: "Paco & co",
          type: "17",
          x: "-1",
          y: "2",
          ori: "1",
        },
      },
      {
        type: "gameStateChange",
        args: {
          args: {
            result: [
              { player: 10, color: "#ff0000" },
              { id: "20", color: "0000ff" },
            ],
          },
        },
      },
    ],
  },
];
const tableLink = (id) => `<a href="/table?table=${id}">Game #${id}</a>`;
function fixture(content) {
  return parseHTML(
    `<html><body><main id="main-content">${content}</main></body></html>`,
  );
}

test("supports filtered and unfiltered stats history", () => {
  for (const path of [
    "/gamestats?player=84486751",
    "/gamestats?player=84486751&game_id=1",
    "/player?section=lastresults",
  ]) assert.equal(pageKind(new URL(path, base)), "list");
  for (const path of [
    "/gamestats?game_id=10",
    "/player?section=profile",
    "/gamepanel?game=carcassonne",
  ]) {
    assert.equal(pageKind(new URL(path, base)), null);
  }
});

test("filtered history checks each row and only falls back for unidentified games", () => {
  const { document } = fixture(`<table><tbody>
    <tr><td><a href="/gamepanel?game=carcassonne">Carcassonne</a>${tableLink(101)}</td></tr>
    <tr data-game-id="2"><td>${tableLink(102)}</td></tr>
    <tr><td>${tableLink(103)}</td></tr>
    <tr data-game-name="carcassonne"><td>${tableLink(104)} <a href="/gamereview?table=104">Replay</a></td></tr>
    <tr data-game-name="carcassonne"><td>${tableLink(104)}</td></tr>
    <tr class="tablewithgame_chess"><td>${tableLink(105)}</td></tr>
    <tr data-game-id="1"><td><a href="/gamepanel?game=chess">Chess</a>${tableLink(106)}</td></tr>
  </tbody></table>`);
  const ids = (path) => findTargets(document, new URL(path, base)).map((t) => t.tableId);
  assert.deepEqual(ids("/gamestats?player=84486751&game_id=1"), ["101", "103", "104", "104"]);
  assert.deepEqual(ids("/gamestats?player=84486751"), ["101", "104", "104"]);
});

test("unfiltered history recognizes visible Carcassonne row labels and classes", () => {
  const { document } = fixture(`<table><tbody>
    <tr><td>${tableLink(201)} <span>Carcassonne</span></td></tr>
    <tr class="game-row-carcassonne"><td>${tableLink(202)}</td></tr>
    <tr><td class="game-name"><a href="/gamepanel?game=carcassonne">Game</a>${tableLink(203)}</td></tr>
    <tr><td>${tableLink(204)} <span>Chess</span></td></tr>
  </tbody></table>`);
  assert.deepEqual(
    findTargets(document, new URL("/gamestats?player=84486751", base)).map((t) => t.tableId),
    ["201", "202", "203"],
  );
});

test("game list adds one target per table, including duplicate replay links", () => {
  const { document } = fixture(
    `<div>${tableLink(101)} <a href="gamereview?table=101">Replay</a></div><div>${tableLink(102)}</div>`,
  );
  const targets = findTargets(document, new URL("/gamestats?game_id=1", base));
  assert.deepEqual(targets.map(({ tableId }) => tableId), ["101", "102"]);
  assert.deepEqual(
    findTargets(document, new URL("/gamestats?game_id=2", base)),
    [],
  );
});

test("mixed recent results identify each card without leaking Carcassonne identity to neighbours", () => {
  const { document } = fixture(`<section>
    <div><a href="/gamepanel?game=carcassonne">Carcassonne</a>${tableLink(101)}</div>
    <div><a href="/gamepanel?game=chess">Chess</a>${tableLink(102)}</div>
    <div>${tableLink(103)}</div>
    <div data-game-id="1">${tableLink(104)}</div>
  </section>`);
  assert.deepEqual(
    findTargets(document, new URL("/player?section=lastresults", base)).map(
      (t) => t.tableId,
    ),
    ["101", "104"],
  );
});

test("single table anchors next to BGA's actual replay control and ignores other games", () => {
  const { document } = fixture(
    `<div id="table-module" class="tablewithgame_carcassonne"><h2>Carcassonne</h2><a href="gamereview?table=911713841" id="reviewgame">View game replay</a></div>`,
  );
  const url = new URL("/table?table=911713841", base);
  assert.equal(findTargets(document, url)[0].anchor.id, "reviewgame");
  document.querySelector("#table-module").className = "tablewithgame_chess";
  assert.deepEqual(findTargets(document, url), []);
});

test("tableview places the AlphaMeeple import after the Svelte Play again button", () => {
  const { document } = parseHTML(
    '<html><head><title>Carcassonne - players</title><meta property="og:title" content="Carcassonne - players"></head><body><main id="main-content"><button><span>Play again</span></button></main></body></html>',
  );
  const [target] = findTargets(document, new URL("/tableview?table=912234279", base));
  assert.equal(target.anchor.tagName, "BUTTON");
  assert.equal(target.tableId, "912234279");
});

test("tableview adds the export button after Play again in BGA's general actions bar", async () => {
  const { document } = parseHTML(
    '<html><head><title>End of game : PSUKlaus wins • Carcassonne • Board Game Arena</title></head><body><main id="main-content"><span id="pagemaintitletext">End of game : PSUKlaus wins<br></span><div id="generalactions"><a href="https://boardgamearena.com/lobby" class="action-button bgabutton bgabutton_blue" onclick="return false;" id="backMetasite_btn_ext" target="_parent">Return to main site</a><a href="#" class="action-button bgabutton bgabutton_blue" onclick="return false;" id="createNew_btn">Play again</a></div></main></body></html>',
  );
  const compiled = await build({
    entryPoints: [new URL("../src/content.js", import.meta.url).pathname],
    bundle: true,
    format: "iife",
    write: false,
  });
  const window = document.defaultView;
  runInNewContext(compiled.outputFiles[0].text, {
    window,
    document,
    location: { href: `${base}/tableview?table=912234279` },
    browser: { runtime: { getURL: (path) => `moz-extension://test/${path}` } },
    URL,
    AbortSignal,
    MutationObserver: window.MutationObserver,
    setTimeout,
  });
  const playAgain = document.querySelector("#createNew_btn");
  const control = document.querySelector("[data-amz-replay-importer]");
  assert.ok(control);
  assert.equal(control.previousElementSibling, playAgain);
  const exportControl = control.querySelector(".amz-replay-importer-action-link");
  assert.equal(exportControl.tagName, "A");
  assert.equal(exportControl.getAttribute("href"), "#");
  assert.equal(exportControl.classList.contains("amz-replay-importer-button"), false);
  assert.equal(exportControl.getAttribute("aria-label"), "Export to AMZ");
});

test("embedded Carcassonne game frame adds export beside Play again", async () => {
  const { document } = parseHTML(
    '<html><head><title>Carcassonne • Board Game Arena</title></head><body><div id="page-title"><div id="maintitlebar_content"><span id="pagemaintitletext">End of game : PSUKlaus wins<br></span><div id="generalactions"><a href="#" class="action-button bgabutton bgabutton_blue" id="backMetasite_btn_ext">Return to main site</a><a href="#" class="action-button bgabutton bgabutton_blue" id="createNew_btn">Play again</a></div></div></div></body></html>',
  );
  const compiled = await build({
    entryPoints: [new URL("../src/content.js", import.meta.url).pathname],
    bundle: true,
    format: "iife",
    write: false,
  });
  const window = document.defaultView;
  runInNewContext(compiled.outputFiles[0].text, {
    window,
    document,
    location: { href: `${base}/8/carcassonne?table=958010846` },
    browser: { runtime: { getURL: (path) => `moz-extension://test/${path}` } },
    URL,
    AbortSignal,
    MutationObserver: window.MutationObserver,
    setTimeout,
  });
  const playAgain = document.querySelector("#createNew_btn");
  const control = document.querySelector("[data-amz-replay-importer]");
  assert.ok(control);
  assert.equal(control.previousElementSibling, playAgain);
  const exportButton = control.querySelector(".amz-replay-importer-action-link");
  assert.equal(exportButton.tagName, "A");
  assert.equal(exportButton.classList.contains("action-button"), true);
  assert.equal(exportButton.classList.contains("bgabutton"), true);
  assert.equal(exportButton.classList.contains("bgabutton_blue"), true);
});

test("embedded table pages also use the Play again control when present", () => {
  const { document } = fixture(
    '<div id="table-module" class="tablewithgame_carcassonne"><button><span>Play again</span></button></div>',
  );
  const [target] = findTargets(document, new URL("/table?table=912234279", base));
  assert.equal(target.anchor.tagName, "BUTTON");
});

test("recognizes BGA's Svelte div Play again control", () => {
  const { document } = parseHTML(
    '<html><head><title>Carcassonne - players</title></head><body><main id="main-content"><div class="bga-button-dropdown-item cursor-pointer"><div>Play again</div></div></main></body></html>',
  );
  const [target] = findTargets(document, new URL("/tableview?table=912234279", base));
  assert.equal(target.anchor.classList.contains("cursor-pointer"), true);
});

test("replay page uses its heading when there is no replay link", () => {
  const { document } = fixture(
    '<h1>Replay</h1><a href="gamepanel?game=carcassonne">Carcassonne</a>',
  );
  const [target] = findTargets(
    document,
    new URL("/gamereview?table=101", base),
  );
  assert.equal(target.anchor.tagName, "H1");
  assert.equal(target.tableId, "101");
});

test("rejects external table links and malformed IDs", () => {
  const { document } = fixture(
    '<a href="https://evil.test/table?table=123">x</a><a href="/table?table=abc">x</a><a href="https://en.boardgamearena.com/table?table=102">x</a>',
  );
  assert.deepEqual(
    findTargets(document, new URL("/gamestats?game_id=1", base)).map(
      (t) => t.tableId,
    ),
    ["102"],
  );
});

test("loads archives on demand, retries missing archive, keeps authentication on BGA", async () => {
  const { document } = fixture(
    "<script>var config = {requestToken: 'test-token'};</script>",
  );
  const calls = [];
  const responses = [
    { status: 0, error: "Cannot find gamenotifs log file" },
    { status: 1 },
    { status: 1, data: { logs, players: [
      { id: 20, color: "ffa500" }, { id: "10", color: "008000" },
    ] } },
    { status: 1, data: { id: 101, name: "Carcassonne" } },
  ];
  const url = await fetchReplay("101", {
    document,
    fetch: async (path, options) => {
      calls.push(path);
      assert.equal(options.credentials, "same-origin");
      assert.equal(options.headers["X-Request-Token"], "test-token");
      return { ok: true, json: async () => responses.shift() };
    },
  });
  assert.deepEqual(calls, [
    "/archive/archive/logs.html?table=101&translated=true",
    "/gamereview/gamereview/requestTableArchive.html?table=101",
    "/archive/archive/logs.html?table=101&translated=true",
    "/table/table/tableinfos.html?id=101",
  ]);
  assert.deepEqual(url, {
    tableId: "101",
    data: {
      table: 101,
      info: { id: 101, name: "Carcassonne" },
      log: {
        status: 1,
        data: {
          logs,
          players: [
            { id: 20, color: "ffa500" },
            { id: "10", color: "008000" },
          ],
        },
      },
    },
  });
});

test("reports inaccessible archives and expired sessions", async () => {
  const { document } = fixture("");
  await assert.rejects(
    fetchReplay("101", {
      document,
      fetch: async () => ({ ok: false, status: 403 }),
    }),
    /HTTP 403/,
  );
  await assert.rejects(
    fetchReplay("101", {
      document,
      fetch: async () => ({
        ok: true,
        json: async () => {
          throw new Error("HTML login");
        },
      }),
    }),
    /Sign in/,
  );
  await assert.rejects(
    fetchReplay("101", {
      document,
      fetch: async () => ({
        ok: true,
        json: async () => ({ status: 0, error: "Private replay" }),
      }),
    }),
    /Private replay/,
  );
});

test("content script adds dynamic rows once and handles blocked popups without background fetches", async () => {
  const compiled = await build({
    entryPoints: [new URL("../src/content.js", import.meta.url).pathname],
    bundle: true,
    format: "iife",
    write: false,
  });
  const { document, window } = fixture(`<div>${tableLink(101)}</div>`);
  let requests = 0;
  const stored = {};
  window.open = () => null;
  window.fetch = async (path) => {
    requests++;
    return {
      ok: true,
      json: async () => path.startsWith("/table/table/tableinfos.html")
        ? { status: 1, data: { id: 101, name: "Carcassonne" } }
        : { status: 1, data: { logs } },
    };
  };
  const location = { href: `${base}/gamestats?game_id=1` };
  runInNewContext(compiled.outputFiles[0].text, {
    window,
    document,
    location,
    browser: { runtime: { getURL: (path) => `moz-extension://test/${path}` }, storage: { local: { get: async () => ({}), set: async (values) => Object.assign(stored, values) } } },
    crypto: { randomUUID: () => "00000000-0000-4000-8000-000000000101" },
    Date: { now: () => 123 },
    URL,
    AbortSignal,
    MutationObserver: window.MutationObserver,
    setTimeout,
  });
  assert.equal(requests, 0);
  assert.equal(document.querySelectorAll("[data-amz-replay-importer]").length, 1);
  const button = document.querySelector("[data-amz-replay-importer] button");
  assert.equal(button.textContent, "Export to ");
  assert.equal(button.title, "Export Carcassonne game #101 to AMZ");
  assert.equal(button.getAttribute("aria-label"), "Export to AMZ");
  assert.equal(button.querySelector("img").getAttribute("src"), "moz-extension://test/icons/icon-32.png");
  document
    .querySelector("main")
    .insertAdjacentHTML("beforeend", `<div>${tableLink(102)}</div>`);
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(document.querySelectorAll("[data-amz-replay-importer]").length, 2);
  document.querySelector("button").click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(requests, 2);
  assert.equal(
    document.querySelector(".amz-replay-importer-status a").getAttribute("href"),
    importUrl("00000000-0000-4000-8000-000000000101"),
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(stored["pendingBgaReplay:00000000-0000-4000-8000-000000000101"])),
    {
      tableId: "101",
      data: {
        table: 101,
        info: { id: 101, name: "Carcassonne" },
        log: { status: 1, data: { logs } },
      },
      createdAt: 123,
    },
  );
  location.href = `${base}/gamestats?game_id=2`;
  window.dispatchEvent(new window.Event("popstate"));
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(document.querySelectorAll("[data-amz-replay-importer]").length, 0);
});

test("keeps its button position when another extension adds a sibling control", async () => {
  const compiled = await build({
    entryPoints: [new URL("../src/content.js", import.meta.url).pathname],
    bundle: true,
    format: "iife",
    write: false,
  });
  const { document, window } = fixture(`<div>${tableLink(101)}</div>`);
  runInNewContext(compiled.outputFiles[0].text, {
    window,
    document,
    location: { href: `${base}/gamestats?game_id=1` },
    browser: { runtime: { getURL: (path) => `moz-extension://test/${path}` } },
    URL,
    AbortSignal,
    MutationObserver: window.MutationObserver,
    setTimeout,
  });
  const anchor = document.querySelector("a");
  const ownControl = document.querySelector("[data-amz-replay-importer]");
  const otherControl = document.createElement("span");
  otherControl.className = "carcassonne-lab-reviewer-control";
  anchor.after(otherControl);
  const initialNextSibling = ownControl.nextElementSibling;

  await new Promise((resolve) => setTimeout(resolve, 400));

  assert.equal(ownControl.parentElement, anchor.parentElement);
  assert.equal(ownControl.previousElementSibling, otherControl);
  assert.equal(ownControl.nextElementSibling, initialNextSibling);
});

test("keeps its table column position when another extension appends a column", async () => {
  const compiled = await build({
    entryPoints: [new URL("../src/content.js", import.meta.url).pathname],
    bundle: true,
    format: "iife",
    write: false,
  });
  const { document, window } = fixture(`<table><tbody><tr data-game-id="1"><td>${tableLink(101)}</td></tr></tbody></table>`);
  runInNewContext(compiled.outputFiles[0].text, {
    window,
    document,
    location: { href: `${base}/gamestats?player=84486751&game_id=1` },
    browser: { runtime: { getURL: (path) => `moz-extension://test/${path}` } },
    URL,
    AbortSignal,
    MutationObserver: window.MutationObserver,
    setTimeout,
  });
  const row = document.querySelector("tr");
  const ownColumn = row.querySelector("[data-amz-replay-importer-column]");
  const otherColumn = document.createElement("td");
  otherColumn.className = "carcassonne-lab-reviewer-column";
  row.append(otherColumn);

  await new Promise((resolve) => setTimeout(resolve, 400));

  assert.equal(ownColumn.parentElement, row);
  assert.equal(ownColumn.nextElementSibling, otherColumn);
});

test("content script navigates Firefox's restricted popup without accessing opener or document", async () => {
  const compiled = await build({
    entryPoints: [new URL("../src/content.js", import.meta.url).pathname],
    bundle: true,
    format: "iife",
    write: false,
  });
  const { document, window } = fixture(`<div>${tableLink(101)}</div>`);
  let destination = "";
  const stored = {};
  const popup = {
    closed: false,
    close() {},
    set location(value) {
      destination = value;
    },
    set opener(_) {
      throw new Error('Permission denied to set property "opener"');
    },
    get document() {
      throw new Error("Permission denied to access property document");
    },
  };
  window.open = () => popup;
  window.fetch = async (path) => ({
    ok: true,
    json: async () => path.startsWith("/table/table/tableinfos.html")
      ? { status: 1, data: { id: 101, name: "Carcassonne" } }
      : { status: 1, data: { logs } },
  });
  runInNewContext(compiled.outputFiles[0].text, {
    window,
    document,
    location: { href: `${base}/gamestats?game_id=1` },
    browser: { runtime: { getURL: (path) => `moz-extension://test/${path}` }, storage: { local: { get: async () => ({}), set: async (values) => Object.assign(stored, values) } } },
    crypto: { randomUUID: () => "00000000-0000-4000-8000-000000000101" },
    Date: { now: () => 123 },
    URL,
    AbortSignal,
    MutationObserver: window.MutationObserver,
    setTimeout,
  });
  document.querySelector("button").click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(destination, importUrl("00000000-0000-4000-8000-000000000101"));
  assert.deepEqual(
    JSON.parse(JSON.stringify(stored["pendingBgaReplay:00000000-0000-4000-8000-000000000101"])),
    {
      tableId: "101",
      data: {
        table: 101,
        info: { id: 101, name: "Carcassonne" },
        log: { status: 1, data: { logs } },
      },
      createdAt: 123,
    },
  );
  assert.equal(
    document.querySelector(".amz-replay-importer-status").textContent,
    "",
  );
});

test("import page supplies stored replay JSON to its file picker", async () => {
  const compiled = await build({
    entryPoints: [new URL("../src/import.js", import.meta.url).pathname],
    bundle: true,
    format: "iife",
    write: false,
  });
  const { document, window } = fixture('<input type="file" accept=".json">');
  const input = document.querySelector('input[type="file"]');
  Object.defineProperty(input, "files", { configurable: true, writable: true, value: null });
  let changed = 0;
  setTimeout(() => input.addEventListener("change", () => changed++), 50);
  const token = "00000000-0000-4000-8000-000000000101";
  const key = `pendingBgaReplay:${token}`;
  const payload = {
    tableId: "101",
    data: {
      table: 101,
      info: { id: 101, name: "Carcassonne" },
      log: { status: 1, data: { logs } },
    },
    createdAt: Date.now(),
  };
  const stored = { [key]: payload };
  class MockFile {
    constructor(parts, name, options) {
      this.contents = parts.join("");
      this.name = name;
      this.type = options.type;
    }
  }
  class MockDataTransfer {
    constructor() {
      this.items = { add: (file) => { this.file = file; } };
    }
    get files() {
      return [this.file];
    }
  }
  let cleanedUrl = "";
  runInNewContext(compiled.outputFiles[0].text, {
    document,
    location: { href: `https://alphameeplezero.com/bga?extensionImport=${token}` },
    history: { replaceState: (_state, _title, path) => { cleanedUrl = path; } },
    browser: {
      storage: {
        local: {
          get: async (name) => name === null ? { ...stored } : ({ [name]: stored[name] }),
          remove: async (name) => { delete stored[name]; },
        },
      },
    },
    File: MockFile,
    DataTransfer: MockDataTransfer,
    Event: window.Event,
    URL,
    setTimeout,
    clearTimeout,
    console,
  });
  await new Promise((resolve) => setTimeout(resolve, 600));
  assert.equal(input.files[0].name, "bga-replay-101.json");
  assert.equal(input.files[0].type, "application/json");
  assert.deepEqual(JSON.parse(input.files[0].contents), payload.data);
  assert.equal(changed, 1);
  assert.equal(stored[key], undefined);
  assert.equal(cleanedUrl, "/bga");
});

test("mixed history maintains a rightmost review column through row changes and navigation", async () => {
  const compiled = await build({
    entryPoints: [new URL("../src/content.js", import.meta.url).pathname],
    bundle: true,
    format: "iife",
    write: false,
  });
  const { document, window } = fixture(`<table>
    <thead><tr><th>Game</th><th>Result</th></tr></thead>
    <tbody>
      <tr id="carcassonne" data-game-id="1"><td>${tableLink(101)} <a href="/gamereview?table=101">Replay</a></td><td>Won</td></tr>
      <tr id="chess" data-game-id="2"><td>${tableLink(102)}</td><td>Lost</td></tr>
      <tr id="unknown"><td>${tableLink(103)}</td><td>Won</td></tr>
    </tbody>
  </table>`);
  const location = { href: `${base}/gamestats?player=84486751` };
  runInNewContext(compiled.outputFiles[0].text, {
    window, document, location, URL, AbortSignal,
    browser: { runtime: { getURL: (path) => `moz-extension://test/${path}` } },
    MutationObserver: window.MutationObserver, setTimeout,
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 200));
  const count = () => document.querySelectorAll("[data-amz-replay-importer]").length;
  const checkColumns = () => {
    for (const row of document.querySelectorAll("tr")) {
      assert.equal(row.children.length, 3);
      assert.ok(row.lastElementChild.hasAttribute("data-amz-replay-importer-column"));
    }
  };
  checkColumns();
  assert.equal(document.querySelector("thead tr").lastElementChild.textContent, "AlphaMeeple Zero");
  assert.equal(count(), 1);
  assert.equal(document.querySelector("#carcassonne button").closest("td"), document.querySelector("#carcassonne").lastElementChild);
  assert.equal(document.querySelector("#chess button"), null);
  assert.equal(document.querySelector("#unknown button"), null);
  await settle();
  checkColumns();
  assert.equal(count(), 1);

  location.href += "&game_id=1";
  window.dispatchEvent(new window.Event("popstate"));
  await settle();
  assert.equal(count(), 2);
  assert.ok(document.querySelector("#unknown button"));

  document.querySelector("tbody").insertAdjacentHTML("beforeend",
    `<tr id="new" data-game-id="1"><td>${tableLink(105)}</td><td>Won</td></tr>`);
  await settle();
  checkColumns();
  assert.equal(count(), 3);
  document.querySelector("#new").setAttribute("data-game-id", "2");
  await settle();
  assert.equal(count(), 2);
  assert.equal(document.querySelector("#new button"), null);

  // Site rerenders can remove only our added cell while retaining the link.
  document.querySelector("#carcassonne").lastElementChild.remove();
  window.dispatchEvent(new window.Event("popstate"));
  await settle();
  checkColumns();
  assert.equal(count(), 2);

  location.href = `${base}/gamestats?player=84486751`;
  window.dispatchEvent(new window.Event("popstate"));
  await settle();
  assert.equal(count(), 1);
  document.querySelector("#carcassonne").remove();
  await settle();
  assert.equal(count(), 0);
  assert.equal(document.querySelectorAll("[data-amz-replay-importer-column]").length, 0);
});
