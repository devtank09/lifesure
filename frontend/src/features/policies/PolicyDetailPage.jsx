import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import { policiesApi } from '../../api/applicationsApi.js';
import { usersApi } from '../../api/usersApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { ApiErrorAlert, FormDialog, InfoRows, useStartPayment } from '../../components/common.jsx';
import { useNotify } from '../../components/SnackbarProvider.jsx';
import { formatDate, formatINR } from '../../utils/format.js';
import { FREQUENCY_LABELS, RELATIONSHIP_LABELS, describeInput, formatAmountShort } from '../../utils/insurance.js';
import { NomineesEditor, cleanNominees, nomineesValid } from '../applications/ApplicationPage.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';

export default function PolicyDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const pay = useStartPayment();
  const [dialog, setDialog] = useState(null); // 'cancel' | 'renew' | 'nominees'

  const { data: p, isLoading, error } = useQuery({ queryKey: ['policy', id], queryFn: () => policiesApi.get(id) });
  const isOwner = p && user.id === p.userId;
  const renewal = useQuery({
    queryKey: ['policy', id, 'renewal'],
    queryFn: () => policiesApi.renewalQuote(id),
    enabled: !!p && isOwner && p.insuranceType !== 'TERM_LIFE' && p.status === 'ACTIVE',
    retry: false,
  });

  const cancel = useMutation({
    mutationFn: (reason) => policiesApi.cancel(id, reason),
    onSuccess: (updated) => {
      queryClient.setQueryData(['policy', id], updated);
      queryClient.invalidateQueries({ queryKey: ['my-policies'] });
      setDialog(null);
      notify('Policy cancelled. Any refund will be credited to your original payment method.');
    },
  });

  if (isLoading) return <Skeleton variant="rounded" height={400} />;
  if (error) return <ApiErrorAlert error={error} title="Policy not found" />;

  const live = ['ACTIVE', 'GRACE'].includes(p.status);
  const cover =
    p.insuranceType === 'MOTOR'
      ? Number(p.sumInsured)
        ? `IDV ${formatINR(p.sumInsured)}`
        : 'Third-party liability'
      : formatAmountShort(Number(p.sumInsured));
  const input = p.coverageDetails?.quoteInput || p.quoteInput;

  return (
    <>
      <PageHeader
        title={p.productName || p.productCode}
        subtitle={`Policy ${p.policyNumber} · issued ${formatDate(p.issuedAt)}`}
        action={<StatusChip status={p.status} size="medium" />}
      />

      {p.status === 'GRACE' && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Your premium is overdue. Pay now to keep your cover.
        </Alert>
      )}
      {p.status === 'CANCELLED' && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Cancelled on {formatDate(p.cancelledAt)}{p.cancellationReason ? `: ${p.cancellationReason}` : ''}.
        </Alert>
      )}

      {isOwner && (
        <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap', rowGap: 1 }}>
          <Button variant="contained" onClick={() => policiesApi.openDocument(p.id).catch(() => notify('Document not available yet', 'error'))}>
            Download policy PDF
          </Button>
          {live && p.insuranceType === 'TERM_LIFE' && p.nextDueDate && (
            <Button variant="outlined" disabled={pay.isPending} onClick={() => pay.mutate({ purpose: 'PREMIUM', policyId: p.id })}>
              Pay premium {formatINR(p.premiumAmount)}
            </Button>
          )}
          {renewal.data?.eligible && (
            <Button variant="outlined" onClick={() => setDialog('renew')}>
              Renew ({formatINR(renewal.data.amount)})
            </Button>
          )}
          {live && (
            <Button component={RouterLink} to={`/app/claims/new?policyId=${p.id}`}>
              File a claim
            </Button>
          )}
          {live && <Button onClick={() => setDialog('nominees')}>Edit nominees</Button>}
          {live && (
            <Button color="error" onClick={() => setDialog('cancel')}>
              Cancel policy
            </Button>
          )}
        </Stack>
      )}
      <ApiErrorAlert error={pay.error} />

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, alignItems: 'start' }}>
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>
              Cover
            </Typography>
            <InfoRows
              rows={[
                ['Cover', cover],
                ['Period', `${formatDate(p.startDate)} – ${formatDate(p.endDate)}`],
                ['Premium', `${formatINR(p.premiumAmount)} (${FREQUENCY_LABELS[p.paymentFrequency] || p.paymentFrequency})`],
                p.nextDueDate && ['Next due', formatDate(p.nextDueDate)],
                p.remainingSumInsured !== undefined && p.remainingSumInsured !== null && ['Remaining sum insured', formatINR(p.remainingSumInsured)],
                Number(p.totalClaimedAmount) > 0 && ['Claims paid this period', formatINR(p.totalClaimedAmount)],
                ['Riders', p.riders?.length ? p.riders.map((r) => r.name || r.code).join(', ') : 'None'],
                ...(input ? describeInput(p.insuranceType, input) : []),
              ]}
            />
          </CardContent>
        </Card>
        <Stack spacing={2}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Nominees
              </Typography>
              {p.nominees?.length ? (
                p.nominees.map((n) => (
                  <Typography key={n.id || n.fullName} variant="body2">
                    {n.fullName} · {RELATIONSHIP_LABELS[n.relationship] || n.relationship} · {n.sharePercent}%
                    {n.appointeeName ? ` (appointee ${n.appointeeName})` : ''}
                  </Typography>
                ))
              ) : (
                <Typography color="text.secondary">No nominees.</Typography>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                History
              </Typography>
              {(p.history || []).map((h, i) => (
                <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.5 }}>
                  <Typography variant="body2">{h.eventType.replaceAll('_', ' ').toLowerCase()}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {formatDate(h.createdAt)}
                  </Typography>
                </Box>
              ))}
            </CardContent>
          </Card>
        </Stack>
      </Box>

      {dialog === 'cancel' && (
        <FormDialog
          open
          title="Cancel this policy?"
          text="Within the 15-day free-look period you get a full refund. Later, annual policies get a pro-rata refund (minus 10%) if no claim was paid; term life policies get no refund."
          fields={[{ name: 'reason', label: 'Reason', required: true, multiline: true }]}
          submitLabel="Cancel policy"
          color="error"
          pending={cancel.isPending}
          onSubmit={(v) => cancel.mutate(v.reason)}
          onClose={() => setDialog(null)}
        />
      )}
      {cancel.error && <ApiErrorAlert error={cancel.error} />}

      {dialog === 'renew' && renewal.data && (
        <Dialog open onClose={() => setDialog(null)} fullWidth maxWidth="xs">
          <DialogTitle>Renew policy</DialogTitle>
          <DialogContent>
            <Typography>
              Renewal premium: <b>{formatINR(renewal.data.amount)}</b>
            </Typography>
            {renewal.data.newEndDate && <Typography color="text.secondary">New end date: {formatDate(renewal.data.newEndDate)}</Typography>}
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDialog(null)}>Close</Button>
            <Button variant="contained" disabled={pay.isPending} onClick={() => pay.mutate({ purpose: 'RENEWAL', policyId: p.id })}>
              Pay & renew
            </Button>
          </DialogActions>
        </Dialog>
      )}

      {dialog === 'nominees' && <NomineeDialog policy={p} onClose={() => setDialog(null)} />}
    </>
  );
}

function NomineeDialog({ policy, onClose }) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const { data: me } = useQuery({ queryKey: ['me'], queryFn: usersApi.getMe });
  const [nominees, setNominees] = useState((policy.nominees || []).map((n) => ({ ...n, appointeeName: n.appointeeName || '' })));
  const save = useMutation({
    mutationFn: () => policiesApi.updateNominees(policy.id, cleanNominees(nominees)),
    onSuccess: (updated) => {
      queryClient.setQueryData(['policy', policy.id], updated);
      notify('Nominees updated');
      onClose();
    },
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>Edit nominees</DialogTitle>
      <DialogContent>
        <Box sx={{ pt: 1 }}>
          <NomineesEditor nominees={nominees} setNominees={setNominees} family={me?.familyMembers || []} />
        </Box>
        <Box sx={{ mt: 2 }}>
          <ApiErrorAlert error={save.error} />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!nomineesValid(nominees) || save.isPending} onClick={() => save.mutate()}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}
