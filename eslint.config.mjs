// @ts-check Let TS check this config file

import zotero from "@zotero-plugin/eslint-config";

export default zotero({
  overrides: [
    {
      // Loaded as a Zotero bootstrap script only in a fresh test profile.
      files: ["scripts/gate-installed.js"],
      languageOptions: {
        sourceType: "script",
        globals: {
          GATE: "readonly",
          Zotero: "readonly",
          ChromeUtils: "readonly",
          PathUtils: "readonly",
          IOUtils: "readonly",
          Services: "readonly",
          Components: "readonly",
        },
      },
      rules: {
        "no-unused-vars": [
          "error",
          { varsIgnorePattern: "^(install|uninstall|startup|shutdown)$" },
        ],
      },
    },
    {
      // These probes are loaded as AsyncFunction bodies by dev-eval.sh, so
      // their top-level await/return syntax is intentionally not a JS module.
      ignores: ["scripts/*-probe.js"],
    },
  ],
});
