import { Link as RouterLink, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CardContent, Skeleton, Stack, Typography } from '@mui/material';
import { applicationsApi } from '../../api/applicationsApi.js';
import { useNotify } from '../../components/SnackbarProvider.jsx';
import { errorMessage } from '../../utils/errors.js';
import { quotesApi } from '../../api/productsApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import PremiumBreakdown from './PremiumBreakdown.jsx';
import { formatDate, formatINR } from '../../utils/format.js';
import { FREQUENCY_LABELS, PER_FREQUENCY, describeInput, formatAmountShort } from '../../utils/insurance.js';

export default function QuoteDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const notify = useNotify();
  const { data: q, isLoading, error } = useQuery({ queryKey: ['quote', id], queryFn: () => quotesApi.get(id) });
  const apply = useMutation({
    mutationFn: () => applicationsApi.create(id),
    onSuccess: (app) => navigate(`/app/applications/${app.id}`),
    onError: (err) => notify(errorMessage(err), 'error'),
  });

  if (isLoading) return <Skeleton variant="rounded" height={400} />;
  if (error) return <Alert severity="error">Quote not found.</Alert>;

  const riders = q.premium.riders;
  const cover =
    q.type === 'MOTOR'
      ? q.sumInsured
        ? `IDV ${formatINR(q.sumInsured)}`
        : 'Third-party liability'
      : formatAmountShort(q.sumInsured);

  return (
    <>
      <PageHeader
        title={q.productName}
        subtitle={`Quote ${q.quoteNumber} · created ${formatDate(q.createdAt)} · valid until ${formatDate(q.validUntil)}`}
        action={<StatusChip status={q.status} size="medium" />}
      />

      {q.status === 'EXPIRED' && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          This quote has expired. Get a new quote to see the current premium.
        </Alert>
      )}

      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', md: '1fr 360px' }, alignItems: 'start' }}>
        <Stack spacing={2}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Cover details
              </Typography>
              <Rows
                rows={[
                  ['Cover', cover],
                  ...(q.policyTermYears > 1 ? [['Policy term', `${q.policyTermYears} years`]] : []),
                  ['Payment', FREQUENCY_LABELS[q.paymentFrequency]],
                  ...describeInput(q.type, q.input),
                  [q.type === 'MOTOR' ? 'Add-ons' : 'Riders', riders.length ? riders.map((r) => r.name).join(', ') : 'None'],
                ]}
              />
            </CardContent>
          </Card>
          <Stack direction="row" spacing={1}>
            <Button
              variant="contained"
              disabled={q.status !== 'ACTIVE' || apply.isPending}
              onClick={() => apply.mutate()}
            >
              {apply.isPending ? 'Starting…' : 'Apply for this policy'}
            </Button>
            <Button component={RouterLink} to={`/quote/${q.productCode}`}>
              Get a new quote
            </Button>
          </Stack>
        </Stack>

        <Card>
          <CardContent>
            <Typography variant="overline" color="text.secondary">
              Premium
            </Typography>
            <Typography variant="h4" component="p">
              {formatINR(q.premium.instalmentAmount)}
              <Typography component="span" color="text.secondary" sx={{ ml: 1 }}>
                {PER_FREQUENCY[q.paymentFrequency]}
              </Typography>
            </Typography>
            <Box sx={{ mt: 2 }}>
              <PremiumBreakdown breakdown={q.premium.breakdown} />
            </Box>
          </CardContent>
        </Card>
      </Box>
    </>
  );
}

function Rows({ rows }) {
  return (
    <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '180px 1fr' }, columnGap: 2, rowGap: 0.75 }}>
      {rows.map(([label, value]) => (
        <Box key={label} sx={{ display: 'contents' }}>
          <Typography component="dt" variant="body2" color="text.secondary">
            {label}
          </Typography>
          <Typography component="dd" variant="body2" sx={{ m: 0, mb: { xs: 1, sm: 0 } }}>
            {value}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}
