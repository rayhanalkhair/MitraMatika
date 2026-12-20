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

// A set estimated up to this many pages may still fit on one: the estimate runs 16 to 25 % high.
const SET_MAY_FIT_PAGES = 1.25;

/**
 * A set's stimulus and its questions: one unbreakable block when a page holds them all by the
 * estimate. A set that may still fit on one page asks react-pdf for its estimated room
 * (minPresenceAhead on an empty marker before it), so it starts on a fresh page when the rest of
 * the current one is too short; react-pdf never breaks at the top of a page, so nothing is cut
 * off, and the high estimate errs toward a fresh page. A longer set flows, its stimulus kept with
 * the first question when a page holds those two.
 */
function withStimulus(
  shared: PlacedItem | null,
  questions: PlacedItem[],
  lay: PdfLayout,
  /** What goes just before the set (a section heading): it moves with the set. */
  lead: { nodes: ReactElement[]; heightPt: number } = { nodes: [], heightPt: 0 },
): ReactElement[] {
  const [first, ...rest] = questions;
  const nodes = (list: PlacedItem[]) => list.map((placed) => placed.node);
  if (!shared) return [...lead.nodes, ...nodes(questions)];
  const block = (list: PlacedItem[]) => (
    <View key={`set-${String(first.node.key)}`} wrap={false}>
      {shared.node}
      {nodes(list)}
    </View>
  );
  const total = questions.reduce((sum, placed) => sum + placed.heightPt, shared.heightPt);
  if (rest.length > 0 && keepsWhole(total, lay)) return [...lead.nodes, block(questions)];
  const head = keepsWhole(shared.heightPt + first.heightPt, lay)
    ? [block([first])]
    : [shared.node, first.node];
  if (rest.length === 0 || total > SET_MAY_FIT_PAGES * lay.contentHeight) {
    return [...lead.nodes, ...head, ...nodes(rest)];
  }
  // An empty marker before the set (and its heading) asks for their room after it on the same
  // page; it cannot split, so react-pdf breaks before it when the rest of the page is too short.
  return [
    <View
      key={`set-start-${String(first.node.key)}`}
      minPresenceAhead={Math.min(total + lead.heightPt, lay.contentHeight)}
    />,
    ...lead.nodes,
    ...head,
    ...nodes(rest),
  ];
}

/** The content of the document as groups of nodes; each group becomes one flow (one Page element). */
function body(
  doc: ExportDocument,
  kind: DocumentKind,
  ctx: PdfContext,
  flowPages: number,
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
      current.push(
        ...withStimulus(shared, questions, lay, { nodes: pending, heightPt: pendingPt }),
      );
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
}): ReactElement<DocumentProps> {
  const { doc, kind, ctx } = props;
  ensurePdfFonts();
  const content = body(doc, kind, ctx, props.flowPages ?? FLOW_PAGES);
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
