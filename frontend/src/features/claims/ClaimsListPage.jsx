import { useState } from 'react';
import { Link as RouterLink } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CardActionArea, CardContent, Chip, Skeleton, Stack, Typography } from '@mui/material';
import { claimsApi } from '../../api/claimsApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { formatDate, formatINR } from '../../utils/format.js';
import { INSURANCE_TYPES } from '../../utils/insurance.js';

export const claimTypeLabel = (t) => String(t || '').replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

/** Customer list (mode="customer") or staff queue (mode="staff"). */
export default function ClaimsListPage({ mode = 'customer' }) {
  const staff = mode === 'staff';
  const [tab, setTab] = useState(staff ? 'unassigned' : 'all');
  const params = staff
    ? { limit: 100, ...(tab === 'unassigned' && { status: 'SUBMITTED' }), ...(tab === 'mine' && { assignedTo: 'me' }) }
    : { limit: 100 };
  const { data, isLoading, error } = useQuery({
    queryKey: ['claims', mode, tab],
    queryFn: () => (staff ? claimsApi.list(params) : claimsApi.listMine(params)),
  });
  const base = staff ? '/staff/claims' : '/app/claims';

  return (
    <>
      <PageHeader
        title={staff ? 'Claims queue' : 'My claims'}
        subtitle={staff ? 'Review, approve and settle claims.' : 'Track your claims until settlement.'}
        action={
          <Button component={RouterLink} to={`${base}/new`} variant="contained">
            {staff ? 'File on behalf of nominee' : 'File a claim'}
          </Button>
        }
      />
      {staff && (
        <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
          {[
            ['unassigned', 'New'],
            ['mine', 'Assigned to me'],
            ['all', 'All'],
          ].map(([v, l]) => (
            <Chip key={v} label={l} color={tab === v ? 'primary' : 'default'} onClick={() => setTab(v)} />
          ))}
        </Stack>
      )}
      {error && <Alert severity="error">Could not load claims.</Alert>}
      {isLoading && <Skeleton variant="rounded" height={160} />}
      {data?.data.length === 0 && <Alert severity="info">No claims here.</Alert>}
      <Stack spacing={1.5}>
        {data?.data.map((c) => {
          const meta = INSURANCE_TYPES[c.insuranceType];
          return (
            <Card key={c.id}>
              <CardActionArea component={RouterLink} to={`${base}/${c.id}`}>
                <CardContent sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: '1fr auto' }, alignItems: 'center' }}>
                  <Box>
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                      {meta && <meta.Icon fontSize="small" color="primary" />}
                      <Typography fontWeight={700}>{claimTypeLabel(c.claimType)}</Typography>
                      <StatusChip status={c.status} />
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                      {c.claimNumber} · policy {c.policyNumber} · incident {formatDate(c.incidentDate)}
                    </Typography>
                  </Box>
                  <Box sx={{ textAlign: { sm: 'right' } }}>
                    <Typography variant="h6">{formatINR(c.claimedAmount)}</Typography>
                    {c.approvedAmount !== null && c.approvedAmount !== undefined && (
                      <Typography variant="caption" color="success.main">
                        approved {formatINR(c.approvedAmount)}
                      </Typography>
                    )}
                  </Box>
                </CardContent>
              </CardActionArea>
            </Card>
          );
        })}
      </Stack>
    </>
  );
}
