import { useMemo, useState } from 'react';
import { Box, Chip, Grid, Paper, Stack, Typography } from '@mui/material';
import BarChartRoundedIcon from '@mui/icons-material/BarChartRounded';
import ShowChartRoundedIcon from '@mui/icons-material/ShowChartRounded';
import PieChartRoundedIcon from '@mui/icons-material/PieChartRounded';
import EqualizerRoundedIcon from '@mui/icons-material/EqualizerRounded';
import { formatPaiseInr } from './pnlEngine';

export type PnlChartItem = {
  id: string;
  date: string;
  branchName: string;
  subType: string;
  incomePaise: number;
  expensePaise: number;
};

type Props = {
  items: PnlChartItem[];
  categoryLabel: string;
};

const PIE_COLORS = [
  '#0f766e',
  '#2563eb',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#475569',
];

function formatCompactInr(paise: number): string {
  const inr = paise / 100;
  const abs = Math.abs(inr);
  const sign = inr < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}K`;
  return `${sign}₹${Math.round(abs)}`;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArcSlice(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const sweep = endAngle - startAngle;
  if (sweep >= 359.99) {
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`;
  }
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = sweep <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

export default function PnlChartsSection({ items, categoryLabel }: Props) {
  const [hoveredBranch, setHoveredBranch] = useState<string | null>(null);
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);
  const [hoveredBin, setHoveredBin] = useState<string | null>(null);

  // 1. Bar Chart data: Branch-wise Income vs Expense
  const branchData = useMemo(() => {
    const map = new Map<string, { branch: string; income: number; expense: number }>();
    for (const item of items) {
      const key = item.branchName || 'Unassigned';
      const cur = map.get(key) ?? { branch: key, income: 0, expense: 0 };
      cur.income += item.incomePaise;
      cur.expense += item.expensePaise;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.income + b.expense - (a.income + a.expense));
  }, [items]);

  // 2. Line Chart data: Daily Income, Expense & Net Profit
  const dailyData = useMemo(() => {
    const map = new Map<string, { date: string; income: number; expense: number; profit: number }>();
    for (const item of items) {
      if (!item.date) continue;
      const cur = map.get(item.date) ?? { date: item.date, income: 0, expense: 0, profit: 0 };
      cur.income += item.incomePaise;
      cur.expense += item.expensePaise;
      cur.profit = cur.income - cur.expense;
      map.set(item.date, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [items]);

  // 3. Pie Chart data: Breakdown by Expense Type (or Income vs Expense if no expenses)
  const pieData = useMemo(() => {
    const expenseMap = new Map<string, number>();
    let totalExp = 0;
    let totalInc = 0;
    for (const item of items) {
      if (item.expensePaise > 0) {
        totalExp += item.expensePaise;
        const label = item.subType || 'Others';
        expenseMap.set(label, (expenseMap.get(label) ?? 0) + item.expensePaise);
      }
      if (item.incomePaise > 0) {
        totalInc += item.incomePaise;
      }
    }
    if (totalExp > 0) {
      const slices = Array.from(expenseMap.entries())
        .map(([label, value]) => ({ label, value }))
        .sort((a, b) => b.value - a.value);
      return { title: `${categoryLabel} Expense Breakdown`, total: totalExp, slices };
    }
    if (totalInc > 0) {
      return {
        title: `${categoryLabel} Income vs Expense`,
        total: totalInc,
        slices: [{ label: 'Revenue / Income', value: totalInc }],
      };
    }
    return { title: `${categoryLabel} Breakdown`, total: 0, slices: [] as Array<{ label: string; value: number }> };
  }, [items, categoryLabel]);

  // 4. Histogram data: Transaction Amount Distribution (INR bins)
  const histogramBins = useMemo(() => {
    const defs = [
      { label: '₹0–500', min: 0, max: 50000 },
      { label: '₹500–2K', min: 50000, max: 200000 },
      { label: '₹2K–5K', min: 200000, max: 500000 },
      { label: '₹5K–10K', min: 500000, max: 1000000 },
      { label: '₹10K–25K', min: 1000000, max: 2500000 },
      { label: '₹25K+', min: 2500000, max: Number.POSITIVE_INFINITY },
    ];
    const counts = defs.map((d) => ({ ...d, incomeCount: 0, expenseCount: 0, totalCount: 0 }));
    for (const item of items) {
      const amt = Math.max(item.incomePaise, item.expensePaise);
      const bin = counts.find((b) => amt >= b.min && amt < b.max) ?? counts[counts.length - 1];
      if (item.incomePaise > 0) bin.incomeCount += 1;
      if (item.expensePaise > 0) bin.expenseCount += 1;
      bin.totalCount += 1;
    }
    return counts;
  }, [items]);

  const barMax = Math.max(1, ...branchData.flatMap((b) => [b.income, b.expense]));
  const lineMaxVal = Math.max(1, ...dailyData.flatMap((d) => [d.income, d.expense, Math.abs(d.profit)]));
  const lineMinVal = Math.min(0, ...dailyData.map((d) => d.profit));
  const lineSpan = Math.max(1, lineMaxVal - lineMinVal);
  const histMaxCount = Math.max(1, ...histogramBins.map((b) => b.totalCount));

  const activeBranchInfo = branchData.find((b) => b.branch === hoveredBranch);
  const activeDayInfo = dailyData.find((d) => d.date === hoveredDay);
  const activeBinInfo = histogramBins.find((b) => b.label === hoveredBin);

  return (
    <Box sx={{ px: 2, py: 1.5, borderBottom: '1px solid #e2e8f0', bgcolor: '#f8fafc' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1.5, flexWrap: 'wrap' }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#0f172a' }}>
          {categoryLabel} P&amp;L Analytics &amp; Visualizations
        </Typography>
        <Typography variant="caption" color="text.secondary">
          Filtered across {items.length} entries
        </Typography>
      </Stack>

      <Grid container spacing={1.5}>
        {/* 1. BAR CHART */}
        <Grid size={{ xs: 12, lg: 6 }}>
          <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2, height: '100%', bgcolor: '#ffffff' }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                <BarChartRoundedIcon fontSize="small" color="primary" />
                <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                  Bar Chart — Branch Income vs Expense
                </Typography>
              </Stack>
              <Stack direction="row" spacing={1}>
                <Chip size="small" label="Income" sx={{ height: 20, fontSize: 11, bgcolor: '#ccfbf1', color: '#0f766e', fontWeight: 700 }} />
                <Chip size="small" label="Expense" sx={{ height: 20, fontSize: 11, bgcolor: '#fee2e2', color: '#dc2626', fontWeight: 700 }} />
              </Stack>
            </Stack>

            {branchData.length === 0 ? (
              <Box sx={{ py: 6, textAlign: 'center', color: 'text.secondary' }}>No branch data for current filters.</Box>
            ) : (
              <>
                <Box sx={{ width: '100%', overflowX: 'auto' }}>
                  <svg viewBox="0 0 460 200" style={{ width: '100%', height: 200, display: 'block' }}>
                    {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                      const y = 165 - t * 135;
                      return (
                        <g key={t}>
                          <line x1={52} y1={y} x2={448} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                          <text x={46} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
                            {formatCompactInr(barMax * t)}
                          </text>
                        </g>
                      );
                    })}
                    {branchData.slice(0, 6).map((b, idx) => {
                      const count = Math.min(branchData.length, 6);
                      const slotW = 396 / Math.max(count, 1);
                      const barW = Math.min(24, slotW * 0.32);
                      const cx = 52 + idx * slotW + slotW / 2;
                      const incH = (b.income / barMax) * 135;
                      const expH = (b.expense / barMax) * 135;
                      const shortName = b.branch.length > 12 ? `${b.branch.slice(0, 11)}…` : b.branch;
                      return (
                        <g
                          key={b.branch}
                          onMouseEnter={() => setHoveredBranch(b.branch)}
                          onMouseLeave={() => setHoveredBranch(null)}
                          style={{ cursor: 'pointer' }}
                        >
                          <rect
                            x={cx - barW - 2}
                            y={165 - incH}
                            width={barW}
                            height={Math.max(incH, b.income > 0 ? 2 : 0)}
                            rx={3}
                            fill="#0f766e"
                            opacity={hoveredBranch && hoveredBranch !== b.branch ? 0.5 : 1}
                          />
                          <rect
                            x={cx + 2}
                            y={165 - expH}
                            width={barW}
                            height={Math.max(expH, b.expense > 0 ? 2 : 0)}
                            rx={3}
                            fill="#dc2626"
                            opacity={hoveredBranch && hoveredBranch !== b.branch ? 0.5 : 1}
                          />
                          <text x={cx} y={184} textAnchor="middle" fontSize="10" fill="#334155" fontWeight={600}>
                            {shortName}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', minHeight: 20, mt: 0.5 }}>
                  {activeBranchInfo
                    ? `${activeBranchInfo.branch}: Income ${formatPaiseInr(activeBranchInfo.income)} | Expense ${formatPaiseInr(activeBranchInfo.expense)} | Net ${formatPaiseInr(activeBranchInfo.income - activeBranchInfo.expense)}`
                    : 'Hover a branch bar group to inspect Income, Expense, and Net Profit.'}
                </Typography>
              </>
            )}
          </Paper>
        </Grid>

        {/* 2. LINE CHART */}
        <Grid size={{ xs: 12, lg: 6 }}>
          <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2, height: '100%', bgcolor: '#ffffff' }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                <ShowChartRoundedIcon fontSize="small" color="primary" />
                <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                  Line Chart — Daily Cashflow &amp; Profit Trend
                </Typography>
              </Stack>
              <Stack direction="row" spacing={0.75}>
                <Chip size="small" label="Income" sx={{ height: 20, fontSize: 11, bgcolor: '#ccfbf1', color: '#0f766e', fontWeight: 700 }} />
                <Chip size="small" label="Expense" sx={{ height: 20, fontSize: 11, bgcolor: '#fee2e2', color: '#dc2626', fontWeight: 700 }} />
                <Chip size="small" label="Profit" sx={{ height: 20, fontSize: 11, bgcolor: '#dbeafe', color: '#2563eb', fontWeight: 700 }} />
              </Stack>
            </Stack>

            {dailyData.length === 0 ? (
              <Box sx={{ py: 6, textAlign: 'center', color: 'text.secondary' }}>No daily trend data for current filters.</Box>
            ) : (
              <>
                <Box sx={{ width: '100%', overflowX: 'auto' }}>
                  <svg viewBox="0 0 460 200" style={{ width: '100%', height: 200, display: 'block' }}>
                    {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                      const val = lineMinVal + lineSpan * t;
                      const y = 165 - t * 135;
                      return (
                        <g key={t}>
                          <line x1={52} y1={y} x2={448} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                          <text x={46} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
                            {formatCompactInr(val)}
                          </text>
                        </g>
                      );
                    })}
                    {(() => {
                      const mapY = (val: number) => 165 - ((val - lineMinVal) / lineSpan) * 135;
                      const mapX = (idx: number) =>
                        dailyData.length === 1 ? 250 : 58 + (idx / (dailyData.length - 1)) * 384;
                      const buildPoints = (getter: (d: (typeof dailyData)[number]) => number) =>
                        dailyData.map((d, idx) => `${mapX(idx)},${mapY(getter(d))}`).join(' ');
                      return (
                        <>
                          {dailyData.length > 1 && (
                            <>
                              <polyline fill="none" stroke="#0f766e" strokeWidth={2.5} points={buildPoints((d) => d.income)} />
                              <polyline fill="none" stroke="#dc2626" strokeWidth={2.5} points={buildPoints((d) => d.expense)} />
                              <polyline fill="none" stroke="#2563eb" strokeWidth={2} strokeDasharray="4 3" points={buildPoints((d) => d.profit)} />
                            </>
                          )}
                          {dailyData.map((d, idx) => {
                            const x = mapX(idx);
                            const showLabel =
                              dailyData.length <= 7 || idx === 0 || idx === dailyData.length - 1 || idx % Math.ceil(dailyData.length / 5) === 0;
                            return (
                              <g
                                key={d.date}
                                onMouseEnter={() => setHoveredDay(d.date)}
                                onMouseLeave={() => setHoveredDay(null)}
                                style={{ cursor: 'pointer' }}
                              >
                                <circle cx={x} cy={mapY(d.income)} r={4} fill="#0f766e" />
                                <circle cx={x} cy={mapY(d.expense)} r={4} fill="#dc2626" />
                                <circle cx={x} cy={mapY(d.profit)} r={3.5} fill="#2563eb" />
                                {showLabel && (
                                  <text x={x} y={184} textAnchor="middle" fontSize="9.5" fill="#475569">
                                    {d.date.slice(5)}
                                  </text>
                                )}
                              </g>
                            );
                          })}
                        </>
                      );
                    })()}
                  </svg>
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', minHeight: 20, mt: 0.5 }}>
                  {activeDayInfo
                    ? `${activeDayInfo.date}: Income ${formatPaiseInr(activeDayInfo.income)} | Expense ${formatPaiseInr(activeDayInfo.expense)} | Net ${formatPaiseInr(activeDayInfo.profit)}`
                    : 'Hover any date point to inspect daily Income, Expense, and Net Profit.'}
                </Typography>
              </>
            )}
          </Paper>
        </Grid>

        {/* 3. PIE CHART */}
        <Grid size={{ xs: 12, lg: 6 }}>
          <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2, height: '100%', bgcolor: '#ffffff' }}>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mb: 1 }}>
              <PieChartRoundedIcon fontSize="small" color="primary" />
              <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                Pie Chart — {pieData.title}
              </Typography>
            </Stack>

            {pieData.slices.length === 0 ? (
              <Box sx={{ py: 6, textAlign: 'center', color: 'text.secondary' }}>No breakdown data for current filters.</Box>
            ) : (
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: 'center' }}>
                <svg viewBox="0 0 180 180" style={{ width: 170, height: 170, flexShrink: 0 }}>
                  {(() => {
                    let currentAngle = 0;
                    return pieData.slices.map((slice, idx) => {
                      const angle = (slice.value / pieData.total) * 360;
                      const path = describeArcSlice(90, 90, 78, currentAngle, currentAngle + angle);
                      currentAngle += angle;
                      const color = PIE_COLORS[idx % PIE_COLORS.length];
                      return (
                        <path
                          key={slice.label}
                          d={path}
                          fill={color}
                          stroke="#ffffff"
                          strokeWidth={1.5}
                          opacity={hoveredSlice && hoveredSlice !== slice.label ? 0.55 : 1}
                          onMouseEnter={() => setHoveredSlice(slice.label)}
                          onMouseLeave={() => setHoveredSlice(null)}
                          style={{ cursor: 'pointer' }}
                        />
                      );
                    });
                  })()}
                  <circle cx={90} cy={90} r={42} fill="#ffffff" />
                  <text x={90} y={86} textAnchor="middle" fontSize="10" fill="#64748b" fontWeight={700}>
                    Total
                  </text>
                  <text x={90} y={102} textAnchor="middle" fontSize="11.5" fill="#0f172a" fontWeight={800}>
                    {formatCompactInr(pieData.total)}
                  </text>
                </svg>

                <Stack spacing={0.75} sx={{ flex: 1, width: '100%' }}>
                  {pieData.slices.map((slice, idx) => {
                    const pct = ((slice.value / pieData.total) * 100).toFixed(1);
                    const color = PIE_COLORS[idx % PIE_COLORS.length];
                    return (
                      <Stack
                        key={slice.label}
                        direction="row"
                        spacing={1}
                        onMouseEnter={() => setHoveredSlice(slice.label)}
                        onMouseLeave={() => setHoveredSlice(null)}
                        sx={{
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          px: 1,
                          py: 0.4,
                          borderRadius: 1,
                          bgcolor: hoveredSlice === slice.label ? '#f1f5f9' : 'transparent',
                          cursor: 'pointer',
                        }}
                      >
                        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', minWidth: 0 }}>
                          <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: color, flexShrink: 0 }} />
                          <Typography variant="caption" sx={{ fontWeight: 700 }} noWrap>
                            {slice.label}
                          </Typography>
                        </Stack>
                        <Typography variant="caption" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                          {formatPaiseInr(slice.value)} ({pct}%)
                        </Typography>
                      </Stack>
                    );
                  })}
                </Stack>
              </Stack>
            )}
          </Paper>
        </Grid>

        {/* 4. HISTOGRAM */}
        <Grid size={{ xs: 12, lg: 6 }}>
          <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2, height: '100%', bgcolor: '#ffffff' }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                <EqualizerRoundedIcon fontSize="small" color="primary" />
                <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                  Histogram — Transaction Amount Distribution
                </Typography>
              </Stack>
              <Stack direction="row" spacing={0.75}>
                <Chip size="small" label="Income" sx={{ height: 20, fontSize: 11, bgcolor: '#ccfbf1', color: '#0f766e', fontWeight: 700 }} />
                <Chip size="small" label="Expense" sx={{ height: 20, fontSize: 11, bgcolor: '#dbeafe', color: '#1d4ed8', fontWeight: 700 }} />
              </Stack>
            </Stack>

            {items.length === 0 ? (
              <Box sx={{ py: 6, textAlign: 'center', color: 'text.secondary' }}>No transactions for current filters.</Box>
            ) : (
              <>
                <Box sx={{ width: '100%', overflowX: 'auto' }}>
                  <svg viewBox="0 0 460 200" style={{ width: '100%', height: 200, display: 'block' }}>
                    {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                      const y = 165 - t * 130;
                      const countVal = Math.round(histMaxCount * t);
                      return (
                        <g key={t}>
                          <line x1={40} y1={y} x2={448} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                          <text x={34} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
                            {countVal}
                          </text>
                        </g>
                      );
                    })}
                    {histogramBins.map((bin, idx) => {
                      const slotW = 408 / histogramBins.length;
                      const barW = slotW - 4;
                      const x = 40 + idx * slotW + 2;
                      const expH = (bin.expenseCount / histMaxCount) * 130;
                      const incH = (bin.incomeCount / histMaxCount) * 130;
                      const totalH = expH + incH;
                      return (
                        <g
                          key={bin.label}
                          onMouseEnter={() => setHoveredBin(bin.label)}
                          onMouseLeave={() => setHoveredBin(null)}
                          style={{ cursor: 'pointer' }}
                        >
                          <rect
                            x={x}
                            y={165 - expH}
                            width={barW}
                            height={expH}
                            fill="#2563eb"
                            opacity={hoveredBin && hoveredBin !== bin.label ? 0.5 : 1}
                          />
                          <rect
                            x={x}
                            y={165 - totalH}
                            width={barW}
                            height={incH}
                            fill="#0f766e"
                            opacity={hoveredBin && hoveredBin !== bin.label ? 0.5 : 1}
                          />
                          {bin.totalCount > 0 && (
                            <text x={x + barW / 2} y={160 - totalH} textAnchor="middle" fontSize="10" fill="#0f172a" fontWeight={700}>
                              {bin.totalCount}
                            </text>
                          )}
                          <text x={x + barW / 2} y={184} textAnchor="middle" fontSize="10" fill="#334155" fontWeight={600}>
                            {bin.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', minHeight: 20, mt: 0.5 }}>
                  {activeBinInfo
                    ? `${activeBinInfo.label}: ${activeBinInfo.totalCount} entries (${activeBinInfo.incomeCount} income, ${activeBinInfo.expenseCount} expense)`
                    : 'Hover a histogram bin to inspect transaction counts in that amount bracket.'}
                </Typography>
              </>
            )}
          </Paper>
        </Grid>
      </Grid>
    </Box>
  );
}
