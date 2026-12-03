import { Link as RouterLink } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CardContent, Skeleton, Stack, Typography } from '@mui/material';
import { usersApi } from '../../api/usersApi.js';
import { quotesApi } from '../../api/productsApi.js';
import { applicationsApi, policiesApi } from '../../api/applicationsApi.js';
import { claimsApi } from '../../api/claimsApi.js';
import { notificationsApi } from '../../api/notificationsApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusChip from '../../components/StatusChip.jsx';


export default function DashboardPage() {
  const { data: me, isLoading } = useQuery({ queryKey: ['me'], queryFn: usersApi.getMe });
  const { data: quotes } = useQuery({
    queryKey: ['my-quotes', 'ACTIVE'],
    queryFn: () => quotesApi.listMine({ status: 'ACTIVE', limit: 1 }),
  });
  const activeQuotes = quotes?.meta.total ?? 0;
  const { data: policies } = useQuery({ queryKey: ['my-policies', 'all'], queryFn: () => policiesApi.listMine({ limit: 100 }), retry: false });
  const { data: claims } = useQuery({ queryKey: ['claims', 'customer', 'all'], queryFn: () => claimsApi.listMine({ limit: 100 }), retry: false });
  const { data: unread } = useQuery({ queryKey: ['notifications', 'unread-count'], queryFn: notificationsApi.unreadCount, retry: false });
  const { data: applications } = useQuery({ queryKey: ['applications', 'me'], queryFn: () => applicationsApi.listMine({ limit: 50 }), retry: false });

  if (isLoading) return <Skeleton variant="rounded" height={200} />;

  const profileComplete = me?.profile?.dateOfBirth && me?.profile?.city;
  const kycStatus = me?.kycStatus;

  return (
    <>
      <PageHeader title={`Hello, ${me?.firstName || 'there'}`} subtitle="Here is an overview of your account." />

      {!profileComplete && (
        <Alert
          severity="info"
          sx={{ mb: 2 }}
          action={
            <Button component={RouterLink} to="/app/profile" color="inherit" size="small">
              Complete profile
            </Button>
          }
        >
          Complete your profile so we can give you accurate quotes.
        </Alert>
      )}

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' } }}>
        <Card>
          <CardContent>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography variant="h6">KYC verification</Typography>
              <StatusChip status={kycStatus} />
            </Box>
            <Typography color="text.secondary" sx={{ my: 1 }}>
              {kycStatus === 'VERIFIED'
                ? 'Your identity is verified. You can buy policies.'
                : 'Upload an ID proof and an address proof to buy a policy.'}
            </Typography>
            {kycStatus !== 'VERIFIED' && (
              <Button component={RouterLink} to="/app/profile?tab=kyc" variant="outlined" size="small">
                Upload documents
              </Button>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <Typography variant="h6">My quotes</Typography>
            <Typography color="text.secondary" sx={{ my: 1 }}>
              {activeQuotes
                ? `You have ${activeQuotes} active quote${activeQuotes === 1 ? '' : 's'}.`
                : 'Compare plans and get an instant premium.'}
            </Typography>
            <Stack direction="row" spacing={1}>
              <Button component={RouterLink} to="/products" variant="outlined" size="small">
                Get a quote
              </Button>
              {activeQuotes > 0 && (
                <Button component={RouterLink} to="/app/quotes" size="small">
                  View quotes
                </Button>
              )}
            </Stack>
          </CardContent>
        </Card>

        <CountCard
          title="My policies"
          text={(n) => (n ? `${n} active polic${n === 1 ? 'y' : 'ies'}.` : 'No active policies yet.')}
          count={policies?.data.filter((p) => ['ACTIVE', 'GRACE'].includes(p.status)).length}
          to="/app/policies"
          extra={
            policies?.data.some((p) => p.status === 'GRACE') && (
              <Typography variant="body2" color="warning.main">
                A premium is overdue.
              </Typography>
            )
          }
        />
        <CountCard
          title="My claims"
          text={(n) => (n ? `${n} open claim${n === 1 ? '' : 's'}.` : 'No open claims.')}
          count={claims?.data.filter((c) => !['SETTLED', 'REJECTED', 'WITHDRAWN'].includes(c.status)).length}
          to="/app/claims"
        />
        <CountCard
          title="Notifications"
          text={(n) => (n ? `${n} unread notification${n === 1 ? '' : 's'}.` : 'You are all caught up.')}
          count={unread?.count}
          to="/app/notifications"
        />
        <CountCard
          title="Applications"
          text={(n) => (n ? `${n} application${n === 1 ? '' : 's'} need attention.` : 'No pending applications.')}
          count={applications?.data.filter((a) => ['DRAFT', 'PAYMENT_PENDING', 'UNDER_REVIEW'].includes(a.status)).length}
          to="/app/applications"
        />
      </Box>
    </>
  );
}

function CountCard({ title, text, count, to, extra }) {
  return (
    <Card>
      <CardContent>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Typography variant="h6">{title}</Typography>
          <Typography variant="h5" color="primary.main">
            {count ?? '–'}
          </Typography>
        </Box>
        <Typography color="text.secondary" sx={{ my: 1 }}>
          {count === undefined ? 'Loading…' : text(count)}
        </Typography>
        {extra}
        <Button component={RouterLink} to={to} size="small">
          Open
        </Button>
      </CardContent>
    </Card>
  );
}
