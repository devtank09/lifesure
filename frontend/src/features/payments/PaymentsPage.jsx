import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CardContent, Skeleton, Stack, Typography } from '@mui/material';
import { paymentsApi } from '../../api/paymentsApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { formatDate, formatINR } from '../../utils/format.js';

const PURPOSE = { NEW_POLICY: 'New policy', RENEWAL: 'Renewal', PREMIUM: 'Premium' };

export default function PaymentsPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ['my-payments'], queryFn: () => paymentsApi.listMine({ limit: 100 }) });

  return (
    <>
      <PageHeader title="Payments" subtitle="Your premium payments and refunds." />
      {error && <Alert severity="error">Could not load payments.</Alert>}
      {isLoading && <Skeleton variant="rounded" height={160} />}
      {data?.data.length === 0 && <Alert severity="info">No payments yet.</Alert>}
      <Stack spacing={1.5}>
        {data?.data.map((p) => (
          <Card key={p.id}>
            <CardContent sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: '1fr auto auto' }, alignItems: 'center' }}>
              <Box>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <Typography fontWeight={700}>{PURPOSE[p.purpose] || p.purpose}</Typography>
                  <StatusChip status={p.status} />
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  {p.paymentNumber} · {formatDate(p.completedAt || p.createdAt)}
                  {p.method ? ` · ${p.method}` : ''}
                  {p.failureReason ? ` · ${p.failureReason}` : ''}
                  {p.refunds?.length ? ` · refunded ${formatINR(p.refunds.reduce((s, r) => s + Number(r.amount), 0))}` : ''}
                </Typography>
              </Box>
              <Typography variant="h6">{formatINR(p.amount)}</Typography>
              {['SUCCEEDED', 'REFUNDED', 'PARTIALLY_REFUNDED'].includes(p.status) ? (
                <Button size="small" onClick={() => paymentsApi.openReceipt(p.id)}>
                  Receipt
                </Button>
              ) : (
                <span />
              )}
            </CardContent>
          </Card>
        ))}
      </Stack>
    </>
  );
}
