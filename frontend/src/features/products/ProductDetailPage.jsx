import { Link as RouterLink, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CardContent, Chip, List, ListItem, ListItemIcon, ListItemText, Skeleton, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import { productsApi } from '../../api/productsApi.js';
import { FREQUENCY_LABELS, INSURANCE_TYPES, formatAmountShort } from '../../utils/insurance.js';

export default function ProductDetailPage() {
  const { code } = useParams();
  const { data: p, isLoading, error } = useQuery({ queryKey: ['product', code], queryFn: () => productsApi.get(code) });

  if (isLoading) return <Skeleton variant="rounded" height={400} />;
  if (error) return <Alert severity="error">This product is not available.</Alert>;

  const meta = INSURANCE_TYPES[p.type];
  const si = p.options.sumInsured;

  return (
    <Stack spacing={3}>
      <Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', color: 'primary.main' }}>
          <meta.Icon />
          <Typography variant="overline">{meta.label} insurance</Typography>
        </Stack>
        <Typography variant="h4" component="h1">
          {p.name}
        </Typography>
        <Typography variant="h6" color="text.secondary" sx={{ fontWeight: 400, mt: 0.5 }}>
          {p.tagline}
        </Typography>
        <Typography sx={{ mt: 2, maxWidth: 800 }}>{p.description}</Typography>
        <Stack direction="row" spacing={1} sx={{ mt: 2, flexWrap: 'wrap', rowGap: 1 }}>
          {si && <Chip label={`Cover ${formatAmountShort(si[0])} – ${formatAmountShort(si[si.length - 1])}`} />}
          <Chip label={`Pay ${p.options.paymentFrequencies.map((f) => FREQUENCY_LABELS[f].toLowerCase()).join(', ')}`} />
        </Stack>
        <Button component={RouterLink} to={`/quote/${p.code}`} variant="contained" size="large" sx={{ mt: 3 }}>
          Get an instant quote
        </Button>
      </Box>

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
        <BulletCard title="What's covered" items={p.features} icon={<CheckCircleIcon color="success" fontSize="small" />} />
        <BulletCard title="What's not covered" items={p.exclusions} icon={<CancelIcon color="error" fontSize="small" />} />
      </Box>

      {p.riders.length > 0 && (
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>
              Optional {p.type === 'MOTOR' ? 'add-ons' : 'riders'}
            </Typography>
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
              {p.riders.map((r) => (
                <Box key={r.code}>
                  <Typography fontWeight={600}>{r.name}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {r.description}
                  </Typography>
                </Box>
              ))}
            </Box>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}

function BulletCard({ title, items, icon }) {
  return (
    <Card>
      <CardContent>
        <Typography variant="h6">{title}</Typography>
        <List dense disablePadding>
          {items.map((item) => (
            <ListItem key={item} disableGutters>
              <ListItemIcon sx={{ minWidth: 32 }}>{icon}</ListItemIcon>
              <ListItemText primary={item} />
            </ListItem>
          ))}
        </List>
      </CardContent>
    </Card>
  );
}
