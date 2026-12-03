import { Link as RouterLink } from 'react-router';
import { Box, Button, Card, CardActionArea, CardContent, Stack, Typography } from '@mui/material';
import { INSURANCE_TYPES } from '../../utils/insurance.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { homeForRole } from '../../utils/format.js';

const STEPS = ['Get an instant quote', 'Fill a short application', 'Pay online', 'Download your policy'];

export default function HomePage() {
  const { isAuthenticated, user } = useAuth();

  return (
    <Stack spacing={6}>
      <Box sx={{ textAlign: 'center', py: { xs: 4, md: 8 } }}>
        <Typography variant="h3" component="h1" sx={{ fontSize: { xs: 32, md: 48 } }}>
          Insurance made simple.
        </Typography>
        <Typography variant="h6" color="text.secondary" sx={{ mt: 2, maxWidth: 640, mx: 'auto', fontWeight: 400 }}>
          Compare plans, get an instant premium, buy online and file claims, all in one place.
        </Typography>
        <Stack direction="row" spacing={2} sx={{ justifyContent: 'center', mt: 4 }}>
          {isAuthenticated ? (
            <Button component={RouterLink} to={homeForRole(user.role)} variant="contained" size="large">
              Go to my dashboard
            </Button>
          ) : (
            <>
              <Button component={RouterLink} to="/products" variant="contained" size="large">
                Get a quote
              </Button>
              <Button component={RouterLink} to="/register" variant="outlined" size="large">
                Create an account
              </Button>
            </>
          )}
        </Stack>
      </Box>

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
        {Object.entries(INSURANCE_TYPES).map(([type, meta]) => (
          <Card key={type}>
            <CardActionArea component={RouterLink} to={`/products?type=${type}`} sx={{ height: '100%' }}>
              <CardContent>
                <Box sx={{ color: 'primary.main', mb: 1 }}>
                  <meta.Icon fontSize="large" />
                </Box>
                <Typography variant="h6">{meta.label} insurance</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1, mb: 2 }}>
                  {meta.blurb}
                </Typography>
                <Typography variant="body2" color="primary.main" fontWeight={600}>
                  Get an instant quote →
                </Typography>
              </CardContent>
            </CardActionArea>
          </Card>
        ))}
      </Box>

      <Box>
        <Typography variant="h5" sx={{ mb: 2, textAlign: 'center' }}>
          How it works
        </Typography>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
          {STEPS.map((s, i) => (
            <Card key={s}>
              <CardContent sx={{ textAlign: 'center' }}>
                <Typography variant="h4" color="primary.main">
                  {i + 1}
                </Typography>
                <Typography>{s}</Typography>
              </CardContent>
            </Card>
          ))}
        </Box>
      </Box>
    </Stack>
  );
}
