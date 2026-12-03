import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  FormControlLabel,
  IconButton,
  MenuItem,
  Skeleton,
  Stack,
  Step,
  StepLabel,
  Stepper,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import { applicationsApi, policiesApi } from '../../api/applicationsApi.js';
import { usersApi } from '../../api/usersApi.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { ApiErrorAlert, InfoRows, useStartPayment } from '../../components/common.jsx';
import { useNotify } from '../../components/SnackbarProvider.jsx';
import { formatDate, formatINR } from '../../utils/format.js';
import { FREQUENCY_LABELS, INSURANCE_TYPES, RELATIONSHIP_LABELS, describeInput, formatAmountShort } from '../../utils/insurance.js';
import { DECLARATIONS, DECLARATIONS_BY_TYPE, NOMINEES_REQUIRED, ageOn, reasonLabel } from './constants.js';

const STEPS = ['Proposer', 'Insured', 'Nominees', 'Declarations', 'Review'];
const GENDERS = [
  { value: 'FEMALE', label: 'Female' },
  { value: 'MALE', label: 'Male' },
  { value: 'OTHER', label: 'Other' },
];

export default function ApplicationPage() {
  const { id } = useParams();
  const { data: app, isLoading, error } = useQuery({ queryKey: ['application', id], queryFn: () => applicationsApi.get(id) });

  if (isLoading) return <Skeleton variant="rounded" height={400} />;
  if (error) return <ApiErrorAlert error={error} title="Application not found" />;

  return (
    <>
      <PageHeader
        title={app.productName || app.productCode}
        subtitle={`Application ${app.applicationNumber} · ${INSURANCE_TYPES[app.insuranceType]?.label} insurance`}
        action={<StatusChip status={app.status} size="medium" />}
      />
      {app.status === 'DRAFT' ? <DraftWizard app={app} /> : <ApplicationStatus app={app} />}
    </>
  );
}

// ------------------------------------------------------------------ status view (after submit)
function ApplicationStatus({ app }) {
  const pay = useStartPayment();
  const policies = useQuery({
    queryKey: ['my-policies', 'all'],
    queryFn: () => policiesApi.listMine({ limit: 100 }),
    enabled: app.status === 'COMPLETED',
  });
  const policy = policies.data?.data.find((p) => p.applicationId === app.id);

  return (
    <Stack spacing={2}>
      {app.status === 'PAYMENT_PENDING' && (
        <Alert
          severity="success"
          action={
            <Button
              variant="contained"
              color="success"
              disabled={pay.isPending}
              onClick={() => pay.mutate({ purpose: 'NEW_POLICY', applicationId: app.id })}
            >
              Pay {formatINR(app.finalPremium)}
            </Button>
          }
        >
          Your application is approved{Number(app.loadingPercent) > 0 ? ` with a ${app.loadingPercent}% premium loading` : ''}.
          Pay {formatINR(app.finalPremium)} to get your policy{app.expiresAt ? ` (before ${formatDate(app.expiresAt)})` : ''}.
        </Alert>
      )}
      {app.status === 'UNDER_REVIEW' && (
        <Alert severity="info">
          Your application needs a manual review by our underwriters. We will notify you when a decision is made.
          <ReasonList codes={app.underwritingReasons} />
        </Alert>
      )}
      {app.status === 'REJECTED' && (
        <Alert severity="error">
          We are unable to offer this cover.
          <ReasonList codes={app.underwritingReasons} />
          {app.decisionNotes && <Typography variant="body2">Note: {app.decisionNotes}</Typography>}
        </Alert>
      )}
      {app.status === 'COMPLETED' && (
        <Alert
          severity="success"
          action={
            policy && (
              <Button component={RouterLink} to={`/app/policies/${policy.id}`} color="inherit">
                View policy
              </Button>
            )
          }
        >
          Payment received. {policy ? `Your policy ${policy.policyNumber} is issued.` : 'Your policy is being issued.'}
        </Alert>
      )}
      {['EXPIRED', 'CANCELLED'].includes(app.status) && (
        <Alert severity="warning">This application is {app.status.toLowerCase()}. Get a new quote to apply again.</Alert>
      )}
      <ApplicationSummary app={app} />
    </Stack>
  );
}

function ReasonList({ codes }) {
  if (!codes?.length) return null;
  return (
    <Box component="ul" sx={{ m: 0, pl: 2 }}>
      {codes.map((c) => (
        <li key={c}>{reasonLabel(c)}</li>
      ))}
    </Box>
  );
}

function ApplicationSummary({ app }) {
  const q = app.quoteSnapshot || {};
  const p = app.proposerDetails || {};
  return (
    <Card>
      <CardContent>
        <Typography variant="h6" gutterBottom>
          Summary
        </Typography>
        <InfoRows
          rows={[
            ['Cover', app.insuranceType === 'MOTOR' ? (app.sumInsured ? `IDV ${formatINR(app.sumInsured)}` : 'Third-party') : formatAmountShort(app.sumInsured)],
            app.policyTermYears > 1 && ['Policy term', `${app.policyTermYears} years`],
            ['Payment', FREQUENCY_LABELS[app.paymentFrequency] || app.paymentFrequency],
            ['Premium', `${formatINR(app.finalPremium ?? app.quotedPremium)}${Number(app.loadingPercent) > 0 ? ` (incl. ${app.loadingPercent}% loading)` : ''}`],
            ...(q.input ? describeInput(app.insuranceType, q.input) : []),
            ['Proposer', p.fullName && `${p.fullName} · ${p.email ?? ''} · ${p.phone ?? ''}`],
            app.nominees?.length > 0 && [
              'Nominees',
              app.nominees.map((n) => `${n.fullName} (${RELATIONSHIP_LABELS[n.relationship] || n.relationship}, ${n.sharePercent}%)`).join(', '),
            ],
            app.submittedAt && ['Submitted', formatDate(app.submittedAt)],
          ]}
        />
      </CardContent>
    </Card>
  );
}

// ------------------------------------------------------------------ draft wizard
function DraftWizard({ app }) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const type = app.insuranceType;
  const { data: me } = useQuery({ queryKey: ['me'], queryFn: usersApi.getMe });
  const [step, setStep] = useState(0);

  const save = useMutation({
    mutationFn: (body) => applicationsApi.update(app.id, body),
    onSuccess: (updated) => {
      queryClient.setQueryData(['application', app.id], updated);
      setStep((s) => s + 1);
    },
  });
  const submit = useMutation({
    mutationFn: () => applicationsApi.submit(app.id),
    onSuccess: (updated) => {
      queryClient.setQueryData(['application', app.id], updated);
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      notify('Application submitted');
    },
  });
  const cancel = useMutation({
    mutationFn: () => applicationsApi.cancel(app.id),
    onSuccess: (updated) => queryClient.setQueryData(['application', app.id], updated),
  });

  if (!me) return <Skeleton variant="rounded" height={300} />;

  const stepProps = { app, me, onSave: (body) => save.mutate(body), saving: save.isPending, onBack: () => setStep((s) => s - 1) };

  return (
    <Stack spacing={2}>
      <Stepper activeStep={step} alternativeLabel>
        {STEPS.map((s, i) => (
          <Step key={s} completed={i < step}>
            <StepLabel>{s === 'Insured' && type === 'MOTOR' ? 'Vehicle' : s}</StepLabel>
          </Step>
        ))}
      </Stepper>
      <ApiErrorAlert error={save.error || submit.error || cancel.error} />
      <Card>
        <CardContent>
          {step === 0 && <ProposerStep {...stepProps} />}
          {step === 1 && <InsuredStep {...stepProps} />}
          {step === 2 && <NomineesStep {...stepProps} />}
          {step === 3 && <DeclarationsStep {...stepProps} />}
          {step === 4 && (
            <Stack spacing={2}>
              <ApplicationSummary app={app} />
              <Alert severity="info">
                By submitting you confirm the details are true. Your KYC must be verified. We run our underwriting rules
                immediately.
              </Alert>
              <Box sx={{ display: 'flex', gap: 1, justifyContent: 'space-between' }}>
                <Button onClick={() => setStep(3)}>Back</Button>
                <Box sx={{ display: 'flex', gap: 1 }}>
                  <Button color="error" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
                    Cancel application
                  </Button>
                  <Button variant="contained" disabled={submit.isPending} onClick={() => submit.mutate()}>
                    {submit.isPending ? 'Submitting…' : 'Submit application'}
                  </Button>
                </Box>
              </Box>
            </Stack>
          )}
        </CardContent>
      </Card>
    </Stack>
  );
}

function StepButtons({ onBack, saving, disabled, first }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 2 }}>
      <Button onClick={onBack} disabled={first}>
        Back
      </Button>
      <Button type="submit" variant="contained" disabled={saving || disabled}>
        {saving ? 'Saving…' : 'Save & continue'}
      </Button>
    </Box>
  );
}

const grid = { display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } };
const Field = (props) => <TextField fullWidth {...props} slotProps={props.type === 'date' ? { inputLabel: { shrink: true } } : undefined} />;

function ProposerStep({ app, me, onSave, saving, onBack }) {
  const p = me.profile || {};
  const initial = app.proposerDetails && Object.keys(app.proposerDetails).length
    ? app.proposerDetails
    : {
        fullName: `${me.firstName} ${me.lastName}`.trim(),
        dateOfBirth: p.dateOfBirth || '',
        gender: p.gender || '',
        email: me.email,
        phone: me.phone || '',
        addressLine1: p.addressLine1 || '',
        city: p.city || '',
        state: p.state || '',
        pincode: p.pincode || '',
      };
  const [v, setV] = useState(initial);
  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.value }));
  const missing = ['fullName', 'dateOfBirth', 'gender', 'email', 'phone', 'addressLine1', 'city', 'state', 'pincode'].some((k) => !String(v[k] ?? '').trim());

  return (
    <form onSubmit={(e) => (e.preventDefault(), onSave({ proposerDetails: v }))}>
      <Typography variant="h6" gutterBottom>
        Proposer (policy holder)
      </Typography>
      <Box sx={grid}>
        <Field label="Full name" value={v.fullName} onChange={set('fullName')} />
        <Field label="Date of birth" type="date" value={v.dateOfBirth} onChange={set('dateOfBirth')} />
        <Field select label="Gender" value={v.gender} onChange={set('gender')}>
          {GENDERS.map((g) => (
            <MenuItem key={g.value} value={g.value}>
              {g.label}
            </MenuItem>
          ))}
        </Field>
        <Field label="Email" value={v.email} onChange={set('email')} />
        <Field label="Mobile" value={v.phone} onChange={set('phone')} />
        <Field label="Address" value={v.addressLine1} onChange={set('addressLine1')} />
        <Field label="City" value={v.city} onChange={set('city')} />
        <Field label="State" value={v.state} onChange={set('state')} />
        <Field label="Pincode" value={v.pincode} onChange={set('pincode')} />
      </Box>
      {missing && (
        <Typography variant="caption" color="text.secondary">
          All fields are required. Tip: complete your profile to prefill them.
        </Typography>
      )}
      <StepButtons first onBack={onBack} saving={saving} disabled={missing} />
    </form>
  );
}

function InsuredStep({ app, me, onSave, saving, onBack }) {
  const type = app.insuranceType;
  const input = app.quoteSnapshot?.input || {};
  const prop = app.proposerDetails || {};
  const family = me.familyMembers || [];

  const initial = () => {
    if (app.insuredDetails && Object.keys(app.insuredDetails).length) return app.insuredDetails;
    if (type === 'HEALTH') {
      const used = new Set();
      return {
        members: (input.members || []).map((m) => {
          if (m.relationship === 'SELF') return { relationship: 'SELF', fullName: prop.fullName || '', dateOfBirth: prop.dateOfBirth || '', gender: prop.gender || '' };
          const match = family.find((f) => f.relationship === m.relationship && !used.has(f.id) && ageOn(f.dateOfBirth) === m.age);
          if (match) used.add(match.id);
          return {
            relationship: m.relationship,
            fullName: match?.fullName || '',
            dateOfBirth: match?.dateOfBirth || '',
            gender: match?.gender || '',
          };
        }),
      };
    }
    if (type === 'MOTOR') return { registrationNumber: '', chassisNumber: '', engineNumber: '' };
    return {
      fullName: prop.fullName || '',
      dateOfBirth: prop.dateOfBirth || '',
      gender: prop.gender || '',
      occupation: me.profile?.occupation || '',
    };
  };
  const [v, setV] = useState(initial);

  if (type === 'HEALTH') {
    const setM = (i, k) => (e) =>
      setV((s) => ({ ...s, members: s.members.map((m, j) => (j === i ? { ...m, [k]: e.target.value } : m)) }));
    const missing = v.members.some((m) => !m.fullName || !m.dateOfBirth || !m.gender);
    return (
      <form onSubmit={(e) => (e.preventDefault(), onSave({ insuredDetails: v }))}>
        <Typography variant="h6" gutterBottom>
          Insured members
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Ages must match the quote ({(input.members || []).map((m) => `${RELATIONSHIP_LABELS[m.relationship]} ${m.age}`).join(', ')}).
        </Typography>
        <Stack spacing={2}>
          {v.members.map((m, i) => (
            <Box key={i} sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: '120px 1fr 170px 130px' }, alignItems: 'center' }}>
              <Typography fontWeight={600}>{RELATIONSHIP_LABELS[m.relationship]}</Typography>
              <Field label="Full name" value={m.fullName} onChange={setM(i, 'fullName')} />
              <Field label="Date of birth" type="date" value={m.dateOfBirth} onChange={setM(i, 'dateOfBirth')} />
              <Field select label="Gender" value={m.gender} onChange={setM(i, 'gender')}>
                {GENDERS.map((g) => (
                  <MenuItem key={g.value} value={g.value}>
                    {g.label}
                  </MenuItem>
                ))}
              </Field>
            </Box>
          ))}
        </Stack>
        <StepButtons onBack={onBack} saving={saving} disabled={missing} />
      </form>
    );
  }

  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.value }));
  if (type === 'MOTOR') {
    const missing = !v.registrationNumber || !v.chassisNumber || !v.engineNumber;
    return (
      <form onSubmit={(e) => (e.preventDefault(), onSave({ insuredDetails: { ...v, registrationNumber: v.registrationNumber.toUpperCase() } }))}>
        <Typography variant="h6" gutterBottom>
          Vehicle details
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {input.make} {input.model}, registered on {input.registrationDate}
        </Typography>
        <Box sx={grid}>
          <Field label="Registration number" placeholder="MH12AB1234" value={v.registrationNumber} onChange={set('registrationNumber')} />
          <Field label="Chassis number" value={v.chassisNumber} onChange={set('chassisNumber')} />
          <Field label="Engine number" value={v.engineNumber} onChange={set('engineNumber')} />
        </Box>
        <StepButtons onBack={onBack} saving={saving} disabled={missing} />
      </form>
    );
  }

  const missing = !v.fullName || !v.dateOfBirth || !v.gender;
  return (
    <form onSubmit={(e) => (e.preventDefault(), onSave({ insuredDetails: v }))}>
      <Typography variant="h6" gutterBottom>
        {type === 'TERM_LIFE' ? 'Life assured' : 'Insured person'}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        The age must match the quote (age {input.age}).
      </Typography>
      <Box sx={grid}>
        <Field label="Full name" value={v.fullName} onChange={set('fullName')} />
        <Field label="Date of birth" type="date" value={v.dateOfBirth} onChange={set('dateOfBirth')} />
        <Field select label="Gender" value={v.gender} onChange={set('gender')}>
          {GENDERS.map((g) => (
            <MenuItem key={g.value} value={g.value}>
              {g.label}
            </MenuItem>
          ))}
        </Field>
        <Field label="Occupation" value={v.occupation} onChange={set('occupation')} />
      </Box>
      <StepButtons onBack={onBack} saving={saving} disabled={missing} />
    </form>
  );
}

export function NomineesEditor({ nominees, setNominees, family = [] }) {
  const setN = (i, k) => (e) => setNominees(nominees.map((n, j) => (j === i ? { ...n, [k]: e.target.value } : n)));
  const total = nominees.reduce((s, n) => s + Number(n.sharePercent || 0), 0);
  return (
    <Stack spacing={2}>
      {family.length > 0 && (
        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
          <Typography variant="body2" color="text.secondary" sx={{ alignSelf: 'center' }}>
            Add from family:
          </Typography>
          {family.map((f) => (
            <Button
              key={f.id}
              size="small"
              variant="outlined"
              disabled={nominees.some((n) => n.fullName === f.fullName)}
              onClick={() =>
                setNominees([
                  ...nominees,
                  { fullName: f.fullName, relationship: f.relationship, dateOfBirth: f.dateOfBirth, sharePercent: nominees.length ? 0 : 100, appointeeName: '' },
                ])
              }
            >
              {f.fullName}
            </Button>
          ))}
        </Stack>
      )}
      {nominees.map((n, i) => {
        const minor = n.dateOfBirth && ageOn(n.dateOfBirth) < 18;
        return (
          <Box
            key={i}
            sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: '1fr 140px 165px 90px 40px' }, alignItems: 'start' }}
          >
            <Field label="Full name" value={n.fullName} onChange={setN(i, 'fullName')} />
            <Field select label="Relationship" value={n.relationship} onChange={setN(i, 'relationship')}>
              {Object.entries(RELATIONSHIP_LABELS)
                .filter(([k]) => k !== 'SELF')
                .concat([['OTHER', 'Other']])
                .map(([k, l]) => (
                  <MenuItem key={k} value={k}>
                    {l}
                  </MenuItem>
                ))}
            </Field>
            <Field label="Date of birth" type="date" value={n.dateOfBirth} onChange={setN(i, 'dateOfBirth')} />
            <Field label="Share %" type="number" value={n.sharePercent} onChange={setN(i, 'sharePercent')} />
            <IconButton aria-label="Remove nominee" onClick={() => setNominees(nominees.filter((_, j) => j !== i))}>
              <DeleteIcon />
            </IconButton>
            {minor && (
              <Box sx={{ gridColumn: { sm: '1 / span 2' } }}>
                <Field label="Appointee (adult, for a minor nominee)" value={n.appointeeName || ''} onChange={setN(i, 'appointeeName')} />
              </Box>
            )}
          </Box>
        );
      })}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Button
          startIcon={<AddIcon />}
          size="small"
          onClick={() => setNominees([...nominees, { fullName: '', relationship: 'SPOUSE', dateOfBirth: '', sharePercent: nominees.length ? 0 : 100, appointeeName: '' }])}
        >
          Add nominee
        </Button>
        {nominees.length > 0 && (
          <Typography variant="body2" color={total === 100 ? 'success.main' : 'error.main'}>
            Total share: {total}%
          </Typography>
        )}
      </Box>
    </Stack>
  );
}

export const nomineesValid = (nominees) =>
  nominees.every((n) => n.fullName && n.relationship && n.dateOfBirth && (ageOn(n.dateOfBirth) >= 18 || n.appointeeName)) &&
  (nominees.length === 0 || nominees.reduce((s, n) => s + Number(n.sharePercent || 0), 0) === 100);

export const cleanNominees = (nominees) =>
  nominees.map(({ fullName, relationship, dateOfBirth, sharePercent, appointeeName }) => ({
    fullName,
    relationship,
    dateOfBirth,
    sharePercent: Number(sharePercent),
    ...(appointeeName ? { appointeeName } : {}),
  }));

function NomineesStep({ app, me, onSave, saving, onBack }) {
  const required = NOMINEES_REQUIRED.includes(app.insuranceType);
  const [nominees, setNominees] = useState(
    (app.nominees || []).map((n) => ({ ...n, appointeeName: n.appointeeName || '' })),
  );
  const ok = nomineesValid(nominees) && (!required || nominees.length > 0);
  return (
    <form onSubmit={(e) => (e.preventDefault(), onSave({ nominees: cleanNominees(nominees) }))}>
      <Typography variant="h6" gutterBottom>
        Nominees {required ? '' : '(optional)'}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Nominees receive the payout if the insured person dies. Shares must add up to 100%.
      </Typography>
      <NomineesEditor nominees={nominees} setNominees={setNominees} family={me.familyMembers || []} />
      <StepButtons onBack={onBack} saving={saving} disabled={!ok} />
    </form>
  );
}

function DeclarationsStep({ app, onSave, saving, onBack }) {
  const keys = DECLARATIONS_BY_TYPE[app.insuranceType] || ['PREVIOUSLY_DECLINED'];
  const [v, setV] = useState(() => {
    const d = app.declarations || {};
    const base = Object.fromEntries(keys.map((k) => [k, Boolean(d[k])]));
    if (app.insuranceType === 'MOTOR') base.CLAIMS_LAST_3_YEARS = d.CLAIMS_LAST_3_YEARS ?? 0;
    return base;
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const body = { ...v };
        if ('CLAIMS_LAST_3_YEARS' in body) body.CLAIMS_LAST_3_YEARS = Number(body.CLAIMS_LAST_3_YEARS) || 0;
        onSave({ declarations: body });
      }}
    >
      <Typography variant="h6" gutterBottom>
        Declarations
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Answer honestly. Wrong answers can lead to claims being rejected.
      </Typography>
      <Stack spacing={1}>
        {keys.map((k) => (
          <FormControlLabel
            key={k}
            control={<Switch checked={v[k]} onChange={(e) => setV((s) => ({ ...s, [k]: e.target.checked }))} />}
            label={`${DECLARATIONS[k]} ${v[k] ? '(Yes)' : '(No)'}`}
          />
        ))}
        {app.insuranceType === 'MOTOR' && (
          <Box sx={{ maxWidth: 280 }}>
            <Field
              label="Number of claims in the last 3 years"
              type="number"
              value={v.CLAIMS_LAST_3_YEARS}
              onChange={(e) => setV((s) => ({ ...s, CLAIMS_LAST_3_YEARS: e.target.value }))}
            />
          </Box>
        )}
      </Stack>
      <StepButtons onBack={onBack} saving={saving} />
    </form>
  );
}
