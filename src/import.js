import {
  IMPORT_MAX_AGE_MS,
  IMPORT_PARAM,
  PENDING_REPLAY_PREFIX,
  importStorageKey,
} from "./import-protocol.js";

const url = new URL(location.href);
const token = url.searchParams.get(IMPORT_PARAM);
void initialize().catch((error) => console.error(error));

async function initialize() {
  const storage = (globalThis.browser ?? globalThis.chrome)?.storage?.local;
  if (!storage) return;
  const values = await storage.get(null);
  const expired = Object.entries(values ?? {})
    .filter(
      ([name, replay]) =>
        name.startsWith(PENDING_REPLAY_PREFIX) &&
        (!Number.isFinite(replay?.createdAt) ||
          Date.now() - replay.createdAt > IMPORT_MAX_AGE_MS),
    )
    .map(([name]) => name);
  if (expired.length) await storage.remove(expired);
  if (token && /^[\da-f-]{36}$/i.test(token)) await importReplay(token, storage);
}

async function importReplay(token, storage) {
  const key = importStorageKey(token);
  const values = await storage.get(key);
  const replay = values?.[key];
  if (!replay?.data?.log || !Array.isArray(replay.data.log.data?.logs)) return;
  if (
    !Number.isFinite(replay.createdAt) ||
    Date.now() - replay.createdAt > IMPORT_MAX_AGE_MS
  ) {
    await storage.remove(key);
    return;
  }

  await new Promise((resolve) => setTimeout(resolve, 500));
  const input = await findFileInput();
  if (!input) {
    await storage.remove(key);
    return;
  }
  const file = new File(
    [JSON.stringify(replay.data)],
    `bga-replay-${replay.tableId}.json`,
    { type: "application/json" },
  );
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await storage.remove(key);
  url.searchParams.delete(IMPORT_PARAM);
  history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

function findFileInput() {
  const find = () =>
    [...document.querySelectorAll('input[type="file"]')].find(
      (input) => !input.disabled,
    );
  const existing = find();
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      const input = find();
      if (!input) return;
      clearTimeout(timeout);
      observer.disconnect();
      resolve(input);
    });
    const timeout = setTimeout(() => {
      observer.disconnect();
      resolve(null);
    }, 30000);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  });
}