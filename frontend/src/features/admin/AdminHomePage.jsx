import { Link as RouterLink } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Box, Card, CardActionArea, CardContent, Typography } from '@mui/material';
import PageHeader from '../../components/PageHeader.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { applicationsApi } from '../../api/applicationsApi.js';
import { claimsApi } from '../../api/claimsApi.js';
import { adminApi } from '../../api/adminApi.js';
import { paymentsApi } from '../../api/paymentsApi.js';

const count = (q) => (q.isError ? '–' : (q.data?.meta?.total ?? '…'));

export default function AdminHomePage() {
  const { user } = useAuth();
  const underwriting = useQuery({ queryKey: ['admin', 'uw-count'], queryFn: () => applicationsApi.list({ status: 'UNDER_REVIEW', limit: 1 }) });
  const claims = useQuery({ queryKey: ['admin', 'claims-count'], queryFn: () => claimsApi.list({ status: 'SUBMITTED', limit: 1 }) });
  const kyc = useQuery({ queryKey: ['admin', 'kyc-count'], queryFn: () => adminApi.listUsers({ kycStatus: 'NOT_STARTED', role: 'CUSTOMER', limit: 1 }) });
  const users = useQuery({ queryKey: ['admin', 'users-count'], queryFn: () => adminApi.listUsers({ limit: 1 }) });
  const payments = useQuery({ queryKey: ['admin', 'payments-count'], queryFn: () => paymentsApi.list({ status: 'SUCCEEDED', limit: 1 }) });

  const tiles = [
    ['Applications awaiting underwriting', count(underwriting), '/admin/underwriting'],
    ['New claims', count(claims), '/admin/claims'],
    ['Customers without KYC', count(kyc), '/admin/users'],
    ['Users', count(users), '/admin/users'],
    ['Successful payments', count(payments), '/admin/payments'],
    ['Products', 'Manage', '/admin/products'],
    ['Notification log', 'View', '/admin/notifications'],
  ];

  return (
    <>
      <PageHeader title="Admin" subtitle={`Signed in as ${user.firstName} ${user.lastName}`} />
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(3, 1fr)' } }}>
        {tiles.map(([label, value, to]) => (
          <Card key={label}>
            <CardActionArea component={RouterLink} to={to}>
              <CardContent>
                <Typography variant="h4" color="primary.main">
                  {value}
                </Typography>
                <Typography color="text.secondary">{label}</Typography>
              </CardContent>
            </CardActionArea>
          </Card>
        ))}
      </Box>
    </>
  );
}
