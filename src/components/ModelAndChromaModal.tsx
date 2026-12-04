import React, { useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import type {
  ChromaConnectionStatus,
  CriteriaPolicy,
  ModelSelectionState,
  ProviderId,
  ProviderStatusItem,
} from '../types/indexing';

interface ModelAndChromaModalProps {
  initialView: 'models' | 'chroma';
  providers: ProviderStatusItem[];
  selection: ModelSelectionState;
  chromaStatus: ChromaConnectionStatus;
  chromaTarget: {
    mode: 'local' | 'chroma-server' | 'chroma-cloud';
    url: string;
    tenant: string;
    database: string;
  };
  endpointOverrides: {
    aicreditsBaseUrl: string;
    ollamaBaseUrl: string;
  };
  onClose: () => void;
  onApplySelection: (
    policy: CriteriaPolicy,
    manual?: Partial<ModelSelectionState>,
    overrides?: { aicreditsBaseUrl: string; ollamaBaseUrl: string },
  ) => Promise<void>;
  onUpdateChromaTarget: (next: {
    mode: 'local' | 'chroma-server' | 'chroma-cloud';
    url: string;
    tenant: string;
    database: string;
  }) => Promise<void>;
}

export const ModelAndChromaModal: React.FC<ModelAndChromaModalProps> = ({
  initialView,
  providers,
  selection,
  chromaStatus,
  chromaTarget,
  endpointOverrides,
  onClose,
  onApplySelection,
  onUpdateChromaTarget,
}) => {
  const [tab, setTab] = useState<'models' | 'chroma'>(initialView);
  const [policy, setPolicy] = useState<CriteriaPolicy>(selection.policy);
  const [chatProvider, setChatProvider] = useState<ProviderId>(selection.chatProvider);
  const [chatModel, setChatModel] = useState(selection.chatModel);
  const [embedProvider, setEmbedProvider] = useState<ProviderId>(selection.embedProvider);
  const [embedModel, setEmbedModel] = useState(selection.embedModel);
  const [customChatInput, setCustomChatInput] = useState(false);
  const [aicreditsBaseUrl, setAicreditsBaseUrl] = useState(endpointOverrides.aicreditsBaseUrl);
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState(endpointOverrides.ollamaBaseUrl);

  const [chromaMode, setChromaMode] = useState(chromaTarget.mode);
  const [chromaUrl, setChromaUrl] = useState(chromaTarget.url);
  const [chromaTenant, setChromaTenant] = useState(chromaTarget.tenant);
  const [chromaDatabase, setChromaDatabase] = useState(chromaTarget.database);
  const [busy, setBusy] = useState(false);

  const activeChatProviderObj = providers.find((p) => p.id === chatProvider);
  const activeEmbedProviderObj = providers.find((p) => p.id === embedProvider);

  const handleSelectPolicyPreset = async (nextPolicy: CriteriaPolicy) => {
    setPolicy(nextPolicy);
    if (nextPolicy === 'manual') return;
    try {
      const res = await fetch('/api/providers/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          policy: nextPolicy,
          overrides: { aicreditsBaseUrl, ollamaBaseUrl },
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { selection: ModelSelectionState };
        setChatProvider(data.selection.chatProvider);
        setChatModel(data.selection.chatModel);
        setEmbedProvider(data.selection.embedProvider);
        setEmbedModel(data.selection.embedModel);
        setCustomChatInput(false);
      }
    } catch {
      // ignore transient preview lookup error
    }
  };

  const handleSaveModels = async () => {
    setBusy(true);
    try {
      const selectedEmbedObj = activeEmbedProviderObj?.embeddingModels.find(
        (m) => m.id === embedModel,
      );
      await onApplySelection(
        policy,
        {
          chatProvider,
          chatModel: chatModel.trim() || selection.chatModel,
          embedProvider,
          embedModel,
          dimensions: selectedEmbedObj?.dimensions ?? 768,
        },
        { aicreditsBaseUrl, ollamaBaseUrl },
      );
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveChroma = async () => {
    setBusy(true);
    try {
      await onUpdateChromaTarget({
        mode: chromaMode,
        url: chromaUrl,
        tenant: chromaTenant,
        database: chromaDatabase,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-3xl rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('models')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                tab === 'models' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Models, Cost &amp; AICredits
            </button>
            <button
              type="button"
              onClick={() => setTab('chroma')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                tab === 'chroma' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              ChromaDB Connection
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {tab === 'models' ? (
            <>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Criteria-Based Model Selection
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Auto-select Google Gemini, AICredits gateway, or local Ollama models by cost and reasoning goals, or pick specific models directly below. API keys stay strictly on the server (.env / Secrets).
                </p>

                <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(
                    [
                      { id: 'lowest_cost', label: 'Lowest Cost' },
                      { id: 'balanced', label: 'Balanced' },
                      { id: 'highest_reasoning', label: 'Deep Reasoning' },
                      { id: 'local_free', label: 'Local Zero-Cost' },
                      { id: 'manual', label: 'Manual Selection' },
                    ] as Array<{ id: CriteriaPolicy; label: string }>
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectPolicyPreset(item.id)}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium text-center transition-colors ${
                        policy === item.id
                          ? 'border-blue-600 bg-blue-50 text-blue-900 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Chat / Reasoning Provider &amp; Model
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setPolicy('manual');
                        setCustomChatInput((v) => !v);
                      }}
                      className="text-[11px] font-medium text-blue-600 hover:text-blue-700"
                    >
                      {customChatInput ? 'Use model list' : 'Enter custom ID'}
                    </button>
                  </div>
                  <select
                    value={chatProvider}
                    onChange={(e) => {
                      const nextP = e.target.value as ProviderId;
                      setPolicy('manual');
                      setChatProvider(nextP);
                      const firstModel =
                        providers.find((p) => p.id === nextP)?.chatModels[0]?.id ?? '';
                      if (firstModel) setChatModel(firstModel);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  >
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.configured ? 'Ready' : 'Needs Env / Local'})
                      </option>
                    ))}
                  </select>
                  {customChatInput ? (
                    <input
                      type="text"
                      value={chatModel}
                      onChange={(e) => {
                        setPolicy('manual');
                        setChatModel(e.target.value);
                      }}
                      placeholder="e.g. deepseek/deepseek-v4.1-flash or qwen2.5:7b"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono"
                    />
                  ) : (
                    <select
                      value={chatModel}
                      onChange={(e) => {
                        setPolicy('manual');
                        setChatModel(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono"
                    >
                      {!(activeChatProviderObj?.chatModels ?? []).some((m) => m.id === chatModel) && (
                        <option value={chatModel}>{chatModel}</option>
                      )}
                      {(activeChatProviderObj?.chatModels ?? []).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.id} — {m.costTier} cost · {m.reasoningTier}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Embedding Provider &amp; Model
                  </label>
                  <select
                    value={embedProvider}
                    onChange={(e) => {
                      const nextP = e.target.value as ProviderId;
                      setPolicy('manual');
                      setEmbedProvider(nextP);
                      const firstModel =
                        providers.find((p) => p.id === nextP)?.embeddingModels[0]?.id ?? '';
                      if (firstModel) setEmbedModel(firstModel);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  >
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.configured ? 'Ready' : 'Needs Env / Local'})
                      </option>
                    ))}
                  </select>
                  <select
                    value={embedModel}
                    onChange={(e) => {
                      setPolicy('manual');
                      setEmbedModel(e.target.value);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono"
                  >
                    {!(activeEmbedProviderObj?.embeddingModels ?? []).some(
                      (m) => m.id === embedModel,
                    ) && <option value={embedModel}>{embedModel}</option>}
                    {(activeEmbedProviderObj?.embeddingModels ?? []).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id} ({m.dimensions}d · {m.costTier})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Provider Status & Endpoints */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-slate-700">
                  Server Provider Availability &amp; Local Endpoints
                </h4>
                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                  {providers.map((p) => (
                    <div key={p.id} className="p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        <div className="text-slate-500 mt-0.5">{p.note}</div>
                      </div>
                      <span
                        className={`font-medium ${
                          p.configured ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {p.configured ? 'Configured' : 'Needs Env / Local Service'}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      AICredits Base URL
                    </label>
                    <input
                      type="url"
                      value={aicreditsBaseUrl}
                      onChange={(e) => setAicreditsBaseUrl(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Local Ollama Base URL
                    </label>
                    <input
                      type="url"
                      value={ollamaBaseUrl}
                      onChange={(e) => setOllamaBaseUrl(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
                    />
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  ChromaDB Backend Target
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Use the built-in local collection store or connect directly to a running ChromaDB Server (Windows/Docker/Linux) or Chroma Cloud.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'local', label: 'Local Store (Built-In)' },
                    { id: 'chroma-server', label: 'ChromaDB HTTP Server' },
                    { id: 'chroma-cloud', label: 'Chroma Cloud' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setChromaMode(item.id)}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                      chromaMode === item.id
                        ? 'border-blue-600 bg-blue-50 text-blue-900 font-semibold'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {chromaMode !== 'local' && (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                  {chromaMode === 'chroma-server' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        ChromaDB Server URL
                      </label>
                      <input
                        type="url"
                        value={chromaUrl}
                        onChange={(e) => setChromaUrl(e.target.value)}
                        placeholder="http://localhost:8000"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Tenant
                      </label>
                      <input
                        type="text"
                        value={chromaTenant}
                        onChange={(e) => setChromaTenant(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Database
                      </label>
                      <input
                        type="text"
                        value={chromaDatabase}
                        onChange={(e) => setChromaDatabase(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    For Chroma Cloud or authenticated servers, set CHROMA_API_KEY in server environment (.env).
                  </p>
                </div>
              )}

              <div className="rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs flex items-center justify-between gap-2">
                <span className="text-slate-600">{chromaStatus.message}</span>
                <span
                  className={`font-semibold shrink-0 ${
                    chromaStatus.connected ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {chromaStatus.connected ? 'Connected' : 'Unreachable'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={tab === 'models' ? handleSaveModels : handleSaveChroma}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busy && <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            {tab === 'models' ? 'Apply Model Policy' : 'Test & Save Chroma Target'}
          </button>
        </div>
      </div>
    </div>
  );
};
