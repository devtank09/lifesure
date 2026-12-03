import { z } from 'zod';
import { Box } from '@mui/material';
import FormTextField from '../../../components/FormTextField.jsx';
import { OCCUPATION_CLASSES, ageFromDob } from '../../../utils/insurance.js';
import { amountOptions, grid, num } from './shared.jsx';

export const schema = z.object({
  age: num().pipe(z.number().int().min(0).max(120)),
  occupationClass: num(),
  annualIncome: num().pipe(z.number().positive('Must be more than 0')),
  sumInsured: num(),
});

export const defaultValues = ({ product, me }) => ({
  age: ageFromDob(me?.profile?.dateOfBirth),
  occupationClass: me?.profile?.occupationClass ?? 1,
  annualIncome: me?.profile?.annualIncome ?? '',
  sumInsured: product.options.sumInsured[0],
});

export const toInput = (v) => v;

export function Fields({ control, product }) {
  return (
    <Box sx={grid}>
      <FormTextField control={control} name="age" label="Your age" type="number" />
      <FormTextField control={control} name="annualIncome" label="Annual income (₹)" type="number" />
      <FormTextField
        control={control}
        name="occupationClass"
        label="Occupation"
        options={Object.entries(OCCUPATION_CLASSES).map(([value, label]) => ({ value: Number(value), label }))}
        sx={{ gridColumn: { sm: '1 / span 2' } }}
      />
      <FormTextField
        control={control}
        name="sumInsured"
        label="Sum insured"
        options={amountOptions(product.options.sumInsured)}
        helperText="Up to 12× your annual income"
      />
    </Box>
  );
}
