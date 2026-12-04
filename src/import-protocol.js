export const IMPORT_URL = "https://alphameeplezero.com/bga";
export const IMPORT_PARAM = "extensionImport";
export const PENDING_REPLAY_PREFIX = "pendingBgaReplay:";
export const IMPORT_MAX_AGE_MS = 600000;

export function importStorageKey(token) {
  return `${PENDING_REPLAY_PREFIX}${token}`;
}

export function importUrl(token) {
  const url = new URL(IMPORT_URL);
  url.searchParams.set(IMPORT_PARAM, token);
  return url.href;
}