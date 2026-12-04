import React, { useState } from 'react';
import { Check, Copy, Download, Terminal } from 'lucide-react';
import { triggerTextDownload } from '../lib/indexedDb';
import type { ModelSelectionState, PythonExportBundle } from '../types/indexing';

interface PythonInteropTabProps {
  bundle: PythonExportBundle | null;
  collectionName: string;
  selection: ModelSelectionState;
  onExportJsonBundle: () => void;
  hasDocuments: boolean;
}

type ScriptKey = 'example2Py' | 'chromaStorePy' | 'hydrateChromaPy' | 'requirementsTxt';

const SCRIPT_TABS: Array<{ key: ScriptKey; filename: string }> = [
  { key: 'example2Py', filename: 'example2.py' },
  { key: 'chromaStorePy', filename: 'chroma_store.py' },
  { key: 'hydrateChromaPy', filename: 'hydrate_chroma.py' },
  { key: 'requirementsTxt', filename: 'requirements.txt' },
];

export const PythonInteropTab: React.FC<PythonInteropTabProps> = ({
  bundle,
  collectionName,
  selection,
  onExportJsonBundle,
  hasDocuments,
}) => {
  const [activeScript, setActiveScript] = useState<ScriptKey>('example2Py');
  const [copied, setCopied] = useState(false);

  if (!bundle) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Loading Windows-compatible Python scripts...
      </div>
    );
  }

  const activeFile = SCRIPT_TABS.find((t) => t.key === activeScript) ?? SCRIPT_TABS[0];
  const activeCode = bundle[activeScript];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Windows Quick-Start Guide */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Windows &amp; Cross-Platform ChromaDB Interop (example2.py)
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-3xl">
              These updated Python scripts read the exact LlamaIndex TextNode schema and{' '}
              <span className="font-mono text-slate-800">{collectionName}</span> collection created
              by IndexLab using{' '}
              <span className="font-mono text-slate-800">
                {selection.chatProvider}/{selection.chatModel}
              </span>{' '}
              and{' '}
              <span className="font-mono text-slate-800">{selection.embedModel}</span>.
            </p>
          </div>

          <button
            type="button"
            disabled={!hasDocuments}
            onClick={onExportJsonBundle}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download indexlab_bundle.json
          </button>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 mb-2">
            <Terminal className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Windows PowerShell Execution Steps</span>
          </div>
          <pre className="text-xs font-mono text-slate-800 overflow-x-auto leading-relaxed">
            {bundle.windowsRunCmds.join('\n')}
          </pre>
        </div>
      </section>

      {/* Code Viewer & Downloads */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {SCRIPT_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveScript(tab.key)}
                className={`px-3 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeScript === tab.key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.filename}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => triggerTextDownload(activeFile.filename, activeCode)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download {activeFile.filename}
            </button>
          </div>
        </div>

        <pre className="p-5 text-xs font-mono text-slate-800 bg-white overflow-x-auto max-h-[540px] leading-relaxed">
          {activeCode}
        </pre>
      </section>
    </div>
  );
};
