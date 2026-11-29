import React from 'react';
import { FolderOpen, X, FileJson, ArrowUpRight, FolderPlus } from 'lucide-react';

interface SharedFolderModalProps {
  isOpen: boolean;
  onClose: () => void;
  folderName: string;
  files: File[];
  summary: Record<string, any> | null;
  onSelectFolder: (event: React.ChangeEvent<HTMLInputElement>) => void;
}

export const SharedFolderModal: React.FC<SharedFolderModalProps> = ({
  isOpen,
  onClose,
  folderName,
  files,
  summary,
  onSelectFolder,
}) => {
  if (!isOpen) return null;

  const summaryEntries = summary ? Object.entries(summary) : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="relative w-full max-w-3xl overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-neutral-800 bg-neutral-950 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="rounded-md bg-cyan-500/10 p-2 text-cyan-400">
              <FolderOpen className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-neutral-100">Shared Folder</h3>
              <p className="text-xs text-neutral-400">Quantity extractor output directory</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="rounded-md p-1 text-neutral-400 transition-colors hover:text-neutral-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-neutral-800 bg-neutral-950/80 p-4">
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-neutral-500">Current Folder</p>
              <p className="mt-1 font-medium text-neutral-200">{folderName || 'No folder selected'}</p>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 font-medium text-cyan-300 transition-colors hover:bg-cyan-500/20">
              <FolderPlus className="h-4 w-4" />
              <span>Select folder</span>
              <input
                type="file"
                multiple
                className="hidden"
                onChange={onSelectFolder}
                {...({ webkitdirectory: '', directory: '' } as any)}
              />
            </label>
          </div>

          <div className="rounded-md border border-neutral-800 bg-neutral-950/60 p-4">
            <div className="mb-3 flex items-center gap-2 text-neutral-200">
              <FileJson className="h-4 w-4 text-amber-400" />
              <span className="font-medium">Shared output files</span>
            </div>

            {files.length === 0 ? (
              <p className="text-neutral-500">No files loaded yet. Select the extractor output folder to sync it here.</p>
            ) : (
              <ul className="space-y-2">
                {files.map((file, index) => (
                  <li key={`${file.name}-${index}`} className="flex items-center justify-between rounded border border-neutral-800 bg-neutral-900 px-3 py-2">
                    <span className="truncate font-mono text-[11px] text-neutral-300">{file.name}</span>
                    <span className="text-[10px] uppercase tracking-wide text-neutral-500">{file.type || 'file'}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {summary && (
            <div className="rounded-md border border-emerald-500/20 bg-emerald-500/5 p-4">
              <div className="mb-3 flex items-center gap-2 text-emerald-300">
                <ArrowUpRight className="h-4 w-4" />
                <span className="font-medium">Latest quantity summary</span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {summaryEntries.slice(0, 12).map(([key, value]) => (
                  <div key={key} className="rounded border border-neutral-800 bg-neutral-950/70 p-2.5">
                    <div className="text-[10px] uppercase tracking-wide text-neutral-500">{key}</div>
                    <div className="mt-1 font-mono text-sm text-neutral-100">
                      {typeof value === 'number' ? value.toLocaleString() : String(value)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-neutral-800 bg-neutral-950 px-6 py-3">
          <button
            onClick={onClose}
            className="rounded-md bg-neutral-800 px-4 py-2 text-xs font-medium text-neutral-200 transition-colors hover:bg-neutral-700"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
