import { Link as RouterLink } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CardActionArea, CardContent, Skeleton, Stack, Typography } from '@mui/material';
import { applicationsApi } from '../../api/applicationsApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { formatDate, formatINR } from '../../utils/format.js';
import { INSURANCE_TYPES } from '../../utils/insurance.js';

export default function ApplicationsListPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['applications', 'me'],
    queryFn: () => applicationsApi.listMine({ limit: 50 }),
  });

  return (
    <>
      <PageHeader
        title="My applications"
        subtitle="Applications created from your saved quotes."
        action={
          <Button component={RouterLink} to="/app/quotes" variant="outlined">
            My quotes
          </Button>
        }
      />
      {error && <Alert severity="error">Could not load applications.</Alert>}
      {isLoading && <Skeleton variant="rounded" height={160} />}
      {data?.data.length === 0 && <Alert severity="info">No applications yet. Apply from one of your saved quotes.</Alert>}
      <Stack spacing={1.5}>
        {data?.data.map((a) => {
          const meta = INSURANCE_TYPES[a.insuranceType];
          return (
            <Card key={a.id}>
              <CardActionArea component={RouterLink} to={`/app/applications/${a.id}`}>
                <CardContent sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: '1fr auto' }, alignItems: 'center' }}>
                  <Box>
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                      {meta && <meta.Icon fontSize="small" color="primary" />}
                      <Typography fontWeight={700}>{a.productName || a.productCode}</Typography>
                      <StatusChip status={a.status} />
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                      {a.applicationNumber} · created {formatDate(a.createdAt)}
                    </Typography>
                  </Box>
                  <Typography variant="h6">{formatINR(a.finalPremium ?? a.quotedPremium)}</Typography>
                </CardContent>
              </CardActionArea>
            </Card>
          );
        })}
      </Stack>
    </>
  );
}
