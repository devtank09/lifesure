import { useRef, useState } from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { claimsApi } from '../../api/claimsApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { ApiErrorAlert, FormDialog, InfoRows } from '../../components/common.jsx';
import { useNotify } from '../../components/SnackbarProvider.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { formatBytes, formatDate, formatINR } from '../../utils/format.js';
import { claimTypeLabel } from './ClaimsListPage.jsx';

const FINAL = ['SETTLED', 'REJECTED', 'WITHDRAWN'];

/** Shared by customers (mode="customer") and claims officers / admins (mode="staff"). */
export default function ClaimDetailPage({ mode = 'customer' }) {
  const staff = mode === 'staff';
  const { id } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const fileInput = useRef(null);
  const [docType, setDocType] = useState('');
  const [dialog, setDialog] = useState(null);

  const { data: c, isLoading, error } = useQuery({ queryKey: ['claim', id], queryFn: () => claimsApi.get(id) });
  const done = (msg) => (updated) => {
    if (updated?.id) queryClient.setQueryData(['claim', id], updated);
    else queryClient.invalidateQueries({ queryKey: ['claim', id] });
    queryClient.invalidateQueries({ queryKey: ['claims'] });
    setDialog(null);
    if (msg) notify(msg);
  };

  const upload = useMutation({
    mutationFn: (file) => claimsApi.uploadDocument(id, docType, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['claim', id] });
      notify('Document uploaded');
    },
  });
  const respond = useMutation({ mutationFn: (note) => claimsApi.respond(id, note), onSuccess: done('Response sent') });
  const withdraw = useMutation({ mutationFn: () => claimsApi.withdraw(id), onSuccess: done('Claim withdrawn') });
  const assign = useMutation({ mutationFn: () => claimsApi.assign(id, user.id), onSuccess: done('Assigned to you') });
  const setStatus = useMutation({ mutationFn: (body) => claimsApi.setStatus(id, body), onSuccess: done('Claim updated') });

  if (isLoading) return <Skeleton variant="rounded" height={400} />;
  if (error) return <ApiErrorAlert error={error} title="Claim not found" />;

  const docOptions = [...new Set([...(c.requiredDocuments || []), 'OTHER'])];
  const actionError = upload.error || respond.error || withdraw.error || assign.error || setStatus.error;

  const onFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!docType) return notify('Choose a document type first', 'error');
    upload.mutate(file);
  };

  return (
    <>
      <PageHeader
        title={`${claimTypeLabel(c.claimType)} claim`}
        subtitle={`${c.claimNumber} · policy ${c.policyNumber} · filed ${formatDate(c.createdAt)}`}
        action={<StatusChip status={c.status} size="medium" />}
      />

      {c.status === 'INFO_REQUESTED' && !staff && (
        <Alert
          severity="warning"
          sx={{ mb: 2 }}
          action={
            <Button color="inherit" onClick={() => setDialog('respond')}>
              Respond
            </Button>
          }
        >
          The claims team needs more information: {[...(c.history || [])].reverse().find((h) => h.toStatus === 'INFO_REQUESTED')?.note || 'see history'}
        </Alert>
      )}
      {c.status === 'SETTLED' && (
        <Alert severity="success" sx={{ mb: 2 }}>
          Settled: {formatINR(c.approvedAmount)} paid on {formatDate(c.settledAt)} (ref {c.settlementReference}).
        </Alert>
      )}
      {c.status === 'REJECTED' && (
        <Alert severity="error" sx={{ mb: 2 }}>
          Rejected: {c.rejectionReason}
        </Alert>
      )}
      {c.missingDocuments?.length > 0 && !FINAL.includes(c.status) && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Missing documents: {c.missingDocuments.map(claimTypeLabel).join(', ')}
        </Alert>
      )}
      <Box sx={{ mb: 2 }}>
        <ApiErrorAlert error={actionError} />
      </Box>

      {staff && !FINAL.includes(c.status) && (
        <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap', rowGap: 1 }}>
          {c.assignedTo !== user.id && (
            <Button variant="outlined" disabled={assign.isPending} onClick={() => assign.mutate()}>
              Assign to me
            </Button>
          )}
          {c.status === 'SUBMITTED' && (
            <Button variant="outlined" onClick={() => setStatus.mutate({ toStatus: 'UNDER_REVIEW', note: 'Review started' })}>
              Start review
            </Button>
          )}
          {c.status === 'UNDER_REVIEW' && (
            <>
              <Button variant="outlined" onClick={() => setDialog('info')}>
                Request info
              </Button>
              <Button variant="contained" color="success" onClick={() => setDialog('approve')}>
                Approve
              </Button>
              <Button variant="outlined" color="error" onClick={() => setDialog('reject')}>
                Reject
              </Button>
            </>
          )}
          {c.status === 'APPROVED' && (
            <Button variant="contained" color="success" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ toStatus: 'SETTLED', note: 'Mock payout sent' })}>
              Settle {formatINR(c.approvedAmount)}
            </Button>
          )}
        </Stack>
      )}
      {!staff && ['SUBMITTED', 'INFO_REQUESTED'].includes(c.status) && (
        <Button color="error" sx={{ mb: 2 }} disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>
          Withdraw claim
        </Button>
      )}

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, alignItems: 'start' }}>
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>
              Claim
            </Typography>
            <InfoRows
              rows={[
                ['Policy', `${c.productName || ''} ${c.policyNumber}`],
                ['Incident date', formatDate(c.incidentDate)],
                ['Claimed', formatINR(c.claimedAmount)],
                c.approvedAmount !== null && c.approvedAmount !== undefined && ['Approved', formatINR(c.approvedAmount)],
                ['Description', c.description],
                ...Object.entries(c.typeDetails || {}).map(([k, val]) => [claimTypeLabel(k.replace(/([A-Z])/g, '_$1')), String(val)]),
                c.payeeDetails && ['Payee', `${c.payeeDetails.name} · ${c.payeeDetails.accountNumber} · ${c.payeeDetails.ifsc}`],
                staff && ['Assigned to', c.assignedTo ? (c.assignedTo === user.id ? 'You' : c.assignedTo) : 'Unassigned'],
              ]}
            />
          </CardContent>
        </Card>

        <Stack spacing={2}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Documents
              </Typography>
              {c.documents?.length ? (
                <List dense disablePadding>
                  {c.documents.map((d) => (
                    <ListItem
                      key={d.id}
                      disableGutters
                      secondaryAction={
                        <Button size="small" onClick={() => claimsApi.openDocument(c.id, d.id)}>
                          View
                        </Button>
                      }
                    >
                      <ListItemText primary={`${claimTypeLabel(d.docType)}: ${d.fileName}`} secondary={`${formatBytes(d.sizeBytes)} · ${formatDate(d.uploadedAt)}`} />
                    </ListItem>
                  ))}
                </List>
              ) : (
                <Typography color="text.secondary">No documents yet.</Typography>
              )}
              {!FINAL.includes(c.status) && (
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 2 }}>
                  <TextField select size="small" label="Document type" value={docType} onChange={(e) => setDocType(e.target.value)} sx={{ minWidth: 220 }}>
                    {docOptions.map((d) => (
                      <MenuItem key={d} value={d}>
                        {claimTypeLabel(d)}
                      </MenuItem>
                    ))}
                  </TextField>
                  <Button variant="outlined" disabled={upload.isPending} onClick={() => fileInput.current?.click()}>
                    {upload.isPending ? 'Uploading…' : 'Upload file'}
                  </Button>
                  <input ref={fileInput} type="file" hidden accept="application/pdf,image/jpeg,image/png" onChange={onFile} />
                </Stack>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Timeline
              </Typography>
              {(c.history || []).map((h, i) => (
                <Box key={i} sx={{ py: 0.75, borderLeft: 2, borderColor: 'primary.light', pl: 1.5, mb: 0.5 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <StatusChip status={h.toStatus} />
                    <Typography variant="caption" color="text.secondary">
                      {formatDate(h.createdAt)}
                    </Typography>
                  </Stack>
                  {h.note && <Typography variant="body2">{h.note}</Typography>}
                </Box>
              ))}
            </CardContent>
          </Card>
        </Stack>
      </Box>

      {dialog === 'respond' && (
        <FormDialog open title="Respond to the claims team" fields={[{ name: 'note', label: 'Your response', required: true, multiline: true }]} submitLabel="Send" pending={respond.isPending} onSubmit={(v) => respond.mutate(v.note)} onClose={() => setDialog(null)} />
      )}
      {dialog === 'info' && (
        <FormDialog open title="Request more information" fields={[{ name: 'note', label: 'What do you need?', required: true, multiline: true }]} submitLabel="Request" pending={setStatus.isPending} onSubmit={(v) => setStatus.mutate({ toStatus: 'INFO_REQUESTED', note: v.note })} onClose={() => setDialog(null)} />
      )}
      {dialog === 'approve' && (
        <FormDialog
          open
          title="Approve claim"
          fields={[
            { name: 'approvedAmount', label: 'Approved amount (₹)', type: 'number', required: true, defaultValue: String(c.claimedAmount) },
            { name: 'note', label: 'Note', multiline: true },
          ]}
          submitLabel="Approve"
          color="success"
          pending={setStatus.isPending}
          onSubmit={(v) => setStatus.mutate({ toStatus: 'APPROVED', approvedAmount: Number(v.approvedAmount), note: v.note || undefined })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'reject' && (
        <FormDialog
          open
          title="Reject claim"
          fields={[{ name: 'rejectionReason', label: 'Reason', required: true, multiline: true }]}
          submitLabel="Reject"
          color="error"
          pending={setStatus.isPending}
          onSubmit={(v) => setStatus.mutate({ toStatus: 'REJECTED', rejectionReason: v.rejectionReason, note: v.rejectionReason })}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
