export const THERMAL_TAG_WIDTH_IN = '1.5in';
export const THERMAL_TAG_HEIGHT_IN = '2in';

export const THERMAL_TAG_WIDTH_PT = 108;
export const THERMAL_TAG_HEIGHT_PT = 144;

/**
 * Physical dimensions.
 * These numeric values represent INCHES.
 * React/MUI must use thermalIn(...) before assigning them to sx.
 */
export const THERMAL_TAG_PADDING_IN = 0.05;

export const THERMAL_TAG_QR_RESERVED_SIZE_IN = 0.78;

export const THERMAL_TAG_BAG_QR_TOP_GAP_IN = 0.07;
export const THERMAL_TAG_DRESS_QR_TOP_GAP_IN = 0.09;

export const THERMAL_TAG_TEXT_LINE_GAP_IN = 0.008;

/**
 * Compact typography chosen to fit reliably inside a true
 * 1.5in × 2in thermal tag.
 */
export const THERMAL_TAG_MIC_FONT_IN = 0.085;
export const THERMAL_TAG_ORDER_FONT_IN = 0.19;
export const THERMAL_TAG_META_FONT_IN = 0.09;
export const THERMAL_TAG_SERVICE_FONT_IN = 0.09;
export const THERMAL_TAG_BAG_FONT_IN = 0.1;

export const THERMAL_TAG_INNER_WIDTH_IN = '1.40in';
export const THERMAL_TAG_INNER_WIDTH_PT = 100.8;

export const THERMAL_TAG_PAGE_MARGIN_PT = 0;

/**
 * Kept only for compatibility if another file still imports them.
 * QR positioning must NOT depend on these fixed section heights.
 */
export const THERMAL_TAG_BAG_TEXT_SECTION_IN = 0;
export const THERMAL_TAG_DRESS_TEXT_SECTION_IN = 0;

/**
 * IMPORTANT:
 * MUI sx numeric sizing/spacing values are not physical inches.
 * Always convert physical measurements through this helper.
 */
export function thermalIn(value: number): string {
  return `${value}in`;
}
