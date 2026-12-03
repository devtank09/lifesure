import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Box, Button, Stack, Typography } from '@mui/material';
import { usersApi } from '../../api/usersApi.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import FormTextField from '../../components/FormTextField.jsx';
import { useNotify } from '../../components/SnackbarProvider.jsx';
import { applyFieldErrors, errorMessage } from '../../utils/errors.js';

export const GENDER_OPTIONS = [
  { value: 'FEMALE', label: 'Female' },
  { value: 'MALE', label: 'Male' },
  { value: 'OTHER', label: 'Other' },
];

// Occupation classes drive personal accident pricing (docs/BUSINESS_RULES.md §3)
const OCCUPATION_CLASS_OPTIONS = [
  { value: '1', label: 'Class 1: office / desk work' },
  { value: '2', label: 'Class 2: field work, light manual' },
  { value: '3', label: 'Class 3: heavy manual, drivers, construction' },
  { value: '4', label: 'Class 4: mining, explosives, professional sports' },
];

// Optional fields are '' when empty; only filled fields are sent to the API.
const schema = z.object({
  firstName: z.string().trim().min(1, 'Required').max(50),
  lastName: z.string().trim().min(1, 'Required').max(50),
  phone: z.string().trim().regex(/^(\+?\d{10,14})?$/, 'Enter a valid phone number'),
  dateOfBirth: z.string(),
  gender: z.string(),
  addressLine1: z.string().trim().max(120),
  addressLine2: z.string().trim().max(120),
  city: z.string().trim().max(60),
  state: z.string().trim().max(60),
  pincode: z.string().trim().regex(/^(\d{6})?$/, 'Pincode must be 6 digits'),
  occupation: z.string().trim().max(80),
  occupationClass: z.string(),
  annualIncome: z.string().trim().regex(/^(\d+(\.\d{1,2})?)?$/, 'Enter an amount in rupees'),
});
const FIELDS = Object.keys(schema.shape);

const toForm = (me) => {
  const p = me.profile || {};
  return {
    firstName: me.firstName || '',
    lastName: me.lastName || '',
    phone: me.phone || '',
    dateOfBirth: p.dateOfBirth || '',
    gender: p.gender || '',
    addressLine1: p.addressLine1 || '',
    addressLine2: p.addressLine2 || '',
    city: p.city || '',
    state: p.state || '',
    pincode: p.pincode || '',
    occupation: p.occupation || '',
    occupationClass: p.occupationClass ? String(p.occupationClass) : '',
    annualIncome: p.annualIncome !== null && p.annualIncome !== undefined ? String(p.annualIncome) : '',
  };
};

const toPayload = (values) => {
  const payload = {};
  for (const [key, value] of Object.entries(values)) {
    if (value === '') continue;
    if (key === 'occupationClass') payload[key] = Number(value);
    else if (key === 'annualIncome') payload[key] = Number(value);
    else payload[key] = value;
  }
  return payload;
};

export default function PersonalDetailsTab({ me }) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const { updateUser } = useAuth();
  const isCustomer = me.role === 'CUSTOMER';

  const {
    control,
    handleSubmit,
    setError,
    reset,
    formState: { isDirty },
  } = useForm({ resolver: zodResolver(schema), defaultValues: toForm(me) });

  const mutation = useMutation({
    mutationFn: (values) => usersApi.updateMe(toPayload(values)),
    onSuccess: (updated) => {
      queryClient.setQueryData(['me'], updated);
      reset(toForm(updated));
      updateUser({ firstName: updated.firstName, lastName: updated.lastName });
      notify('Profile saved');
    },
    onError: (err) => {
      if (!applyFieldErrors(err, setError, FIELDS)) notify(errorMessage(err), 'error');
    },
  });

  const grid = { display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } };

  return (
    <Stack component="form" spacing={3} onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate>
      <Section title="Basic details">
        <Box sx={grid}>
          <FormTextField control={control} name="firstName" label="First name" />
          <FormTextField control={control} name="lastName" label="Last name" />
          <FormTextField control={control} name="phone" label="Mobile" />
          {isCustomer && <FormTextField control={control} name="dateOfBirth" label="Date of birth" type="date" />}
          {isCustomer && <FormTextField control={control} name="gender" label="Gender" options={GENDER_OPTIONS} />}
        </Box>
      </Section>

      {isCustomer && (
        <>
          <Section title="Address">
            <Box sx={grid}>
              <FormTextField control={control} name="addressLine1" label="Address line 1" />
              <FormTextField control={control} name="addressLine2" label="Address line 2" />
              <FormTextField
                control={control}
                name="city"
                label="City"
                helperText={me.profile?.cityTier ? `Tier ${me.profile.cityTier} city` : undefined}
              />
              <FormTextField control={control} name="state" label="State" />
              <FormTextField control={control} name="pincode" label="Pincode" />
            </Box>
          </Section>

          <Section title="Work & income">
            <Box sx={grid}>
              <FormTextField control={control} name="occupation" label="Occupation" />
              <FormTextField
                control={control}
                name="occupationClass"
                label="Occupation class"
                options={OCCUPATION_CLASS_OPTIONS}
              />
              <FormTextField control={control} name="annualIncome" label="Annual income (₹)" inputMode="decimal" />
            </Box>
          </Section>
        </>
      )}

      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
        <Button onClick={() => reset(toForm(me))} disabled={!isDirty || mutation.isPending}>
          Discard changes
        </Button>
        <Button type="submit" variant="contained" disabled={!isDirty || mutation.isPending}>
          {mutation.isPending ? 'Saving…' : 'Save'}
        </Button>
      </Box>
    </Stack>
  );
}

function Section({ title, children }) {
  return (
    <Box>
      <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1.5 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}
