import { Controller } from 'react-hook-form';
import { z } from 'zod';
import { FormControlLabel, Switch } from '@mui/material';
import { formatAmountShort } from '../../../utils/insurance.js';

/** Number field that treats '' as missing (so empty inputs do not become 0). */
export const num = (message = 'Required') =>
  z.preprocess((v) => (v === '' || v === null || v === undefined ? undefined : Number(v)), z.number({ error: message }));

export const amountOptions = (amounts = []) => amounts.map((a) => ({ value: a, label: formatAmountShort(a) }));

export const grid = { display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } };

export function SwitchField({ control, name, label }) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <FormControlLabel
          control={<Switch checked={!!field.value} onChange={(e) => field.onChange(e.target.checked)} />}
          label={label}
        />
      )}
    />
  );
}
