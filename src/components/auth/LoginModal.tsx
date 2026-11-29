import React, { useState } from 'react';
import {
  Lock,
  User as UserIcon,
  HardHat,
  Eye,
  EyeOff,
  ShieldCheck,
  UserPlus,
  Radio,
  Briefcase,
  AlertCircle,
  Building,
  CheckCircle2,
  KeyRound,
  ChevronRight,
} from 'lucide-react';
import { User } from '../../types/auth';
import { loginUser, registerUser } from '../../utils/auth';

interface LoginModalProps {
  isOpen: boolean;
  onSuccess: (user: User) => void;
  onCancel?: () => void;
  canClose?: boolean;
}

const PRESET_DEMO_ACCOUNTS = [
  {
    username: 'sumeet.patil',
    name: 'SUMEET PATIL',
    role: 'Project Manager',
    dept: 'Site Operations',
    radio: 'Radio Ch-2 (Site Ops)',
    avatarColor: 'from-cyan-500 to-blue-600',
  },
  {
    username: 'rajesh.verma',
    name: 'Er. Rajesh Verma',
    role: 'Project Coordinator',
    dept: 'Contractor PMO',
    radio: 'Radio Ch-1 (HQ Ops)',
    avatarColor: 'from-amber-500 to-orange-600',
  },
  {
    username: 'amit.saxena',
    name: 'Er. Amit K. Saxena',
    role: 'Senior Engineer (Finishes & Quality)',
    dept: 'Finishes & Quality',
    radio: 'Radio Ch-4 (Finishes)',
    avatarColor: 'from-emerald-500 to-teal-600',
  },
  {
    username: 'vikram.joshi',
    name: 'Er. Vikram Joshi',
    role: 'Senior Engineer (RCC & Structures)',
    dept: 'RCC & Structural Works',
    radio: 'Radio Ch-3 (RCC QA)',
    avatarColor: 'from-violet-500 to-purple-600',
  },
  {
    username: 'suresh.reddy',
    name: 'Er. Suresh Reddy',
    role: 'Site Engineer',
    dept: 'Site Execution & Snagging',
    radio: 'Radio Ch-5 (Field)',
    avatarColor: 'from-rose-500 to-pink-600',
  },
];

const ENGINEER_ROLES = [
  'Project Manager',
  'Project Coordinator',
  'Senior Engineer (RCC & Structures)',
  'Senior Engineer (Finishes & Quality)',
  'Site Engineer',
  'Junior Site Engineer',
  'Quality QA/QC Engineer',
  'Billing & Quantity Surveyor',
] as const;

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onSuccess,
  onCancel,
  canClose = false,
}) => {
  const [activeTab, setActiveTab] = useState<'signin' | 'register'>('signin');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Registration state
  const [regFullName, setRegFullName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRole, setRegRole] = useState<string>('Site Engineer');
  const [regDept, setRegDept] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regRadio, setRegRadio] = useState('');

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

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!regFullName.trim() || !regUsername.trim() || !regPassword.trim()) {
      setErrorMessage('Full name, username, and password are required.');
      return;
    }

    if (regPassword.length < 5) {
      setErrorMessage('Password must be at least 5 characters long.');
      return;
    }

    setIsLoading(true);
    const res = await registerUser({
      name: regFullName.trim(),
      username: regUsername.trim(),
      password: regPassword,
      role: regRole,
      department: regDept.trim() || undefined,
      phone: regPhone.trim() || undefined,
      radioChannel: regRadio.trim() || 'Radio Ch-2 (Site Ops)',
    });
    setIsLoading(false);

    if (res.success && res.user) {
      onSuccess(res.user);
    } else {
      setErrorMessage(res.error || 'Failed to create account.');
    }
  };

  const handleQuickDemoLogin = async (presetUser: typeof PRESET_DEMO_ACCOUNTS[0]) => {
    setErrorMessage(null);
    setUsername(presetUser.username);
    // Use default password pattern
    const defaultPwd = presetUser.username.split('.')[1] + '123';
    setPassword(defaultPwd);
    setIsLoading(true);
    const res = await loginUser(presetUser.username, defaultPwd);
    setIsLoading(false);
    if (res.success && res.user) {
      onSuccess(res.user);
    } else {
      setErrorMessage(res.error || 'Could not log in with selected demo profile.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-fadeIn select-none">
      <div className="bg-neutral-900 border border-neutral-700/80 rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden text-neutral-100 flex flex-col max-h-[92vh]">
        {/* Header Branding */}
        <div className="p-5 bg-gradient-to-r from-neutral-950 via-neutral-900 to-cyan-950/60 border-b border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-cyan-500/15 text-cyan-400 rounded-xl border border-cyan-500/30 shadow-inner">
              <HardHat className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold tracking-tight text-white">
                  DPR Construction CAD Suite
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-cyan-950 border border-cyan-800 text-[10px] text-cyan-300 font-mono">
                  Online Multi-User
                </span>
              </div>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                Patil Construction · Multi-Engineer Site Access & Synchronization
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

        {/* Tab Switcher */}
        <div className="flex border-b border-neutral-800 bg-neutral-950/60 px-5 pt-3 gap-4 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setActiveTab('signin');
              setErrorMessage(null);
            }}
            className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition-colors ${
              activeTab === 'signin'
                ? 'border-cyan-400 text-cyan-300'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Engineer Sign In</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('register');
              setErrorMessage(null);
            }}
            className={`pb-2.5 flex items-center gap-1.5 border-b-2 transition-colors ${
              activeTab === 'register'
                ? 'border-cyan-400 text-cyan-300'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Register New Engineer</span>
          </button>
        </div>

        {/* Modal Body */}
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
                    placeholder="e.g. sumeet.patil or engineer@site.com"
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

              {/* One-Click Quick Login as Demo Profiles */}
              <div className="pt-3 border-t border-neutral-800/80">
                <span className="text-[10px] uppercase tracking-wider text-neutral-400 font-semibold block mb-2">
                  One-Click Quick Login as Team Engineer:
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PRESET_DEMO_ACCOUNTS.map((account) => (
                    <div
                      key={account.username}
                      onClick={() => handleQuickDemoLogin(account)}
                      className="p-2.5 rounded-lg border border-neutral-800 bg-neutral-950/60 hover:border-cyan-500/50 hover:bg-neutral-800/60 cursor-pointer transition-all flex items-center justify-between group"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`w-7 h-7 rounded-lg bg-gradient-to-br ${account.avatarColor} flex items-center justify-center text-white font-bold text-[10px] shrink-0`}
                        >
                          {account.name.split(' ').map((n) => n[0]).slice(0, 2).join('')}
                        </div>
                        <div className="min-w-0">
                          <span className="block font-semibold text-neutral-200 text-[11px] truncate group-hover:text-cyan-300">
                            {account.name}
                          </span>
                          <span className="block text-[10px] text-neutral-400 truncate">
                            {account.role}
                          </span>
                        </div>
                      </div>
                      <ChevronRight className="w-3.5 h-3.5 text-neutral-500 group-hover:text-cyan-400 shrink-0" />
                    </div>
                  ))}
                </div>
              </div>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-neutral-300 mb-1">
                    Full Name <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={regFullName}
                    onChange={(e) => setRegFullName(e.target.value)}
                    placeholder="e.g. Er. Rohit Sharma"
                    className="w-full px-3 py-2 rounded-lg border border-neutral-700 bg-neutral-950 text-neutral-100 placeholder:text-neutral-600 focus:outline-hidden focus:border-cyan-500 text-xs"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-neutral-300 mb-1">
                    Username <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="e.g. rohit.sharma"
                    className="w-full px-3 py-2 rounded-lg border border-neutral-700 bg-neutral-950 text-neutral-100 placeholder:text-neutral-600 focus:outline-hidden focus:border-cyan-500 text-xs font-mono"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-neutral-300 mb-1">
                  Password <span className="text-rose-400">*</span>
                </label>
                <input
                  type="password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Minimum 5 characters"
                  className="w-full px-3 py-2 rounded-lg border border-neutral-700 bg-neutral-950 text-neutral-100 placeholder:text-neutral-600 focus:outline-hidden focus:border-cyan-500 text-xs"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-neutral-300 mb-1">
                    Designation / Role
                  </label>
                  <select
                    value={regRole}
                    onChange={(e) => setRegRole(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-neutral-700 bg-neutral-950 text-neutral-100 focus:outline-hidden focus:border-cyan-500 text-xs"
                  >
                    {ENGINEER_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-neutral-300 mb-1">
                    Department
                  </label>
                  <input
                    type="text"
                    value={regDept}
                    onChange={(e) => setRegDept(e.target.value)}
                    placeholder="e.g. Finishes / Site QA"
                    className="w-full px-3 py-2 rounded-lg border border-neutral-700 bg-neutral-950 text-neutral-100 placeholder:text-neutral-600 focus:outline-hidden focus:border-cyan-500 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-neutral-300 mb-1">
                    Phone / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="+91 98XXX XXXXX"
                    className="w-full px-3 py-2 rounded-lg border border-neutral-700 bg-neutral-950 text-neutral-100 placeholder:text-neutral-600 focus:outline-hidden focus:border-cyan-500 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-neutral-300 mb-1">
                    Radio Channel
                  </label>
                  <input
                    type="text"
                    value={regRadio}
                    onChange={(e) => setRegRadio(e.target.value)}
                    placeholder="e.g. Radio Ch-2 (Site Ops)"
                    className="w-full px-3 py-2 rounded-lg border border-neutral-700 bg-neutral-950 text-neutral-100 placeholder:text-neutral-600 focus:outline-hidden focus:border-cyan-500 text-xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-2.5 mt-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-neutral-950 font-bold text-xs transition-colors shadow-lg shadow-emerald-950/60 flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-neutral-950 border-t-transparent rounded-full animate-spin" />
                    <span>Creating Account...</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" />
                    <span>Create Engineer Account & Sign In</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
