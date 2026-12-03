import { Controller } from 'react-hook-form';
import { Box, Checkbox, FormControlLabel, Typography } from '@mui/material';
import { formatINR } from '../../utils/format.js';

/** Checkbox list bound to the `riders` array field. Shows the price once the rider is priced. */
export default function RidersPicker({ control, product, pricedRiders = [] }) {
  if (!product.riders.length) return null;
  const isMotor = product.type === 'MOTOR';

  return (
    <Box>
      <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
        {isMotor ? 'Add-ons' : 'Riders'} <Typography component="span" color="text.secondary">(optional)</Typography>
      </Typography>
      <Controller
        name="riders"
        control={control}
        render={({ field }) => (
          <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            {product.riders.map((r) => {
              const checked = field.value.includes(r.code);
              const priced = pricedRiders.find((p) => p.code === r.code);
              return (
                <Box
                  key={r.code}
                  sx={{ border: 1, borderColor: checked ? 'primary.main' : 'divider', borderRadius: 2, px: 1.5, py: 1 }}
                >
                  <FormControlLabel
                    sx={{ alignItems: 'flex-start', m: 0, width: '100%' }}
                    control={
                      <Checkbox
                        sx={{ mt: -0.75, ml: -1 }}
                        checked={checked}
                        onChange={(e) =>
                          field.onChange(
                            e.target.checked ? [...field.value, r.code] : field.value.filter((c) => c !== r.code),
                          )
                        }
                      />
                    }
                    label={
                      <Box>
                        <Typography fontWeight={600}>
                          {r.name}
                          {priced && (
                            <Typography component="span" color="primary.main" sx={{ ml: 1 }}>
                              +{formatINR(priced.premium)}
                            </Typography>
                          )}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {r.description}
                        </Typography>
                      </Box>
                    }
                  />
                </Box>
              );
            })}
          </Box>
        )}
      />
    </Box>
  );
}
