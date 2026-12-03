import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import { usersApi } from '../../api/usersApi.js';
import FormTextField from '../../components/FormTextField.jsx';
import { useNotify } from '../../components/SnackbarProvider.jsx';
import { errorMessage } from '../../utils/errors.js';
import { formatDate } from '../../utils/format.js';
import { GENDER_OPTIONS } from './PersonalDetailsTab.jsx';

const RELATIONSHIPS = [
  { value: 'SPOUSE', label: 'Spouse' },
  { value: 'SON', label: 'Son' },
  { value: 'DAUGHTER', label: 'Daughter' },
  { value: 'FATHER', label: 'Father' },
  { value: 'MOTHER', label: 'Mother' },
  { value: 'OTHER', label: 'Other' },
];
const relationshipLabel = (v) => RELATIONSHIPS.find((r) => r.value === v)?.label ?? v;

const schema = z.object({
  fullName: z.string().trim().min(1, 'Required').max(100),
  relationship: z.string().min(1, 'Required'),
  dateOfBirth: z.iso.date('Required').refine((d) => new Date(d) <= new Date(), 'Cannot be in the future'),
  gender: z.string().min(1, 'Required'),
});
const EMPTY = { fullName: '', relationship: '', dateOfBirth: '', gender: '' };

export default function FamilyMembersTab() {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [editing, setEditing] = useState(null); // null = closed, {} = new, member = edit

  const { data: members, isLoading } = useQuery({ queryKey: ['family'], queryFn: usersApi.listFamily });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['family'] });
    queryClient.invalidateQueries({ queryKey: ['me'] });
  };

  const remove = useMutation({
    mutationFn: (id) => usersApi.removeFamilyMember(id),
    onSuccess: () => {
      refresh();
      notify('Family member removed');
    },
    onError: (err) => notify(errorMessage(err), 'error'),
  });

  if (isLoading) return <Skeleton variant="rounded" height={160} />;

  return (
    <Stack spacing={2}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Typography color="text.secondary">
          Family members can be added to health insurance quotes and named as nominees.
        </Typography>
        <Button startIcon={<AddIcon />} variant="outlined" onClick={() => setEditing({})}>
          Add member
        </Button>
      </Box>

      {members.length === 0 ? (
        <Alert severity="info">No family members yet.</Alert>
      ) : (
        <List disablePadding sx={{ border: 1, borderColor: 'divider', borderRadius: 2 }}>
          {members.map((m, i) => (
            <ListItem
              key={m.id}
              divider={i < members.length - 1}
              secondaryAction={
                <>
                  <IconButton aria-label={`Edit ${m.fullName}`} onClick={() => setEditing(m)}>
                    <EditIcon />
                  </IconButton>
                  <IconButton
                    aria-label={`Remove ${m.fullName}`}
                    disabled={remove.isPending}
                    onClick={() => window.confirm(`Remove ${m.fullName}?`) && remove.mutate(m.id)}
                  >
                    <DeleteIcon />
                  </IconButton>
                </>
              }
            >
              <ListItemText
                primary={m.fullName}
                secondary={`${relationshipLabel(m.relationship)} · born ${formatDate(m.dateOfBirth)}`}
              />
            </ListItem>
          ))}
        </List>
      )}

      {editing && <MemberDialog member={editing} onClose={() => setEditing(null)} onSaved={refresh} />}
    </Stack>
  );
}

function MemberDialog({ member, onClose, onSaved }) {
  const notify = useNotify();
  const isNew = !member.id;
  const { control, handleSubmit } = useForm({
    resolver: zodResolver(schema),
    defaultValues: isNew ? EMPTY : { ...EMPTY, ...member },
  });

  const save = useMutation({
    mutationFn: ({ fullName, relationship, dateOfBirth, gender }) => {
      const body = { fullName, relationship, dateOfBirth, gender };
      return isNew ? usersApi.addFamilyMember(body) : usersApi.updateFamilyMember(member.id, body);
    },
    onSuccess: () => {
      onSaved();
      notify(isNew ? 'Family member added' : 'Family member updated');
      onClose();
    },
    onError: (err) => notify(errorMessage(err), 'error'),
  });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate>
        <DialogTitle>{isNew ? 'Add family member' : 'Edit family member'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <FormTextField control={control} name="fullName" label="Full name" autoFocus />
            <FormTextField control={control} name="relationship" label="Relationship" options={RELATIONSHIPS} />
            <FormTextField control={control} name="dateOfBirth" label="Date of birth" type="date" />
            <FormTextField control={control} name="gender" label="Gender" options={GENDER_OPTIONS} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={save.isPending}>
            Save
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
