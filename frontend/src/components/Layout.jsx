import { useState } from 'react';
import { Link as RouterLink, Outlet, useNavigate } from 'react-router';
import {
  AppBar,
  Avatar,
  Box,
  Button,
  Container,
  Divider,
  IconButton,
  ListItemIcon,
  Menu,
  MenuItem,
  Toolbar,
  Typography,
} from '@mui/material';
import ShieldIcon from '@mui/icons-material/Shield';
import PersonIcon from '@mui/icons-material/Person';
import LogoutIcon from '@mui/icons-material/Logout';
import RequestQuoteIcon from '@mui/icons-material/RequestQuote';
import { useAuth } from '../auth/AuthContext.jsx';
import { homeForRole, ROLE_LABELS } from '../utils/format.js';
import NotificationBell from '../features/notifications/NotificationBell.jsx';

const NAV = {
  CUSTOMER: [
    ['/app', 'Dashboard'],
    ['/app/quotes', 'Quotes'],
    ['/app/policies', 'Policies'],
    ['/app/claims', 'Claims'],
    ['/app/payments', 'Payments'],
    ['/app/assistant', 'Ask AI'],
  ],
  CLAIMS_OFFICER: [
    ['/staff/claims', 'Claims queue'],
    ['/app/assistant', 'Ask AI'],
  ],
  ADMIN: [
    ['/admin', 'Admin'],
    ['/admin/underwriting', 'Underwriting'],
    ['/admin/users', 'Users'],
    ['/staff/claims', 'Claims'],
    ['/app/assistant', 'Ask AI'],
  ],
};

export default function Layout() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState(null);

  const handleLogout = async () => {
    setAnchor(null);
    await logout();
    navigate('/');
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <AppBar position="sticky" color="inherit" elevation={0} sx={{ borderBottom: 1, borderColor: 'divider' }}>
        <Toolbar sx={{ gap: 1 }}>
          <Box
            component={RouterLink}
            to={isAuthenticated ? homeForRole(user.role) : '/'}
            sx={{ display: 'flex', alignItems: 'center', gap: 1, color: 'primary.main', textDecoration: 'none', mr: 2 }}
          >
            <ShieldIcon />
            <Typography variant="h6" fontWeight={800}>
              LifeSure
            </Typography>
          </Box>

          <Button component={RouterLink} to="/products">
            Products
          </Button>
          {isAuthenticated &&
            (NAV[user.role] || []).map(([to, label]) => (
              <Button key={to} component={RouterLink} to={to} sx={{ display: { xs: 'none', md: 'inline-flex' } }}>
                {label}
              </Button>
            ))}

          <Box sx={{ flexGrow: 1 }} />

          {isAuthenticated ? (
            <>
              <NotificationBell />
              <IconButton onClick={(e) => setAnchor(e.currentTarget)} aria-label="Account menu">
                <Avatar sx={{ width: 34, height: 34, bgcolor: 'primary.main', fontSize: 15 }}>
                  {(user.firstName?.[0] || user.email[0]).toUpperCase()}
                </Avatar>
              </IconButton>
              <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
                <Box sx={{ px: 2, py: 1 }}>
                  <Typography fontWeight={600}>
                    {user.firstName} {user.lastName}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {user.email} · {ROLE_LABELS[user.role]}
                  </Typography>
                </Box>
                <Divider />
                {(NAV[user.role] || []).map(([to, label]) => (
                  <MenuItem
                    key={to}
                    onClick={() => {
                      setAnchor(null);
                      navigate(to);
                    }}
                  >
                    <ListItemIcon>
                      <RequestQuoteIcon fontSize="small" />
                    </ListItemIcon>
                    {label}
                  </MenuItem>
                ))}
                <MenuItem
                  onClick={() => {
                    setAnchor(null);
                    navigate('/app/profile');
                  }}
                >
                  <ListItemIcon>
                    <PersonIcon fontSize="small" />
                  </ListItemIcon>
                  My profile
                </MenuItem>
                <MenuItem onClick={handleLogout}>
                  <ListItemIcon>
                    <LogoutIcon fontSize="small" />
                  </ListItemIcon>
                  Log out
                </MenuItem>
              </Menu>
            </>
          ) : (
            <>
              <Button component={RouterLink} to="/login">
                Log in
              </Button>
              <Button component={RouterLink} to="/register" variant="contained" disableElevation>
                Sign up
              </Button>
            </>
          )}
        </Toolbar>
      </AppBar>

      <Container component="main" maxWidth="lg" sx={{ py: 4, flexGrow: 1 }}>
        <Outlet />
      </Container>

      <Box component="footer" sx={{ py: 3, textAlign: 'center', color: 'text.secondary', fontSize: 13 }}>
        LifeSure is a learning project. Premiums are illustrative and no real payments are processed.
      </Box>
    </Box>
  );
}
