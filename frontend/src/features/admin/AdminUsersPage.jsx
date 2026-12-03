import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { adminApi } from '../../api/adminApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { ApiErrorAlert, FormDialog } from '../../components/common.jsx';
import { useNotify } from '../../components/SnackbarProvider.jsx';
import { formatDate, ROLE_LABELS } from '../../utils/format.js';

export default function AdminUsersPage() {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [filters, setFilters] = useState({ role: '', kycStatus: '', q: '' });
  const [creating, setCreating] = useState(false);
  const params = Object.fromEntries(Object.entries({ ...filters, limit: 50 }).filter(([, v]) => v !== ''));
  const { data, isLoading, error } = useQuery({ queryKey: ['admin-users', params], queryFn: () => adminApi.listUsers(params) });

  const create = useMutation({
    mutationFn: adminApi.createStaff,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setCreating(false);
      notify('Staff user created');
    },
  });

  return (
    <>
      <PageHeader
        title="Users & KYC"
        action={
          <Button variant="contained" onClick={() => setCreating(true)}>
            Create staff user
          </Button>
        }
      />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 2 }}>
        <TextField label="Search email / name" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
        <TextField select label="Role" value={filters.role} onChange={(e) => setFilters({ ...filters, role: e.target.value })} sx={{ minWidth: 160 }}>
          <MenuItem value="">All</MenuItem>
          {Object.entries(ROLE_LABELS).map(([k, l]) => (
            <MenuItem key={k} value={k}>
              {l}
            </MenuItem>
          ))}
        </TextField>
        <TextField select label="KYC" value={filters.kycStatus} onChange={(e) => setFilters({ ...filters, kycStatus: e.target.value })} sx={{ minWidth: 160 }}>
          <MenuItem value="">All</MenuItem>
          {['NOT_STARTED', 'VERIFIED', 'REJECTED'].map((k) => (
            <MenuItem key={k} value={k}>
              {k.replace('_', ' ').toLowerCase()}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      {error && <ApiErrorAlert error={error} />}
      {isLoading && <Skeleton variant="rounded" height={200} />}
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {data?.meta.total ?? 0} users
      </Typography>
      <Stack spacing={1}>
        {data?.data.map((u) => (
          <UserRow key={u.id} user={u} />
        ))}
      </Stack>

      {creating && (
        <FormDialog
          open
          title="Create staff user"
          fields={[
            { name: 'firstName', label: 'First name', required: true },
            { name: 'lastName', label: 'Last name', required: true },
            { name: 'email', label: 'Email', required: true },
            { name: 'password', label: 'Password (8+ chars, letter + digit)', type: 'password', required: true },
            { name: 'role', label: 'Role (CLAIMS_OFFICER or ADMIN)', required: true, defaultValue: 'CLAIMS_OFFICER' },
          ]}
          submitLabel="Create"
          pending={create.isPending}
          onSubmit={(v) => create.mutate({ ...v, role: v.role.trim().toUpperCase() })}
          onClose={() => setCreating(false)}
        />
      )}
      {create.error && <ApiErrorAlert error={create.error} />}
    </>
  );
}

function UserRow({ user }) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [open, setOpen] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const detail = useQuery({ queryKey: ['admin-user', user.id], queryFn: () => adminApi.getUser(user.id), enabled: open });
  const refresh = (msg) => () => {
    queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    queryClient.invalidateQueries({ queryKey: ['admin-user', user.id] });
    setRejecting(false);
    notify(msg);
  };
  const status = useMutation({
    mutationFn: () => adminApi.setUserStatus(user.id, user.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'),
    onSuccess: refresh('Status updated'),
  });
  const kyc = useMutation({ mutationFn: (body) => adminApi.decideKyc(user.id, body), onSuccess: refresh('KYC updated') });

  return (
    <Card>
      <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Box sx={{ flexGrow: 1 }}>
            <Typography fontWeight={600}>
              {user.firstName} {user.lastName} <Chip size="small" label={ROLE_LABELS[user.role]} sx={{ ml: 1 }} />
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {user.email} · joined {formatDate(user.createdAt)}
            </Typography>
          </Box>
          <StatusChip status={user.status} />
          {user.role === 'CUSTOMER' && <StatusChip status={user.kycStatus} />}
          <Button size="small" onClick={() => setOpen(!open)}>
            {open ? 'Hide' : 'Details'}
          </Button>
          <Button size="small" color={user.status === 'ACTIVE' ? 'error' : 'primary'} disabled={status.isPending} onClick={() => status.mutate()}>
            {user.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
          </Button>
        </Box>
        <Collapse in={open} unmountOnExit>
          <Box sx={{ mt: 1.5 }}>
            <ApiErrorAlert error={status.error || kyc.error || detail.error} />
            {detail.data && (
              <Stack spacing={1}>
                <Typography variant="body2">
                  Phone {detail.data.phone || '-'} · DOB {detail.data.profile?.dateOfBirth || '-'} · {detail.data.profile?.city || '-'}
                </Typography>
                <Typography variant="subtitle2">KYC documents</Typography>
                {detail.data.kycDocuments?.length ? (
                  detail.data.kycDocuments.map((d) => (
                    <Box key={d.id} sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                      <Typography variant="body2">
                        {d.docType}: {d.fileName}
                      </Typography>
                      <Button size="small" onClick={() => adminApi.openKycDocument(user.id, d.id)}>
                        View
                      </Button>
                    </Box>
                  ))
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    None uploaded
                  </Typography>
                )}
                {user.role === 'CUSTOMER' && (
                  <Stack direction="row" spacing={1}>
                    <Button size="small" variant="outlined" color="success" disabled={kyc.isPending} onClick={() => kyc.mutate({ kycStatus: 'VERIFIED' })}>
                      Verify KYC
                    </Button>
                    <Button size="small" variant="outlined" color="error" onClick={() => setRejecting(true)}>
                      Reject KYC
                    </Button>
                  </Stack>
                )}
              </Stack>
            )}
          </Box>
        </Collapse>
      </CardContent>
      {rejecting && (
        <FormDialog
          open
          title="Reject KYC"
          fields={[{ name: 'reason', label: 'Reason', required: true }]}
          submitLabel="Reject"
          color="error"
          pending={kyc.isPending}
          onSubmit={(v) => kyc.mutate({ kycStatus: 'REJECTED', reason: v.reason })}
          onClose={() => setRejecting(false)}
        />
      )}
    </Card>
  );
}
