import { useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Box, Stack, ToggleButton, ToggleButtonGroup } from '@mui/material';
import FormTextField from '../../../components/FormTextField.jsx';
import { SwitchField, grid, num } from './shared.jsx';

export const schema = z
  .object({
    vehicleType: z.enum(['CAR', 'TWO_WHEELER']),
    make: z.string().trim().min(1, 'Required'),
    model: z.string().trim().min(1, 'Required'),
    fuelType: z.enum(['PETROL', 'DIESEL', 'CNG', 'EV']),
    engineCC: z.preprocess((v) => (v === '' || v === null ? undefined : Number(v)), z.number().int().min(50).max(8000).optional()),
    exShowroomPrice: num().pipe(z.number().min(10_000, 'Enter the ex-showroom price in rupees')),
    registrationDate: z.iso.date('Required'),
    registrationCityTier: num(),
    coverType: z.enum(['COMPREHENSIVE', 'THIRD_PARTY']),
    claimFreeYears: num(),
    claimInLastPolicyYear: z.boolean(),
  })
  .refine((v) => v.fuelType === 'EV' || v.engineCC !== undefined, { message: 'Required', path: ['engineCC'] });

export const defaultValues = ({ me }) => ({
  vehicleType: 'CAR',
  make: '',
  model: '',
  fuelType: 'PETROL',
  engineCC: '',
  exShowroomPrice: '',
  registrationDate: '',
  registrationCityTier: me?.profile?.cityTier ?? 2,
  coverType: 'COMPREHENSIVE',
  claimFreeYears: 0,
  claimInLastPolicyYear: false,
});

export const toInput = ({ engineCC, ...v }) => (v.fuelType === 'EV' ? v : { ...v, engineCC });

export function Fields({ control, setValue }) {
  const [vehicleType, fuelType, claimInLastPolicyYear] = useWatch({
    control,
    name: ['vehicleType', 'fuelType', 'claimInLastPolicyYear'],
  });

  return (
    <Stack spacing={2.5}>
      <ToggleButtonGroup
        exclusive
        color="primary"
        size="small"
        value={vehicleType}
        onChange={(_e, v) => v && setValue('vehicleType', v, { shouldDirty: true })}
      >
        <ToggleButton value="CAR">Car</ToggleButton>
        <ToggleButton value="TWO_WHEELER">Two-wheeler</ToggleButton>
      </ToggleButtonGroup>

      <Box sx={grid}>
        <FormTextField control={control} name="make" label="Make" placeholder={vehicleType === 'CAR' ? 'e.g. Maruti' : 'e.g. Honda'} />
        <FormTextField control={control} name="model" label="Model" placeholder={vehicleType === 'CAR' ? 'e.g. Baleno' : 'e.g. Activa'} />
        <FormTextField
          control={control}
          name="fuelType"
          label="Fuel"
          options={[
            { value: 'PETROL', label: 'Petrol' },
            { value: 'DIESEL', label: 'Diesel' },
            { value: 'CNG', label: 'CNG' },
            { value: 'EV', label: 'Electric' },
          ]}
        />
        {fuelType !== 'EV' && <FormTextField control={control} name="engineCC" label="Engine capacity (cc)" type="number" />}
        <FormTextField control={control} name="exShowroomPrice" label="Ex-showroom price (₹)" type="number" />
        <FormTextField control={control} name="registrationDate" label="Registration date" type="date" />
        <FormTextField
          control={control}
          name="registrationCityTier"
          label="Registration city"
          options={[
            { value: 1, label: 'Tier 1 (metro)' },
            { value: 2, label: 'Tier 2' },
            { value: 3, label: 'Tier 3 / other' },
          ]}
        />
        <FormTextField
          control={control}
          name="coverType"
          label="Cover"
          options={[
            { value: 'COMPREHENSIVE', label: 'Comprehensive (own damage + third party)' },
            { value: 'THIRD_PARTY', label: 'Third party only' },
          ]}
        />
        <SwitchField control={control} name="claimInLastPolicyYear" label="I made a claim last year" />
        {!claimInLastPolicyYear && (
          <FormTextField
            control={control}
            name="claimFreeYears"
            label="Claim-free years"
            options={[0, 1, 2, 3, 4, 5].map((n) => ({ value: n, label: n === 5 ? '5 or more' : String(n) }))}
          />
        )}
      </Box>
    </Stack>
  );
}
