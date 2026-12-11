import { Box, Typography } from '@mui/material';

import type { DressTagPrintRow } from './dressTagPrintHelpers';

import {
  formatTagCustomerName,
  formatTagDate,
} from './dressTagPrintHelpers';

import {
  THERMAL_TAG_HEIGHT_IN,
  THERMAL_TAG_META_FONT_IN,
  THERMAL_TAG_ORDER_FONT_IN,
  THERMAL_TAG_PADDING_IN,
  THERMAL_TAG_SERVICE_FONT_IN,
  THERMAL_TAG_TEXT_LINE_GAP_IN,
  THERMAL_TAG_WIDTH_IN,
  thermalIn,
} from './thermalTagLayout';

type Props = {
  rows: DressTagPrintRow[];
  loading?: boolean;
};

export default function GarmentTagPrintView({
  rows,
  loading = false,
}: Props) {
  if (loading) return null;

  return (
    <Box
      className="garment-tag-print-shell"
      sx={{
        display: 'block',
        width: '100%',
      }}
    >
      {rows.map((row, index) => (
        <TagCard
          key={row.tag.id}
          row={row}
          isLast={index === rows.length - 1}
        />
      ))}
    </Box>
  );
}

function TagCard({
  row,
  isLast,
}: {
  row: DressTagPrintRow;
  isLast: boolean;
}) {
  return (
    <Box
      className="garment-tag-print-card"
      sx={{
        width: THERMAL_TAG_WIDTH_IN,
        height: THERMAL_TAG_HEIGHT_IN,

        boxSizing: 'border-box',

        border: '1px solid',
        borderColor: 'grey.300',
        borderRadius: 0,

        p: thermalIn(THERMAL_TAG_PADDING_IN),

        mx: 'auto',

        bgcolor: 'common.white',

        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',

        /**
         * Center the complete dress tag group inside
         * the physical 1.5 × 2 inch label.
         */
        justifyContent: 'center',

        overflow: 'hidden',

        breakInside: 'avoid',
        pageBreakInside: 'avoid',

        breakAfter: isLast ? 'auto' : 'page',
        pageBreakAfter: isLast ? 'auto' : 'always',
      }}
    >
      <Box
        className="garment-tag-content"
        sx={{
          width: '100%',

          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',

          textAlign: 'center',

          boxSizing: 'border-box',
        }}
      >
        {/* TEXT */}
        <Box
          className="garment-tag-text"
          sx={{
            width: '100%',

            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',

            textAlign: 'center',

            gap: thermalIn(THERMAL_TAG_TEXT_LINE_GAP_IN),
          }}
        >
          <Typography
            component="div"
            sx={{
              width: '100%',
              textAlign: 'center',

              fontSize: thermalIn(THERMAL_TAG_ORDER_FONT_IN),
              fontWeight: 900,

              lineHeight: 1,
              m: 0,
            }}
          >
            {row.tag.orderNumber}
          </Typography>

          <Typography
            component="div"
            sx={{
              width: '100%',
              textAlign: 'center',

              fontSize: thermalIn(THERMAL_TAG_SERVICE_FONT_IN),
              fontWeight: 900,
              letterSpacing: '0.035em',

              lineHeight: 1,
              m: 0,
            }}
          >
            <Box component="span" sx={{ fontWeight: 950, mr: thermalIn(0.018) }}>
              {row.serviceLabel}
            </Box>
            {row.serviceSequence} OF {row.serviceTotal}
          </Typography>

          <Typography
            component="div"
            sx={{
              width: '100%',
              textAlign: 'center',

              fontSize: thermalIn(THERMAL_TAG_SERVICE_FONT_IN),
              fontWeight: 950,

              lineHeight: 1,
              m: 0,

              mt: thermalIn(0.004),
            }}
          >
            {row.garmentLabel.toUpperCase()} {row.garmentSequence} OF {row.garmentTotal}
          </Typography>

          <Typography
            component="div"
            sx={{
              width: '100%',
              textAlign: 'center',

              fontSize: thermalIn(THERMAL_TAG_META_FONT_IN),
              color: 'text.secondary',
              fontWeight: 700,

              lineHeight: 1,
              m: 0,

              mt: thermalIn(0.006),
            }}
          >
            {formatTagDate(row.tag.orderDate)}
          </Typography>

          <Typography
            component="div"
            sx={{
              width: '100%',
              textAlign: 'center',

              fontSize: thermalIn(THERMAL_TAG_META_FONT_IN),
              fontWeight: 900,

              lineHeight: 1,
              m: 0,

              mt: thermalIn(0.004),
            }}
          >
            {formatTagCustomerName(row.tag.customerName)}
          </Typography>
        </Box>

      </Box>
    </Box>
  );
}
