import { useState } from 'react';
import { Link as RouterLink, Navigate, useLocation, useNavigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Box, Button, Card, CardContent, Link, Stack, Typography } from '@mui/material';
import FormTextField from '../../components/FormTextField.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { applyFieldErrors, errorMessage } from '../../utils/errors.js';

// Mirrors the server rules in services/user-service/src/validators/users.schemas.js
const schema = z
  .object({
    firstName: z.string().trim().min(1, 'Required').max(50),
    lastName: z.string().trim().min(1, 'Required').max(50),
    email: z.email('Enter a valid email'),
    phone: z.string().trim().regex(/^(\+?\d{10,14})?$/, 'Enter a valid phone number'),
    password: z
      .string()
      .min(8, 'At least 8 characters')
      .regex(/[A-Za-z]/, 'Must contain a letter')
      .regex(/\d/, 'Must contain a digit'),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });

const FIELDS = ['firstName', 'lastName', 'email', 'phone', 'password'];

export default function RegisterPage() {
  const { register: registerUser, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState(null);
  const {
    control,
    handleSubmit,
    setError: setFieldError,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { firstName: '', lastName: '', email: '', phone: '', password: '', confirmPassword: '' },
  });

  if (isAuthenticated) {
    return <Navigate to={location.state?.from || '/app/profile'} replace state={location.state?.from ? undefined : { welcome: true }} />;
  }

  const onSubmit = async ({ confirmPassword: _confirm, phone, ...values }) => {
    setError(null);
    try {
      await registerUser({ ...values, ...(phone && { phone }) });
      navigate(location.state?.from || '/app/profile', { replace: true, state: { welcome: true } });
    } catch (err) {
      if (!applyFieldErrors(err, setFieldError, FIELDS)) setError(errorMessage(err, 'Registration failed'));
    }
  };

  return (
    <Box sx={{ maxWidth: 480, mx: 'auto', mt: { xs: 2, md: 6 } }}>
      <Card>
        <CardContent sx={{ p: 4 }}>
          <Typography variant="h5" component="h1" gutterBottom>
            Create your account
          </Typography>
          <Stack component="form" spacing={2} onSubmit={handleSubmit(onSubmit)} noValidate>
            {error && <Alert severity="error">{error}</Alert>}
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <FormTextField control={control} name="firstName" label="First name" autoComplete="given-name" />
              <FormTextField control={control} name="lastName" label="Last name" autoComplete="family-name" />
            </Stack>
            <FormTextField control={control} name="email" label="Email" type="email" autoComplete="email" />
            <FormTextField control={control} name="phone" label="Mobile (optional)" autoComplete="tel" />
            <FormTextField
              control={control}
              name="password"
              label="Password"
              type="password"
              autoComplete="new-password"
              helperText="At least 8 characters with a letter and a digit"
            />
            <FormTextField
              control={control}
              name="confirmPassword"
              label="Confirm password"
              type="password"
              autoComplete="new-password"
            />
            <Button type="submit" variant="contained" size="large" disabled={isSubmitting}>
              {isSubmitting ? 'Creating account…' : 'Create account'}
            </Button>
            <Typography variant="body2" sx={{ textAlign: 'center' }}>
              Already have an account?{' '}
              <Link component={RouterLink} to="/login">
                Log in
              </Link>
            </Typography>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
