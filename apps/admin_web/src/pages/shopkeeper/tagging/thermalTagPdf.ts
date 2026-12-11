import type {
  DressTagPrintRow,
  BagTagServiceSummaryRow,
} from './dressTagPrintHelpers';

import type { OrderBagTag } from './orderBagTagTypes';

import {
  THERMAL_TAG_BAG_FONT_IN,
  THERMAL_TAG_HEIGHT_PT,
  THERMAL_TAG_INNER_WIDTH_PT,
  THERMAL_TAG_MIC_FONT_IN,
  THERMAL_TAG_META_FONT_IN,
  THERMAL_TAG_ORDER_FONT_IN,
  THERMAL_TAG_PADDING_IN,
  THERMAL_TAG_SERVICE_FONT_IN,
  THERMAL_TAG_TEXT_LINE_GAP_IN,
  THERMAL_TAG_WIDTH_PT,
} from './thermalTagLayout';

/* =========================================================
   PHYSICAL TAG GEOMETRY
   ========================================================= */

const PAGE_WIDTH_PT = THERMAL_TAG_WIDTH_PT; // 108pt = 1.5in
const PAGE_HEIGHT_PT = THERMAL_TAG_HEIGHT_PT; // 144pt = 2in

const PAGE_CENTER_X = PAGE_WIDTH_PT / 2;

const TAG_MARGIN_PT = inchesToPoints(THERMAL_TAG_PADDING_IN);

const INNER_WIDTH_PT = THERMAL_TAG_INNER_WIDTH_PT;

const MAX_TEXT_WIDTH_PT = Math.min(
  INNER_WIDTH_PT,
  PAGE_WIDTH_PT - TAG_MARGIN_PT * 2,
);

const DEFAULT_LINE_GAP_PT = Math.max(
  0.5,
  inchesToPoints(THERMAL_TAG_TEXT_LINE_GAP_IN),
);

/* =========================================================
   PDF COLORS
   ========================================================= */

const COLOR_DARK: PdfColor = [0, 0, 0];
const COLOR_META: PdfColor = [0, 0, 0];
const COLOR_SERVICE: PdfColor = [0, 0, 0];
const COLOR_BRAND: PdfColor = [0, 0, 0];
const COLOR_BAG: PdfColor = [0, 0, 0];

/* =========================================================
   TYPES
   ========================================================= */

type BuildThermalTagPdfInput = {
  bagTags: OrderBagTag[];
  totalBags: number;
  serviceSummaryRows: BagTagServiceSummaryRow[];
  dressRows: DressTagPrintRow[];
  includeBagTags?: boolean;
};

type PdfColor = [number, number, number];

type PdfPageCommandBuilder = {
  add: (command: string) => void;
};

type PreparedTextLine = {
  text: string;
  fontSize: number;
  bold: boolean;
  color: PdfColor;
  gapAfter: number;
};

/* =========================================================
   PUBLIC ENTRY
   ========================================================= */

export function openThermalTagPdfPreview(
  input: BuildThermalTagPdfInput,
) {
  const blob = buildThermalTagPdfBlob(input);

  const objectUrl = URL.createObjectURL(blob);

  const pdfWindow = window.open(
    objectUrl,
    '_blank',
    'noopener,noreferrer',
  );

  if (!pdfWindow) {
    URL.revokeObjectURL(objectUrl);
    return false;
  }

  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 60_000);

  return true;
}

/* =========================================================
   BUILD COMPLETE PDF
   ========================================================= */

function buildThermalTagPdfBlob(
  input: BuildThermalTagPdfInput,
) {
  const pages: string[] = [];

  if (input.includeBagTags) {
    input.bagTags.forEach((tag) => {
      pages.push(
        buildBagPageContent({
          bagTag: tag,
          totalBags: input.totalBags,
          serviceSummaryRows: input.serviceSummaryRows,
        }),
      );
    });
  }

  /*
   * DRESS TAGS AFTER BAG TAGS
   */
  input.dressRows.forEach((row) => {
    pages.push(buildDressPageContent(row));
  });

  return new Blob(
    [buildPdfDocument(pages)],
    {
      type: 'application/pdf',
    },
  );
}

/* =========================================================
   BAG TAG
   ========================================================= */

function buildBagPageContent({
  bagTag,
  totalBags,
  serviceSummaryRows,
}: {
  bagTag: OrderBagTag;
  totalBags: number;
  serviceSummaryRows: BagTagServiceSummaryRow[];
}) {
  const commands = createPageCommandBuilder();

  drawPageBorder(commands);

  /*
   * Prepare all tag text as one compact block.
   */

  const lines: PreparedTextLine[] = [];

  lines.push(
    prepareTextLine(
      'MIC LAUNDRY',
      inchesToPoints(THERMAL_TAG_MIC_FONT_IN),
      true,
      COLOR_BRAND,
      1.6,
    ),
  );

  lines.push(
    prepareTextLine(
      bagTag.orderNumber,
      inchesToPoints(THERMAL_TAG_ORDER_FONT_IN),
      true,
      COLOR_DARK,
      0.9,
    ),
  );

  lines.push(
    prepareTextLine(
      formatTagDateForPdf(bagTag.orderDate),
      inchesToPoints(THERMAL_TAG_META_FONT_IN),
      false,
      COLOR_META,
      0.7,
    ),
  );

  lines.push(
    prepareTextLine(
      formatPdfCustomerName(bagTag.customerName),
      inchesToPoints(THERMAL_TAG_META_FONT_IN),
      true,
      COLOR_DARK,
      1.3,
    ),
  );

  serviceSummaryRows.forEach((row, index) => {
    const isLastService =
      index === serviceSummaryRows.length - 1;

    lines.push(
      prepareTextLine(
        `${row.serviceLabel} ${row.pieceCount}`,
        inchesToPoints(THERMAL_TAG_SERVICE_FONT_IN),
        true,
        COLOR_SERVICE,
        isLastService ? 1.4 : 0.4,
      ),
    );
  });

  lines.push(
    prepareTextLine(
      `BAG ${bagTag.bagNumber} OF ${totalBags}`,
      inchesToPoints(THERMAL_TAG_BAG_FONT_IN),
      true,
      COLOR_BAG,
      0,
    ),
  );

  /*
   * Content is treated as one vertically centered text block.
   */

  const textHeight = calculateTextBlockHeight(lines);

  const startTop = calculateCenteredContentTop(textHeight);

  drawTextBlock(
    commands,
    lines,
    startTop,
  );

  return commands.commands.join('\n');
}

/* =========================================================
   DRESS TAG
   ========================================================= */

function buildDressPageContent(
  row: DressTagPrintRow,
) {
  const commands = createPageCommandBuilder();

  drawPageBorder(commands);

  /*
   * Exact approved dress content:
   *
   * ORDER ID
   * OVERALL PIECE SEQUENCE
   * GARMENT SEQUENCE
   * DATE
   * CUSTOMER
   */

  const lines: PreparedTextLine[] = [
    prepareTextLine(
      row.tag.orderNumber,
      inchesToPoints(THERMAL_TAG_ORDER_FONT_IN),
      true,
      COLOR_DARK,
      0.9,
    ),

    prepareTextLine(
      `${row.serviceLabel}  ${row.serviceSequence} OF ${row.serviceTotal}`,
      inchesToPoints(THERMAL_TAG_SERVICE_FONT_IN),
      true,
      COLOR_SERVICE,
      0.8,
    ),

    prepareTextLine(
      `${row.garmentLabel.toUpperCase()} ${row.garmentSequence} OF ${row.garmentTotal}`,
      inchesToPoints(THERMAL_TAG_SERVICE_FONT_IN),
      true,
      COLOR_SERVICE,
      1.4,
    ),

    prepareTextLine(
      formatTagDateForPdf(row.tag.orderDate),
      inchesToPoints(THERMAL_TAG_META_FONT_IN),
      false,
      COLOR_META,
      0.7,
    ),

    prepareTextLine(
      formatPdfCustomerName(row.tag.customerName),
      inchesToPoints(THERMAL_TAG_META_FONT_IN),
      true,
      COLOR_DARK,
      0,
    ),
  ];

  const textHeight = calculateTextBlockHeight(lines);

  const startTop = calculateCenteredContentTop(textHeight);

  drawTextBlock(
    commands,
    lines,
    startTop,
  );

  return commands.commands.join('\n');
}

/* =========================================================
   TEXT PREPARATION
   ========================================================= */

function prepareTextLine(
  value: string,
  requestedFontSize: number,
  bold: boolean,
  color: PdfColor,
  gapAfter: number,
): PreparedTextLine {
  const text = sanitizePdfText(value);

  const fittedFontSize = fitFontSize(
    text,
    requestedFontSize,
    bold,
  );

  return {
    text,
    fontSize: fittedFontSize,
    bold,
    color,
    gapAfter,
  };
}

function calculateTextBlockHeight(
  lines: PreparedTextLine[],
) {
  let total = 0;

  lines.forEach((line, index) => {
    if (!line.text) return;

    total += line.fontSize;

    /*
     * Add small default line rhythm.
     */

    if (index < lines.length - 1) {
      total += DEFAULT_LINE_GAP_PT;
    }

    total += line.gapAfter;
  });

  return total;
}

/* =========================================================
   VERTICAL CENTERING
   ========================================================= */

function calculateCenteredContentTop(
  contentHeight: number,
) {
  const usableHeight =
    PAGE_HEIGHT_PT -
    TAG_MARGIN_PT * 2;

  /*
   * Center the COMPLETE content group:
   *
   * TEXT + GAP + QR
   *
   * rather than centering text and QR separately.
   */

  const centeredTop =
    TAG_MARGIN_PT +
    Math.max(
      0,
      (usableHeight - contentHeight) / 2,
    );

  return centeredTop;
}

/* =========================================================
   DRAW TEXT BLOCK
   ========================================================= */

function drawTextBlock(
  commands: PdfPageCommandBuilder,
  lines: PreparedTextLine[],
  startTop: number,
) {
  let cursorTop = startTop;

  lines.forEach((line, index) => {
    if (!line.text) return;

    drawCenteredText(
      commands,
      line.text,
      cursorTop,
      line.fontSize,
      {
        bold: line.bold,
        color: line.color,
      },
    );

    cursorTop += line.fontSize;

    if (index < lines.length - 1) {
      cursorTop += DEFAULT_LINE_GAP_PT;
    }

    cursorTop += line.gapAfter;
  });

  return cursorTop;
}

/* =========================================================
   PAGE BORDER
   ========================================================= */

function drawPageBorder(
  commands: PdfPageCommandBuilder,
) {
  commands.add('0.7 w');
  commands.add('0 0 0 RG');

  commands.add(
    `0 0 ${formatNumber(PAGE_WIDTH_PT)} ${formatNumber(
      PAGE_HEIGHT_PT,
    )} re S`,
  );
}

/* =========================================================
   CENTERED PDF TEXT
   ========================================================= */

function drawCenteredText(
  commands: PdfPageCommandBuilder,
  value: string,
  topOffset: number,
  fontSize: number,
  options: {
    bold: boolean;
    color: PdfColor;
  },
) {
  const text = sanitizePdfText(value);

  if (!text) {
    return topOffset;
  }

  const fittedFontSize = fitFontSize(
    text,
    fontSize,
    options.bold,
  );

  /*
   * Use Helvetica glyph width estimates instead of:
   *
   * text.length * constant
   *
   * This produces substantially better visual centering.
   */

  const textWidth = Math.min(
    MAX_TEXT_WIDTH_PT,
    estimateTextWidth(
      text,
      fittedFontSize,
      options.bold,
    ),
  );

  const leftOffset =
    PAGE_CENTER_X -
    textWidth / 2;

  /*
   * Keep topOffset as true top-flow position.
   */

  const baseline =
    PAGE_HEIGHT_PT -
    topOffset -
    fittedFontSize * 0.82;

  const fontName =
    options.bold ? 'F2' : 'F1';

  commands.add(
    `BT /${fontName} ${formatNumber(
      fittedFontSize,
    )} Tf ${rgbCommand(
      options.color,
    )} 1 0 0 1 ${formatNumber(
      leftOffset,
    )} ${formatNumber(
      baseline,
    )} Tm (${escapePdfString(
      text,
    )}) Tj ET`,
  );

  return topOffset + fittedFontSize;
}

/* =========================================================
   FONT FITTING
   ========================================================= */

function fitFontSize(
  text: string,
  fontSize: number,
  bold: boolean,
) {
  if (!text) return fontSize;

  const width = estimateTextWidth(
    text,
    fontSize,
    bold,
  );

  if (width <= MAX_TEXT_WIDTH_PT) {
    return fontSize;
  }

  const nextSize =
    (fontSize * MAX_TEXT_WIDTH_PT) /
    width;

  return Math.max(
    5.2,
    nextSize,
  );
}

/* =========================================================
   HELVETICA WIDTH ESTIMATION
   ========================================================= */

/*
 * Standard Helvetica widths are approximately expressed
 * in 1/1000 em units.
 *
 * This is far more accurate for center alignment than
 * text.length × 0.55.
 */

function estimateTextWidth(
  text: string,
  fontSize: number,
  bold: boolean,
) {
  let units = 0;

  for (const character of text) {
    units += getHelveticaCharacterWidth(
      character,
      bold,
    );
  }

  return (
    (units / 1000) *
    fontSize
  );
}

function getHelveticaCharacterWidth(
  character: string,
  bold: boolean,
) {
  if (character === ' ') {
    return 278;
  }

  /*
   * Numbers are approximately equal width in Helvetica.
   */

  if (/[0-9]/.test(character)) {
    return 556;
  }

  /*
   * Uppercase letters used heavily by your tag:
   * MIC LAUNDRY
   * OWNER
   * TN-I0119
   * BAG
   * DC
   */

  const uppercase: Record<string, number> = {
    A: 667,
    B: 667,
    C: 722,
    D: 722,
    E: 667,
    F: 611,
    G: 778,
    H: 722,
    I: 278,
    J: 500,
    K: 667,
    L: 556,
    M: 833,
    N: 722,
    O: 778,
    P: 667,
    Q: 778,
    R: 722,
    S: 667,
    T: 611,
    U: 722,
    V: 667,
    W: 944,
    X: 667,
    Y: 667,
    Z: 611,
  };

  if (uppercase[character]) {
    return bold
      ? uppercase[character] * 1.015
      : uppercase[character];
  }

  const lowercase: Record<string, number> = {
    a: 556,
    b: 556,
    c: 500,
    d: 556,
    e: 556,
    f: 278,
    g: 556,
    h: 556,
    i: 222,
    j: 222,
    k: 500,
    l: 222,
    m: 833,
    n: 556,
    o: 556,
    p: 556,
    q: 556,
    r: 333,
    s: 500,
    t: 278,
    u: 556,
    v: 500,
    w: 722,
    x: 500,
    y: 500,
    z: 500,
  };

  if (lowercase[character]) {
    return bold
      ? lowercase[character] * 1.015
      : lowercase[character];
  }

  const punctuation: Record<string, number> = {
    '-': 333,
    '/': 278,
    '.': 278,
    ',': 278,
    ':': 278,
    ';': 278,
    '(': 333,
    ')': 333,
    '&': 667,
    '_': 556,
  };

  if (punctuation[character]) {
    return punctuation[character];
  }

  return bold
    ? 564
    : 556;
}

/* =========================================================
   COLOR HELPERS
   ========================================================= */

function rgbCommand(
  [red, green, blue]: PdfColor,
) {
  return `${formatColor(
    red,
  )} ${formatColor(
    green,
  )} ${formatColor(
    blue,
  )} rg`;
}

function formatColor(value: number) {
  return Number(
    value / 255,
  ).toFixed(3);
}

/* =========================================================
   NUMBER FORMATTING
   ========================================================= */

function formatNumber(value: number) {
  return Number(value)
    .toFixed(2)
    .replace(/\.00$/, '');
}

/* =========================================================
   TEXT SANITIZATION
   ========================================================= */

function sanitizePdfText(
  value: string,
) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '');
}

function escapePdfString(
  value: string,
) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/* =========================================================
   DATE
   ========================================================= */

function formatTagDateForPdf(
  value: string,
) {
  const trimmed = String(
    value ?? '',
  ).trim();

  if (!trimmed) {
    return '';
  }

  const isoMatch =
    /^(\d{4})-(\d{2})-(\d{2})$/.exec(
      trimmed,
    );

  if (isoMatch) {
    const [, year, month, day] =
      isoMatch;

    return `${day}/${month}/${year}`;
  }

  return trimmed;
}

/* =========================================================
   CUSTOMER
   ========================================================= */

function formatPdfCustomerName(
  value: string,
) {
  return String(value ?? '')
    .trim()
    .toUpperCase();
}

/* =========================================================
   COMMAND BUILDER
   ========================================================= */

function createPageCommandBuilder():
  PdfPageCommandBuilder & {
    commands: string[];
  } {
  const commands: string[] = [];

  return {
    commands,

    add(command: string) {
      commands.push(command);
    },
  };
}

/* =========================================================
   DIMENSIONS
   ========================================================= */

function inchesToPoints(
  value: number,
) {
  return value * 72;
}

/* =========================================================
   PDF DOCUMENT CREATION
   ========================================================= */

function buildPdfDocument(
  pageContents: string[],
) {
  const objects: string[] = [];

  const pagesObjectId = 2;
  const fontRegularObjectId = 3;
  const fontBoldObjectId = 4;

  const pageObjectIds =
    pageContents.map(
      (_, index) =>
        5 + index * 2 + 1,
    );

  const contentObjectIds =
    pageContents.map(
      (_, index) =>
        5 + index * 2,
    );

  objects[1] =
    '<< /Type /Catalog /Pages 2 0 R >>';

  objects[2] =
    `<< /Type /Pages /Kids [` +
    `${pageObjectIds
      .map((id) => `${id} 0 R`)
      .join(' ')}] ` +
    `/Count ${pageContents.length} >>`;

  objects[3] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';

  objects[4] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';

  pageContents.forEach(
    (content, index) => {
      const contentObjectId =
        contentObjectIds[index];

      const pageObjectId =
        pageObjectIds[index];

      objects[contentObjectId] =
        `<< /Length ${content.length} >>\n` +
        `stream\n` +
        `${content}\n` +
        `endstream`;

      objects[pageObjectId] =
        `<< /Type /Page ` +
        `/Parent ${pagesObjectId} 0 R ` +
        `/MediaBox [0 0 ${PAGE_WIDTH_PT} ${PAGE_HEIGHT_PT}] ` +
        `/Resources << /Font << ` +
        `/F1 ${fontRegularObjectId} 0 R ` +
        `/F2 ${fontBoldObjectId} 0 R ` +
        `>> >> ` +
        `/Contents ${contentObjectId} 0 R >>`;
    },
  );

  let pdf = '%PDF-1.4\n';

  const offsets: number[] = [0];

  for (
    let objectId = 1;
    objectId < objects.length;
    objectId += 1
  ) {
    const body = objects[objectId];

    if (!body) {
      continue;
    }

    offsets[objectId] =
      pdf.length;

    pdf +=
      `${objectId} 0 obj\n` +
      `${body}\n` +
      `endobj\n`;
  }

  const xrefStart =
    pdf.length;

  const objectCount =
    objects.length;

  pdf +=
    `xref\n0 ${objectCount}\n`;

  pdf +=
    '0000000000 65535 f \n';

  for (
    let objectId = 1;
    objectId < objectCount;
    objectId += 1
  ) {
    const offset =
      offsets[objectId] ?? 0;

    pdf +=
      `${String(offset).padStart(
        10,
        '0',
      )} 00000 n \n`;
  }

  pdf +=
    `trailer\n` +
    `<< /Size ${objectCount} /Root 1 0 R >>\n` +
    `startxref\n` +
    `${xrefStart}\n` +
    `%%EOF`;

  return pdf;
}
