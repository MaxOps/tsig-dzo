import {useEffect, useState, type FormEvent} from 'react';
import {Loader2, Lock, LogOut, ShieldCheck, X} from 'lucide-react';
import type {AuthStatus} from '../types';
import {apiFetch, setAdminToken} from '../lib/api';

interface AdminAuthModalProps {
  open: boolean;
  status: AuthStatus;
  notice?: string | null;
  onClose: () => void;
  onAuthChange: (next: AuthStatus) => void;
}

export function AdminAuthModal({
  open,
  status,
  notice,
  onClose,
  onAuthChange,
}: AdminAuthModalProps) {
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setPasscode('');
      setConfirmPasscode('');
      setError(null);
      setSubmitting(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSetup = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = passcode.trim();
    if (trimmed.length < 8) {
      setError('Choose a password with at least 8 characters.');
      return;
    }
    if (trimmed !== confirmPasscode.trim()) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const resp = await apiFetch('/api/auth/setup', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({passcode: trimmed}),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        error?: string;
        token?: string;
        source?: 'env' | 'claimed';
      };
      if (!resp.ok || !data.token) {
        setError(data.error || 'Could not complete admin setup.');
        return;
      }
      setAdminToken(data.token);
      onAuthChange({
        configured: true,
        needsSetup: false,
        authenticated: true,
        source: data.source ?? 'claimed',
      });
      onClose();
    } catch {
      setError('Could not connect to the dictionary server.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = passcode.trim();
    if (!trimmed) {
      setError('Enter the admin password.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const resp = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({passcode: trimmed}),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        error?: string;
        token?: string;
        source?: 'env' | 'claimed';
      };
      if (!resp.ok || !data.token) {
        setError(data.error || 'Invalid admin password.');
        return;
      }
      setAdminToken(data.token);
      onAuthChange({
        configured: true,
        needsSetup: false,
        authenticated: true,
        source: data.source ?? status.source,
      });
      onClose();
    } catch {
      setError('Could not connect to the dictionary server.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/api/auth/logout', {method: 'POST'});
    } catch {
      // Clear local memory session regardless
    } finally {
      setAdminToken(null);
      onAuthChange({
        configured: status.configured,
        needsSetup: status.needsSetup,
        authenticated: false,
        source: status.source,
      });
      setSubmitting(false);
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-auth-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 dark:bg-black/65"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-md border border-stone-200 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#1B1815] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141210]">
          <div className="flex items-center gap-2 text-sm font-medium text-[#1C1917] dark:text-[#F2EFE9]">
            {status.authenticated ? (
              <ShieldCheck className="w-4 h-4 text-[#2F5D50] dark:text-[#7EB8A6]" />
            ) : (
              <Lock className="w-4 h-4 text-[#8B261D] dark:text-[#E28376]" />
            )}
            <h2 id="admin-auth-title">
              {status.authenticated
                ? 'Admin access active'
                : status.needsSetup
                ? 'Set up admin password'
                : 'Admin sign in'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin dialog"
            className="p-1 text-[#6E655D] dark:text-[#A8A095] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {notice && (
            <p className="text-xs px-3 py-2 rounded border border-[#8B261D]/30 dark:border-[#D97062]/40 bg-[#8B261D]/6 dark:bg-[#D97062]/12 text-[#8B261D] dark:text-[#E28376]">
              {notice}
            </p>
          )}

          {status.authenticated ? (
            <>
              <p className="text-sm text-[#44403C] dark:text-[#D6CFC5] leading-relaxed">
                You can add and remove entries in the Dharmamitra lexicon. Reading,
                searching, and phrase lookup remain open to everyone.
              </p>
              <p className="text-xs text-[#6E655D] dark:text-[#A8A095]">
                {status.source === 'env'
                  ? 'Verified using the configured server ADMIN_PASSCODE.'
                  : 'Verified using your saved admin password hash.'}
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] cursor-pointer"
                >
                  Done
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded border border-stone-300 dark:border-stone-700 text-[#1C1917] dark:text-[#F2EFE9] hover:border-[#8B261D] hover:text-[#8B261D] dark:hover:border-[#E28376] dark:hover:text-[#E28376] transition-colors cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5" />
                  )}
                  <span>Sign out</span>
                </button>
              </div>
            </>
          ) : status.needsSetup ? (
            <form onSubmit={(e) => void handleSetup(e)} className="space-y-4">
              <p className="text-xs text-[#6E655D] dark:text-[#A8A095] leading-relaxed">
                No admin password is configured yet. Create one now to lock adding and
                removing Dharmamitra entries. Reading stays public.
              </p>
              <div>
                <label
                  htmlFor="admin-setup-passcode"
                  className="block text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] mb-1.5"
                >
                  New admin password
                </label>
                <input
                  id="admin-setup-passcode"
                  type="password"
                  autoComplete="new-password"
                  autoFocus
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full bg-white dark:bg-[#141210] border border-stone-300 dark:border-stone-700 rounded px-3 py-2 text-sm text-[#1C1917] dark:text-[#F2EFE9] placeholder:text-stone-400 focus:outline-none focus:border-[#8B261D] dark:focus:border-[#D97062]"
                />
              </div>
              <div>
                <label
                  htmlFor="admin-setup-confirm"
                  className="block text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] mb-1.5"
                >
                  Confirm password
                </label>
                <input
                  id="admin-setup-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full bg-white dark:bg-[#141210] border border-stone-300 dark:border-stone-700 rounded px-3 py-2 text-sm text-[#1C1917] dark:text-[#F2EFE9] placeholder:text-stone-400 focus:outline-none focus:border-[#8B261D] dark:focus:border-[#D97062]"
                />
              </div>
              {error && (
                <p className="text-xs text-[#8B261D] dark:text-[#E28376]">{error}</p>
              )}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || passcode.trim().length < 8}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded bg-[#1C1917] dark:bg-[#F2EFE9] text-[#FBF9F5] dark:text-[#141210] hover:bg-[#8B261D] dark:hover:bg-[#E28376] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save admin password</span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
              <p className="text-xs text-[#6E655D] dark:text-[#A8A095] leading-relaxed">
                Enter the admin password to add or remove Dharmamitra entries.
              </p>
              <div>
                <label
                  htmlFor="admin-login-passcode"
                  className="block text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] mb-1.5"
                >
                  Admin password
                </label>
                <input
                  id="admin-login-passcode"
                  type="password"
                  autoComplete="current-password"
                  autoFocus
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter password"
                  className="w-full bg-white dark:bg-[#141210] border border-stone-300 dark:border-stone-700 rounded px-3 py-2 text-sm text-[#1C1917] dark:text-[#F2EFE9] placeholder:text-stone-400 focus:outline-none focus:border-[#8B261D] dark:focus:border-[#D97062]"
                />
              </div>
              {error && (
                <p className="text-xs text-[#8B261D] dark:text-[#E28376]">{error}</p>
              )}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs font-medium text-[#57534E] dark:text-[#C8C0B4] hover:text-[#1C1917] dark:hover:text-[#F2EFE9] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !passcode.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded bg-[#1C1917] dark:bg-[#F2EFE9] text-[#FBF9F5] dark:text-[#141210] hover:bg-[#8B261D] dark:hover:bg-[#E28376] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Sign in</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
