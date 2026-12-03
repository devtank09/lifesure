import { z } from 'zod';
import { Box } from '@mui/material';
import FormTextField from '../../../components/FormTextField.jsx';
import { ageFromDob } from '../../../utils/insurance.js';
import { SwitchField, amountOptions, grid, num } from './shared.jsx';

export const schema = z.object({
  age: num().pipe(z.number().int().min(0).max(120)),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER'], { error: 'Required' }),
  smoker: z.boolean(),
  annualIncome: num().pipe(z.number().positive('Must be more than 0')),
  sumAssured: num(),
  policyTermYears: num(),
});

export const defaultValues = ({ product, me }) => ({
  age: ageFromDob(me?.profile?.dateOfBirth),
  gender: me?.profile?.gender ?? 'MALE',
  smoker: false,
  annualIncome: me?.profile?.annualIncome ?? '',
  sumAssured: product.options.sumInsured.includes(10_000_000) ? 10_000_000 : product.options.sumInsured[0],
  policyTermYears: product.options.policyTermYears.includes(30) ? 30 : product.options.policyTermYears[0],
});

export const toInput = (v) => v;

export function Fields({ control, product }) {
  return (
    <Box sx={grid}>
      <FormTextField control={control} name="age" label="Your age" type="number" />
      <FormTextField
        control={control}
        name="gender"
        label="Gender"
        options={[
          { value: 'FEMALE', label: 'Female' },
          { value: 'MALE', label: 'Male' },
          { value: 'OTHER', label: 'Other' },
        ]}
      />
      <FormTextField control={control} name="annualIncome" label="Annual income (₹)" type="number" />
      <SwitchField control={control} name="smoker" label="I smoke or use tobacco" />
      <FormTextField
        control={control}
        name="sumAssured"
        label="Life cover (sum assured)"
        options={amountOptions(product.options.sumInsured)}
      />
      <FormTextField
        control={control}
        name="policyTermYears"
        label="Cover for"
        options={product.options.policyTermYears.map((y) => ({ value: y, label: `${y} years` }))}
      />
    </Box>
  );
}
