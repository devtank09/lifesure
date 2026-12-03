import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Card, CardContent, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { claimsApi } from '../../api/claimsApi.js';
import { policiesApi } from '../../api/applicationsApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import { ApiErrorAlert } from '../../components/common.jsx';
import { useNotify } from '../../components/SnackbarProvider.jsx';
import { formatINR } from '../../utils/format.js';
import { claimTypeLabel } from './ClaimsListPage.jsx';

const DETAIL_FIELDS = {
  HEALTH: [
    ['patientName', 'Patient name'],
    ['hospitalName', 'Hospital name'],
    ['admissionDate', 'Admission date'],
    ['dischargeDate', 'Discharge date'],
  ],
  PERSONAL_ACCIDENT: [
    ['accidentLocation', 'Accident location'],
    ['policeReportNumber', 'Police report / FIR number'],
    ['hospitalName', 'Hospital name'],
  ],
  TERM_LIFE: [
    ['causeOfDeath', 'Cause of death / diagnosis'],
    ['nomineeName', 'Nominee name'],
  ],
  MOTOR: [
    ['accidentLocation', 'Location'],
    ['garageName', 'Garage name'],
    ['firNumber', 'FIR number (theft / third party)'],
  ],
};

/** mode="customer" (own policies) or "staff" (on behalf of a nominee: enter the policy id). */
export default function NewClaimPage({ mode = 'customer' }) {
  const staff = mode === 'staff';
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const notify = useNotify();
  const [policyId, setPolicyId] = useState(params.get('policyId') || '');
  const [v, setV] = useState({ claimType: '', incidentDate: '', description: '', claimedAmount: '' });
  const [details, setDetails] = useState({});
  const [payee, setPayee] = useState({ name: '', accountNumber: '', ifsc: '' });
  const [isAccident, setIsAccident] = useState(false);

  const policies = useQuery({
    queryKey: ['my-policies', 'all'],
    queryFn: () => policiesApi.listMine({ limit: 100 }),
    enabled: !staff,
  });
  const eligiblePolicies = (policies.data?.data || []).filter((p) => ['ACTIVE', 'GRACE', 'EXPIRED'].includes(p.status));
  const policy = eligiblePolicies.find((p) => p.id === policyId);

  const types = useQuery({
    queryKey: ['claim-types', policyId],
    queryFn: () => claimsApi.types(policyId),
    enabled: /^[0-9a-f-]{36}$/i.test(policyId),
    retry: false,
  });
  const available = (types.data || []).filter((t) => staff || !t.staffOnly);
  const selected = available.find((t) => t.claimType === v.claimType);
  const insuranceType = policy?.insuranceType || types.data?.[0]?.insuranceType;

  const create = useMutation({
    mutationFn: () =>
      claimsApi.create({
        policyId,
        claimType: v.claimType,
        incidentDate: v.incidentDate,
        description: v.description,
        claimedAmount: Number(v.claimedAmount),
        typeDetails: { ...details, ...(insuranceType === 'HEALTH' && { isAccident }) },
        payeeDetails: payee,
        ...(staff && { onBehalfOfNominee: true }),
      }),
    onSuccess: (claim) => {
      notify(`Claim ${claim.claimNumber} filed`);
      navigate(`${staff ? '/staff' : '/app'}/claims/${claim.id}`);
    },
  });

  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.value }));
  const ready =
    policyId && v.claimType && v.incidentDate && v.description.trim() && Number(v.claimedAmount) > 0 && payee.name && payee.accountNumber && payee.ifsc;

  return (
    <Box sx={{ maxWidth: 760 }}>
      <PageHeader
        title={staff ? 'File a claim on behalf of a nominee' : 'File a claim'}
        subtitle="Claims must be filed within 90 days of the incident. Upload documents on the next screen."
      />
      <Card>
        <CardContent>
          <Stack spacing={2}>
            {staff ? (
              <TextField label="Policy ID" value={policyId} onChange={(e) => setPolicyId(e.target.value.trim())} helperText="The policy's UUID (from the policy record)" />
            ) : (
              <TextField select label="Policy" value={policyId} onChange={(e) => setPolicyId(e.target.value)}>
                {eligiblePolicies.length === 0 && <MenuItem disabled>No active policies</MenuItem>}
                {eligiblePolicies.map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.productName || p.productCode} · {p.policyNumber}
                  </MenuItem>
                ))}
              </TextField>
            )}
            {types.error && <ApiErrorAlert error={types.error} />}

            {available.length > 0 && (
              <>
                <TextField select label="Claim type" value={v.claimType} onChange={set('claimType')}>
                  {available.map((t) => (
                    <MenuItem key={t.claimType} value={t.claimType}>
                      {claimTypeLabel(t.claimType)}
                      {t.cap ? ` (up to ${formatINR(t.cap)})` : ''}
                    </MenuItem>
                  ))}
                </TextField>
                {selected?.requiredDocuments?.length > 0 && (
                  <Alert severity="info">Documents needed: {selected.requiredDocuments.map(claimTypeLabel).join(', ')}</Alert>
                )}
                <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
                  <TextField label="Incident date" type="date" value={v.incidentDate} onChange={set('incidentDate')} slotProps={{ inputLabel: { shrink: true } }} />
                  <TextField label="Claimed amount (₹)" type="number" value={v.claimedAmount} onChange={set('claimedAmount')} />
                </Box>
                <TextField label="What happened?" multiline minRows={3} value={v.description} onChange={set('description')} />
                {(DETAIL_FIELDS[insuranceType] || []).length > 0 && (
                  <>
                    <Typography variant="subtitle1" fontWeight={700}>
                      Details
                    </Typography>
                    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
                      {DETAIL_FIELDS[insuranceType].map(([k, l]) => (
                        <TextField
                          key={k}
                          label={l}
                          type={k.endsWith('Date') ? 'date' : 'text'}
                          slotProps={k.endsWith('Date') ? { inputLabel: { shrink: true } } : undefined}
                          value={details[k] || ''}
                          onChange={(e) => setDetails((d) => ({ ...d, [k]: e.target.value }))}
                        />
                      ))}
                    </Box>
                    {insuranceType === 'HEALTH' && (
                      <TextField select label="Caused by an accident?" value={isAccident ? 'yes' : 'no'} onChange={(e) => setIsAccident(e.target.value === 'yes')}>
                        <MenuItem value="no">No</MenuItem>
                        <MenuItem value="yes">Yes</MenuItem>
                      </TextField>
                    )}
                  </>
                )}
                <Typography variant="subtitle1" fontWeight={700}>
                  Pay the settlement to
                </Typography>
                <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' } }}>
                  <TextField label="Account holder" value={payee.name} onChange={(e) => setPayee({ ...payee, name: e.target.value })} />
                  <TextField label="Account number" value={payee.accountNumber} onChange={(e) => setPayee({ ...payee, accountNumber: e.target.value })} />
                  <TextField label="IFSC" value={payee.ifsc} onChange={(e) => setPayee({ ...payee, ifsc: e.target.value.toUpperCase() })} />
                </Box>
              </>
            )}
            <ApiErrorAlert error={create.error} />
            <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button variant="contained" disabled={!ready || create.isPending} onClick={() => create.mutate()}>
                {create.isPending ? 'Filing…' : 'File claim'}
              </Button>
            </Box>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
