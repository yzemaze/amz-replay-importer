import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { build } from "esbuild";
import { runInNewContext } from "node:vm";
import { findTargets, pageKind } from "../src/pages.js";
import { fetchReplay, replayUrl } from "../src/replay.js";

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
  assert.deepEqual(
    targets.map(({ tableId, label }) => [tableId, label]),
    [
      ["101", "Review in Lab"],
      ["102", "Review in Lab"],
    ],
  );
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

test("tableview places Review in Lab after the Svelte Play again button", () => {
  const { document } = parseHTML(
    '<html><head><title>Carcassonne - players</title><meta property="og:title" content="Carcassonne - players"></head><body><main id="main-content"><button><span>Play again</span></button></main></body></html>',
  );
  const [target] = findTargets(document, new URL("/tableview?table=912234279", base));
  assert.equal(target.anchor.tagName, "BUTTON");
  assert.equal(target.tableId, "912234279");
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
  assert.equal(target.label, "Review in Lab");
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

test("encodes moves, player names and final player colors into Lab protocol v0", () => {
  assert.equal(
    replayUrl(logs),
    "https://www.carcassonnelab.com/#/0/0/CD4/212323H0?players=Pepe,Paco%20%26%20co&colors=red,blue",
  );
  assert.throws(() => replayUrl([]), /No Carcassonne moves/);
  assert.throws(
    () =>
      replayUrl([
        {
          data: [
            {
              type: "playTile",
              args: { piece: "tile", player_id: "1", type: "25" },
            },
          ],
        },
      ]),
    /unsupported/,
  );
});

test("identifies placements by event type without requiring a piece label", () => {
  for (const piece of [undefined, "a tile", "una loseta"]) {
    const packets = logs[0].data.map((event, index) => {
      const copy = structuredClone(event);
      if (copy.type === "playTile" || copy.type === "playPartisan") {
        if (piece === undefined) delete copy.args.piece;
        else copy.args.piece = piece;
      }
      return {
        channel: "/table/t911713841",
        table_id: 911713841,
        packet_id: String(index + 2),
        packet_type: "resend",
        data: [copy],
      };
    });
    packets.unshift({
      channel: "/player/p10",
      table_id: 911713841,
      packet_id: "1",
      packet_type: "resend",
      data: [{ type: "pickTile", args: { type: "16" } }],
    });
    assert.equal(
      replayUrl(packets),
      "https://www.carcassonnelab.com/#/0/0/CD4/212323H0?players=Pepe,Paco%20%26%20co&colors=red,blue",
    );
  }
});

test("keeps meeples visible when the archive has no player colors", () => {
  const withoutResults = [{ data: logs[0].data.slice(0, 3) }];
  assert.equal(
    replayUrl(withoutResults),
    "https://www.carcassonnelab.com/#/0/0/CD4/212323H0?players=Pepe,Paco%20%26%20co&colors=red,blue",
  );
});

test("uses archive player colors by ID in move order, even without final results", () => {
  const withoutResults = [{ data: logs[0].data.slice(0, 3) }];
  const players = [
    { id: 20, name: "Paco & co", color: "#FFA500" },
    { id: "10", name: "Pepe", color: "008000" },
  ];
  assert.equal(
    replayUrl(withoutResults, undefined, players),
    "https://www.carcassonnelab.com/#/0/0/CD4/212323H0?players=Pepe,Paco%20%26%20co&colors=green,yellow",
  );
});

test("archive colors take precedence while missing colors retain known results", () => {
  for (const color of [undefined, "", "abcdef"]) {
    const players = [{ id: 20, color }, { id: 10, color: "#000000" }];
    assert.equal(
      new URL(replayUrl(logs, undefined, players)).hash.split("colors=")[1],
      "black,blue",
    );
  }
});

test("reserves archive colors before assigning deterministic fallbacks", () => {
  const withoutResults = [{ data: logs[0].data.slice(0, 3) }];
  assert.equal(
    replayUrl(withoutResults, undefined, [{ id: "20", color: "FF0000" }]),
    "https://www.carcassonnelab.com/#/0/0/CD4/212323H0?players=Pepe,Paco%20%26%20co&colors=blue,red",
  );
});

test("assigns missing or unrecognized colors without reusing a known player color", () => {
  for (const missingColor of [undefined, "", "abcdef"]) {
    const partialColors = structuredClone(logs);
    partialColors[0].data.at(-1).args.args.result = [
      { player: 10, color: missingColor },
      { player: 20, color: "#FF0000" },
    ];
    assert.equal(
      replayUrl(partialColors),
      "https://www.carcassonnelab.com/#/0/0/CD4/212323H0?players=Pepe,Paco%20%26%20co&colors=blue,red",
    );
  }
});

test("still rejects invalid placements when the piece label is absent", () => {
  const args = {
    player_id: "10", type: "16", x: "1", y: "0", ori: "2",
  };
  for (const invalid of [
    { type: "25" },
    { x: "invalid" },
    { ori: "0" },
  ]) {
    assert.throws(
      () => replayUrl([{ data: [{ type: "playTile", args: { ...args, ...invalid } }] }]),
      /unsupported tile or move data/,
    );
  }
  assert.throws(
    () => replayUrl([{ data: [{ type: "playTile", args: { ...args, player_id: null } }] }]),
    /missing player data/,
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
  ]);
  assert.equal(url, "https://www.carcassonnelab.com/#/0/0/CD4/212323H0?players=Pepe,Paco%20%26%20co&colors=green,yellow");
  assert.ok(!url.includes("test-token"));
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
  window.open = () => null;
  window.fetch = async () => {
    requests++;
    return { ok: true, json: async () => ({ status: 1, data: { logs } }) };
  };
  const location = { href: `${base}/gamestats?game_id=1` };
  runInNewContext(compiled.outputFiles[0].text, {
    window,
    document,
    location,
    URL,
    AbortSignal,
    MutationObserver: window.MutationObserver,
    setTimeout,
  });
  assert.equal(requests, 0);
  assert.equal(document.querySelectorAll("[data-carcassonne-lab]").length, 1);
  document
    .querySelector("main")
    .insertAdjacentHTML("beforeend", `<div>${tableLink(102)}</div>`);
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(document.querySelectorAll("[data-carcassonne-lab]").length, 2);
  document.querySelector("button").click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(requests, 1);
  assert.equal(
    document.querySelector(".carcassonne-lab-status a").getAttribute("href"),
    replayUrl(logs),
  );
  location.href = `${base}/gamestats?game_id=2`;
  window.dispatchEvent(new window.Event("popstate"));
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(document.querySelectorAll("[data-carcassonne-lab]").length, 0);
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
  window.fetch = async () => ({
    ok: true,
    json: async () => ({ status: 1, data: { logs } }),
  });
  runInNewContext(compiled.outputFiles[0].text, {
    window,
    document,
    location: { href: `${base}/gamestats?game_id=1` },
    URL,
    AbortSignal,
    MutationObserver: window.MutationObserver,
    setTimeout,
  });
  document.querySelector("button").click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(destination, replayUrl(logs));
  assert.equal(
    document.querySelector(".carcassonne-lab-status").textContent,
    "",
  );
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
    MutationObserver: window.MutationObserver, setTimeout,
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 200));
  const count = () => document.querySelectorAll("[data-carcassonne-lab]").length;
  const checkColumns = () => {
    for (const row of document.querySelectorAll("tr")) {
      assert.equal(row.children.length, 3);
      assert.ok(row.lastElementChild.hasAttribute("data-carcassonne-lab-column"));
    }
  };
  checkColumns();
  assert.equal(document.querySelector("thead tr").lastElementChild.textContent, "Carcassonne Lab");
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
  assert.equal(document.querySelectorAll("[data-carcassonne-lab-column]").length, 0);
});
