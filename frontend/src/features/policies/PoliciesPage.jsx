import { Link as RouterLink } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CardActionArea, CardContent, Skeleton, Stack, Typography } from '@mui/material';
import { policiesApi } from '../../api/applicationsApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { formatDate, formatINR } from '../../utils/format.js';
import { INSURANCE_TYPES, PER_FREQUENCY, formatAmountShort } from '../../utils/insurance.js';

export default function PoliciesPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ['my-policies', 'all'], queryFn: () => policiesApi.listMine({ limit: 100 }) });

  return (
    <>
      <PageHeader
        title="My policies"
        action={
          <Button component={RouterLink} to="/app/applications" variant="outlined">
            Applications
          </Button>
        }
      />
      {error && <Alert severity="error">Could not load policies.</Alert>}
      {isLoading && <Skeleton variant="rounded" height={160} />}
      {data?.data.length === 0 && (
        <Alert severity="info">
          No policies yet.{' '}
          <Button component={RouterLink} to="/products" size="small">
            Get a quote
          </Button>
        </Alert>
      )}
      <Stack spacing={1.5}>
        {data?.data.map((p) => {
          const meta = INSURANCE_TYPES[p.insuranceType];
          return (
            <Card key={p.id}>
              <CardActionArea component={RouterLink} to={`/app/policies/${p.id}`}>
                <CardContent sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: '1fr auto' }, alignItems: 'center' }}>
                  <Box>
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                      {meta && <meta.Icon fontSize="small" color="primary" />}
                      <Typography fontWeight={700}>{p.productName || p.productCode}</Typography>
                      <StatusChip status={p.status} />
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                      {p.policyNumber} · {p.insuranceType === 'MOTOR' && !Number(p.sumInsured) ? 'Third-party' : `Cover ${formatAmountShort(Number(p.sumInsured))}`} ·{' '}
                      {formatDate(p.startDate)} – {formatDate(p.endDate)}
                      {p.nextDueDate ? ` · next due ${formatDate(p.nextDueDate)}` : ''}
                    </Typography>
                  </Box>
                  <Typography variant="h6">
                    {formatINR(p.premiumAmount)}
                    <Typography component="span" variant="body2" color="text.secondary" sx={{ ml: 0.5 }}>
                      {PER_FREQUENCY[p.paymentFrequency]}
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
