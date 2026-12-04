import React, { useMemo, useState } from 'react';
import { Compass, GitBranch, Search, Send } from 'lucide-react';
import type {
  ModelSelectionState,
  ProviderId,
  ProviderStatusItem,
  RecordType,
  RouterQueryResponse,
  SamplePreset,
  VectorRecord,
} from '../types/indexing';
import { ChatModelSelect } from './ModelPickerControls';

interface RouterQueryLabTabProps {
  collectionName: string;
  records: VectorRecord[];
  presets: SamplePreset[];
  providers: ProviderStatusItem[];
  selection: ModelSelectionState;
  lastResult: RouterQueryResponse | null;
  isQuerying: boolean;
  errorMessage: string | null;
  onChangeChatModel: (provider: ProviderId, modelId: string) => void;
  onRunQuery: (params: {
    query: string;
    nResults: number;
    minScore: number;
    recordTypeFilter: RecordType | 'all';
    fileNameFilter: string;
    forceTool?: 'summary_tool' | 'vector_tool';
  }) => void;
  onInspectNode: (nodeId: string) => void;
}

export const RouterQueryLabTab: React.FC<RouterQueryLabTabProps> = ({
  collectionName,
  records,
  presets,
  providers,
  selection,
  lastResult,
  isQuerying,
  errorMessage,
  onChangeChatModel,
  onRunQuery,
  onInspectNode,
}) => {
  const [query, setQuery] = useState('What is the summary of the document?');
  const [nResults, setNResults] = useState(5);
  const [minScore, setMinScore] = useState(0.2);
  const [recordTypeFilter, setRecordTypeFilter] = useState<RecordType | 'all'>('all');
  const [fileNameFilter, setFileNameFilter] = useState('all');
  const [routeMode, setRouteMode] = useState<'auto' | 'summary_tool' | 'vector_tool'>('auto');

  const availableFiles = useMemo(
    () => Array.from(new Set(records.map((r) => r.fileName))),
    [records],
  );

  const suggestedQueries = useMemo(() => {
    const fileSet = new Set(availableFiles);
    const matchingPreset = presets.find((p) => p.files.some((f) => fileSet.has(f.fileName)));
    if (matchingPreset) return matchingPreset.suggestedQueries;
    if (availableFiles.length > 1) {
      return [
        {
          label: `Summarize & synthesize all ${availableFiles.length} documents`,
          query: 'Provide an integrated summary covering the key themes across all documents in this collection.',
          expectedTool: 'summary_tool' as const,
        },
        {
          label: 'Compare specific details across files',
          query: 'What key facts, metrics, or action items differ or connect across these indexed documents?',
          expectedTool: 'vector_tool' as const,
        },
      ];
    }
    return presets[0]?.suggestedQueries ?? [];
  }, [presets, availableFiles]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    onRunQuery({
      query,
      nResults,
      minScore,
      recordTypeFilter,
      fileNameFilter,
      forceTool: routeMode === 'auto' ? undefined : routeMode,
    });
  };

  return (
    <div className="space-y-6">
      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span className="font-semibold">Query Error: </span>
          {errorMessage}
        </div>
      )}

      {/* Query Composer + Router Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              RouterQueryEngine &amp; LLM Reasoning Lab
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Mirrors example2.py: LLM routes each query to Summary Tool (tree_summarize) or Vector Tool (ChromaDB top-k) and synthesizes cited reasoning.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-mono text-slate-500">
              {collectionName} ({records.length} records)
            </span>
            <ChatModelSelect
              providers={providers}
              selection={selection}
              onChangeChatModel={onChangeChatModel}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-mono text-slate-800 max-w-[230px] focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search
                className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask a summary or factual retrieval question over your indexed files..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isQuerying || records.length === 0 || !query.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {isQuerying ? 'Routing & Reasoning...' : 'Run Router Query'}
            </button>
          </div>

          {/* Parameters & Filters */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Router Mode
              </label>
              <select
                value={routeMode}
                onChange={(e) =>
                  setRouteMode(e.target.value as 'auto' | 'summary_tool' | 'vector_tool')
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="auto">Auto LLM Router (RouteChoice 1|2)</option>
                <option value="summary_tool">Force Tool 1: Summary Index</option>
                <option value="vector_tool">Force Tool 2: Chroma Vector Index</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Record Type Filter
              </label>
              <select
                value={recordTypeFilter}
                onChange={(e) => setRecordTypeFilter(e.target.value as RecordType | 'all')}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="all">All Records (Chunks + Summaries)</option>
                <option value="chunk">Chunks Only</option>
                <option value="summary_section">Summary Sections Only</option>
                <option value="executive_summary">Executive Summary Only</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Source File Filter
              </label>
              <select
                value={fileNameFilter}
                onChange={(e) => setFileNameFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="all">All Files ({availableFiles.length})</option>
                {availableFiles.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Top-K ({nResults})
                </label>
                <input
                  type="range"
                  min={1}
                  max={12}
                  value={nResults}
                  onChange={(e) => setNResults(Number(e.target.value))}
                  className="w-full accent-blue-600 mt-1.5"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Min Cos ({minScore.toFixed(2)})
                </label>
                <input
                  type="range"
                  min={0}
                  max={0.85}
                  step={0.05}
                  value={minScore}
                  onChange={(e) => setMinScore(Number(e.target.value))}
                  className="w-full accent-blue-600 mt-1.5"
                />
              </div>
            </div>
          </div>
        </form>

        {/* Suggested Benchmark Questions */}
        {suggestedQueries.length > 0 && (
          <div className="pt-3 border-t border-slate-200">
            <div className="text-xs font-medium text-slate-500 mb-2">
              Benchmark Queries (Click to Run)
            </div>
            <div className="flex flex-wrap gap-2">
              {suggestedQueries.map((sq) => (
                <button
                  key={sq.query}
                  type="button"
                  disabled={isQuerying || records.length === 0}
                  onClick={() => {
                    setQuery(sq.query);
                    onRunQuery({
                      query: sq.query,
                      nResults,
                      minScore,
                      recordTypeFilter,
                      fileNameFilter,
                      forceTool: routeMode === 'auto' ? undefined : routeMode,
                    });
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 hover:border-blue-300 hover:bg-blue-50/60 disabled:opacity-45 transition-colors text-left"
                >
                  {sq.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Router Result & Evidence */}
      {lastResult && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-7 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            {/* Router Choice Banner */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <Compass className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  <span>
                    RouteChoice #{lastResult.routeChoice.index}:{' '}
                    {lastResult.routeChoice.toolName === 'summary_tool'
                      ? 'Summary Index Tool (tree_summarize)'
                      : 'ChromaDB Vector Index Tool'}
                  </span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {lastResult.latencyMs} ms · {lastResult.chatProvider}/{lastResult.chatModel}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-slate-600">
                <span className="font-medium text-slate-700">Selector Reason: </span>
                {lastResult.routeChoice.reason}
              </p>
            </div>

            {/* Grounded Answer */}
            <div>
              <h3 className="text-xs font-semibold text-slate-500 mb-2">
                Synthesized LLM Answer
              </h3>
              <div className="text-sm text-slate-900 leading-relaxed whitespace-pre-wrap">
                {lastResult.answer}
              </div>
            </div>

            {/* Reasoning Chain */}
            {lastResult.reasoningSteps.length > 0 && (
              <div className="pt-4 border-t border-slate-200">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-2">
                  <GitBranch className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span>Reasoning Steps</span>
                </div>
                <ol className="space-y-1.5 text-xs text-slate-700 list-decimal list-inside">
                  {lastResult.reasoningSteps.map((step, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {step}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </section>

          {/* Retrieved Source Nodes */}
          <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Retrieved Source Nodes ({lastResult.sourceNodes.length})
              </h3>
              <span className="text-[11px] font-mono text-slate-500">
                {selection.embedModel}
              </span>
            </div>

            <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
              {lastResult.sourceNodes.map((node, idx) => (
                <div
                  key={`${node.id}-${idx}`}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <button
                      type="button"
                      onClick={() => onInspectNode(node.id)}
                      className="text-blue-600 hover:underline truncate font-semibold"
                    >
                      {node.id}
                    </button>
                    <span className="tabular-nums text-slate-700 shrink-0">
                      score {node.score.toFixed(4)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {node.fileName} · {node.recordType}
                  </div>
                  <p className="text-slate-700 leading-relaxed line-clamp-4">{node.text}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
