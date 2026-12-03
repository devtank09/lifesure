import { Fragment, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import SendIcon from '@mui/icons-material/Send';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import DescriptionIcon from '@mui/icons-material/Description';
import RefreshIcon from '@mui/icons-material/Refresh';
import PageHeader from '../../components/PageHeader.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { assistantApi } from '../../api/assistantApi.js';
import { errorMessage } from '../../utils/errors.js';

const TYPES = [
  ['', 'All products'],
  ['HEALTH', 'Health'],
  ['TERM_LIFE', 'Term life'],
  ['MOTOR', 'Motor'],
  ['PERSONAL_ACCIDENT', 'Personal accident'],
];

const SUGGESTIONS = [
  'Is there a waiting period for pre-existing conditions in health insurance?',
  'What happens if I miss a term life premium?',
  'How does the no claim bonus work for my car?',
  'Can I cancel my policy and get a refund?',
];

const HISTORY_TURNS = 6; // the API accepts the last 6 turns

/** Renders "[1]" markers in an answer as small chips. */
function AnswerText({ text }) {
  return text.split('\n').map((line, i) => (
    <Typography key={i} variant="body2" sx={{ whiteSpace: 'pre-wrap', minHeight: line ? undefined : 8 }}>
      {line.split(/(\[\d{1,2}\])/g).map((part, j) =>
        /^\[\d{1,2}\]$/.test(part) ? (
          <Chip key={j} label={part.slice(1, -1)} size="small" color="primary" variant="outlined" sx={{ height: 18, mx: 0.25 }} />
        ) : (
          <Fragment key={j}>{part}</Fragment>
        ),
      )}
    </Typography>
  ));
}

function Message({ message }) {
  const isUser = message.role === 'user';
  return (
    <Box sx={{ display: 'flex', justifyContent: isUser ? 'flex-end' : 'flex-start' }}>
      <Paper
        variant={isUser ? 'elevation' : 'outlined'}
        elevation={0}
        sx={{ p: 1.5, maxWidth: '85%', bgcolor: isUser ? 'primary.main' : 'background.paper', color: isUser ? 'primary.contrastText' : 'inherit' }}
      >
        {isUser ? <Typography variant="body2">{message.content}</Typography> : <AnswerText text={message.content} />}
        {message.citations?.length > 0 && (
          <Stack spacing={0.75} sx={{ mt: 1.5 }}>
            <Typography variant="caption" color="text.secondary">
              Sources
            </Typography>
            {message.citations.map((c) => (
              <Tooltip key={c.number} title={c.excerpt} placement="bottom-start">
                <Chip
                  icon={<DescriptionIcon />}
                  size="small"
                  variant="outlined"
                  label={`[${c.number}] ${c.title} · ${c.section} · p. ${c.page}`}
                  sx={{ justifyContent: 'flex-start', maxWidth: '100%' }}
                />
              </Tooltip>
            ))}
          </Stack>
        )}
      </Paper>
    </Box>
  );
}

export default function AssistantPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [insuranceType, setInsuranceType] = useState('');
  const endRef = useRef(null);

  const documents = useQuery({ queryKey: ['assistant', 'documents'], queryFn: assistantApi.documents, retry: false });

  const ask = useMutation({
    mutationFn: assistantApi.ask,
    onSuccess: (data) => setMessages((m) => [...m, { role: 'assistant', content: data.answer, citations: data.citations }]),
    onError: (err) =>
      setMessages((m) => [...m, { role: 'assistant', content: errorMessage(err, 'The assistant could not answer.'), error: true }]),
  });

  const ingest = useMutation({
    mutationFn: assistantApi.ingest,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['assistant', 'documents'] }),
  });

  useEffect(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), [messages, ask.isPending]);

  const send = (text) => {
    const q = text.trim();
    if (q.length < 3 || ask.isPending) return;
    const history = messages
      .filter((m) => !m.error)
      .slice(-HISTORY_TURNS)
      .map(({ role, content }) => ({ role, content: content.slice(0, 4000) }));
    setMessages((m) => [...m, { role: 'user', content: q }]);
    setQuestion('');
    ask.mutate({ question: q, history, ...(insuranceType && { insuranceType }) });
  };

  const notConfigured = documents.error?.response?.status === 503;

  return (
    <>
      <PageHeader
        title="Policy assistant"
        subtitle="Ask questions about LifeSure policy wordings. Answers come only from the documents and cite their sources."
        action={
          messages.length > 0 && (
            <Button onClick={() => setMessages([])} disabled={ask.isPending}>
              New chat
            </Button>
          )
        }
      />

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 280px' }, gap: 3 }}>
        <Card variant="outlined">
          <CardContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, minHeight: 480 }}>
            {notConfigured && (
              <Alert severity="warning">
                The assistant is not configured yet. An administrator needs to set the Azure AI Foundry and Azure AI
                Search settings.
              </Alert>
            )}

            <Stack spacing={1.5} sx={{ flexGrow: 1, overflowY: 'auto', maxHeight: '60vh', pr: 1 }}>
              {messages.length === 0 && (
                <Box sx={{ textAlign: 'center', py: 4, color: 'text.secondary' }}>
                  <SmartToyIcon sx={{ fontSize: 48, color: 'primary.main' }} />
                  <Typography sx={{ mt: 1, mb: 2 }}>Try one of these questions:</Typography>
                  <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', justifyContent: 'center' }}>
                    {SUGGESTIONS.map((s) => (
                      <Chip key={s} label={s} onClick={() => send(s)} variant="outlined" color="primary" />
                    ))}
                  </Stack>
                </Box>
              )}
              {messages.map((m, i) => (
                <Message key={i} message={m} />
              ))}
              {ask.isPending && (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, color: 'text.secondary' }}>
                  <CircularProgress size={16} /> <Typography variant="body2">Searching the policy documents…</Typography>
                </Box>
              )}
              <div ref={endRef} />
            </Stack>

            <Box
              component="form"
              onSubmit={(e) => {
                e.preventDefault();
                send(question);
              }}
              sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}
            >
              <TextField
                select
                size="small"
                value={insuranceType}
                onChange={(e) => setInsuranceType(e.target.value)}
                sx={{ width: 170, flexShrink: 0 }}
                aria-label="Product"
              >
                {TYPES.map(([value, label]) => (
                  <MenuItem key={value} value={value}>
                    {label}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                fullWidth
                size="small"
                multiline
                maxRows={4}
                placeholder="Ask about cover, exclusions, claims, renewals…"
                value={question}
                onChange={(e) => setQuestion(e.target.value.slice(0, 1000))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    send(question);
                  }
                }}
              />
              <IconButton type="submit" color="primary" disabled={question.trim().length < 3 || ask.isPending} aria-label="Send">
                <SendIcon />
              </IconButton>
            </Box>
            <Typography variant="caption" color="text.secondary">
              The assistant cannot see your own policies or claims. It can make mistakes: the policy wording and your
              schedule always apply.
            </Typography>
          </CardContent>
        </Card>

        <Card variant="outlined" sx={{ alignSelf: 'start' }}>
          <CardContent>
            <Typography fontWeight={700} gutterBottom>
              Documents
            </Typography>
            {documents.isLoading && <CircularProgress size={20} />}
            {documents.data?.length === 0 && (
              <Typography variant="body2" color="text.secondary">
                No documents have been ingested yet.
              </Typography>
            )}
            <Stack spacing={1}>
              {documents.data?.map((d) => (
                <Box key={d.docId} sx={{ display: 'flex', gap: 1 }}>
                  <DescriptionIcon fontSize="small" color="action" />
                  <Box>
                    <Typography variant="body2">{d.title}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {d.chunks} chunks
                    </Typography>
                  </Box>
                </Box>
              ))}
            </Stack>
            {user?.role === 'ADMIN' && (
              <Box sx={{ mt: 2 }}>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={ingest.isPending ? <CircularProgress size={14} /> : <RefreshIcon />}
                  disabled={ingest.isPending || notConfigured}
                  onClick={() => ingest.mutate()}
                >
                  Re-ingest documents
                </Button>
                {ingest.isError && (
                  <Alert severity="error" sx={{ mt: 1 }}>
                    {errorMessage(ingest.error)}
                  </Alert>
                )}
                {ingest.data && (
                  <Alert severity={ingest.data.failed.length ? 'warning' : 'success'} sx={{ mt: 1 }}>
                    {ingest.data.documents.length} documents ingested
                    {ingest.data.failed.length > 0 && `, ${ingest.data.failed.length} failed`}.
                  </Alert>
                )}
              </Box>
            )}
          </CardContent>
        </Card>
      </Box>
    </>
  );
}
