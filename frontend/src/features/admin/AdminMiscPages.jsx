import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Box, Button, Card, CardContent, Chip, MenuItem, Skeleton, Stack, Switch, TextField, Typography } from '@mui/material';
import { adminApi } from '../../api/adminApi.js';
import { paymentsApi } from '../../api/paymentsApi.js';
import { notificationsApi } from '../../api/notificationsApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { ApiErrorAlert, FormDialog } from '../../components/common.jsx';
import { useNotify } from '../../components/SnackbarProvider.jsx';
import { formatDate, formatINR } from '../../utils/format.js';
import { INSURANCE_TYPES } from '../../utils/insurance.js';

// ------------------------------------------------------------------ products
export function AdminProductsPage() {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-products'], queryFn: adminApi.listProducts });
  const toggle = useMutation({
    mutationFn: ({ code, isActive }) => adminApi.setProductStatus(code, isActive),
    onSuccess: (p) => {
      queryClient.invalidateQueries({ queryKey: ['admin-products'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      notify(`${p.name} is now ${p.isActive ? 'active' : 'inactive'}`);
    },
  });
  return (
    <>
      <PageHeader title="Products" subtitle="Inactive products cannot be quoted. Rates are edited via the API (PUT /api/products/:code)." />
      <ApiErrorAlert error={error || toggle.error} />
      {isLoading && <Skeleton variant="rounded" height={200} />}
      <Stack spacing={1}>
        {data?.map((p) => {
          const meta = INSURANCE_TYPES[p.type];
          return (
            <Card key={p.code}>
              <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 1.5, '&:last-child': { pb: 1.5 } }}>
                {meta && <meta.Icon color="primary" />}
                <Box sx={{ flexGrow: 1 }}>
                  <Typography fontWeight={600}>{p.name}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {p.code} · version {p.version} · tax {Math.round(p.taxRate * 100)}% · {p.riders.length} riders
                  </Typography>
                </Box>
                <Typography variant="body2">{p.isActive ? 'Active' : 'Inactive'}</Typography>
                <Switch checked={p.isActive} disabled={toggle.isPending} onChange={(e) => toggle.mutate({ code: p.code, isActive: e.target.checked })} />
              </CardContent>
            </Card>
          );
        })}
      </Stack>
    </>
  );
}

// ------------------------------------------------------------------ payments
export function AdminPaymentsPage() {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [status, setStatus] = useState('');
  const [refunding, setRefunding] = useState(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-payments', status],
    queryFn: () => paymentsApi.list({ limit: 100, ...(status && { status }) }),
  });
  const refund = useMutation({
    mutationFn: ({ id, ...body }) => paymentsApi.refund(id, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-payments'] });
      setRefunding(null);
      notify('Refund issued');
    },
  });
  return (
    <>
      <PageHeader title="Payments" />
      <TextField select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ mb: 2, minWidth: 200 }}>
        <MenuItem value="">All</MenuItem>
        {['CREATED', 'SUCCEEDED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED'].map((s) => (
          <MenuItem key={s} value={s}>
            {s}
          </MenuItem>
        ))}
      </TextField>
      <ApiErrorAlert error={error || refund.error} />
      {isLoading && <Skeleton variant="rounded" height={200} />}
      <Stack spacing={1}>
        {data?.data.map((p) => (
          <Card key={p.id}>
            <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', py: 1.5, '&:last-child': { pb: 1.5 } }}>
              <Box sx={{ flexGrow: 1 }}>
                <Typography fontWeight={600}>
                  {p.paymentNumber} · {p.purpose}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {formatDate(p.createdAt)} · user {p.userId?.slice(0, 8)} · {p.method || '-'}
                  {p.failureReason ? ` · ${p.failureReason}` : ''}
                </Typography>
              </Box>
              <StatusChip status={p.status} />
              <Typography fontWeight={700}>{formatINR(p.amount)}</Typography>
              {['SUCCEEDED', 'PARTIALLY_REFUNDED'].includes(p.status) && (
                <Button size="small" color="error" onClick={() => setRefunding(p)}>
                  Refund
                </Button>
              )}
            </CardContent>
          </Card>
        ))}
      </Stack>
      {refunding && (
        <FormDialog
          open
          title={`Refund ${refunding.paymentNumber}`}
          fields={[
            { name: 'amount', label: 'Amount (₹)', type: 'number', required: true, defaultValue: String(refunding.amount) },
            { name: 'reason', label: 'Reason', required: true },
          ]}
          submitLabel="Refund"
          color="error"
          pending={refund.isPending}
          onSubmit={(v) => refund.mutate({ id: refunding.id, amount: Number(v.amount), reason: v.reason })}
          onClose={() => setRefunding(null)}
        />
      )}
    </>
  );
}

// ------------------------------------------------------------------ notification log
export function AdminNotificationsPage() {
  const [channel, setChannel] = useState('');
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-notifications', channel],
    queryFn: () => notificationsApi.list({ limit: 100, ...(channel && { channel }) }),
  });
  return (
    <>
      <PageHeader title="Notification log" subtitle="Every email, SMS and in-app notification sent by the platform." />
      <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
        {['', 'EMAIL', 'SMS', 'IN_APP'].map((c) => (
          <Chip key={c || 'all'} label={c || 'All'} color={channel === c ? 'primary' : 'default'} onClick={() => setChannel(c)} />
        ))}
      </Stack>
      <ApiErrorAlert error={error} />
      {isLoading && <Skeleton variant="rounded" height={200} />}
      <Stack spacing={1}>
        {data?.data.map((n) => (
          <Card key={n.id}>
            <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                <Chip size="small" label={n.channel} />
                <Typography fontWeight={600} sx={{ flexGrow: 1 }}>
                  {n.subject || n.eventType}
                </Typography>
                <StatusChip status={n.status} />
                <Typography variant="caption" color="text.secondary">
                  {new Date(n.createdAt).toLocaleString('en-IN')}
                </Typography>
              </Box>
              <Typography variant="body2" color="text.secondary">
                {n.eventType} → {n.to}
                {n.error ? ` · ${n.error}` : ''}
              </Typography>
            </CardContent>
          </Card>
        ))}
      </Stack>
    </>
  );
}
