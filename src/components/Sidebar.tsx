import React, { useRef } from 'react';
import {
  Cpu,
  Database,
  Download,
  FileText,
  FolderOpen,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type {
  ChromaCollectionSummary,
  ChromaConnectionStatus,
  CriteriaPolicy,
  IndexedDocument,
  ModelSelectionState,
  ProviderId,
  ProviderStatusItem,
} from '../types/indexing';
import { ChatModelSelect, EmbedModelSelect, POLICY_OPTIONS } from './ModelPickerControls';

interface SidebarProps {
  providers: ProviderStatusItem[];
  selection: ModelSelectionState;
  chromaStatus: ChromaConnectionStatus;
  collections: ChromaCollectionSummary[];
  activeCollection: string;
  documents: IndexedDocument[];
  activeDocId: string | null;
  onSelectCollection: (name: string) => void;
  onDeleteCollection: (name: string) => void;
  onSelectDocument: (doc: IndexedDocument) => void;
  onDeleteDocument: (id: string) => void;
  onChangePolicy: (policy: CriteriaPolicy) => void;
  onChangeChatModel: (provider: ProviderId, modelId: string) => void;
  onChangeEmbedModel: (provider: ProviderId, modelId: string, dimensions: number) => void;
  onOpenModelsModal: () => void;
  onOpenChromaModal: () => void;
  onExportBundle: () => void;
  onImportBundle: (file: File) => void;
  onSyncToChroma: (name: string) => void;
  isSyncing: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  providers,
  selection,
  chromaStatus,
  collections,
  activeCollection,
  documents,
  activeDocId,
  onSelectCollection,
  onDeleteCollection,
  onSelectDocument,
  onDeleteDocument,
  onChangePolicy,
  onChangeChatModel,
  onChangeEmbedModel,
  onOpenModelsModal,
  onOpenChromaModal,
  onExportBundle,
  onImportBundle,
  onSyncToChroma,
  isSyncing,
}) => {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const selectedChatProvider = providers.find((p) => p.id === selection.chatProvider);

  return (
    <aside className="w-full lg:w-[272px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col">
      {/* Model Routing Section */}
      <div className="p-4 border-b border-slate-200">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <Cpu className="h-3.5 w-3.5 text-blue-600 shrink-0" aria-hidden="true" />
            Models &amp; Policy
          </span>
          <button
            type="button"
            onClick={onOpenModelsModal}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
            All Options
          </button>
        </div>

        <div className="space-y-2">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Cost / Routing Criteria
            </label>
            <select
              aria-label="Model routing policy"
              value={selection.policy}
              onChange={(e) => onChangePolicy(e.target.value as CriteriaPolicy)}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
            >
              {POLICY_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Chat / Reasoning LLM
            </label>
            <ChatModelSelect
              providers={providers}
              selection={selection}
              onChangeChatModel={onChangeChatModel}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-mono text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Embedding Model
            </label>
            <EmbedModelSelect
              providers={providers}
              selection={selection}
              onChangeEmbedModel={onChangeEmbedModel}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-mono text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          {selectedChatProvider && !selectedChatProvider.configured && (
            <p className="text-[11px] text-amber-700 leading-snug">
              {selectedChatProvider.note}
            </p>
          )}
        </div>
      </div>

      {/* ChromaDB Connection & Collections */}
      <div className="p-4 border-b border-slate-200">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-xs font-semibold text-slate-500">ChromaDB Storage</span>
          <button
            type="button"
            onClick={onOpenChromaModal}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
          >
            Connection
          </button>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-slate-800 truncate">
              {chromaStatus.mode === 'local'
                ? 'Local Collection Store'
                : chromaStatus.mode === 'chroma-cloud'
                  ? 'Chroma Cloud'
                  : 'ChromaDB Server'}
            </span>
            <span
              className={`text-[11px] font-medium shrink-0 ${
                chromaStatus.connected ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {chromaStatus.connected ? 'Ready' : 'Offline'}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 truncate" title={chromaStatus.message}>
            {chromaStatus.mode === 'local' ? 'Schema mirrors Chroma TextNode' : chromaStatus.url}
          </p>
        </div>

        <div className="mt-3">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-600">Collections</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {collections.length}
            </span>
          </div>

          {collections.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">
              No collections yet. Build an index or load an example.
            </p>
          ) : (
            <ul className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
              {collections.map((col) => {
                const isActive = col.name === activeCollection;
                return (
                  <li key={col.name} className="group flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectCollection(col.name)}
                      className={`flex-1 min-w-0 text-left rounded-md px-2.5 py-1.5 text-xs transition-colors ${
                        isActive
                          ? 'bg-blue-50 text-blue-900 font-medium border border-blue-200'
                          : 'text-slate-700 hover:bg-slate-100 border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <Database className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                        <span className="truncate font-mono text-[11px]">{col.name}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
                        {col.documentNames.length} docs · {col.recordCount} vectors · {col.backend}
                      </div>
                    </button>

                    {chromaStatus.mode !== 'local' && col.backend === 'local' && (
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => onSyncToChroma(col.name)}
                        title="Sync local collection to connected ChromaDB"
                        className="p-1.5 text-slate-400 hover:text-blue-600 rounded"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onDeleteCollection(col.name)}
                      title={`Delete collection ${col.name}`}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 text-slate-400 hover:text-red-600 rounded transition-opacity"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Browser IndexedDB Document Library */}
      <div className="p-4 flex-1 flex flex-col min-h-0">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-xs font-semibold text-slate-500">Indexed Files</span>
          <span className="text-[11px] font-mono tabular-nums text-slate-400">
            {documents.length}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
          {documents.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 p-3 text-xs text-slate-500">
              Indexed files persist in browser IndexedDB and can be exported as JSON anytime.
            </div>
          ) : (
            documents.map((doc) => {
              const selected = doc.id === activeDocId;
              return (
                <div key={doc.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onSelectDocument(doc)}
                    className={`flex-1 min-w-0 text-left rounded-md px-2.5 py-2 text-xs transition-colors ${
                      selected
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                      <span className="truncate font-medium">{doc.fileName}</span>
                    </div>
                    <div
                      className={`mt-0.5 text-[11px] font-mono tabular-nums truncate ${
                        selected ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {doc.vectorRecords.filter((r) => r.recordType === 'chunk').length} chunks ·{' '}
                      {doc.collectionName}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteDocument(doc.id)}
                    title={`Remove ${doc.fileName} from browser storage`}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 text-slate-400 hover:text-red-600 rounded transition-opacity"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* JSON Export / Import */}
        <div className="pt-3 mt-3 border-t border-slate-200 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onExportBundle}
            disabled={documents.length === 0}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            Import JSON
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportBundle(file);
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </aside>
  );
};
