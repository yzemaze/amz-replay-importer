export async function fetchReplay(tableId, { document, fetch }) {
  if (!/^[1-9]\d*$/.test(tableId)) throw new Error("Invalid BGA table number.");
  // Read only inline configuration; never evaluate page scripts or send a BGA
  // session token/cookie off BGA. Isolated content scripts use same-origin fetch.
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
  if (!response.data || !Array.isArray(response.data.logs)) {
    throw new Error("BGA did not return a replay archive.");
  }
  const info = await request(`/table/table/tableinfos.html?id=${tableId}`);
  return {
    tableId,
    data: {
      table: Number(tableId),
      info: info.data || null,
      log: response,
    },
  };
}
