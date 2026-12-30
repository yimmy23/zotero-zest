import type { LibraryHost } from "../host/library";
import type { ScopeSource } from "./scope";

/** What every workbench page is given. */
export interface WorkbenchContext {
  /** the main window the workbench belongs to */
  host: Window;
  /** the library view it reads from; it can change while a page is open */
  library(): LibraryHost | undefined;
  /** the papers chosen in the sidebar; `refresh` is called when they change */
  scope: ScopeSource;
  /** widen the scope to the whole library */
  wholeLibrary(): void;
  /** bring another page forward */
  show(page: PageID): void;
}

/** A page lives in its own panel.xhtml iframe and does nothing while hidden. */
export interface WorkbenchPage {
  refresh(): void;
  setActive(active: boolean): void;
  dispose(): void;
}

export type PageID = "works" | "reading" | "synthesis" | "stats";
