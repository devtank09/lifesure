import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { paymentsApi } from '../api/paymentsApi.js';
import { newIdempotencyKey } from '../api/files.js';
import { useNotify } from './SnackbarProvider.jsx';
import { errorMessage } from '../utils/errors.js';

/** Shows an API error: message plus the list of reasons for 422 business-rule errors. */
export function ApiErrorAlert({ error, title }) {
  if (!error) return null;
  const body = error?.response?.data?.error;
  const info = body?.details?.info;
  const list = Array.isArray(info) ? info : Array.isArray(body?.details) ? body.details.map((d) => `${d.path}: ${d.message}`) : null;
  return (
    <Alert severity={body?.code === 'BUSINESS_RULE_VIOLATION' ? 'warning' : 'error'}>
      {title && <AlertTitle>{title}</AlertTitle>}
      {body?.message || errorMessage(error)}
      {body?.details?.reason && (
        <Typography variant="caption" component="div">
          ({body.details.reason})
        </Typography>
      )}
      {list && (
        <Box component="ul" sx={{ m: 0, pl: 2 }}>
          {list.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </Box>
      )}
    </Alert>
  );
}

/** Label/value rows (dl). */
export function InfoRows({ rows }) {
  return (
    <Box
      component="dl"
      sx={{ m: 0, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '200px 1fr' }, columnGap: 2, rowGap: 0.75 }}
    >
      {rows
        .filter(Boolean)
        .map(([label, value]) => (
          <Box key={label} sx={{ display: 'contents' }}>
            <Typography component="dt" variant="body2" color="text.secondary">
              {label}
            </Typography>
            <Typography component="dd" variant="body2" sx={{ m: 0, mb: { xs: 1, sm: 0 } }}>
              {value ?? '-'}
            </Typography>
          </Box>
        ))}
    </Box>
  );
}

/**
 * Dialog collecting a few text fields.
 *   fields: [{ name, label, type?, required?, multiline?, defaultValue? }]
 */
export function FormDialog({ open, title, text, fields = [], submitLabel = 'Confirm', onSubmit, onClose, pending, color = 'primary' }) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.name, f.defaultValue ?? ''])));
  const missing = fields.some((f) => f.required && String(values[f.name] ?? '').trim() === '');
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {text && <Typography color="text.secondary">{text}</Typography>}
          {fields.map((f) => (
            <TextField
              key={f.name}
              label={f.label}
              type={f.type}
              required={f.required}
              multiline={f.multiline}
              minRows={f.multiline ? 2 : undefined}
              value={values[f.name]}
              onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
              fullWidth
            />
          ))}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" color={color} disabled={missing || pending} onClick={() => onSubmit(values)}>
          {submitLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

const KEY = (purpose, target) => `lifesure:idem:${purpose}:${target}`;

/**
 * Starts a mock payment and opens the checkout page.
 *   const pay = useStartPayment(); pay.mutate({ purpose: 'NEW_POLICY', applicationId })
 * The idempotency key is kept per purpose/target so a double click re-uses the same payment.
 */
export function useStartPayment() {
  const navigate = useNavigate();
  const notify = useNotify();
  return useMutation({
    mutationFn: async ({ fresh, ...body }) => {
      const target = body.applicationId || body.policyId;
      let key = null;
      try {
        key = fresh ? null : sessionStorage.getItem(KEY(body.purpose, target));
        if (!key) {
          key = newIdempotencyKey();
          sessionStorage.setItem(KEY(body.purpose, target), key);
        }
      } catch {
        key = newIdempotencyKey();
      }
      return paymentsApi.create(body, key);
    },
    onSuccess: (data) => {
      const p = data.payment;
      if (p.status === 'SUCCEEDED' || p.status === 'FAILED') {
        // An old payment for this key: start a fresh one next time
        try {
          sessionStorage.removeItem(KEY(p.purpose, p.applicationId || p.policyId));
        } catch {
          /* ignore */
        }
      }
      navigate(data.checkoutPath || `/app/checkout/${p.id}`);
    },
    onError: (err) => notify(errorMessage(err), 'error'),
  });
}

export const clearPaymentKey = (purpose, target) => {
  try {
    sessionStorage.removeItem(KEY(purpose, target));
  } catch {
    /* ignore */
  }
};
