import { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, useLocation, useNavigate, useParams } from 'react-router';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { Alert, Box, Breadcrumbs, Card, CardContent, Link, Skeleton, Stack, Typography } from '@mui/material';
import { productsApi, quotesApi } from '../../api/productsApi.js';
import { usersApi } from '../../api/usersApi.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import FormTextField from '../../components/FormTextField.jsx';
import { useNotify } from '../../components/SnackbarProvider.jsx';
import { errorMessage } from '../../utils/errors.js';
import { FREQUENCY_LABELS, INSURANCE_TYPES } from '../../utils/insurance.js';
import { QUOTE_FORMS } from './forms/index.js';
import RidersPicker from './RidersPicker.jsx';
import PremiumSummary from './PremiumSummary.jsx';

const DRAFT_KEY = (code) => `lifesure:quote-draft:${code}`;
const DEBOUNCE_MS = 400;

/** Loads the product (and the profile for prefilling), then renders the form. */
export default function QuotePage() {
  const { productCode } = useParams();
  const { user, isAuthenticated, status } = useAuth();
  const isCustomer = isAuthenticated && user.role === 'CUSTOMER';

  const product = useQuery({ queryKey: ['product', productCode], queryFn: () => productsApi.get(productCode) });
  const me = useQuery({ queryKey: ['me'], queryFn: usersApi.getMe, enabled: isCustomer });

  if (product.error) return <Alert severity="error">This product is not available.</Alert>;
  if (product.isLoading || status === 'loading' || (isCustomer && me.isLoading)) {
    return <Skeleton variant="rounded" height={480} />;
  }
  return <QuoteForm key={productCode} product={product.data} me={isCustomer ? me.data : null} />;
}

function QuoteForm({ product, me }) {
  const navigate = useNavigate();
  const location = useLocation();
  const notify = useNotify();
  const { isAuthenticated, user } = useAuth();
  const form = QUOTE_FORMS[product.type];
  const meta = INSURANCE_TYPES[product.type];

  const schema = useMemo(
    () => form.schema.and(z.object({ riders: z.array(z.string()), paymentFrequency: z.string() })),
    [form],
  );

  // A draft saved before "log in to save" wins over profile prefill
  const { defaultValues, fromDraft } = useMemo(() => {
    try {
      const draft = sessionStorage.getItem(DRAFT_KEY(product.code));
      if (draft) return { defaultValues: JSON.parse(draft), fromDraft: true };
    } catch {
      /* storage unavailable */
    }
    return {
      defaultValues: {
        ...form.defaultValues({ product, me }),
        riders: [],
        paymentFrequency: product.options.paymentFrequencies[0],
      },
      fromDraft: false,
    };
  }, [form, product, me]);

  const { control, setValue, trigger } = useForm({ resolver: zodResolver(schema), defaultValues, mode: 'onChange' });
  const values = useWatch({ control });

  // Debounce: only valid forms are priced; TanStack Query caches identical requests
  const [request, setRequest] = useState(null);
  const valuesKey = JSON.stringify(values);
  useEffect(() => {
    const t = setTimeout(() => {
      const parsed = schema.safeParse(values);
      if (!parsed.success) return setRequest(null);
      const { riders, paymentFrequency, ...rest } = parsed.data;
      setRequest({ productCode: product.code, input: form.toInput(rest), riders, paymentFrequency });
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [valuesKey]); // values/schema change together with valuesKey

  // Show field errors for prefilled values straight away
  useEffect(() => {
    if (sessionStorage.getItem(DRAFT_KEY(product.code))) {
      sessionStorage.removeItem(DRAFT_KEY(product.code));
      trigger();
    }
  }, [product.code, trigger]);

  const calc = useQuery({
    queryKey: ['quote-calc', request],
    queryFn: ({ signal }) => quotesApi.calculate(request, { signal }),
    enabled: !!request,
    retry: false,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });

  const summaryState = !request
    ? { status: 'incomplete' }
    : calc.isError
      ? { status: 'error', error: calc.error }
      : calc.isFetching
        ? { status: 'loading', quote: calc.data }
        : { status: 'ready', quote: calc.data };

  const save = useMutation({
    mutationFn: () => quotesApi.save(request),
    onSuccess: (quote) => {
      notify(`Quote ${quote.quoteNumber} saved`);
      navigate(`/app/quotes/${quote.id}`);
    },
    onError: (err) => notify(errorMessage(err), 'error'),
  });

  const onSave = () => {
    if (!isAuthenticated) {
      try {
        sessionStorage.setItem(DRAFT_KEY(product.code), JSON.stringify(values));
      } catch {
        /* storage unavailable */
      }
      navigate('/login', { state: { from: location.pathname } });
      return;
    }
    save.mutate();
  };

  const canSave = !isAuthenticated || user.role === 'CUSTOMER';
  const Fields = form.Fields;

  return (
    <>
      <Breadcrumbs sx={{ mb: 2 }}>
        <Link component={RouterLink} to="/products" underline="hover" color="inherit">
          Products
        </Link>
        <Link component={RouterLink} to={`/products/${product.code}`} underline="hover" color="inherit">
          {product.name}
        </Link>
        <Typography color="text.primary">Quote</Typography>
      </Breadcrumbs>

      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', color: 'primary.main' }}>
        <meta.Icon />
        <Typography variant="overline">{meta.label} insurance</Typography>
      </Stack>
      <Typography variant="h4" component="h1" sx={{ mb: 3 }}>
        {product.name}
      </Typography>

      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', md: '1fr 360px' }, alignItems: 'start' }}>
        <Card>
          <CardContent>
            <Stack component="form" spacing={3} noValidate onSubmit={(e) => e.preventDefault()}>
              {me && !fromDraft && (
                <Alert severity="info" variant="outlined">
                  We prefilled what we know from your profile. Change anything you like.
                </Alert>
              )}
              <Fields control={control} product={product} setValue={setValue} />
              {product.options.paymentFrequencies.length > 1 && (
                <Box sx={{ maxWidth: { sm: '50%' } }}>
                  <FormTextField
                    control={control}
                    name="paymentFrequency"
                    label="Pay premium"
                    options={product.options.paymentFrequencies.map((f) => ({ value: f, label: FREQUENCY_LABELS[f] }))}
                  />
                </Box>
              )}
              <RidersPicker control={control} product={product} pricedRiders={calc.data?.premium?.riders} />
            </Stack>
          </CardContent>
        </Card>

        <Box>
          <PremiumSummary
            state={summaryState}
            onSave={canSave ? onSave : undefined}
            saving={save.isPending}
            canSave={canSave}
            saveLabel={isAuthenticated ? 'Save quote' : 'Log in to save this quote'}
          />
          {!canSave && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
              Staff accounts can price products but cannot save quotes.
            </Typography>
          )}
        </Box>
      </Box>
    </>
  );
}
