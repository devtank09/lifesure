import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CardContent, Chip, Skeleton, Stack, TextField, Typography } from '@mui/material';
import { applicationsApi } from '../../api/applicationsApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { ApiErrorAlert, InfoRows } from '../../components/common.jsx';
import { useNotify } from '../../components/SnackbarProvider.jsx';
import { formatDate, formatINR } from '../../utils/format.js';
import { INSURANCE_TYPES, describeInput, formatAmountShort } from '../../utils/insurance.js';
import { DECLARATIONS, reasonLabel } from '../applications/constants.js';

export default function UnderwritingPage() {
  const [status, setStatus] = useState('UNDER_REVIEW');
  const { data, isLoading, error } = useQuery({
    queryKey: ['applications', 'admin', status],
    queryFn: () => applicationsApi.list({ status, limit: 100 }),
  });

  return (
    <>
      <PageHeader title="Underwriting" subtitle="Applications referred by the underwriting rules." />
      <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
        {['UNDER_REVIEW', 'PAYMENT_PENDING', 'REJECTED', 'COMPLETED'].map((s) => (
          <Chip key={s} label={s.replaceAll('_', ' ').toLowerCase()} color={status === s ? 'primary' : 'default'} onClick={() => setStatus(s)} />
        ))}
      </Stack>
      {error && <ApiErrorAlert error={error} />}
      {isLoading && <Skeleton variant="rounded" height={200} />}
      {data?.data.length === 0 && <Alert severity="info">Nothing here.</Alert>}
      <Stack spacing={2}>
        {data?.data.map((a) => (
          <ApplicationReview key={a.id} app={a} />
        ))}
      </Stack>
    </>
  );
}

function ApplicationReview({ app }) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [loading, setLoading] = useState('0');
  const [notes, setNotes] = useState('');
  const decide = useMutation({
    mutationFn: (decision) =>
      applicationsApi.decide(app.id, { decision, notes: notes || undefined, ...(decision === 'APPROVE' && { loadingPercent: Number(loading) || 0 }) }),
    onSuccess: (_d, decision) => {
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      queryClient.invalidateQueries({ queryKey: ['admin'] });
      notify(decision === 'APPROVE' ? 'Application approved' : 'Application rejected');
    },
  });
  const meta = INSURANCE_TYPES[app.insuranceType];
  const yes = Object.entries(app.declarations || {}).filter(([k, v]) => v === true || (k === 'CLAIMS_LAST_3_YEARS' && v > 0));
  const base = Number(app.quotedPremium);

  return (
    <Card>
      <CardContent>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            {meta && <meta.Icon color="primary" />}
            <Typography variant="h6">{app.productName || app.productCode}</Typography>
            <StatusChip status={app.status} />
          </Stack>
          <Typography color="text.secondary">
            {app.applicationNumber} · submitted {formatDate(app.submittedAt)}
          </Typography>
        </Box>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, mt: 1 }}>
          <Box>
            <InfoRows
              rows={[
                ['Proposer', `${app.proposerDetails?.fullName ?? '-'} (${app.proposerDetails?.email ?? ''})`],
                ['Cover', app.insuranceType === 'MOTOR' ? formatINR(app.sumInsured) : formatAmountShort(Number(app.sumInsured))],
                ['Quoted premium', formatINR(app.quotedPremium)],
                ...(app.quoteSnapshot?.input ? describeInput(app.insuranceType, app.quoteSnapshot.input) : []),
              ]}
            />
          </Box>
          <Box>
            <Typography variant="subtitle2">Rules that fired</Typography>
            {(app.underwritingReasons || []).map((r) => (
              <Chip key={r} label={reasonLabel(r)} size="small" color="warning" variant="outlined" sx={{ mr: 0.5, mb: 0.5 }} />
            ))}
            <Typography variant="subtitle2" sx={{ mt: 1 }}>
              "Yes" declarations
            </Typography>
            {yes.length ? (
              yes.map(([k, v]) => (
                <Typography key={k} variant="body2">
                  • {DECLARATIONS[k] || k}
                  {typeof v === 'number' ? `: ${v}` : ''}
                </Typography>
              ))
            ) : (
              <Typography variant="body2" color="text.secondary">
                None
              </Typography>
            )}
          </Box>
        </Box>
        {app.status === 'UNDER_REVIEW' && (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 2, alignItems: { sm: 'center' } }}>
            <TextField label="Loading %" type="number" value={loading} onChange={(e) => setLoading(e.target.value)} sx={{ width: 120 }} />
            <TextField label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} sx={{ flexGrow: 1 }} />
            <Typography variant="body2" color="text.secondary" sx={{ minWidth: 150 }}>
              Final: {formatINR(Math.round(base * (1 + (Number(loading) || 0) / 100) * 100) / 100)}
            </Typography>
            <Button variant="contained" color="success" disabled={decide.isPending} onClick={() => decide.mutate('APPROVE')}>
              Approve
            </Button>
            <Button variant="outlined" color="error" disabled={decide.isPending || !notes.trim()} onClick={() => decide.mutate('REJECT')}>
              Reject
            </Button>
          </Stack>
        )}
        {app.decisionNotes && (
          <Typography variant="body2" sx={{ mt: 1 }}>
            Decision notes: {app.decisionNotes}
          </Typography>
        )}
        <Box sx={{ mt: 1 }}>
          <ApiErrorAlert error={decide.error} />
        </Box>
      </CardContent>
    </Card>
  );
}
