import { Box, Divider, Typography } from '@mui/material';
import { formatINR } from '../../utils/format.js';

/** Renders premium.breakdown lines (kind: line | rider | subtotal | total). */
export default function PremiumBreakdown({ breakdown }) {
  return (
    <Box component="dl" sx={{ m: 0 }}>
      {breakdown.map((l, i) => {
        const strong = l.kind === 'subtotal' || l.kind === 'total';
        return (
          <Box key={i}>
            {strong && <Divider sx={{ my: 0.75 }} />}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.25 }}>
              <Typography component="dt" variant="body2" color={strong ? 'text.primary' : 'text.secondary'} fontWeight={strong ? 700 : 400}>
                {l.kind === 'rider' ? `+ ${l.label}` : l.label}
              </Typography>
              <Typography
                component="dd"
                variant="body2"
                sx={{ m: 0, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}
                fontWeight={strong ? 700 : 400}
                color={l.amount < 0 ? 'success.main' : undefined}
              >
                {formatINR(l.amount)}
              </Typography>
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}
