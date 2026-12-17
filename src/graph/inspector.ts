import { getString } from "../utils/locale";
import { guard } from "../utils/guard";
import { iconButton } from "../ui/icons";
import type { Community } from "./communities";
import type { ZEdge, ZGraphData, ZNode } from "./build";

const id = (endpoint: ZEdge["source"]) =>
  typeof endpoint === "string" ? endpoint : endpoint.id;

function connected(data: ZGraphData, node: ZNode, compact: boolean) {
  const nodes = new Map(data.nodes.map((n) => [n.id, n]));
  const rows: Array<{ node: ZNode; edge: ZEdge }> = [];
  for (const edge of data.edges) {
    if (compact && edge.extra) continue;
    const a = id(edge.source),
      b = id(edge.target);
    const peer = nodes.get(a === node.id ? b : b === node.id ? a : "");
    if (peer) rows.push({ node: peer, edge });
  }
  return rows;
}

export function communityDescription(g: Community) {
  return getString(`graph-community-${g.kind}`, {
    args: { count: g.ids.length, support: g.support, label: g.label },
  });
}
export function communityHint(g: Community) {
  return getString("graph-community-open", {
    args: { info: communityDescription(g) },
  });
}

export function evidenceText(edge: ZEdge): string[] {
  const e = edge.evidence;
  if (!e) return [];
  return [
    e.manual ? getString("graph-saved") : "",
    e.tags.length
      ? getString("graph-shared-tags") + " · " + e.tags.join(", ")
      : "",
    e.authors.length
      ? getString("graph-shared-authors") + " · " + e.authors.join(", ")
      : "",
    e.collections.length
      ? getString("graph-shared-folders") + " · " + e.collections.join(", ")
      : "",
  ].filter(Boolean);
}

export function describeNode(data: ZGraphData, node: ZNode) {
  const text = node.title || node.label;
  if (!node.itemID) return text;
  const links = connected(data, node, true);
  if (data.mode === "mixed") {
    const pair = links.find((r) => r.node.kind === "center");
    if (pair) return [text, ...evidenceText(pair.edge)].join("\n");
  }
  const properties = links
    .filter((l) => !l.node.itemID)
    .map((l) => l.node.label);
  return properties.length ? [text, properties.join(", ")].join("\n") : text;
}

/** Lazy, bounded list. All item content is plain text, including rich Zotero titles. */
export function createInspector(
  doc: Document,
  actions: {
    focus: (n: ZNode) => void;
    open: (n: ZNode) => void;
    close: () => void;
    highlight?: (node: ZNode, pair?: ZEdge) => void;
  },
) {
  const panel = doc.createElement("aside");
  panel.className = "zest-graph-inspector";
  panel.hidden = true;
  panel.setAttribute("aria-label", getString("graph-details"));
  const label = (parent: HTMLElement, text: string, cls: string) => {
    const el = doc.createElement("div");
    el.className = cls;
    el.textContent = text;
    parent.appendChild(el);
  };
  const action = (
    parent: HTMLElement,
    text: string,
    cb: () => void,
    cls = "zest-graph-btn",
  ) => {
    const b = doc.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = text;
    b.addEventListener("click", guard("graph detail", cb));
    parent.appendChild(b);
    return b;
  };
  function render(
    data: ZGraphData,
    compact: boolean,
    subject?: ZNode,
    other?: ZNode,
    edge?: ZEdge,
    group?: Community,
  ) {
    panel.replaceChildren();
    panel.scrollTop = 0;
    panel.hidden = false;
    const top = doc.createElement("div");
    top.className = "zest-graph-inspector-top";
    panel.appendChild(top);
    if (other && subject)
      action(
        top,
        getString("graph-back"),
        () => {
          actions.highlight?.(subject);
          render(data, compact, subject);
        },
        "zest-graph-text-action",
      );
    else
      label(
        top,
        getString(
          subject?.kind === "center" ? "graph-center" : "graph-details",
        ),
        "",
      );
    const close = iconButton(
      doc,
      "close",
      getString("graph-details-close"),
      "zest-graph-btn zest-graph-close",
    );
    close.addEventListener("click", guard("close graph detail", actions.close));
    top.appendChild(close);
    const showPaper = (node: ZNode) => {
      label(panel, node.title || node.label, "zest-graph-paper-title");
      if (node.title && node.title !== node.label)
        label(panel, node.label, "zest-graph-byline");
    };
    const focus = (node: ZNode) => {
      const controls = doc.createElement("div");
      controls.className = "zest-graph-detail-controls";
      panel.appendChild(controls);
      if (!data.focus || node.kind !== "center")
        action(controls, getString("graph-menu-center"), () =>
          actions.focus(node),
        );
      action(controls, getString("graph-menu-open"), () => actions.open(node));
    };
    if (group && !subject) {
      const byId = new Map(data.nodes.map((n) => [n.id, n]));
      label(panel, communityDescription(group), "zest-graph-note");
      list(group.ids.map((id) => ({ node: byId.get(id)! })));
      return;
    }
    if (!subject) {
      label(
        panel,
        getString(
          data.mode === "mixed"
            ? "graph-mixed-info"
            : `graph-mode-${data.mode}-tip`,
        ),
        "zest-graph-note",
      );
      if (data.mode === "mixed")
        label(panel, getString("graph-legend"), "zest-graph-note");
      return;
    }
    showPaper(subject);
    if (edge && other) {
      showPaper(other);
      const reasons = evidenceText(edge);
      for (const reason of reasons) label(panel, reason, "zest-graph-reason");
      if (other.itemID) focus(other);
      return;
    }
    if (subject.itemID) focus(subject);
    const links = connected(data, subject, compact);
    if (!links.length) {
      label(panel, getString("graph-no-neighbor"), "zest-graph-note");
      return;
    }
    label(
      panel,
      (data.mode === "mixed" || data.mode === "related" || !subject.itemID
        ? getString("graph-connections")
        : getString(`graph-mode-${data.mode}`)) +
        " · " +
        links.length,
      "zest-graph-byline",
    );
    list(links, subject);
    function list(rows: Array<{ node: ZNode; edge?: ZEdge }>, current?: ZNode) {
      let offset = 0;
      function more() {
        const end = Math.min(rows.length, offset + 20);
        for (; offset < end; offset++) {
          const { node, edge } = rows[offset];
          const row = action(
            panel,
            node.title || node.label,
            () => {
              if (current && edge?.evidence) {
                actions.highlight?.(current, edge);
                render(data, compact, current, node, edge);
              } else {
                actions.highlight?.(node);
                render(data, compact, node);
              }
            },
            "zest-graph-detail-row",
          );
          const evidence = edge ? evidenceText(edge) : [];
          const note = [node.title ? node.label : "", evidence[0]]
            .filter(Boolean)
            .join(" · ");
          if (note) label(row, note, "zest-graph-byline");
        }
        if (offset < rows.length) {
          const button = action(
            panel,
            getString("graph-more"),
            () => {
              button.remove();
              more();
            },
            "zest-graph-text-action",
          );
        }
      }
      more();
    }
  }
  return { panel, render };
}
