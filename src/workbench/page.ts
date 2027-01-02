import type { LibraryHost } from "../host/library";
import type { NoticeStack } from "../ui/notices";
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
  /** the one paper that is chosen, whichever page or list it was chosen in */
  paper: PaperChoice;
  /** the list is drawn: it takes the keyboard if nobody has it yet */
  arrived(): void;
  /** bring another page forward */
  show(page: PageID): void;
  close(): void;
}

export interface PaperChoice {
  current(): Zotero.Item | undefined;
  choose(item: Zotero.Item | undefined): void;
}

/** A page lives in its own panel.xhtml iframe and does nothing while hidden. */
export interface WorkbenchPage {
  refresh(): void;
  setActive(active: boolean): void;
  dispose(): void;
  /** where messages about what was done here appear */
  notices?: NoticeStack;
  /** a key pressed beside the page, in the sidebar */
  key?(event: KeyboardEvent): void;
  /** take the keyboard when the window opens */
  focus?(): void;
  /** the reader asked for the papers of a scope, not only for this page */
  scoped?(): void;
  /** the reader is back from another window */
  returned?(): void;
  /** another paper was chosen in the library */
  chosen?(): void;
}

export type PageID = "works" | "reading" | "synthesis" | "stats";
