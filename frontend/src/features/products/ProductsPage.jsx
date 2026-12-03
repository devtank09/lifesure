import { Link as RouterLink, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CardActions, CardContent, Chip, Skeleton, Stack, Typography } from '@mui/material';
import { productsApi } from '../../api/productsApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import { INSURANCE_TYPES } from '../../utils/insurance.js';

export default function ProductsPage() {
  const [params, setParams] = useSearchParams();
  const type = INSURANCE_TYPES[params.get('type')] ? params.get('type') : '';
  const { data: products, isLoading, error } = useQuery({
    queryKey: ['products', type],
    queryFn: () => productsApi.list(type),
  });

  return (
    <>
      <PageHeader title="Insurance products" subtitle="Pick a plan and get an instant premium. No login needed." />

      <Stack direction="row" spacing={1} sx={{ mb: 3, flexWrap: 'wrap', rowGap: 1 }}>
        <Chip label="All" color={type ? 'default' : 'primary'} onClick={() => setParams({})} />
        {Object.entries(INSURANCE_TYPES).map(([key, meta]) => (
          <Chip
            key={key}
            icon={<meta.Icon />}
            label={meta.label}
            color={type === key ? 'primary' : 'default'}
            onClick={() => setParams({ type: key })}
          />
        ))}
      </Stack>

      {error && <Alert severity="error">Could not load products.</Alert>}
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
        {isLoading && [1, 2].map((i) => <Skeleton key={i} variant="rounded" height={220} />)}
        {products?.map((p) => <ProductCard key={p.code} product={p} />)}
      </Box>
      {products?.length === 0 && <Alert severity="info">No products available in this category.</Alert>}
    </>
  );
}

function ProductCard({ product }) {
  const meta = INSURANCE_TYPES[product.type];
  return (
    <Card sx={{ display: 'flex', flexDirection: 'column' }}>
      <CardContent sx={{ flexGrow: 1 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1, color: 'primary.main' }}>
          <meta.Icon />
          <Typography variant="overline">{meta.label}</Typography>
        </Stack>
        <Typography variant="h6">{product.name}</Typography>
        <Typography color="text.secondary" sx={{ mb: 1.5 }}>
          {product.tagline}
        </Typography>
        <Box component="ul" sx={{ m: 0, pl: 2.5, color: 'text.secondary' }}>
          {product.features.slice(0, 3).map((f) => (
            <li key={f}>
              <Typography variant="body2">{f}</Typography>
            </li>
          ))}
        </Box>
      </CardContent>
      <CardActions sx={{ px: 2, pb: 2 }}>
        <Button component={RouterLink} to={`/quote/${product.code}`} variant="contained">
          Get a quote
        </Button>
        <Button component={RouterLink} to={`/products/${product.code}`}>
          Details
        </Button>
      </CardActions>
    </Card>
  );
}
