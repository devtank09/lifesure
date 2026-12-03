import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CardContent, MenuItem, Skeleton, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import { paymentsApi } from '../../api/paymentsApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import { ApiErrorAlert, clearPaymentKey, useStartPayment } from '../../components/common.jsx';
import { formatINR } from '../../utils/format.js';

const PURPOSE_LABELS = { NEW_POLICY: 'New policy', RENEWAL: 'Policy renewal', PREMIUM: 'Premium instalment' };
const BANKS = ['HDFC', 'SBI', 'ICICI', 'AXIS', 'KOTAK', 'FAILBANK'];

export default function CheckoutPage() {
  const { paymentId } = useParams();
  const queryClient = useQueryClient();
  const [method, setMethod] = useState('CARD');
  const [card, setCard] = useState({ number: '4242 4242 4242 4242', expiry: '12/30', cvv: '123', name: '' });
  const [upiId, setUpiId] = useState('demo@okbank');
  const [bankCode, setBankCode] = useState('HDFC');
  const retry = useStartPayment();

  const { data: payment, isLoading, error } = useQuery({
    queryKey: ['payment', paymentId],
    queryFn: () => paymentsApi.get(paymentId),
  });

  const confirm = useMutation({
    mutationFn: () => {
      const body =
        method === 'CARD'
          ? { method, card: { ...card, number: card.number.replace(/\s+/g, '') } }
          : method === 'UPI'
            ? { method, upiId }
            : { method, bankCode };
      return paymentsApi.confirm(paymentId, body);
    },
    onSuccess: (p) => {
      queryClient.setQueryData(['payment', paymentId], p);
      clearPaymentKey(p.purpose, p.applicationId || p.policyId);
      ['application', 'applications', 'my-policies', 'policy', 'my-payments'].forEach((k) =>
        queryClient.invalidateQueries({ queryKey: [k] }),
      );
    },
  });

  if (isLoading) return <Skeleton variant="rounded" height={320} />;
  if (error) return <ApiErrorAlert error={error} title="Payment not found" />;

  const target = payment.policyId ? `/app/policies/${payment.policyId}` : payment.applicationId ? `/app/applications/${payment.applicationId}` : '/app';

  if (payment.status === 'SUCCEEDED') {
    return (
      <Box sx={{ maxWidth: 520, mx: 'auto', textAlign: 'center', mt: 4 }}>
        <CheckCircleIcon color="success" sx={{ fontSize: 64 }} />
        <Typography variant="h4" gutterBottom>
          Payment successful
        </Typography>
        <Typography color="text.secondary">
          {formatINR(payment.amount)} paid · {payment.paymentNumber}
          <br />
          {payment.purpose === 'NEW_POLICY'
            ? 'Your policy is being issued. You will get an email with the policy document in a moment.'
            : 'Your policy has been updated.'}
        </Typography>
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'center', mt: 3 }}>
          <Button variant="contained" component={RouterLink} to={payment.purpose === 'NEW_POLICY' ? '/app/policies' : target}>
            {payment.purpose === 'NEW_POLICY' ? 'My policies' : 'View policy'}
          </Button>
          <Button onClick={() => paymentsApi.openReceipt(payment.id)}>Download receipt</Button>
        </Stack>
      </Box>
    );
  }

  if (payment.status === 'FAILED') {
    return (
      <Box sx={{ maxWidth: 520, mx: 'auto', textAlign: 'center', mt: 4 }}>
        <ErrorIcon color="error" sx={{ fontSize: 64 }} />
        <Typography variant="h4" gutterBottom>
          Payment failed
        </Typography>
        <Typography color="text.secondary">{payment.failureReason || 'The payment could not be completed.'}</Typography>
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'center', mt: 3 }}>
          <Button
            variant="contained"
            disabled={retry.isPending}
            onClick={() =>
              retry.mutate({
                fresh: true,
                purpose: payment.purpose,
                ...(payment.applicationId ? { applicationId: payment.applicationId } : { policyId: payment.policyId }),
              })
            }
          >
            Try again
          </Button>
          <Button component={RouterLink} to={target}>
            Back
          </Button>
        </Stack>
        <Box sx={{ mt: 2 }}>
          <ApiErrorAlert error={retry.error} />
        </Box>
      </Box>
    );
  }

  return (
    <Box sx={{ maxWidth: 560, mx: 'auto' }}>
      <PageHeader title="Secure checkout" subtitle="LifeSure mock payment gateway: no real money moves." />
      <Card>
        <CardContent>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mb: 2 }}>
            <Typography color="text.secondary">{PURPOSE_LABELS[payment.purpose] || payment.purpose}</Typography>
            <Typography variant="h4">{formatINR(payment.amount)}</Typography>
          </Box>
          <Tabs value={method} onChange={(_e, v) => setMethod(v)} sx={{ mb: 2 }}>
            <Tab value="CARD" label="Card" />
            <Tab value="UPI" label="UPI" />
            <Tab value="NETBANKING" label="Net banking" />
          </Tabs>

          {method === 'CARD' && (
            <Stack spacing={2}>
              <TextField label="Card number" value={card.number} onChange={(e) => setCard({ ...card, number: e.target.value })} />
              <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
                <TextField label="Expiry (MM/YY)" value={card.expiry} onChange={(e) => setCard({ ...card, expiry: e.target.value })} />
                <TextField label="CVV" type="password" value={card.cvv} onChange={(e) => setCard({ ...card, cvv: e.target.value })} />
              </Box>
              <TextField label="Name on card" value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} />
              <Alert severity="info">Test: 4242 4242 4242 4242 succeeds · any number ending in 0000 is declined.</Alert>
            </Stack>
          )}
          {method === 'UPI' && (
            <Stack spacing={2}>
              <TextField label="UPI ID" value={upiId} onChange={(e) => setUpiId(e.target.value)} />
              <Alert severity="info">Test: any name@bank succeeds · fail@mock fails.</Alert>
            </Stack>
          )}
          {method === 'NETBANKING' && (
            <Stack spacing={2}>
              <TextField select label="Bank" value={bankCode} onChange={(e) => setBankCode(e.target.value)}>
                {BANKS.map((b) => (
                  <MenuItem key={b} value={b}>
                    {b}
                  </MenuItem>
                ))}
              </TextField>
              <Alert severity="info">Test: FAILBANK fails, every other bank succeeds.</Alert>
            </Stack>
          )}

          <Box sx={{ mt: 2 }}>
            <ApiErrorAlert error={confirm.error} />
          </Box>
          <Button fullWidth size="large" variant="contained" sx={{ mt: 2 }} disabled={confirm.isPending} onClick={() => confirm.mutate()}>
            {confirm.isPending ? 'Processing…' : `Pay ${formatINR(payment.amount)}`}
          </Button>
        </CardContent>
      </Card>
    </Box>
  );
}
