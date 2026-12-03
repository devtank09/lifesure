import { createContext, useCallback, useContext, useState } from 'react';
import { Alert, Snackbar } from '@mui/material';

const SnackbarContext = createContext(() => {});

/** notify('Saved') or notify('Failed', 'error') */
export function SnackbarProvider({ children }) {
  const [snack, setSnack] = useState(null);
  const notify = useCallback((message, severity = 'success') => setSnack({ message, severity, key: Date.now() }), []);

  return (
    <SnackbarContext.Provider value={notify}>
      {children}
      <Snackbar
        key={snack?.key}
        open={!!snack}
        autoHideDuration={4000}
        onClose={() => setSnack(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {snack ? (
          <Alert severity={snack.severity} variant="filled" onClose={() => setSnack(null)}>
            {snack.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </SnackbarContext.Provider>
  );
}

export const useNotify = () => useContext(SnackbarContext);
