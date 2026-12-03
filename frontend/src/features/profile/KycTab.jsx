import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { usersApi } from '../../api/usersApi.js';
import StatusChip from '../../components/StatusChip.jsx';
import { useNotify } from '../../components/SnackbarProvider.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { errorMessage } from '../../utils/errors.js';
import { formatBytes, formatDate } from '../../utils/format.js';

const DOC_TYPES = [
  { value: 'ID_PROOF', label: 'ID proof (PAN, passport, …)' },
  { value: 'ADDRESS_PROOF', label: 'Address proof (utility bill, …)' },
  { value: 'PHOTO', label: 'Photograph' },
];
const docLabel = (v) => DOC_TYPES.find((d) => d.value === v)?.label.split(' (')[0] ?? v;
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = 'application/pdf,image/jpeg,image/png';

export default function KycTab() {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const { updateUser } = useAuth();
  const fileInput = useRef(null);
  const [docType, setDocType] = useState('ID_PROOF');

  const { data: kyc, isLoading } = useQuery({ queryKey: ['kyc'], queryFn: usersApi.getKyc });

  const upload = useMutation({
    mutationFn: (file) => usersApi.uploadKycDocument(docType, file),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['kyc'] });
      queryClient.invalidateQueries({ queryKey: ['me'] });
      updateUser({ kycStatus: result.kycStatus });
      notify(result.kycStatus === 'VERIFIED' ? 'Document uploaded. Your KYC is verified!' : 'Document uploaded');
    },
    onError: (err) => notify(errorMessage(err), 'error'),
  });

  const onFileChosen = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) return notify('File is too large (max 5 MB)', 'error');
    if (!ACCEPT.split(',').includes(file.type)) return notify('Only PDF, JPEG or PNG files are allowed', 'error');
    upload.mutate(file);
  };

  const openDoc = async (id) => {
    try {
      await usersApi.openKycDocument(id);
    } catch (err) {
      notify(errorMessage(err, 'Could not open the document'), 'error');
    }
  };

  if (isLoading) return <Skeleton variant="rounded" height={200} />;

  return (
    <Stack spacing={3}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Typography variant="subtitle1" fontWeight={700}>
          KYC status
        </Typography>
        <StatusChip status={kyc.kycStatus} size="medium" />
      </Box>

      {kyc.kycStatus === 'VERIFIED' && <Alert severity="success">Your identity is verified.</Alert>}
      {kyc.kycStatus === 'REJECTED' && (
        <Alert severity="error">
          Your KYC was rejected: {kyc.rejectionReason}. Please upload a new ID proof and address proof.
        </Alert>
      )}
      {kyc.kycStatus === 'NOT_STARTED' && (
        <Alert severity="info">
          Upload an <b>ID proof</b> and an <b>address proof</b>. In this demo, KYC is verified automatically once
          both are uploaded.
        </Alert>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: { sm: 'center' } }}>
        <TextField select label="Document type" value={docType} onChange={(e) => setDocType(e.target.value)} sx={{ minWidth: 280 }}>
          {DOC_TYPES.map((d) => (
            <MenuItem key={d.value} value={d.value}>
              {d.label}
            </MenuItem>
          ))}
        </TextField>
        <Button
          variant="contained"
          startIcon={<UploadFileIcon />}
          disabled={upload.isPending}
          onClick={() => fileInput.current?.click()}
        >
          {upload.isPending ? 'Uploading…' : 'Choose file & upload'}
        </Button>
        <input ref={fileInput} type="file" accept={ACCEPT} hidden onChange={onFileChosen} />
      </Stack>
      <Typography variant="caption" color="text.secondary">
        PDF, JPEG or PNG, up to 5 MB.
      </Typography>

      <Box>
        <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>
          Uploaded documents
        </Typography>
        {kyc.documents.length === 0 ? (
          <Typography color="text.secondary">Nothing uploaded yet.</Typography>
        ) : (
          <List disablePadding sx={{ border: 1, borderColor: 'divider', borderRadius: 2 }}>
            {kyc.documents.map((d, i) => (
              <ListItem
                key={d.id}
                divider={i < kyc.documents.length - 1}
                secondaryAction={
                  <Button size="small" onClick={() => openDoc(d.id)}>
                    View
                  </Button>
                }
              >
                <ListItemText
                  primary={`${docLabel(d.docType)}: ${d.fileName}`}
                  secondary={`${formatBytes(d.sizeBytes)} · uploaded ${formatDate(d.uploadedAt)}`}
                />
              </ListItem>
            ))}
          </List>
        )}
      </Box>
    </Stack>
  );
}
