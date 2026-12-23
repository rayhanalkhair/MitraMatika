// The PDF document (plan 2026-11-22-react-pdf, decisions 1 to 3 and 11): paper, key or solutions
// from the same ExportDocument the HTML preview and the Word file read.
import { Document, Page, Text, View, type DocumentProps } from "@react-pdf/renderer";
import "server-only";
import type { ReactElement } from "react";
import type { ExportDocument, ExportItem } from "../document-model";
import { DOCUMENT_TITLES, type DocumentKind } from "../render-html";
import { xmlSafe } from "../xml";
import {
  layoutFor,
  MARGIN_PT,
  PAGE_PT,
  type PdfContext,
  type PdfLayout,
} from "./context";
import { ensurePdfFonts, pdfFontFamily } from "./fonts";
import { essayKeyBlocks, keyTable } from "./key";
import { letterhead } from "./letterhead";
import {
  instructionsBox,
  keepsWhole,
  paperItem,
  type PlacedItem,
  sectionHeading,
  stimulusBlock,
  studentBlock,
  titleBlock,
} from "./paper";
import { endProbe, leadProbe, startProbe, topProbe, type SetLayout } from "./set-breaks";
import { solutionItem } from "./solutions";
import { BODY_PT, FLOW_PAGES } from "./styles";

export { PAGE_PT };
export type { PdfContext };

// No lineHeight here: a `fixed` Text with a `render` prop and a line height makes the layout
// produce an undefined height and the render throws (spike F5).
function footer(doc: ExportDocument): ReactElement {
  return (
    <Text
      key="footer"
      fixed
      style={{
        position: "absolute",
        bottom: MARGIN_PT.bottom / 2 - 5,
        left: 0,
        right: 0,
        textAlign: "center",
        fontSize: 10,
        fontFamily: pdfFontFamily(doc.page.font),
      }}
      render={({ pageNumber, totalPages }) =>
        `Halaman ${String(pageNumber)} dari ${String(totalPages)}`
      }
    />
  );
}

const present = (nodes: (ReactElement | null)[]): ReactElement[] =>
  nodes.filter((node): node is ReactElement => node !== null);

/** An empty node that reports the page it lands on (and, with `breakHere`, starts a page). */
function probe(
  key: string,
  sets: SetLayout | undefined,
  breakHere = false,
): ReactElement | null {
  if (!sets) return null;
  return (
    <View
      key={`probe-${key}`}
      break={breakHere}
      render={({ pageNumber }) => {
        // Called on every layout of the page; the last call has the final page number.
        sets.seen.set(key, pageNumber);
        return null;
      }}
    />
  );
}

/**
 * A set's stimulus and its questions, with what goes just before it (a section heading). The
 * stimulus is kept with the first question when a page holds those two. Whether the set starts on
 * a fresh page, and whether its heading goes with it, is decided from a measured layout
 * (`layOutSets`): probes around the set report its pages, and `sets.moves` breaks before the
 * heading or before the set on the next pass.
 */
function withStimulus(
  shared: PlacedItem | null,
  questions: PlacedItem[],
  lay: PdfLayout,
  lead: ReactElement[],
  unit: number,
  sets: SetLayout | undefined,
): ReactElement[] {
  const [first, ...rest] = questions;
  const nodes = (list: PlacedItem[]) => list.map((placed) => placed.node);
  const end = probe(endProbe(unit), sets);
  if (!shared) return present([...lead, ...nodes(questions), end]);
  const move = sets?.moves.get(unit);
  const top = probe(topProbe(unit), sets);
  const head =
    move !== "split" && keepsWhole(shared.heightPt + first.heightPt, lay)
      ? [
          <View key={`set-${String(first.node.key)}`} wrap={false}>
            {top}
            {shared.node}
            {first.node}
          </View>,
        ]
      : present([top, shared.node, first.node]);
  const before =
    lead.length > 0
      ? [probe(leadProbe(unit), sets, move === "withHeading"), ...lead]
      : [];
  const start = probe(startProbe(unit), sets, move === "alone");
  return present([...before, start, ...head, ...nodes(rest), end]);
}

/** The content of the document as groups of nodes; each group becomes one flow (one Page element). */
function body(
  doc: ExportDocument,
  kind: DocumentKind,
  ctx: PdfContext,
  flowPages: number,
  sets: SetLayout | undefined,
): ReactElement[][] {
  const lay = layoutFor(doc.page.paper, doc.page.font);
  const head: (ReactElement | null)[] = [
    letterhead(doc, ctx, lay),
    titleBlock(doc, kind, lay),
  ];
  if (kind === "key") {
    return [
      present([...head, keyTable(doc, ctx, lay), ...essayKeyBlocks(doc, ctx, lay)]),
    ];
  }
  if (kind === "paper") {
    head.push(studentBlock(doc, lay));
    if (doc.meta.instructionsMd !== null && doc.meta.instructionsMd !== "") {
      head.push(instructionsBox(doc.meta.instructionsMd, ctx, lay));
    }
  }
  const groups: ReactElement[][] = [present(head)];
  let current = groups[0];
  let flowPt = 0;
  let unit = 0;
  for (const [index, section] of doc.sections.entries()) {
    // The heading (and the section's instructions) travel with the first item: the cut is
    // decided for them together, so a heading is never the last thing of a flow.
    const heading = sectionHeading(section, index, ctx, lay);
    let pending = heading.nodes;
    let pendingPt = heading.heightPt;
    const place = (item: ExportItem) =>
      kind === "paper" ? paperItem(item, ctx, lay) : solutionItem(item, ctx, lay);
    for (let at = 0; at < section.items.length;) {
      const item = section.items[at];
      const shared = stimulusBlock(item, ctx, lay);
      // A set is placed as one: its stimulus hangs on the first question and names how many follow.
      const size = shared ? Math.max(1, item.stimulus?.questions ?? 1) : 1;
      const questions = section.items.slice(at, at + size).map(place);
      at += questions.length;
      const heightPt = questions.reduce(
        (sum, placed) => sum + placed.heightPt,
        shared?.heightPt ?? 0,
      );
      if (flowPt > 0 && flowPt + pendingPt + heightPt > flowPages * lay.contentHeight) {
        current = [];
        groups.push(current);
        flowPt = 0;
      }
      current.push(...withStimulus(shared, questions, lay, pending, unit, sets));
      unit += 1;
      flowPt += pendingPt + heightPt;
      pending = [];
      pendingPt = 0;
    }
    // A section without items still prints its heading.
    current.push(...pending);
    flowPt += pendingPt;
  }
  return groups;
}

/**
 * The document as a React-PDF tree. A plain function: it builds the whole tree (and fills
 * `ctx.warnings`) when called, so `renderToBuffer(ExportPdfDocument({ doc, kind, ctx }))` and the
 * element-tree tests read the same thing. Metadata has no personal data: no author, subject or
 * keywords (decision 11).
 */
export function ExportPdfDocument(props: {
  doc: ExportDocument;
  kind: DocumentKind;
  ctx: PdfContext;
  /** Pages of estimated height after which a flow is cut (default `FLOW_PAGES`; tests lower it). */
  flowPages?: number;
  /** One pass of the measured set layout (`layOutSets`); left out, nothing is measured. */
  sets?: SetLayout;
}): ReactElement<DocumentProps> {
  const { doc, kind, ctx } = props;
  ensurePdfFonts();
  const content = body(doc, kind, ctx, props.flowPages ?? FLOW_PAGES, props.sets);
  return (
    <Document
      title={xmlSafe(`${DOCUMENT_TITLES[kind]} - ${doc.meta.title}`)}
      creator="MitraMatika"
      producer="MitraMatika"
      language="id"
    >
      {content.map((group, index) => (
        <Page
          key={index}
          size={PAGE_PT[doc.page.paper]}
          style={{
            paddingTop: MARGIN_PT.top,
            paddingBottom: MARGIN_PT.bottom,
            paddingLeft: MARGIN_PT.left,
            paddingRight: MARGIN_PT.right,
            fontFamily: pdfFontFamily(doc.page.font),
            fontSize: BODY_PT,
          }}
        >
          {group}
          {footer(doc)}
        </Page>
      ))}
    </Document>
  );
}
