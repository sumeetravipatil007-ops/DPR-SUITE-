import React from 'react';
import { Project } from '../../types/project';
import { FileText, Download, Building } from 'lucide-react';

interface HeaderProps {
  currentProject: Project;
  activeView: string;
  onNavigate: (view: any) => void;
  onExportPdf: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentProject,
  activeView,
  onNavigate,
  onExportPdf,
}) => {
  return (
    <header className="flex items-center justify-between gap-8 px-6 py-3.5 border-b border-neutral-800 bg-neutral-950 shrink-0 z-20">
      {/* Zone 1: Single text element wordmark */}
      <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
        <a
          href="#"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('dashboard');
          }}
          className="text-base font-bold tracking-tight text-neutral-100 flex items-center gap-2"
        >
          <span className="w-2.5 h-2.5 bg-amber-500 rounded-xs" />
          <span>DPR Construction CAD Suite</span>
        </a>
      </div>

      {/* Zone 2: 4–5 clean single-line text navigation links */}
      <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-neutral-400">
        <button
          onClick={() => onNavigate('dashboard')}
          className={`hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0 ${
            activeView === 'dashboard' ? 'text-amber-400 font-semibold' : ''
          }`}
        >
          Dashboard
        </button>
        <button
          onClick={() => onNavigate('cad')}
          className={`hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0 ${
            activeView === 'cad' ? 'text-cyan-400 font-semibold' : ''
          }`}
        >
          Completed work takeoff
        </button>
        <button
          onClick={() => onNavigate('calculator')}
          className={`hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0 ${
            activeView === 'calculator' ? 'text-cyan-400 font-semibold' : ''
          }`}
        >
          Quantity Engine
        </button>
        <button
          onClick={() => onNavigate('dpr')}
          className={`hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0 ${
            activeView === 'dpr' ? 'text-amber-400 font-semibold' : ''
          }`}
        >
          DPR Worksheet
        </button>
        <button
          onClick={() => onNavigate('reports')}
          className={`hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0 ${
            activeView === 'reports' ? 'text-amber-400 font-semibold' : ''
          }`}
        >
          Reports
        </button>
      </nav>

      {/* Zone 3: 1 primary action */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          onClick={onExportPdf}
          className="px-3.5 py-1.5 text-xs font-semibold text-neutral-950 bg-amber-400 rounded-md hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Export DPR PDF</span>
        </button>
      </div>
    </header>
  );
};
