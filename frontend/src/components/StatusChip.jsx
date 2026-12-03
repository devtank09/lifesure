import { Chip } from '@mui/material';

// One colour per status everywhere in the app (docs/FRONTEND.md "UX rules")
const COLORS = {
  success: ['ACTIVE', 'VERIFIED', 'APPROVED', 'SETTLED', 'SUCCEEDED', 'COMPLETED', 'ISSUED', 'SENT', 'AUTO_APPROVED'],
  info: ['CONVERTED', 'REFUNDED', 'PARTIALLY_REFUNDED', 'CLAIMED', 'DRAFT', 'PROCESSING', 'CREATED', 'REFERRED'],
  warning: ['PENDING', 'PAYMENT_PENDING', 'UNDER_REVIEW', 'INFO_REQUESTED', 'SUBMITTED', 'GRACE', 'NOT_STARTED'],
  error: ['REJECTED', 'LAPSED', 'FAILED', 'SUSPENDED', 'DECLINED'],
  default: ['EXPIRED', 'CANCELLED', 'WITHDRAWN', 'SKIPPED'],
};

const colorFor = (status) => Object.keys(COLORS).find((c) => COLORS[c].includes(status)) || 'default';
const label = (status) => status.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

export default function StatusChip({ status, size = 'small' }) {
  if (!status) return null;
  return <Chip size={size} color={colorFor(status)} label={label(status)} variant="outlined" />;
}
