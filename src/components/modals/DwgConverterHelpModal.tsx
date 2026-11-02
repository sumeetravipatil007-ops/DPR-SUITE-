import React from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Download, ExternalLink, FileCode, X } from 'lucide-react';

interface DwgConverterHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadSample: (type: 'arch' | 'struct') => void;
}

export const DwgConverterHelpModal: React.FC<DwgConverterHelpModalProps> = ({
  isOpen,
  onClose,
  onLoadSample,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="relative w-full max-w-2xl bg-neutral-900 border border-neutral-700 rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-500/10 text-amber-400 rounded-md">
              <FileCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-neutral-100">CAD File Compatibility & DWG Workflow</h3>
              <p className="text-xs text-neutral-400">Genuine CAD geometry processing standards</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-neutral-400 hover:text-neutral-100 rounded-md transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 text-sm">
          <div className="p-4 bg-neutral-950/80 border border-neutral-800 rounded-md space-y-2">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-neutral-200">DXF vs DWG Architecture</p>
                <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                  DXF (Drawing Exchange Format) is the open industry standard for CAD geometry exchange.
                  This application performs <strong>genuine mathematical parsing</strong> and geometric extraction directly from DXF entities (lines, polylines, arcs, circles, layers, closed polygons).
                  Autodesk DWG files use an encrypted proprietary binary container; for accurate measurements, DWGs are converted to DXF using any standard tool below.
                </p>
              </div>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-3">
              How to convert DWG to DXF in 1 step:
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-md">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-medium text-neutral-200 text-xs">AutoCAD / Civil 3D</span>
                  <span className="text-[11px] text-emerald-400">Native</span>
                </div>
                <p className="text-xs text-neutral-400 mb-2">
                  Use command <code className="px-1.5 py-0.5 bg-neutral-800 rounded text-neutral-200 font-mono">SAVEAS</code> or <code className="px-1.5 py-0.5 bg-neutral-800 rounded text-neutral-200 font-mono">DXFOUT</code>. Select AutoCAD 2018 or R12 DXF.
                </p>
              </div>

              <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-md">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-medium text-neutral-200 text-xs">ODA File Converter</span>
                  <span className="text-[11px] text-cyan-400">Free / Batch</span>
                </div>
                <p className="text-xs text-neutral-400 mb-2">
                  Official Open Design Alliance tool for batch converting whole project folders of DWG to DXF with 100% fidelity.
                </p>
              </div>

              <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-md">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-medium text-neutral-200 text-xs">LibreCAD / QCAD</span>
                  <span className="text-[11px] text-amber-400">Open Source</span>
                </div>
                <p className="text-xs text-neutral-400 mb-2">
                  Open your drawing and click File → Export → DXF drawing with metric scale.
                </p>
              </div>

              <div className="p-3.5 bg-neutral-950 border border-neutral-800 rounded-md">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-medium text-neutral-200 text-xs">Autodesk DWG TrueView</span>
                  <span className="text-[11px] text-indigo-400">Official</span>
                </div>
                <p className="text-xs text-neutral-400 mb-2">
                  Includes DWG Convert utility to convert DWG versions or export clean DXF geometry.
                </p>
              </div>
            </div>
          </div>

          {/* Instant Sample Previews */}
          <div className="p-4 bg-neutral-950/60 border border-neutral-800 rounded-md">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-2">
              Ready-to-use Sample CAD Drawings:
            </h4>
            <p className="text-xs text-neutral-400 mb-3">
              Test real geometric measurement and progress reporting immediately using pre-loaded civil engineering drawings:
            </p>
            <div className="flex flex-wrap gap-2.5">
              <button
                onClick={() => {
                  onLoadSample('arch');
                  onClose();
                }}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-neutral-200 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-md transition-colors"
              >
                <span>Load Architectural Floor Plan DXF</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  onLoadSample('struct');
                  onClose();
                }}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-neutral-200 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-md transition-colors"
              >
                <span>Load Structural Framing DXF</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-6 py-3 border-t border-neutral-800 bg-neutral-950">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-neutral-200 bg-neutral-800 hover:bg-neutral-700 rounded-md transition-colors"
          >
            Close Guide
          </button>
        </div>
      </div>
    </div>
  );
};
