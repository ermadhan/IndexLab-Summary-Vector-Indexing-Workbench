import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ModelAndChromaModal } from './components/ModelAndChromaModal';
import { PythonInteropTab } from './components/PythonInteropTab';
import { RouterQueryLabTab } from './components/RouterQueryLabTab';
import { Sidebar } from './components/Sidebar';
import { SummaryIndexTab } from './components/SummaryIndexTab';
import { TopBar, type WorkbenchTab } from './components/TopBar';
import { UploadAndTunerTab } from './components/UploadAndTunerTab';
import { VectorSimilarityTab } from './components/VectorSimilarityTab';
import {
  deleteDocumentFromIndexedDb,
  loadDocumentsFromIndexedDb,
  saveDocumentToIndexedDb,
  triggerJsonDownload,
  validateImportedBundle,
} from './lib/indexedDb';
import type {
  BatchParseResponse,
  ChromaCollectionSummary,
  ChromaConnectionStatus,
  ChunkConfig,
  CriteriaPolicy,
  DraftFile,
  IndexedDocument,
  ModelSelectionState,
  ProviderId,
  ProviderStatusItem,
  PythonExportBundle,
  RecordType,
  RouterQueryResponse,
  SamplePreset,
  VectorRecord,
} from './types/indexing';

const DEFAULT_SELECTION: ModelSelectionState = {
  policy: 'balanced',
  chatProvider: 'gemini',
  chatModel: 'gemini-4-hydrogen',
  embedProvider: 'gemini',
  embedModel: 'gemini-embedding-2',
  dimensions: 768,
};

const DEFAULT_CHROMA_STATUS: ChromaConnectionStatus = {
  mode: 'local',
  url: '',
  tenant: 'default_tenant',
  database: 'default_database',
  hasApiKey: false,
  connected: true,
  message: 'Built-in local collection store active.',
};

export default function App() {
  const globalFileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<WorkbenchTab>('upload');
  const [providers, setProviders] = useState<ProviderStatusItem[]>([]);
  const [selection, setSelection] = useState<ModelSelectionState>(DEFAULT_SELECTION);
  const [presets, setPresets] = useState<SamplePreset[]>([]);
  const [endpointOverrides, setEndpointOverrides] = useState({
    aicreditsBaseUrl: 'https://api.aicredits.in/v1',
    ollamaBaseUrl: 'http://localhost:11434',
  });

  const [chromaTarget, setChromaTarget] = useState<{
    mode: 'local' | 'chroma-server' | 'chroma-cloud';
    url: string;
    tenant: string;
    database: string;
  }>({
    mode: 'local',
    url: 'http://localhost:8000',
    tenant: 'default_tenant',
    database: 'default_database',
  });
  const [chromaStatus, setChromaStatus] = useState<ChromaConnectionStatus>(DEFAULT_CHROMA_STATUS);
  const [collections, setCollections] = useState<ChromaCollectionSummary[]>([]);
  const [activeCollection, setActiveCollection] = useState('example2-resume');
  const [collectionRecords, setCollectionRecords] = useState<VectorRecord[]>([]);

  const [documents, setDocuments] = useState<IndexedDocument[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const [draftFiles, setDraftFiles] = useState<DraftFile[]>([]);
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);

  const [chunkConfig, setChunkConfig] = useState<ChunkConfig>({
    strategy: 'sentence',
    chunkSize: 1024,
    overlap: 120,
  });
  const [useFingerprintCollection, setUseFingerprintCollection] = useState(false);

  const [isParsing, setIsParsing] = useState(false);
  const [isIndexing, setIsIndexing] = useState(false);
  const [indexingStage, setIndexingStage] = useState<string | null>(null);
  const [isQuerying, setIsQuerying] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [lastQueryResult, setLastQueryResult] = useState<RouterQueryResponse | null>(null);
  const [pythonBundle, setPythonBundle] = useState<PythonExportBundle | null>(null);
  const [modalView, setModalView] = useState<'models' | 'chroma' | null>(null);

  const collectionDocuments = useMemo(
    () => documents.filter((d) => d.collectionName === activeCollection),
    [documents, activeCollection],
  );

  const activeDocument = useMemo(
    () =>
      collectionDocuments.find((d) => d.id === activeDocId) ??
      documents.find((d) => d.id === activeDocId) ??
      collectionDocuments[0] ??
      documents[0] ??
      null,
    [documents, collectionDocuments, activeDocId],
  );

  const refreshCollections = useCallback(
    async (targetOverride?: typeof chromaTarget, selectName?: string) => {
      const target = targetOverride ?? chromaTarget;
      const res = await fetch('/api/chroma/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        collections: ChromaCollectionSummary[];
        status: ChromaConnectionStatus;
      };
      setCollections(data.collections);
      setChromaStatus(data.status);

      const targetName = selectName ?? activeCollection;
      if (data.collections.some((c) => c.name === targetName)) {
        const recRes = await fetch('/api/chroma/collection/records', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ collectionName: targetName, target }),
        });
        if (recRes.ok) {
          const recData = (await recRes.json()) as { records: VectorRecord[] };
          setCollectionRecords(recData.records);
        }
      } else if (data.collections.length > 0) {
        const first = data.collections[0].name;
        setActiveCollection(first);
        const recRes = await fetch('/api/chroma/collection/records', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ collectionName: first, target }),
        });
        if (recRes.ok) {
          const recData = (await recRes.json()) as { records: VectorRecord[] };
          setCollectionRecords(recData.records);
        }
      } else {
        setCollectionRecords([]);
      }
    },
    [chromaTarget, activeCollection],
  );

  const refreshPythonBundle = useCallback(
    async (colName: string, sel: ModelSelectionState) => {
      const res = await fetch('/api/export/python', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collectionName: colName,
          selection: sel,
          chromaUrl: chromaTarget.mode === 'chroma-server' ? chromaTarget.url : undefined,
        }),
      });
      if (res.ok) {
        setPythonBundle((await res.json()) as PythonExportBundle);
      }
    },
    [chromaTarget],
  );

  // Initial load: providers, presets, IndexedDB documents, and Chroma collections
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [statusRes, storedDocs] = await Promise.all([
          fetch('/api/providers/status'),
          loadDocumentsFromIndexedDb(),
        ]);

        if (!mounted) return;
        if (statusRes.ok) {
          const data = (await statusRes.json()) as {
            providers: ProviderStatusItem[];
            selection: ModelSelectionState;
            presets: SamplePreset[];
          };
          setProviders(data.providers);
          setSelection(data.selection);
          setPresets(data.presets);
        }
        setDocuments(storedDocs);
        if (storedDocs.length > 0) {
          setActiveDocId(storedDocs[0].id);
          setActiveCollection(storedDocs[0].collectionName);
        }
      } catch (err) {
        if (mounted) {
          setErrorBanner(err instanceof Error ? err.message : 'Failed to initialize workbench.');
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    refreshCollections().catch(() => undefined);
  }, [refreshCollections]);

  useEffect(() => {
    refreshPythonBundle(activeCollection, selection).catch(() => undefined);
  }, [activeCollection, selection, refreshPythonBundle]);

  const handleUploadFiles = async (incoming: File[]) => {
    if (incoming.length === 0) return;
    setErrorBanner(null);
    setIsParsing(true);
    setActiveTab('upload');
    try {
      const form = new FormData();
      for (const file of incoming) {
        form.append('files', file);
      }
      const res = await fetch('/api/parse-batch', { method: 'POST', body: form });
      const data = (await res.json()) as BatchParseResponse & { error?: string };
      if (!res.ok || !Array.isArray(data.files) || data.files.length === 0) {
        throw new Error(data.error || 'Could not parse uploaded files.');
      }

      const parsedItems: DraftFile[] = data.files.map((f, idx) => ({
        id: `${f.docHash}-${Date.now()}-${idx}`,
        fileName: f.fileName,
        fileType: f.fileType,
        fileSize: f.fileSize,
        rawText: f.rawText,
      }));

      setDraftFiles((prev) => {
        const incomingNames = new Set(parsedItems.map((p) => p.fileName));
        const kept = prev.filter((p) => !incomingNames.has(p.fileName));
        return [...kept, ...parsedItems];
      });
      setSelectedDraftId(parsedItems[0].id);

      if (data.errors && data.errors.length > 0) {
        setErrorBanner(
          `Skipped ${data.errors.length} file(s): ${data.errors
            .map((e) => `${e.fileName} (${e.error})`)
            .join('; ')}`,
        );
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleRemoveDraftFile = (id: string) => {
    setDraftFiles((prev) => {
      const next = prev.filter((f) => f.id !== id);
      if (selectedDraftId === id) {
        setSelectedDraftId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleClearDraftFiles = () => {
    setDraftFiles([]);
    setSelectedDraftId(null);
  };

  const handleBuildIndex = async () => {
    if (draftFiles.length === 0) return;
    setErrorBanner(null);
    setIsIndexing(true);
    try {
      let targetCollectionName = activeCollection;
      if (useFingerprintCollection) {
        setIndexingStage('Computing shared rag-sha256 collection fingerprint...');
        const fpRes = await fetch('/api/index/fingerprint', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            files: draftFiles.map((f) => ({ fileName: f.fileName, rawText: f.rawText })),
            chunkConfig,
            selection,
          }),
        });
        const fpData = (await fpRes.json()) as { collectionName?: string; error?: string };
        if (!fpRes.ok || !fpData.collectionName) {
          throw new Error(fpData.error || 'Failed to compute collection fingerprint.');
        }
        targetCollectionName = fpData.collectionName;
      }

      const builtDocs: IndexedDocument[] = [];
      for (let i = 0; i < draftFiles.length; i++) {
        const draft = draftFiles[i];
        setIndexingStage(
          draftFiles.length > 1
            ? `Indexing ${i + 1} of ${draftFiles.length}: ${draft.fileName}...`
            : `Generating SummaryIndex & embedding "${draft.fileName}" into ChromaDB...`,
        );

        const res = await fetch('/api/index/build', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: draft.fileName,
            fileType: draft.fileType,
            fileSize: draft.fileSize,
            rawText: draft.rawText,
            chunkConfig,
            collectionName: targetCollectionName,
            useFingerprintCollection: false,
            selection,
            overrides: endpointOverrides,
            chromaTarget,
          }),
        });
        const data = (await res.json()) as { document?: IndexedDocument; error?: string };
        if (!res.ok || !data.document) {
          throw new Error(
            data.error
              ? `${draft.fileName}: ${data.error}`
              : `Failed to index "${draft.fileName}".`,
          );
        }

        const doc = data.document;
        builtDocs.push(doc);
        await saveDocumentToIndexedDb(doc);
        setDocuments((prev) => [
          doc,
          ...prev.filter(
            (d) =>
              d.id !== doc.id &&
              !(d.fileName === doc.fileName && d.collectionName === doc.collectionName),
          ),
        ]);
      }

      if (builtDocs.length > 0) {
        const lastDoc = builtDocs[builtDocs.length - 1];
        setActiveDocId(builtDocs[0].id);
        setActiveCollection(lastDoc.collectionName);
        setSelectedNodeId(builtDocs[0].vectorRecords[0]?.id ?? null);
        await refreshCollections(chromaTarget, lastDoc.collectionName);
        setActiveTab('summary');
      }
    } catch (err) {
      await refreshCollections(chromaTarget).catch(() => undefined);
      setErrorBanner(err instanceof Error ? err.message : 'Indexing pipeline failed.');
    } finally {
      setIsIndexing(false);
      setIndexingStage(null);
    }
  };

  const handleRunSamplePreset = async (presetId: string) => {
    setErrorBanner(null);
    setIsIndexing(true);
    setIndexingStage(`Indexing sample preset "${presetId}" into ChromaDB...`);
    try {
      const res = await fetch('/api/example/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          presetId,
          chunkConfig,
          useFingerprintCollection,
          selection,
          overrides: endpointOverrides,
          chromaTarget,
        }),
      });
      const data = (await res.json()) as {
        documents?: IndexedDocument[];
        collectionName?: string;
        error?: string;
      };
      if (!res.ok || !data.documents?.length) {
        throw new Error(data.error || 'Failed to run sample example.');
      }

      for (const doc of data.documents) {
        await saveDocumentToIndexedDb(doc);
      }

      const newIds = new Set(data.documents.map((d) => d.id));
      setDocuments((prev) => [...data.documents!, ...prev.filter((d) => !newIds.has(d.id))]);
      const colName = data.collectionName || data.documents[0].collectionName;
      setActiveDocId(data.documents[0].id);
      setActiveCollection(colName);
      setSelectedNodeId(data.documents[0].vectorRecords[0]?.id ?? null);
      await refreshCollections(chromaTarget, colName);
      setActiveTab('router');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to index sample preset.');
    } finally {
      setIsIndexing(false);
      setIndexingStage(null);
    }
  };

  const handleRunRouterQuery = async (params: {
    query: string;
    nResults: number;
    minScore: number;
    recordTypeFilter: RecordType | 'all';
    fileNameFilter: string;
    forceTool?: 'summary_tool' | 'vector_tool';
  }) => {
    setErrorBanner(null);
    setIsQuerying(true);
    try {
      const res = await fetch('/api/rag/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...params,
          collectionName: activeCollection,
          selection,
          overrides: endpointOverrides,
          chromaTarget,
        }),
      });
      const data = (await res.json()) as RouterQueryResponse & { error?: string };
      if (!res.ok || !data.routeChoice) {
        throw new Error(data.error || 'Router query failed.');
      }
      setLastQueryResult(data);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Router query failed.');
    } finally {
      setIsQuerying(false);
    }
  };

  const handleSelectCollection = async (name: string) => {
    setActiveCollection(name);
    setLastQueryResult(null);
    const matchingDoc = documents.find((d) => d.collectionName === name);
    if (matchingDoc) setActiveDocId(matchingDoc.id);
    await refreshCollections(chromaTarget, name);
  };

  const handleDeleteCollection = async (name: string) => {
    await fetch(`/api/chroma/collection/${encodeURIComponent(name)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: chromaTarget }),
    });
    await refreshCollections(chromaTarget);
  };

  const handleDeleteDocument = async (id: string) => {
    await deleteDocumentFromIndexedDb(id);
    setDocuments((prev) => {
      const next = prev.filter((d) => d.id !== id);
      if (activeDocId === id) setActiveDocId(next[0]?.id ?? null);
      return next;
    });
  };

  const handleExportBundle = () => {
    triggerJsonDownload(`indexlab_bundle_${activeCollection}.json`, {
      exportedAt: new Date().toISOString(),
      collectionName: activeCollection,
      documents,
    });
  };

  const handleImportBundle = async (file: File) => {
    setErrorBanner(null);
    try {
      const text = await file.text();
      const importedDocs = validateImportedBundle(JSON.parse(text));
      const importRes = await fetch('/api/chroma/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documents: importedDocs, target: chromaTarget }),
      });
      if (!importRes.ok) {
        const err = (await importRes.json()) as { error?: string };
        throw new Error(err.error || 'Failed to hydrate imported JSON into collection store.');
      }
      for (const doc of importedDocs) {
        await saveDocumentToIndexedDb(doc);
      }
      const importedIds = new Set(importedDocs.map((d) => d.id));
      setDocuments((prev) => [...importedDocs, ...prev.filter((d) => !importedIds.has(d.id))]);
      const col = importedDocs[0].collectionName;
      setActiveDocId(importedDocs[0].id);
      setActiveCollection(col);
      await refreshCollections(chromaTarget, col);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to import JSON bundle.');
    }
  };

  const handleSyncToChroma = async (name: string) => {
    setErrorBanner(null);
    setIsSyncing(true);
    try {
      const res = await fetch('/api/chroma/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ collectionName: name, target: chromaTarget }),
      });
      const data = (await res.json()) as { syncedCount?: number; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to sync collection to ChromaDB.');
      }
      await refreshCollections(chromaTarget, name);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleApplySelection = async (
    policy: CriteriaPolicy,
    manual?: Partial<ModelSelectionState>,
    overrides?: { aicreditsBaseUrl: string; ollamaBaseUrl: string },
  ) => {
    const nextOverrides = overrides ?? endpointOverrides;
    setEndpointOverrides(nextOverrides);
    const res = await fetch('/api/providers/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        policy,
        current: manual,
        overrides: nextOverrides,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        providers: ProviderStatusItem[];
        selection: ModelSelectionState;
      };
      setProviders(data.providers);
      setSelection(data.selection);
    }
  };

  const handleQuickPolicyChange = (policy: CriteriaPolicy) => {
    handleApplySelection(policy).catch(() => undefined);
  };

  const handleQuickChatModelChange = (chatProvider: ProviderId, chatModel: string) => {
    const next: ModelSelectionState = {
      ...selection,
      policy: 'manual',
      chatProvider,
      chatModel,
    };
    setSelection(next);
    handleApplySelection('manual', next).catch(() => undefined);
  };

  const handleQuickEmbedModelChange = (
    embedProvider: ProviderId,
    embedModel: string,
    dimensions: number,
  ) => {
    const next: ModelSelectionState = {
      ...selection,
      policy: 'manual',
      embedProvider,
      embedModel,
      dimensions,
    };
    setSelection(next);
    handleApplySelection('manual', next).catch(() => undefined);
  };

  const handleUpdateChromaTarget = async (next: typeof chromaTarget) => {
    setChromaTarget(next);
    await refreshCollections(next);
  };

  const handleInspectNode = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    setActiveTab('vectors');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onTriggerUpload={() => globalFileInputRef.current?.click()}
      />

      <input
        ref={globalFileInputRef}
        type="file"
        multiple
        accept=".pdf,.docx,.txt,.md,.markdown,.csv,.json,.ts,.tsx,.js,.jsx,.py,.go,.rs,.java,.c,.cpp,.h,.cs,.rb,.php,.sql,.yaml,.yml,.toml,.xml,.html,.css,.sh,.ps1,.bat,.log"
        className="hidden"
        onChange={(e) => {
          const selected = Array.from(e.target.files ?? []);
          if (selected.length > 0) handleUploadFiles(selected);
          e.target.value = '';
        }}
      />

      {/* Mobile Tab Strip */}
      <div className="md:hidden flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2">
        {(
          [
            { id: 'upload', label: 'Upload & Tune' },
            { id: 'summary', label: 'Summary' },
            { id: 'vectors', label: 'Vectors' },
            { id: 'router', label: 'Router Lab' },
            { id: 'python', label: 'example2.py' },
          ] as Array<{ id: WorkbenchTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              activeTab === item.id
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <Sidebar
          providers={providers}
          selection={selection}
          chromaStatus={chromaStatus}
          collections={collections}
          activeCollection={activeCollection}
          documents={documents}
          activeDocId={activeDocId}
          onSelectCollection={handleSelectCollection}
          onDeleteCollection={handleDeleteCollection}
          onSelectDocument={(doc) => {
            setActiveDocId(doc.id);
            if (doc.collectionName !== activeCollection) {
              handleSelectCollection(doc.collectionName).catch(() => undefined);
            }
          }}
          onDeleteDocument={handleDeleteDocument}
          onChangePolicy={handleQuickPolicyChange}
          onChangeChatModel={handleQuickChatModelChange}
          onChangeEmbedModel={handleQuickEmbedModelChange}
          onOpenModelsModal={() => setModalView('models')}
          onOpenChromaModal={() => setModalView('chroma')}
          onExportBundle={handleExportBundle}
          onImportBundle={handleImportBundle}
          onSyncToChroma={handleSyncToChroma}
          isSyncing={isSyncing}
        />

        <main className="flex-1 min-w-0 p-5 lg:p-8 max-w-[1400px] w-full mx-auto">
          {activeTab === 'upload' && (
            <UploadAndTunerTab
              presets={presets}
              providers={providers}
              selection={selection}
              draftFiles={draftFiles}
              selectedDraftId={selectedDraftId}
              chunkConfig={chunkConfig}
              targetCollection={activeCollection}
              useFingerprintCollection={useFingerprintCollection}
              isParsing={isParsing}
              isIndexing={isIndexing}
              indexingStage={indexingStage}
              errorMessage={errorBanner}
              onChangeChatModel={handleQuickChatModelChange}
              onChangeEmbedModel={handleQuickEmbedModelChange}
              onOpenModelsModal={() => setModalView('models')}
              onChangeChunkConfig={setChunkConfig}
              onChangeTargetCollection={setActiveCollection}
              onToggleFingerprintCollection={setUseFingerprintCollection}
              onUploadFiles={handleUploadFiles}
              onSelectDraftFile={setSelectedDraftId}
              onRemoveDraftFile={handleRemoveDraftFile}
              onClearDraftFiles={handleClearDraftFiles}
              onBuildIndex={handleBuildIndex}
              onRunSamplePreset={handleRunSamplePreset}
            />
          )}

          {activeTab === 'summary' && (
            <SummaryIndexTab
              document={activeDocument}
              collectionDocuments={collectionDocuments}
              collectionName={activeCollection}
              onSelectDocument={setActiveDocId}
              onInspectNode={handleInspectNode}
              onGoToUpload={() => setActiveTab('upload')}
            />
          )}

          {activeTab === 'vectors' && (
            <VectorSimilarityTab
              collectionName={activeCollection}
              records={collectionRecords}
              selectedNodeId={selectedNodeId}
              lastQueryResult={lastQueryResult}
              onSelectNode={setSelectedNodeId}
              onGoToUpload={() => setActiveTab('upload')}
            />
          )}

          {activeTab === 'router' && (
            <RouterQueryLabTab
              collectionName={activeCollection}
              records={collectionRecords}
              presets={presets}
              providers={providers}
              selection={selection}
              lastResult={lastQueryResult}
              isQuerying={isQuerying}
              errorMessage={errorBanner}
              onChangeChatModel={handleQuickChatModelChange}
              onRunQuery={handleRunRouterQuery}
              onInspectNode={handleInspectNode}
            />
          )}

          {activeTab === 'python' && (
            <PythonInteropTab
              bundle={pythonBundle}
              collectionName={activeCollection}
              selection={selection}
              onExportJsonBundle={handleExportBundle}
              hasDocuments={documents.length > 0}
            />
          )}
        </main>
      </div>

      {modalView && (
        <ModelAndChromaModal
          initialView={modalView}
          providers={providers}
          selection={selection}
          chromaStatus={chromaStatus}
          chromaTarget={chromaTarget}
          endpointOverrides={endpointOverrides}
          onClose={() => setModalView(null)}
          onApplySelection={handleApplySelection}
          onUpdateChromaTarget={handleUpdateChromaTarget}
        />
      )}
    </div>
  );
}
