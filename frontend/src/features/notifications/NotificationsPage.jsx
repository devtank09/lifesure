import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CardActionArea, CardContent, Skeleton, Stack, Typography } from '@mui/material';
import { notificationsApi } from '../../api/notificationsApi.js';
import PageHeader from '../../components/PageHeader.jsx';

export default function NotificationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ['notifications', 'all'], queryFn: () => notificationsApi.listMine({ limit: 100 }) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['notifications'] });
  const markRead = useMutation({ mutationFn: notificationsApi.markRead, onSuccess: refresh });
  const markAll = useMutation({ mutationFn: notificationsApi.markAllRead, onSuccess: refresh });

  return (
    <>
      <PageHeader
        title="Notifications"
        action={
          <Button variant="outlined" onClick={() => markAll.mutate()}>
            Mark all read
          </Button>
        }
      />
      {error && <Alert severity="error">Could not load notifications.</Alert>}
      {isLoading && <Skeleton variant="rounded" height={200} />}
      {data?.data.length === 0 && <Alert severity="info">No notifications yet.</Alert>}
      <Stack spacing={1}>
        {data?.data.map((n) => (
          <Card key={n.id} sx={{ borderLeft: 4, borderLeftColor: n.read ? 'divider' : 'secondary.main' }}>
            <CardActionArea
              onClick={() => {
                if (!n.read) markRead.mutate(n.id);
                if (n.link) navigate(n.link);
              }}
            >
              <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
                  <Typography fontWeight={n.read ? 400 : 700}>{n.subject}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                    {new Date(n.createdAt).toLocaleString('en-IN')}
                  </Typography>
                </Box>
                <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-line' }}>
                  {n.body}
                </Typography>
              </CardContent>
            </CardActionArea>
          </Card>
        ))}
      </Stack>
    </>
  );
}
