import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  TextField,
  Typography,
} from '@mui/material';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';

import { PasswordField } from '../../components/PasswordField';
import { validatePasswordStrength } from '../../auth/password';
import { isEmailIdentifier } from '../../auth/loginIdentifier';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../auth/AuthProvider';

const Shell = ({ title, children }: { title: string; children: ReactNode }) => (
  <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 2, backgroundColor: 'background.default' }}>
    <Card sx={{ width: '100%', maxWidth: 430 }}>
      <CardContent sx={{ p: 4 }}>
        <Typography variant="h4" sx={{ fontWeight: 800 }}>
          MIC Laundry
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>
          {title}
        </Typography>
        {children}
      </CardContent>
    </Card>
  </Box>
);

function mapLoginError(error: { code?: string | null; message?: string }) {
  const message = (error.message ?? '').toLowerCase();
  if (message.includes('email not confirmed') || error.code === 'email_not_confirmed') {
    return 'Please confirm your email before signing in.';
  }
  if (
    message.includes('invalid login credentials') ||
    message.includes('invalid credentials') ||
    error.code === 'invalid_credentials'
  ) {
    return 'Incorrect email or mobile number or password. Please check your details and try again.';
  }
  if (message.includes('incorrect mobile number or password')) {
    return 'Incorrect mobile number or password.';
  }
  if (message.includes('fetch') || message.includes('network') || message.includes('timeout')) {
    return 'Network error. Please check your connection and try again.';
  }
  return 'Unable to sign in. Please try again.';
}

function PasswordRequirements({ messages }: { messages: string[] }) {
  if (messages.length === 0) return null;
  return (
    <Alert severity="info" sx={{ mt: 2 }}>
      <Typography variant="body2" sx={{ mb: 0.5 }}>
        Password must include:
      </Typography>
      <Box component="ul" sx={{ m: 0, pl: 2 }}>
        {messages.map((message) => (
          <li key={message}>{message}</li>
        ))}
      </Box>
    </Alert>
  );
}

export function LoginPage() {
  const { signIn, session, employee, isLoading } = useAuth();
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const isOwnerManualMode =
    searchParams.get('role') === 'owner' && searchParams.get('mode') === 'manual';
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const showEmailResetLink = isEmailIdentifier(identifier);

  if (session && employee?.is_active && session.user.id === employee.auth_user_id) {
    return <Navigate to={employee.role === 'owner' ? '/owner/pnl' : '/'} replace />;
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await signIn(identifier.trim(), password);
      nav(isOwnerManualMode ? '/owner/pnl' : '/', { replace: true });
    } catch (authError) {
      const errorObject = authError as { code?: string | null; message?: string };
      setError(mapLoginError(errorObject));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title={isOwnerManualMode ? 'Owner Manual Sign-In (Staging)' : 'Management System'}>
      {isOwnerManualMode && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Manual Owner authentication for Multi-Branch P&amp;L &amp; Expenses. Non-owner accounts are restricted (HTTP 403).
        </Alert>
      )}
      <form onSubmit={submit}>
        <TextField
          fullWidth
          required
          type="text"
          label="Email or Mobile Number"
          margin="normal"
          autoComplete="username"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
        />
        <PasswordField
          label="Password"
          value={password}
          onChange={setPassword}
          required
          autoComplete="current-password"
        />
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
        <Button fullWidth type="submit" variant="contained" sx={{ mt: 3 }} disabled={busy || isLoading}>
          {busy ? 'Signing in...' : 'Sign In'}
        </Button>
        {showEmailResetLink ? (
          <Button component={Link} to="/forgot-password" fullWidth sx={{ mt: 1 }}>
            Forgot password?
          </Button>
        ) : (
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1, textAlign: 'center' }}>
            Employee passwords are reset by the Owner.
          </Typography>
        )}
      </form>
    </Shell>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
    setDone(true);
    setBusy(false);
  };

  return (
    <Shell title="Reset your password">
      {done ? (
        <Alert severity="success">If that account exists, a reset link has been sent.</Alert>
      ) : (
        <form onSubmit={submit}>
          <TextField
            fullWidth
            required
            type="email"
            label="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button fullWidth type="submit" variant="contained" sx={{ mt: 2 }} disabled={busy}>
            Send reset link
          </Button>
        </form>
      )}
    </Shell>
  );
}

export function ResetPasswordPage() {
  const nav = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const strength = validatePasswordStrength(password);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!strength.isValid) {
      setError('Please meet the password requirements before continuing.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    const { error: err } = await supabase.auth.updateUser({ password });
    if (err) {
      setError('Unable to reset password. Request a new link and try again.');
      return;
    }

    await supabase.auth.signOut();
    nav('/login', { replace: true });
  };

  return (
    <Shell title="Choose a new password">
      <form onSubmit={submit}>
        <PasswordField
          label="New password"
          value={password}
          onChange={setPassword}
          required
          autoComplete="new-password"
        />
        <PasswordField
          label="Confirm password"
          value={confirm}
          onChange={setConfirm}
          required
          autoComplete="new-password"
        />
        <PasswordRequirements messages={strength.messages} />
        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
        <Button fullWidth type="submit" variant="contained" sx={{ mt: 2 }}>
          Update password
        </Button>
      </form>
    </Shell>
  );
}

export const UnauthorizedPage = () => (
  <Shell title="Access restricted">
    <Alert severity="error">Your account is not linked to an authorized employee profile.</Alert>
  </Shell>
);

export const InactiveAccountPage = () => (
  <Shell title="Account inactive">
    <Alert severity="warning">Your employee account is inactive. Contact an administrator.</Alert>
  </Shell>
);
