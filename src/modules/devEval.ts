/**
 * DEV-BUILD-ONLY remote eval endpoint for closed-loop debugging.
 *
 * Registered on Zotero's localhost-only connector server and ONLY when the
 * bundle was built with NODE_ENV=development — the production xpi never
 * contains an active endpoint (the whole function is a no-op there). A
 * shared-secret token is still required per request.
 *
 *   POST http://127.0.0.1:<connector port>/zest-dev/eval
 *   {"token": TOKEN, "code": "<async function body; Zotero, addon, dev in scope>"}
 */

import { readingStore } from "../reading/store";
import { readingTracker } from "../reading/tracker";
import { zestDB } from "../core/db";
import * as dbModule from "../core/db";
import * as tagRename from "../tags/rename";
import * as toolbarMenu from "../ui/toolbarMenu";
import * as exportPatch from "./exportPatch";
import { cache } from "../core/storage";
import { zestConfig } from "../core/config";
import * as configModule from "../core/config";
import * as annots from "../annots/density";
import * as tagTree from "../tags/tree";
import * as tagRules from "../tags/rules";
import * as rankMap from "../rank/map";
import * as rankNormalize from "../rank/normalize";
import * as authorIdentity from "../authors/authorIdentity";
import * as library from "../host/library";
import * as tagTreeUI from "../tags/nestedTree";
import * as tagScope from "../tags/scope";
import * as itemFilter from "../views/itemFilter";
import * as annotSection from "../panes/annotSection";
import * as rank from "../rank";
import * as rankRank from "../rank/rank";
import * as rankDisplay from "../rank/display";
import * as journalTables from "../rank/sources/journalTables";
import * as showjcrDownload from "../rank/sources/showjcrDownload";
import * as dataset from "../rank/sources/localDataset";
import * as secrets from "../core/secrets";
import * as easyscholarSrc from "../rank/sources/easyscholar";
import * as httpMod from "../core/http";
import * as authors from "../authors/pipeline";
import * as authorColumns from "../columns/authors";
import * as cite from "../cite";
import * as citeExtra from "../cite/extraFormat";
import * as infoSection from "../panes/infoSection";
import * as abstractSource from "../panes/abstractSource";
import * as abstractText from "../panes/abstractText";
import * as abstractTranslation from "../panes/abstractTranslation";
import * as coreAuthors from "../panes/coreAuthors";
import * as readingStats from "../reading/statistics";
import * as rating from "../columns/rating";
import * as starTags from "../rating/starTags";
import * as ratingImport from "../rating/tagImport";
import * as ratingImportUI from "../panes/ratingImport";
import * as picks from "../annots/picks";
import * as matrixSource from "../annots/matrixSource";
import * as matrixModel from "../annots/matrixModel";
import * as aiClient from "../ai/client";
import * as aiService from "../ai/service";
import * as aiTasks from "../ai/tasks";
import * as aiCard from "../ai/card";
import * as pageText from "../reading/pageText";
import * as workbench from "../workbench/window";
import * as paneState from "../panes/paneState";
import * as resume from "../reading/resume";
import * as reveal from "../views/reveal";
import * as csv from "../utils/csv";
import * as density from "../annots/density";
import * as remark from "../columns/remark";
import * as viewGroups from "../views/viewGroups";
import * as layouts from "../views/layouts";
import * as places from "../views/places";
import * as viewMenu from "../views/viewMenu";
import * as viewShortcuts from "../views/viewShortcuts";
import * as tagOptions from "../tags/optionsMenu";
import * as readerThemes from "../reader/themes";
import * as columns from "../columns";
import * as registry from "../columns/registry";
import * as migrate from "../reading/migrate";
import * as exportImport from "../reading/exportImport";
import * as extra from "../utils/extra";
import * as status from "../reading/status";
import * as statusAuto from "../reading/statusAuto";
import * as statusMenu from "../reading/statusMenu";
import * as pubTags from "../columns/pubTags";
import * as impactFactor from "../rank/impactFactor";
import * as journalMetrics from "../panes/journalMetrics";
import * as authorMenu from "../authors/authorMenu";
import * as bulk from "./bulk";
import * as menus from "./menus";
import * as tagMatch from "../tags/match";
import * as tagBranches from "../tags/branchFilter";
import * as rankTypes from "../rank/types";
import * as annotationActions from "../annots/actions";
import * as hues from "../ui/hues";
import * as dialogTheme from "../ui/dialogTheme";
import * as citationKey from "../utils/citationKey";
import * as settings from "../settings/open";
import * as notices from "../ui/notices";
import * as labelFilter from "../tags/labelFilter";
import * as popup from "../ui/popup";
import * as synthesisNote from "../synthesis/note";

const TOKEN = "zest-dev-5c1e9a27";

/** dev-only: capture console errors during startup with the debug-log tail at that moment */
export const startupConsole: string[] = [];
let ownProbe: unknown = null;

export function installStartupConsoleProbe() {
  if (__env__ !== "development") return;
  try {
    const listener = {
      QueryInterface: ChromeUtils.generateQI([
        Components.interfaces.nsIConsoleListener,
      ]),
      observe(m: any) {
        try {
          const msg = String(m.message || "");
          if (!/uncaught|TypeError|ReferenceError/.test(msg)) return;
          startupConsole.push(`${new Date().toISOString()} CONSOLE ${msg}`);
        } catch {
          // ignore
        }
      },
    };
    Services.console.registerListener(listener as any);
    ownProbe = listener;
    (Zotero as any).__zestConsoleProbe = listener;
  } catch {
    // ignore
  }
}

/** dev-only: remove the console probe and the eval endpoint (plugin shutdown) */
export function uninstallDevEval() {
  if (__env__ !== "development") return;
  try {
    // per-copy: an in-place reload's new copy may have installed ITS probe
    // in the shared slot already — only unregister our own
    const probe = (Zotero as any).__zestConsoleProbe;
    if (probe && probe === ownProbe) {
      Services.console.unregisterListener(probe);
      delete (Zotero as any).__zestConsoleProbe;
    } else if (ownProbe) {
      Services.console.unregisterListener(ownProbe as any);
    }
    ownProbe = null;
  } catch {
    // ignore
  }
  try {
    // same per-copy rule as the export patch: an in-place reload shuts the
    // old copy down AFTER the new one registered — only remove the endpoint
    // if it is still ours, never the successor's
    const endpoints = (Zotero as any).Server?.Endpoints;
    if (endpoints && endpoints["/zest-dev/eval"] === ownHandler) {
      delete endpoints["/zest-dev/eval"];
    }
    ownHandler = null;
  } catch {
    // ignore
  }
}

/** the handler THIS copy registered — an upgrade's new copy installs its own */
let ownHandler: unknown = null;

export function registerDevEval() {
  if (__env__ !== "development") return;
  try {
    const endpoints = (Zotero as any).Server?.Endpoints;
    if (!endpoints) {
      ztoolkit.log("[devEval] Zotero.Server not available");
      return;
    }
    const AsyncFunction = Object.getPrototypeOf(async function () {})
      .constructor as any;
    const handler = function () {};
    handler.prototype = {
      supportedMethods: ["POST"],
      supportedDataTypes: ["application/json"],
      permitBookmarklet: false,
      init: async function (req: any) {
        try {
          const data = req.data || {};
          if (data.token !== TOKEN) {
            return [403, "text/plain", "forbidden"];
          }
          const fn = new AsyncFunction(
            "Zotero",
            "addon",
            "dev",
            String(data.code),
          );
          let result = await fn(Zotero, addon, {
            readingStore,
            readingTracker,
            zestDB,
            dbModule,
            tagRename,
            toolbarMenu,
            exportPatch,
            aiClient,
            aiService,
            aiTasks,
            aiCard,
            pageText,
            columns,
            registry,
            migrate,
            exportImport,
            extra,
            status,
            statusAuto,
            statusMenu,
            pubTags,
            impactFactor,
            journalMetrics,
            authorMenu,
            menus,
            tagMatch,
            tagBranches,
            rankTypes,
            citationKey,
            settings,
            notices,
            labelFilter,
            popup,
            annotationActions,
            hues,
            bulk,
            dialogTheme,
            startupConsole,
            cache,
            zestConfig,
            configModule,
            annots,
            tagTree,
            tagRules,
            rankMap,
            rankNormalize,
            authorIdentity,
            library,
            tagTreeUI,
            tagOptions,
            tagScope,
            itemFilter,
            annotSection,
            rank,
            rankRank,
            rankDisplay,
            dataset,
            journalTables,
            showjcrDownload,
            secrets,
            easyscholarSrc,
            httpMod,
            authors,
            authorColumns,
            cite,
            citeExtra,
            infoSection,
            abstractSource,
            abstractText,
            abstractTranslation,
            coreAuthors,
            readingStats,
            rating,
            starTags,
            ratingImport,
            ratingImportUI,
            picks,
            synthesisNote,
            matrixSource,
            matrixModel,
            workbench,
            paneState,
            resume,
            reveal,
            csv,
            density,
            remark,
            viewGroups,
            layouts,
            places,
            viewMenu,
            viewShortcuts,
            readerThemes,
          });
          if (typeof result !== "string") {
            try {
              result = JSON.stringify(result);
            } catch {
              result = String(result);
            }
          }
          return [
            200,
            "application/json",
            JSON.stringify({ ok: true, result: String(result ?? "") }),
          ];
        } catch (e: any) {
          return [
            200,
            "application/json",
            JSON.stringify({
              ok: false,
              error: `${e}\n${e?.stack || ""}`,
            }),
          ];
        }
      },
    };
    ownHandler = handler;
    endpoints["/zest-dev/eval"] = handler;
    ztoolkit.log("[devEval] endpoint registered");
  } catch (e) {
    ztoolkit.log("[devEval] register failed", e);
  }
}
