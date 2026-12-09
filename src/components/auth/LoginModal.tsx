import React, { useState } from 'react';
import {
  Lock,
  User as UserIcon,
  HardHat,
  Eye,
  EyeOff,
  ShieldCheck,
  UserPlus,
  AlertCircle,
} from 'lucide-react';
import { User } from '../../types/auth';
import { loginUser, registerUser } from '../../utils/auth';

interface LoginModalProps {
  isOpen: boolean;
  onSuccess: (user: User) => void;
  onCancel?: () => void;
  canClose?: boolean;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onSuccess,
  onCancel,
  canClose = false,
}) => {
  const [activeTab, setActiveTab] = useState<'signin' | 'register'>('signin');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    if (!username.trim() || !password.trim()) {
      setErrorMessage('Please enter both username and password.');
      return;
    }

    setIsLoading(true);
    const res = await loginUser(username.trim(), password);
    setIsLoading(false);

    if (res.success && res.user) {
      onSuccess(res.user);
    } else {
      setErrorMessage(res.error || 'Invalid credentials. Please verify your username and password.');
    }
  };

  const handleRegister = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!fullName.trim() || !username.trim() || !password.trim()) {
      setErrorMessage('Full name, username, and password are required.');
      return;
    }

    if (password.length < 5) {
      setErrorMessage('Password must be at least 5 characters.');
      return;
    }

    setIsLoading(true);
    const response = await registerUser({
      name: fullName.trim(),
      username: username.trim(),
      password,
      role: 'Site Engineer',
    });
    setIsLoading(false);

    if (response.success && response.user) {
      onSuccess(response.user);
    } else {
      setErrorMessage(response.error || 'Could not create the account.');
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-neutral-950 p-0 sm:p-6 animate-fadeIn select-none">
      <div className="h-[100dvh] sm:h-auto sm:max-h-[92vh] bg-neutral-900 border-0 sm:border sm:border-neutral-700/80 rounded-none sm:rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden text-neutral-100 flex flex-col">
        {/* Header Branding */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-neutral-950 via-neutral-900 to-cyan-950/60 border-b border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-cyan-500/15 text-cyan-400 rounded-xl border border-cyan-500/30 shadow-inner">
              <HardHat className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm sm:text-base font-bold tracking-tight text-white leading-tight">
                  DPR Construction CAD Suite
                </h2>
                <span className="hidden sm:inline px-2 py-0.5 rounded-full bg-cyan-950 border border-cyan-800 text-[10px] text-cyan-300 font-mono shrink-0">
                  Online Multi-User
                </span>
              </div>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                Multi-Engineer Site Access & Project Synchronization
              </p>
            </div>
          </div>
          {canClose && onCancel && (
            <button
              onClick={onCancel}
              className="text-neutral-500 hover:text-neutral-300 p-1.5 rounded-lg hover:bg-neutral-800"
            >
              ✕
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 border-b border-neutral-800 bg-neutral-950/60 text-xs font-semibold">
          <button type="button" onClick={() => { setActiveTab('signin'); setErrorMessage(null); }} className={`min-h-11 border-b-2 ${activeTab === 'signin' ? 'border-cyan-400 text-cyan-300' : 'border-transparent text-neutral-400'}`}>Sign In</button>
          <button type="button" onClick={() => { setActiveTab('register'); setErrorMessage(null); }} className={`min-h-11 border-b-2 ${activeTab === 'register' ? 'border-cyan-400 text-cyan-300' : 'border-transparent text-neutral-400'}`}>Create Account</button>
        </div>

        {/* Authentication Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          {errorMessage && (
            <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 flex items-center gap-2.5 text-xs animate-shake">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {activeTab === 'signin' ? (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <label className="block text-[11px] font-medium text-neutral-300 mb-1.5">
                  Engineer Username or Email
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-neutral-500">
                    <UserIcon className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter your username or email"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-neutral-700 bg-neutral-950 text-neutral-100 placeholder:text-neutral-600 focus:outline-hidden focus:border-cyan-500 text-xs font-mono"
                    autoFocus
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-neutral-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-neutral-500">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your security password"
                    className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-neutral-700 bg-neutral-950 text-neutral-100 placeholder:text-neutral-600 focus:outline-hidden focus:border-cyan-500 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-neutral-500 hover:text-neutral-300"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-neutral-950 font-bold text-xs transition-colors shadow-lg shadow-cyan-950/60 flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-neutral-950 border-t-transparent rounded-full animate-spin" />
                    <span>Signing In...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Sign In to Site Platform</span>
                  </>
                )}
              </button>

            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-neutral-300">Full Name</label>
                <input value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Your name" className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-3 text-sm text-neutral-100" required />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-neutral-300">Username</label>
                <input value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Choose a username" className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-3 text-sm text-neutral-100" required />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-neutral-300">Password</label>
                <input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Minimum 5 characters" className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-3 text-sm text-neutral-100" required />
              </div>
              <button type="submit" disabled={isLoading} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-cyan-400 font-bold text-neutral-950 disabled:opacity-50">
                <UserPlus className="h-4 w-4" />
                {isLoading ? 'Creating Account...' : 'Create Account'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
