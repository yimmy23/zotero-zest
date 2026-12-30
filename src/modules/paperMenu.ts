import { getRating } from "../columns/rating";
import { resumePaper } from "../reading/resume";
import {
  effectiveStatus,
  getReadStatus,
  READ_STATUSES,
} from "../reading/status";
import { readingStore } from "../reading/store";
import { hueSwatch } from "../ui/hues";
import { menuIcon } from "../ui/icons";
import { statusSwatch } from "../ui/marks";
import type { MenuLines } from "../ui/popup";
import { hasReadableAttachment } from "../utils/items";
import { getString, type getLocaleID } from "../utils/locale";
import {
  clearReadingData,
  refreshDataFor,
  setRatingForAll,
  setStatusForAll,
} from "./bulk";

/**
 * What one does with the chosen papers: the same menu in the item list and in
 * the workbench. A command is written once here and drawn by whoever shows it.
 */
export interface PaperCommand {
  label: Parameters<typeof getLocaleID>[0];
  /** a picture that brings its own colours */
  image?: string;
  run?(papers: Zotero.Item[], win: Window): unknown;
  /** left out of the menu when it can't apply to this many papers */
  fits?(papers: Zotero.Item[]): boolean;
  enabled?(papers: Zotero.Item[]): boolean;
  /** ticked, as what the papers have now */
  checked?(papers: Zotero.Item[]): boolean;
  /** on or off by itself, not one of several */
  toggle?: boolean;
  /** opens to the side */
  menu?: PaperCommands;
}
export type PaperCommands = Array<PaperCommand | "separator">;

/** What each window does in its own way. */
export interface PaperPlace {
  notes(paper: Zotero.Item, win: Window): unknown;
  /** false while the form has nowhere to appear */
  hasNotes?(): boolean;
  compare?(win: Window): unknown;
  works?(win: Window): unknown;
  reveal?(paper: Zotero.Item): unknown;
}

const one = (papers: Zotero.Item[]) => papers.length === 1;
const several = (papers: Zotero.Item[]) => papers.length > 1;
const editable = (papers: Zotero.Item[]) =>
  papers.some((item) => item.isEditable());

const statusCommands: PaperCommands = [
  ...READ_STATUSES.map((status): PaperCommand => ({
    label:
      `status-menu-${status.toLowerCase().replace(/\s+/g, "-")}` as PaperCommand["label"],
    image: statusSwatch(status),
    run: (papers) => setStatusForAll(papers, status),
    enabled: editable,
    checked: (papers) =>
      papers.every((item) => effectiveStatus(item).status === status),
  })),
  "separator",
  {
    label: "status-menu-clear",
    run: (papers) => setStatusForAll(papers, null),
    enabled: (papers) =>
      editable(papers) && papers.some((item) => !!getReadStatus(item)),
  },
];

const ratingCommands: PaperCommands = [
  ...[5, 4, 3, 2, 1].map((stars): PaperCommand => ({
    label: `rating-menu-${stars}` as PaperCommand["label"],
    run: (papers) => setRatingForAll(papers, stars),
    enabled: editable,
    checked: (papers) => papers.every((item) => getRating(item) === stars),
  })),
  "separator",
  {
    label: "rating-menu-clear",
    run: (papers) => setRatingForAll(papers, 0),
    enabled: (papers) =>
      editable(papers) && papers.some((item) => !!getRating(item)),
  },
];

export function paperCommands(place: PaperPlace): PaperCommands {
  const { notes, hasNotes, compare, works, reveal } = place;
  const commands: PaperCommands = [
    {
      label: "menu-resume",
      image: menuIcon("open"),
      run: ([paper]) => resumePaper(paper),
      fits: one,
      enabled: ([paper]) => hasReadableAttachment(paper),
    },
    {
      label: "menu-notes",
      image: menuIcon("note"),
      run: ([paper], win) => notes(paper, win),
      fits: one,
      enabled: (papers) => editable(papers) && hasNotes?.() !== false,
    },
  ];
  if (compare)
    commands.push({
      label: "menu-compare",
      image: menuIcon("grid"),
      run: (_papers, win) => compare(win),
      fits: several,
    });
  if (works)
    commands.push({
      label: "menu-works",
      image: menuIcon("works"),
      run: (_papers, win) => works(win),
      fits: several,
    });
  if (reveal)
    commands.push({
      label: "menu-reveal",
      image: menuIcon("reveal"),
      run: ([paper]) => reveal(paper),
      fits: one,
    });
  commands.push(
    "separator",
    {
      label: "menu-status",
      image: statusSwatch("Read"),
      menu: statusCommands,
    },
    {
      label: "menu-rating",
      image: hueSwatch("gold", "star"),
      menu: ratingCommands,
    },
    "separator",
    {
      label: "menu-refresh",
      image: menuIcon("refresh"),
      run: refreshDataFor,
    },
    {
      label: "menu-clear-reading",
      image: menuIcon("trash"),
      run: clearReadingData,
      enabled: (papers) =>
        papers.some((item) => !!readingStore.getForItem(item)),
    },
  );
  return commands;
}

/** The commands as a menu for these papers. */
export const commandLines = (
  commands: PaperCommands,
  papers: Zotero.Item[],
  win: Window,
): MenuLines =>
  commands
    .filter(
      (command) => command === "separator" || (command.fits?.(papers) ?? true),
    )
    .map((command) =>
      command === "separator"
        ? command
        : {
            label: getString(command.label, "label"),
            image: command.image,
            type: command.checked && (command.toggle ? "checkbox" : "radio"),
            checked: command.checked?.(papers),
            disabled: command.enabled?.(papers) === false,
            run: () => command.run?.(papers, win),
            menu: command.menu && commandLines(command.menu, papers, win),
          },
    );
