import { useState } from 'react';
import { Link as RouterLink, Navigate, useLocation, useNavigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Box, Button, Card, CardContent, Link, Stack, Typography } from '@mui/material';
import FormTextField from '../../components/FormTextField.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { errorMessage } from '../../utils/errors.js';
import { homeForRole } from '../../utils/format.js';

const schema = z.object({
  email: z.email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
});

export default function LoginPage() {
  const { login, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState(null);
  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  // Also covers the moment right after login(): the re-render redirects before navigate() would run
  if (isAuthenticated) return <Navigate to={location.state?.from || homeForRole(user.role)} replace />;

  const onSubmit = async (values) => {
    setError(null);
    try {
      const loggedIn = await login(values);
      navigate(location.state?.from || homeForRole(loggedIn.role), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Login failed'));
    }
  };

  return (
    <Box sx={{ maxWidth: 420, mx: 'auto', mt: { xs: 2, md: 6 } }}>
      <Card>
        <CardContent sx={{ p: 4 }}>
          <Typography variant="h5" component="h1" gutterBottom>
            Log in to LifeSure
          </Typography>
          <Stack component="form" spacing={2} onSubmit={handleSubmit(onSubmit)} noValidate>
            {error && <Alert severity="error">{error}</Alert>}
            <FormTextField control={control} name="email" label="Email" type="email" autoComplete="email" autoFocus />
            <FormTextField
              control={control}
              name="password"
              label="Password"
              type="password"
              autoComplete="current-password"
            />
            <Button type="submit" variant="contained" size="large" disabled={isSubmitting}>
              {isSubmitting ? 'Logging in…' : 'Log in'}
            </Button>
            <Typography variant="body2" sx={{ textAlign: 'center' }}>
              New to LifeSure?{' '}
              <Link component={RouterLink} to="/register" state={location.state}>
                Create an account
              </Link>
            </Typography>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
