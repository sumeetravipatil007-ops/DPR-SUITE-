import React, { useState } from 'react';
import { Building2, KeyRound, LogOut, Plus, Users, X } from 'lucide-react';

interface WorkspaceSetupModalProps {
  isOpen: boolean;
  onClose?: () => void;
  initialMode?: 'create' | 'join';
  currentUserName?: string;
  currentUsername?: string;
  onSwitchAccount?: () => void;
  onCreateProject: (name: string, location: string, client: string) => Promise<void>;
  onJoinProject: (code: string) => Promise<string | null>;
}

export const WorkspaceSetupModal: React.FC<WorkspaceSetupModalProps> = ({
  isOpen,
  initialMode = 'create',
  onClose,
  currentUserName,
  currentUsername,
  onSwitchAccount,
  onCreateProject,
  onJoinProject,
}) => {
  const [mode, setMode] = useState<'create' | 'join'>(initialMode);
  const [projectName, setProjectName] = useState('');
  const [location, setLocation] = useState('');
  const [client, setClient] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState('');

  React.useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setMessage('');
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!projectName.trim()) return;
    setIsLoading(true);
    setMessage('');
    await onCreateProject(projectName.trim(), location.trim(), client.trim());
    setIsLoading(false);
  };

  const handleJoin = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsLoading(true);
    setMessage('');
    const result = await onJoinProject(joinCode.trim().toUpperCase());
    setIsLoading(false);
    if (result) setMessage(result);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-neutral-950 p-4">
      <div className="w-full max-w-md rounded-2xl border border-neutral-800 bg-neutral-900 shadow-2xl">
        <div className="border-b border-neutral-800 p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-2.5 text-cyan-400">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <h2 className="font-semibold text-neutral-100">Set up your workspace</h2>
              <p className="mt-1 text-[11px] text-neutral-400">Create a project or join an approved team.</p>
            </div>
          </div>
          {onClose && (
            <button type="button" onClick={onClose} className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200" aria-label="Close workspace setup">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 p-4 pb-0">
          <button
            type="button"
            onClick={() => { setMode('create'); setMessage(''); }}
            className={`flex min-h-12 items-center justify-center gap-2 rounded-lg border text-xs font-semibold ${mode === 'create' ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300' : 'border-neutral-800 text-neutral-400'}`}
          >
            <Plus className="h-4 w-4" /> Create Project
          </button>
          <button
            type="button"
            onClick={() => { setMode('join'); setMessage(''); }}
            className={`flex min-h-12 items-center justify-center gap-2 rounded-lg border text-xs font-semibold ${mode === 'join' ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300' : 'border-neutral-800 text-neutral-400'}`}
          >
            <Users className="h-4 w-4" /> Join Project
          </button>
        </div>

        <div className="p-4">
          {mode === 'create' ? (
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="mb-1 block text-[11px] text-neutral-400">Project name *</label>
                <input value={projectName} onChange={(event) => setProjectName(event.target.value)} required placeholder="Example: IIIT Girls Hostel" className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-3 text-sm text-neutral-100" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-neutral-400">Location</label>
                <input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Project location" className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-3 text-sm text-neutral-100" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-neutral-400">Client</label>
                <input value={client} onChange={(event) => setClient(event.target.value)} placeholder="Client or organization" className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-3 text-sm text-neutral-100" />
              </div>
              <button type="submit" disabled={isLoading} className="min-h-12 w-full rounded-lg bg-cyan-400 font-bold text-neutral-950">
                {isLoading ? 'Creating...' : 'Create My Project'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoin} className="space-y-3">
              <div>
                <label className="mb-1 block text-[11px] text-neutral-400">Project join code</label>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-3.5 h-4 w-4 text-neutral-500" />
                  <input value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} required placeholder="ABC123" className="w-full rounded-lg border border-neutral-700 bg-neutral-950 py-3 pl-9 pr-3 text-center font-mono text-lg tracking-[0.25em] text-neutral-100" />
                </div>
              </div>
              {message && <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">{message}</p>}
              <button type="submit" disabled={isLoading || joinCode.length !== 6} className="min-h-12 w-full rounded-lg bg-cyan-400 font-bold text-neutral-950 disabled:opacity-40">
                {isLoading ? 'Checking...' : 'Request Project Access'}
              </button>
            </form>
          )}
        </div>

        {onSwitchAccount && (
          <div className="flex items-center justify-between gap-3 border-t border-neutral-800 bg-neutral-950/60 px-4 py-3 text-xs rounded-b-2xl">
            <div className="min-w-0 truncate text-neutral-400">
              Signed in as <span className="font-semibold text-neutral-200">{currentUserName || 'Engineer'}</span>
              {currentUsername && <span className="ml-1 font-mono text-[10px] text-neutral-500">(@{currentUsername})</span>}
            </div>
            <button
              type="button"
              onClick={onSwitchAccount}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 font-semibold text-neutral-200 hover:bg-neutral-800"
            >
              <LogOut className="h-3.5 w-3.5 text-cyan-400" />
              <span>Log In / Switch</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
