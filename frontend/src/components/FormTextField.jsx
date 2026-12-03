import { Controller } from 'react-hook-form';
import { MenuItem, TextField } from '@mui/material';

/**
 * MUI TextField bound to react-hook-form.
 *   <FormTextField control={control} name="city" label="City" />
 *   <FormTextField control={control} name="gender" label="Gender" options={[{ value: 'MALE', label: 'Male' }]} />
 */
export default function FormTextField({ control, name, options, helperText, type, ...props }) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <TextField
          {...field}
          value={field.value ?? ''}
          type={type}
          select={!!options}
          error={!!fieldState.error}
          helperText={fieldState.error?.message ?? helperText}
          fullWidth
          slotProps={type === 'date' ? { inputLabel: { shrink: true } } : undefined}
          {...props}
        >
          {options?.map((o) => (
            <MenuItem key={o.value} value={o.value}>
              {o.label}
            </MenuItem>
          ))}
        </TextField>
      )}
    />
  );
}
