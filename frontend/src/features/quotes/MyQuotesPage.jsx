import { Link as RouterLink, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CardActionArea, CardContent, Chip, Skeleton, Stack, Typography } from '@mui/material';
import { quotesApi } from '../../api/productsApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { formatDate, formatINR } from '../../utils/format.js';
import { INSURANCE_TYPES, PER_FREQUENCY, formatAmountShort } from '../../utils/insurance.js';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'CONVERTED', label: 'Applied' },
  { value: 'EXPIRED', label: 'Expired' },
];

export default function MyQuotesPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const { data, isLoading, error } = useQuery({
    queryKey: ['my-quotes', status],
    queryFn: () => quotesApi.listMine({ limit: 50, ...(status && { status }) }),
  });

  return (
    <>
      <PageHeader
        title="My quotes"
        subtitle="Saved quotes are valid for 30 days."
        action={
          <Button component={RouterLink} to="/products" variant="contained">
            New quote
          </Button>
        }
      />
      <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
        {FILTERS.map((f) => (
          <Chip
            key={f.value}
            label={f.label}
            color={status === f.value ? 'primary' : 'default'}
            onClick={() => setParams(f.value ? { status: f.value } : {})}
          />
        ))}
      </Stack>

      {error && <Alert severity="error">Could not load your quotes.</Alert>}
      {isLoading && <Skeleton variant="rounded" height={160} />}
      {data?.data.length === 0 && (
        <Alert severity="info">
          No quotes yet.{' '}
          <Button component={RouterLink} to="/products" size="small">
            Browse products
          </Button>
        </Alert>
      )}

      <Stack spacing={1.5}>
        {data?.data.map((q) => {
          const meta = INSURANCE_TYPES[q.type];
          return (
            <Card key={q.id}>
              <CardActionArea component={RouterLink} to={`/app/quotes/${q.id}`}>
                <CardContent
                  sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: '1fr auto' }, alignItems: 'center' }}
                >
                  <Box>
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                      <meta.Icon fontSize="small" color="primary" />
                      <Typography fontWeight={700}>{q.productName}</Typography>
                      <StatusChip status={q.status} />
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                      {q.quoteNumber} · {q.type === 'MOTOR' && !q.sumInsured ? 'Third-party cover' : `Cover ${formatAmountShort(q.sumInsured)}`} ·
                      valid until {formatDate(q.validUntil)}
                    </Typography>
                  </Box>
                  <Typography variant="h6" sx={{ textAlign: { sm: 'right' } }}>
                    {formatINR(q.premium.instalmentAmount)}
                    <Typography component="span" variant="body2" color="text.secondary" sx={{ ml: 0.5 }}>
                      {PER_FREQUENCY[q.paymentFrequency]}
                    </Typography>
                  </Typography>
                </CardContent>
              </CardActionArea>
            </Card>
          );
        })}
      </Stack>
    </>
  );
}
