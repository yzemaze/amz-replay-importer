const KEY = "reviewOpenMode";
const storage = (globalThis.browser ?? globalThis.chrome)?.storage?.local;
const saved = document.querySelector("#saved");

async function load() {
  const values = await storage?.get(KEY);
  const mode = values?.[KEY] === "current" ? "current" : "new-tab";
  document.querySelector(`input[value="${mode}"]`).checked = true;
}

for (const input of document.querySelectorAll("input[name='reviewOpenMode']")) {
  input.addEventListener("change", async () => {
    await storage?.set({ [KEY]: input.value });
    saved.textContent = "Saved";
    setTimeout(() => { saved.textContent = ""; }, 1200);
  });
}
load().catch(() => { document.querySelector("input[value='new-tab']").checked = true; });
