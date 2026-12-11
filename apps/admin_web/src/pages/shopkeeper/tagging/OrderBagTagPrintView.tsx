import { Box, Typography } from '@mui/material';
import type { OrderBagTag } from './orderBagTagTypes';
import {
  formatTagCustomerName,
  formatTagDate,
} from './dressTagPrintHelpers';
import type { BagTagServiceSummaryRow } from './dressTagPrintHelpers';

import {
  THERMAL_TAG_BAG_FONT_IN,
  THERMAL_TAG_HEIGHT_IN,
  THERMAL_TAG_MIC_FONT_IN,
  THERMAL_TAG_META_FONT_IN,
  THERMAL_TAG_ORDER_FONT_IN,
  THERMAL_TAG_PADDING_IN,
  THERMAL_TAG_SERVICE_FONT_IN,
  THERMAL_TAG_TEXT_LINE_GAP_IN,
  THERMAL_TAG_WIDTH_IN,
  thermalIn,
} from './thermalTagLayout';

type Props = {
  tags: OrderBagTag[];
  totalBags: number;
  serviceSummaryRows: BagTagServiceSummaryRow[];
  loading?: boolean;
};

export default function OrderBagTagPrintView({
  tags,
  totalBags,
  serviceSummaryRows,
  loading = false,
}: Props) {
  const activeTags = tags.filter((tag) => tag.tagStatus === 'active');

  if (loading) return null;

  return (
    <Box
      className="bag-tag-print-shell"
      sx={{
        display: 'block',
        width: '100%',
      }}
    >
      {activeTags.map((tag, index) => (
        <BagCard
          key={tag.id}
          tag={tag}
          totalBags={totalBags}
          serviceSummaryRows={serviceSummaryRows}
          isLast={index === activeTags.length - 1}
        />
      ))}
    </Box>
  );
}

function BagCard({
  tag,
  totalBags,
  serviceSummaryRows,
  isLast,
}: {
  tag: OrderBagTag;
  totalBags: number;
  serviceSummaryRows: BagTagServiceSummaryRow[];
  isLast: boolean;
}) {
  return (
    <Box
      className="bag-tag-print-card"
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
         * Center the COMPLETE tag content as one unit.
         * Individual lines no longer position themselves.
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
        className="bag-tag-content"
        sx={{
          width: '100%',

          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',

          textAlign: 'center',

          boxSizing: 'border-box',
        }}
      >
        {/* TEXT STACK */}
        <Box
          className="bag-tag-text"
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
              fontSize: thermalIn(THERMAL_TAG_MIC_FONT_IN),
              fontWeight: 900,
              letterSpacing: '0.08em',
              color: 'text.secondary',
              lineHeight: 1,
              m: 0,
            }}
          >
            MIC LAUNDRY
          </Typography>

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
            {tag.orderNumber}
          </Typography>

          <Typography
            component="div"
            sx={{
              width: '100%',
              textAlign: 'center',
              fontSize: thermalIn(THERMAL_TAG_META_FONT_IN),
              fontWeight: 700,
              lineHeight: 1,
              m: 0,
            }}
          >
            {formatTagDate(tag.orderDate)}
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
            }}
          >
            {formatTagCustomerName(tag.customerName)}
          </Typography>

          <Box
            className="bag-tag-services"
            sx={{
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: thermalIn(0.004),
              mt: thermalIn(0.008),
            }}
          >
            {serviceSummaryRows.map((row) => (
              <Typography
                component="div"
                key={row.serviceLabel}
                sx={{
                  width: '100%',
                  textAlign: 'center',
                  fontSize: thermalIn(THERMAL_TAG_SERVICE_FONT_IN),
                  fontWeight: 800,
                  color: 'text.secondary',
                  lineHeight: 1,
                  m: 0,
                }}
              >
                {row.serviceLabel} {row.pieceCount}
              </Typography>
            ))}
          </Box>

          <Typography
            component="div"
            sx={{
              width: '100%',
              textAlign: 'center',
              fontSize: thermalIn(THERMAL_TAG_BAG_FONT_IN),
              fontWeight: 900,
              color: 'primary.main',
              lineHeight: 1,
              m: 0,
              mt: thermalIn(0.008),
            }}
          >
            BAG {tag.bagNumber} OF {totalBags}
          </Typography>
        </Box>

      </Box>
    </Box>
  );
}
