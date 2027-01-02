import { readFileSync } from "node:fs";
import { defineConfig } from "zotero-plugin-scaffold";
import pkg from "./package.json";

const { config, version, author, description, homepage } = pkg;
const production = process.env.NODE_ENV === "production";
const build = ".scaffold/build";

/** The licences travel with the bundle: ours by name, the others in full. */
const notices = `/*!
Zest. Required Notice: Copyright 2026 the Zest authors (https://github.com/yimmy23/zotero-zest)
PolyForm Noncommercial License 1.0.0 <https://polyformproject.org/licenses/noncommercial/1.0.0>

${readFileSync("THIRD-PARTY-NOTICES.md", "utf8").trim()}
*/`;

/** Where users get Zest; {{…}} is filled in by the scaffold. */
const downloads = "https://github.com/{{owner}}/{{repo}}/releases/download";

export default defineConfig({
  name: config.addonName,
  id: config.addonID,
  namespace: config.addonRef,
  source: ["addon", "src"],
  dist: build,

  // One channel. A second manifest for prereleases only pays off once there
  // are prereleases to put in it, and an unmaintained one is worse than none:
  // it sat at 1.0.0 while the real channel moved on, ready to offer a
  // downgrade to anyone who ever ran a beta build.
  updateURL: `${downloads}/release/update.json`,
  xpiDownloadLink: `${downloads}/v{{version}}/{{xpiName}}.xpi`,

  build: {
    assets: ["addon/**/*"],
    // `__name__` in the files under addon/ becomes the value here
    define: { ...config, author, description, homepage, buildVersion: version },
    prefs: { prefix: config.prefsPrefix },
    esbuildOptions: [
      {
        entryPoints: ["src/index.ts"],
        outfile: `${build}/addon/content/scripts/${config.addonRef}.js`,
        bundle: true,
        banner: { js: notices },
        // older than the engine of any Zotero that Zest runs in
        target: "firefox140",
        define: { __env__: JSON.stringify(process.env.NODE_ENV) },
        // fold constant conditions in the release build: the dev-only eval
        // endpoint compiles to `if (true) return;` and its (dead) body — and
        // its token string — would otherwise ship inside the xpi. Without
        // whitespace it is a good 40 KiB smaller. Identifiers stay readable:
        // indented again by any formatter, the bundle can still be audited.
        minifySyntax: production,
        minifyWhitespace: production,
      },
    ],
  },

  server: {
    // no Browser Toolbox: it is a separate process that steals window focus,
    // which breaks focus-gated probes (reading tracker) in the dev instance
    devtools: false,
  },
});
