import type { PaperUse } from "../tags/uses";

export const USE_LABELS = {
  background: "notes-use-background",
  method: "notes-use-method",
  comparison: "notes-use-comparison",
  counterpoint: "notes-use-counterpoint",
  unused: "notes-use-unused",
} as const satisfies Record<PaperUse, string>;
