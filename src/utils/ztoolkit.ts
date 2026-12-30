import {
  BasicTool,
  FilePickerHelper,
  ProgressWindowHelper,
  makeHelperTool,
} from "zotero-plugin-toolkit";
import { config } from "../../package.json";

/**
 * The three things Zest takes from the toolkit: log, messages, file picker.
 * None of them registers anything with Zotero, so there is nothing to undo.
 */
export function createZToolkit() {
  const base = new BasicTool();
  base.basicOptions.api.pluginID = config.addonID;
  Object.assign(base.basicOptions.log, {
    prefix: `[${config.addonName}]`,
    disableConsole: __env__ !== "development",
  });

  const ProgressWindow = makeHelperTool(ProgressWindowHelper, base);
  const favicon = `chrome://${config.addonRef}/content/icons/favicon.png`;
  ProgressWindow.setIconURI("default", favicon);

  return Object.assign(base, {
    ProgressWindow,
    FilePicker: makeHelperTool(FilePickerHelper, base),
  });
}
