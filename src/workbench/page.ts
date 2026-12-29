import type { LibraryHost } from "../host/library";

/** What every workbench page is given. */
export interface WorkbenchContext {
  /** the main window the workbench belongs to */
  host: Window;
  /** the library view it reads from; it can change while a page is open */
  library(): LibraryHost | undefined;
}

/** A page lives in its own panel.xhtml iframe and does nothing while hidden. */
export interface WorkbenchPage {
  refresh(): void;
  setActive(active: boolean): void;
  dispose(): void;
}

export type PageID = "works" | "reading" | "synthesis" | "stats";
