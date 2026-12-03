import { Alert, AlertTitle, Box, Button, Card, CardContent, LinearProgress, Typography } from '@mui/material';
import PremiumBreakdown from './PremiumBreakdown.jsx';
import { formatINR } from '../../utils/format.js';
import { PER_FREQUENCY, formatAmountShort } from '../../utils/insurance.js';

/**
 * state: { status: 'incomplete' | 'loading' | 'error' | 'ready', quote?, error? }
 */
export default function PremiumSummary({ state, onSave, saving, saveLabel, canSave }) {
  const { status, quote, error } = state;
  const p = quote?.premium;

  return (
    <Card sx={{ position: { md: 'sticky' }, top: { md: 88 } }}>
      {status === 'loading' && <LinearProgress />}
      <CardContent>
        <Typography variant="overline" color="text.secondary">
          Your premium
        </Typography>

        {status === 'incomplete' && !p && (
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            Fill in the form to see your premium.
          </Typography>
        )}

        {status === 'error' && <ErrorBox error={error} />}

        {p && status !== 'error' && (
          <Box sx={{ opacity: status === 'loading' ? 0.6 : 1 }}>
            <Typography variant="h4" component="p" sx={{ mt: 0.5 }}>
              {formatINR(p.instalmentAmount)}
              <Typography component="span" color="text.secondary" sx={{ ml: 1 }}>
                {PER_FREQUENCY[p.paymentFrequency]}
              </Typography>
            </Typography>
            {p.paymentFrequency !== 'ANNUAL' && (
              <Typography variant="body2" color="text.secondary">
                {formatINR(p.totalAnnualPremium)} per year
              </Typography>
            )}
            <Typography variant="body2" sx={{ mt: 1 }}>
              {quote.type === 'MOTOR'
                ? quote.sumInsured
                  ? `Insured declared value (IDV): ${formatINR(quote.sumInsured)}`
                  : 'Third-party liability cover'
                : `Cover: ${formatAmountShort(quote.sumInsured)}`}
              {quote.policyTermYears > 1 && ` for ${quote.policyTermYears} years`}
            </Typography>

            <Box sx={{ mt: 2 }}>
              <PremiumBreakdown breakdown={p.breakdown} />
            </Box>

            {onSave && (
              <Button
                fullWidth
                variant="contained"
                size="large"
                sx={{ mt: 2 }}
                disabled={!canSave || saving || status !== 'ready'}
                onClick={onSave}
              >
                {saving ? 'Saving…' : saveLabel}
              </Button>
            )}
          </Box>
        )}
      </CardContent>
    </Card>
  );
}

function ErrorBox({ error }) {
  const body = error?.response?.data?.error;
  const reasons = body?.details?.reason === 'NOT_ELIGIBLE' ? body.details.info : null;
  if (reasons) {
    return (
      <Alert severity="warning" sx={{ mt: 1 }}>
        <AlertTitle>Not eligible with these details</AlertTitle>
        <Box component="ul" sx={{ m: 0, pl: 2 }}>
          {reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </Box>
      </Alert>
    );
  }
  if (body?.code === 'VALIDATION_ERROR') {
    return (
      <Alert severity="info" sx={{ mt: 1 }}>
        Please complete the highlighted fields.
      </Alert>
    );
  }
  return (
    <Alert severity="error" sx={{ mt: 1 }}>
      {body?.message || 'Could not calculate the premium right now.'}
    </Alert>
  );
}
