import { Controller, useFieldArray, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Box, Button, IconButton, MenuItem, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import FormTextField from '../../../components/FormTextField.jsx';
import { PED_LABELS, RELATIONSHIP_LABELS, ageFromDob } from '../../../utils/insurance.js';
import { amountOptions, grid, num } from './shared.jsx';

export const schema = z.object({
  planType: z.enum(['INDIVIDUAL', 'FAMILY_FLOATER']),
  members: z
    .array(
      z.object({
        relationship: z.string().min(1, 'Required'),
        age: num().pipe(z.number().int().min(0, 'Invalid age').max(120, 'Invalid age')),
        preExistingConditions: z.array(z.string()),
      }),
    )
    .min(1),
  sumInsured: num(),
  cityTier: num(),
});

const FLOATER_RELATIONSHIPS = ['SELF', 'SPOUSE', 'SON', 'DAUGHTER'];

export function defaultValues({ product, me }) {
  const self = { relationship: 'SELF', age: ageFromDob(me?.profile?.dateOfBirth), preExistingConditions: [] };
  const family = (me?.familyMembers || [])
    .filter((m) => FLOATER_RELATIONSHIPS.includes(m.relationship))
    .map((m) => ({ relationship: m.relationship, age: ageFromDob(m.dateOfBirth), preExistingConditions: [] }));
  return {
    planType: family.length ? 'FAMILY_FLOATER' : 'INDIVIDUAL',
    members: [self, ...family].slice(0, 6),
    sumInsured: product.options.sumInsured.includes(500_000) ? 500_000 : product.options.sumInsured[0],
    cityTier: me?.profile?.cityTier ?? 2,
  };
}

export const toInput = (v) => v;

export function Fields({ control, product, setValue }) {
  const { fields, append, remove } = useFieldArray({ control, name: 'members' });
  const planType = useWatch({ control, name: 'planType' });
  const relationships = planType === 'FAMILY_FLOATER' ? FLOATER_RELATIONSHIPS : Object.keys(RELATIONSHIP_LABELS);

  const changePlan = (_e, value) => {
    if (!value) return;
    setValue('planType', value, { shouldDirty: true });
    if (value === 'INDIVIDUAL' && fields.length > 1) remove(fields.map((_, i) => i).slice(1));
  };

  return (
    <Stack spacing={2.5}>
      <ToggleButtonGroup exclusive color="primary" value={planType} onChange={changePlan} size="small">
        <ToggleButton value="INDIVIDUAL">Individual</ToggleButton>
        <ToggleButton value="FAMILY_FLOATER">Family floater</ToggleButton>
      </ToggleButtonGroup>

      <Box>
        <Typography variant="subtitle2" sx={{ mb: 1 }}>
          Who should be covered?
        </Typography>
        <Stack spacing={1.5}>
          {fields.map((f, i) => (
            <Box
              key={f.id}
              sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr 90px 40px', sm: '160px 90px 1fr 40px' }, alignItems: 'start' }}
            >
              <FormTextField
                control={control}
                name={`members.${i}.relationship`}
                label="Member"
                options={relationships.map((r) => ({ value: r, label: RELATIONSHIP_LABELS[r] }))}
              />
              <FormTextField control={control} name={`members.${i}.age`} label="Age" type="number" />
              <Controller
                name={`members.${i}.preExistingConditions`}
                control={control}
                render={({ field }) => (
                  <TextField
                    select
                    fullWidth
                    label="Pre-existing conditions"
                    value={field.value ?? []}
                    onChange={(e) => field.onChange(e.target.value)}
                    sx={{ gridColumn: { xs: '1 / span 2', sm: 'auto' }, gridRow: { xs: 2, sm: 'auto' } }}
                    slotProps={{
                      select: {
                        multiple: true,
                        renderValue: (sel) => (sel.length ? sel.map((c) => PED_LABELS[c]).join(', ') : 'None'),
                        displayEmpty: true,
                      },
                      inputLabel: { shrink: true },
                    }}
                  >
                    {Object.entries(PED_LABELS).map(([value, label]) => (
                      <MenuItem key={value} value={value}>
                        {label}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              />
              <IconButton aria-label="Remove member" onClick={() => remove(i)} disabled={fields.length === 1}>
                <DeleteIcon />
              </IconButton>
            </Box>
          ))}
        </Stack>
        {planType === 'FAMILY_FLOATER' && fields.length < 6 && (
          <Button
            startIcon={<AddIcon />}
            size="small"
            sx={{ mt: 1 }}
            onClick={() => append({ relationship: 'SON', age: '', preExistingConditions: [] })}
          >
            Add member
          </Button>
        )}
      </Box>

      <Box sx={grid}>
        <FormTextField control={control} name="sumInsured" label="Sum insured" options={amountOptions(product.options.sumInsured)} />
        <FormTextField
          control={control}
          name="cityTier"
          label="City"
          options={[
            { value: 1, label: 'Tier 1 (metro)' },
            { value: 2, label: 'Tier 2' },
            { value: 3, label: 'Tier 3 / other' },
          ]}
        />
      </Box>
    </Stack>
  );
}
