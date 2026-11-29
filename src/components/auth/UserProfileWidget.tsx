import React, { useState, useRef, useEffect } from 'react';
import {
  User as UserIcon,
  HardHat,
  LogOut,
  Radio,
  Phone,
  Mail,
  Briefcase,
  ChevronDown,
  Shield,
  UserCheck,
} from 'lucide-react';
import { User } from '../../types/auth';

interface UserProfileWidgetProps {
  currentUser: User | null;
  onOpenLogin: () => void;
  onLogout: () => void;
}

export const UserProfileWidget: React.FC<UserProfileWidgetProps> = ({
  currentUser,
  onOpenLogin,
  onLogout,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!currentUser) {
    return (
      <button
        onClick={onOpenLogin}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 text-xs font-semibold transition-colors shadow-xs"
      >
        <UserIcon className="w-3.5 h-3.5" />
        <span>Engineer Sign In</span>
      </button>
    );
  }

  const initials = currentUser.name
    .split(' ')
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-neutral-800 bg-neutral-900/90 hover:border-neutral-700 hover:bg-neutral-800/80 transition-all select-none group"
      >
        <div className="relative">
          <div className="w-6 h-6 rounded-md bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center text-white font-bold text-[10px] shadow-xs">
            {initials || 'EN'}
          </div>
          <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-neutral-950 animate-pulse" />
        </div>

        <div className="text-left hidden sm:block max-w-[130px]">
          <span className="block text-xs font-semibold text-neutral-100 truncate group-hover:text-cyan-300">
            {currentUser.name}
          </span>
          <span className="block text-[10px] text-neutral-400 truncate">
            {currentUser.role}
          </span>
        </div>

        <ChevronDown className="w-3.5 h-3.5 text-neutral-500 group-hover:text-neutral-300 shrink-0" />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-72 rounded-xl border border-neutral-800 bg-neutral-900 shadow-2xl p-3 z-50 text-xs animate-fadeIn">
          {/* User Card Header */}
          <div className="p-3 bg-neutral-950/80 rounded-lg border border-neutral-800/80 mb-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center text-white font-bold text-sm shadow-md">
                {initials || 'EN'}
              </div>
              <div className="min-w-0 flex-1">
                <span className="block font-bold text-sm text-white truncate">
                  {currentUser.name}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-cyan-950 border border-cyan-800/80 text-[10px] text-cyan-300 font-mono inline-block mt-0.5">
                  {currentUser.role}
                </span>
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-neutral-800/80 space-y-1.5 text-[11px] text-neutral-400">
              <div className="flex items-center justify-between">
                <span className="text-neutral-500">Username:</span>
                <span className="font-mono text-neutral-200">@{currentUser.username}</span>
              </div>
              {currentUser.department && (
                <div className="flex items-center justify-between">
                  <span className="text-neutral-500">Dept:</span>
                  <span className="text-neutral-300 truncate max-w-[150px]">{currentUser.department}</span>
                </div>
              )}
              {currentUser.radioChannel && (
                <div className="flex items-center justify-between">
                  <span className="text-neutral-500 flex items-center gap-1">
                    <Radio className="w-3 h-3 text-amber-400" /> Radio:
                  </span>
                  <span className="font-mono text-amber-300">{currentUser.radioChannel}</span>
                </div>
              )}
              {currentUser.phone && (
                <div className="flex items-center justify-between">
                  <span className="text-neutral-500">Phone:</span>
                  <span className="font-mono text-neutral-300">{currentUser.phone}</span>
                </div>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="space-y-1 pt-1">
            <button
              onClick={() => {
                setIsOpen(false);
                onOpenLogin();
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-neutral-300 hover:bg-neutral-800 hover:text-white flex items-center gap-2 transition-colors"
            >
              <UserCheck className="w-3.5 h-3.5 text-cyan-400" />
              <span>Switch Engineer Account</span>
            </button>

            <button
              onClick={() => {
                setIsOpen(false);
                onLogout();
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 flex items-center gap-2 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
