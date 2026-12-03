import { useLocation, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Card, Skeleton, Tab, Tabs } from '@mui/material';
import { usersApi } from '../../api/usersApi.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import PageHeader from '../../components/PageHeader.jsx';
import PersonalDetailsTab from './PersonalDetailsTab.jsx';
import FamilyMembersTab from './FamilyMembersTab.jsx';
import KycTab from './KycTab.jsx';

export default function ProfilePage() {
  const { user } = useAuth();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const isCustomer = user.role === 'CUSTOMER';
  const tabs = isCustomer ? ['details', 'family', 'kyc'] : ['details'];
  const tab = tabs.includes(params.get('tab')) ? params.get('tab') : 'details';

  const { data: me, isLoading, error } = useQuery({ queryKey: ['me'], queryFn: usersApi.getMe });

  return (
    <>
      <PageHeader title="My profile" subtitle={user.email} />
      {location.state?.welcome && (
        <Alert severity="success" sx={{ mb: 2 }}>
          Welcome to LifeSure! Complete your profile and verify your KYC to start buying policies.
        </Alert>
      )}
      <Card>
        <Tabs
          value={tab}
          onChange={(_e, v) => setParams({ tab: v }, { replace: true })}
          variant="scrollable"
          sx={{ borderBottom: 1, borderColor: 'divider', px: 2 }}
        >
          <Tab value="details" label="Personal details" />
          {isCustomer && <Tab value="family" label="Family members" />}
          {isCustomer && <Tab value="kyc" label="KYC" />}
        </Tabs>
        <Box sx={{ p: { xs: 2, md: 3 } }}>
          {isLoading && <Skeleton variant="rounded" height={300} />}
          {error && <Alert severity="error">Could not load your profile.</Alert>}
          {me && tab === 'details' && <PersonalDetailsTab me={me} />}
          {me && tab === 'family' && <FamilyMembersTab />}
          {me && tab === 'kyc' && <KycTab />}
        </Box>
      </Card>
    </>
  );
}
