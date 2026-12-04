import { build } from "esbuild";
import { zipSync } from "fflate";
import {
  mkdir,
  readdir,
  readFile,
  copyFile,
  writeFile,
} from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const pkg = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
const icons = {
  32: "icons/icon-32.png",
  192: "icons/icon-192.png",
  512: "icons/icon-512.png",
};
async function archive(name, files) {
  const path = resolve(
    root,
    "dist",
    `amz-replay-importer-${name}-${pkg.version}.zip`,
  );
  await writeFile(
    path,
    zipSync(files, { level: 6, mtime: new Date(1980, 0, 1) }),
  );
  console.log(`Packaged ${name}: ${path}`);
}

for (const browser of ["chrome", "firefox"]) {
  const output = resolve(root, "dist", browser);
  await mkdir(output, { recursive: true });
  const overrides = JSON.parse(
    await readFile(resolve(root, "manifests", `${browser}.json`), "utf8"),
  );
  const manifest = {
    manifest_version: 3,
    name: "AMZ replay importer",
    version: pkg.version,
    description:
      "Import completed Board Game Arena Carcassonne games into AlphaMeeple Zero.",
    homepage_url: "https://alphameeplezero.com/bga",
    icons,
    content_scripts: [
      {
        // BGA also navigates between pages without reloading the document.
        matches: [
          "https://boardgamearena.com/*",
          "https://*.boardgamearena.com/*",
        ],
        js: ["content.js"],
        css: ["content.css"],
        all_frames: true,
        run_at: "document_idle",
      },
      {
        matches: ["https://alphameeplezero.com/bga*"],
        js: ["import.js"],
        run_at: "document_idle",
      },
    ],
    ...overrides,
  };
  await build({
    entryPoints: [resolve(root, "src/content.js")],
    outfile: resolve(output, "content.js"),
    bundle: true,
    format: "iife",
    target: ["chrome102", "firefox140"],
    legalComments: "inline",
  });
  await build({
    entryPoints: [resolve(root, "src/import.js")],
    outfile: resolve(output, "import.js"),
    bundle: true,
    format: "iife",
    target: ["chrome102", "firefox140"],
    legalComments: "inline",
  });
  await copyFile(
    resolve(root, "src/content.css"),
    resolve(output, "content.css"),
  );
  for (const name of ["options.html", "options.js", "options.css"])
    await copyFile(resolve(root, "src", name), resolve(output, name));
  await mkdir(resolve(output, "icons"), { recursive: true });
  for (const name of Object.values(icons)) {
    await copyFile(resolve(root, "src", name), resolve(output, name));
  }
  await writeFile(
    resolve(output, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  console.log(`Built ${browser}: ${output}`);
  // Explicitly include runtime assets at the archive root, never the parent
  // directory or stale files left in an unpacked development build.
  const files = {};
  for (const name of [
    "manifest.json", "content.js", "content.css", "import.js", "options.html", "options.js", "options.css", ...Object.values(icons),
  ]) {
    files[name] = await readFile(resolve(output, name));
  }
  await archive(browser, files);
}

// A separate, reproducible source package for store reviewers. Never include
// dependencies, generated packages, repository history, or private app files.
const sources = {};
for (const name of [
  "package.json",
  "package-lock.json",
  "README.md",
  "PRIVACY.md",
  ".gitignore",
]) {
  sources[name] = await readFile(resolve(root, name));
}
async function addSources(directory) {
  for (const entry of await readdir(resolve(root, directory), {
    withFileTypes: true,
  })) {
    const name = `${directory}/${entry.name}`;
    if (entry.isDirectory()) await addSources(name);
    else if (entry.isFile())
      sources[name] = await readFile(resolve(root, name));
  }
}
for (const directory of ["src", "manifests", "scripts", "tests"])
  await addSources(directory);
await archive("source", sources);
