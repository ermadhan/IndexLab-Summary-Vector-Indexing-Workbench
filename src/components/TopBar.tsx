import React from 'react';
import { Upload } from 'lucide-react';

export type WorkbenchTab = 'upload' | 'summary' | 'vectors' | 'router' | 'python';

interface TopBarProps {
  activeTab: WorkbenchTab;
  onSelectTab: (tab: WorkbenchTab) => void;
  onTriggerUpload: () => void;
}

const NAV_ITEMS: Array<{ id: WorkbenchTab; label: string }> = [
  { id: 'upload', label: 'Upload & Tune' },
  { id: 'summary', label: 'Summary Index' },
  { id: 'vectors', label: 'Vector & Graphs' },
  { id: 'router', label: 'Router Lab' },
  { id: 'python', label: 'Python Interop' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onTriggerUpload,
}) => {
  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-slate-200 bg-white px-6 py-3.5">
      <button
        type="button"
        onClick={() => onSelectTab('upload')}
        className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
      >
        IndexLab
      </button>

      <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors duration-150 border-b-2 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                active
                  ? 'border-blue-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onTriggerUpload}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors duration-150 hover:bg-blue-700 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          Upload File
        </button>
      </div>
    </header>
  );
};
