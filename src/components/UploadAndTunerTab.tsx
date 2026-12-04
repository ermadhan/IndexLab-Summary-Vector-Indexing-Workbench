import React, { useMemo, useState } from 'react';
import { ArrowRight, FileUp, Layers, Play, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { chunkTextDeterministic, fastDeterministicHash } from '../lib/chunker';
import type {
  ChunkConfig,
  ChunkStrategy,
  DraftFile,
  ModelSelectionState,
  ProviderId,
  ProviderStatusItem,
  SamplePreset,
} from '../types/indexing';
import { ChatModelSelect, EmbedModelSelect } from './ModelPickerControls';

interface UploadAndTunerTabProps {
  presets: SamplePreset[];
  providers: ProviderStatusItem[];
  selection: ModelSelectionState;
  draftFiles: DraftFile[];
  selectedDraftId: string | null;
  chunkConfig: ChunkConfig;
  targetCollection: string;
  useFingerprintCollection: boolean;
  isParsing: boolean;
  isIndexing: boolean;
  indexingStage: string | null;
  errorMessage: string | null;
  onChangeChatModel: (provider: ProviderId, modelId: string) => void;
  onChangeEmbedModel: (provider: ProviderId, modelId: string, dimensions: number) => void;
  onOpenModelsModal: () => void;
  onChangeChunkConfig: (next: ChunkConfig) => void;
  onChangeTargetCollection: (name: string) => void;
  onToggleFingerprintCollection: (value: boolean) => void;
  onUploadFiles: (files: File[]) => void;
  onSelectDraftFile: (id: string) => void;
  onRemoveDraftFile: (id: string) => void;
  onClearDraftFiles: () => void;
  onBuildIndex: () => void;
  onRunSamplePreset: (presetId: string) => void;
}

const ACCEPTED_EXTENSIONS =
  '.pdf,.docx,.txt,.md,.markdown,.csv,.json,.ts,.tsx,.js,.jsx,.py,.go,.rs,.java,.c,.cpp,.h,.cs,.rb,.php,.sql,.yaml,.yml,.toml,.xml,.html,.css,.sh,.ps1,.bat,.log';

export const UploadAndTunerTab: React.FC<UploadAndTunerTabProps> = ({
  presets,
  providers,
  selection,
  draftFiles,
  selectedDraftId,
  chunkConfig,
  targetCollection,
  useFingerprintCollection,
  isParsing,
  isIndexing,
  indexingStage,
  errorMessage,
  onChangeChatModel,
  onChangeEmbedModel,
  onOpenModelsModal,
  onChangeChunkConfig,
  onChangeTargetCollection,
  onToggleFingerprintCollection,
  onUploadFiles,
  onSelectDraftFile,
  onRemoveDraftFile,
  onClearDraftFiles,
  onBuildIndex,
  onRunSamplePreset,
}) => {
  const [isDragging, setIsDragging] = useState(false);

  const perFileChunks = useMemo(() => {
    const map = new Map<string, ReturnType<typeof chunkTextDeterministic>>();
    for (const file of draftFiles) {
      const hash = fastDeterministicHash(`${file.fileName}:${file.rawText.slice(0, 2048)}`);
      map.set(file.id, chunkTextDeterministic(file.rawText, hash, chunkConfig));
    }
    return map;
  }, [draftFiles, chunkConfig]);

  const activeDraft = useMemo(
    () => draftFiles.find((f) => f.id === selectedDraftId) ?? draftFiles[0] ?? null,
    [draftFiles, selectedDraftId],
  );

  const previewChunks = useMemo(
    () => (activeDraft ? perFileChunks.get(activeDraft.id) ?? [] : []),
    [activeDraft, perFileChunks],
  );

  const aggregateStats = useMemo(() => {
    let totalNodes = 0;
    let totalTokens = 0;
    for (const chunks of perFileChunks.values()) {
      totalNodes += chunks.length;
      for (const c of chunks) totalTokens += c.tokenEstimate;
    }
    return { totalNodes, totalTokens };
  }, [perFileChunks]);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = Array.from(e.dataTransfer.files ?? []);
    if (dropped.length > 0) onUploadFiles(dropped);
  };

  return (
    <div className="space-y-6">
      {/* Error Banner */}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span className="font-semibold">Pipeline Error: </span>
          {errorMessage}
        </div>
      )}

      {/* Quick-Start Examples matching example2.py & Multi-Doc LLM Reasoning */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Built-In ChromaDB &amp; LLM Reasoning Examples
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pick your reasoning LLM and embedding model below, then index curated presets or your own files into ChromaDB.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ChatModelSelect
              providers={providers}
              selection={selection}
              onChangeChatModel={onChangeChatModel}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-mono text-slate-800 max-w-[230px] focus:border-blue-500 focus:bg-white focus:outline-none"
            />
            <EmbedModelSelect
              providers={providers}
              selection={selection}
              onChangeEmbedModel={onChangeEmbedModel}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-mono text-slate-800 max-w-[210px] focus:border-blue-500 focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={onOpenModelsModal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              Policy
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {presets.map((preset) => (
            <div
              key={preset.id}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="text-sm font-semibold text-slate-900">{preset.title}</div>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">{preset.subtitle}</p>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-slate-500">
                  <span>{preset.files.length} file(s)</span>
                  <span aria-hidden="true">·</span>
                  <span>{preset.suggestedQueries.length} router queries</span>
                  <span aria-hidden="true">·</span>
                  <span>collection: {preset.collectionHint}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={isIndexing}
                onClick={() => onRunSamplePreset(preset.id)}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 transition-colors self-start whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                {isIndexing ? 'Indexing Sample...' : 'Index Example & Query'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Main Split: Multi-File Dropzone + Chunk Tuner */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left: Multi-File Ingestion */}
        <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">1. Select Source Files</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload one or more files (up to 25 per batch, 20 MB each): PDF, DOCX, Markdown, TXT, CSV, JSON, or Source Code.
            </p>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`mt-4 rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
                isDragging
                  ? 'border-blue-500 bg-blue-50/50'
                  : 'border-slate-300 bg-slate-50 hover:border-slate-400'
              }`}
            >
              <FileUp className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
              <p className="mt-2.5 text-sm font-medium text-slate-800">
                {isParsing
                  ? 'Extracting text from uploaded files...'
                  : draftFiles.length > 0
                    ? 'Drop additional files here to append to batch'
                    : 'Drag and drop files here, or browse'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                PDF · DOCX · TXT · MD · CSV · JSON · PY · TS · JS · GO · RS
              </p>

              <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors">
                <span>{draftFiles.length > 0 ? 'Add Files' : 'Choose Files'}</span>
                <input
                  type="file"
                  multiple
                  accept={ACCEPTED_EXTENSIONS}
                  className="hidden"
                  onChange={(e) => {
                    const selected = Array.from(e.target.files ?? []);
                    if (selected.length > 0) onUploadFiles(selected);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {draftFiles.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">
                  Staged Batch ({draftFiles.length} {draftFiles.length === 1 ? 'file' : 'files'})
                </span>
                <button
                  type="button"
                  disabled={isIndexing}
                  onClick={onClearDraftFiles}
                  className="text-xs font-medium text-slate-500 hover:text-red-600 disabled:opacity-45"
                >
                  Clear all
                </button>
              </div>

              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 divide-y divide-slate-200">
                {draftFiles.map((file) => {
                  const chunks = perFileChunks.get(file.id) ?? [];
                  const isPreviewing = activeDraft?.id === file.id;
                  return (
                    <div
                      key={file.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                        isPreviewing ? 'bg-blue-50/80' : 'hover:bg-slate-100/70'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectDraftFile(file.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`truncate font-semibold ${
                              isPreviewing ? 'text-blue-900' : 'text-slate-900'
                            }`}
                          >
                            {file.fileName}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 uppercase shrink-0">
                            {file.fileType}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-500">
                          <span>{(file.fileSize / 1024).toFixed(1)} KB</span>
                          <span aria-hidden="true">·</span>
                          <span>{file.rawText.length.toLocaleString()} chars</span>
                          <span aria-hidden="true">·</span>
                          <span>{chunks.length} chunks</span>
                        </div>
                      </button>

                      <button
                        type="button"
                        disabled={isIndexing}
                        onClick={() => onRemoveDraftFile(file.id)}
                        title={`Remove ${file.fileName}`}
                        aria-label={`Remove ${file.fileName}`}
                        className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-45 shrink-0 rounded"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Collection Targeting */}
          <div className="space-y-2.5 pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="collection-name-input" className="text-xs font-semibold text-slate-700">
                Target Chroma Collection
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useFingerprintCollection}
                  onChange={(e) => onToggleFingerprintCollection(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Auto rag-sha256 fingerprint
              </label>
            </div>

            <input
              id="collection-name-input"
              type="text"
              disabled={useFingerprintCollection}
              value={
                useFingerprintCollection
                  ? 'rag-<sha256-of-embedder-and-nodes>'
                  : targetCollection
              }
              onChange={(e) => onChangeTargetCollection(e.target.value)}
              placeholder="e.g. indexlab-default"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
            {draftFiles.length > 1 && (
              <p className="text-[11px] text-slate-500">
                All {draftFiles.length} staged documents will be indexed together into this shared collection.
              </p>
            )}
          </div>
        </section>

        {/* Right: Chunk Tuner & Live Split Preview */}
        <section className="xl:col-span-7 rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  2. Chunk Tuning &amp; Node Preview
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Adjust splitting parameters and preview deterministic LlamaIndex node boundaries before embedding.
                </p>
              </div>
              {draftFiles.length > 0 && (
                <div className="text-xs font-mono tabular-nums text-slate-600">
                  {draftFiles.length > 1 ? `${draftFiles.length} files · ` : ''}
                  {aggregateStats.totalNodes} nodes · ~{aggregateStats.totalTokens.toLocaleString()} tokens
                </div>
              )}
            </div>

            {/* Strategy Segmented Control */}
            <div className="mt-4 flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              {(
                [
                  { id: 'sentence', label: 'Sentence Splitter' },
                  { id: 'fixed', label: 'Fixed Window' },
                  { id: 'heading_code', label: 'Heading / Code' },
                ] as Array<{ id: ChunkStrategy; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeChunkConfig({ ...chunkConfig, strategy: opt.id })}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    chunkConfig.strategy === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Sliders */}
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700">Chunk Size (chars)</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {chunkConfig.chunkSize}
                  </span>
                </div>
                <input
                  type="range"
                  min={256}
                  max={3072}
                  step={64}
                  value={chunkConfig.chunkSize}
                  onChange={(e) =>
                    onChangeChunkConfig({ ...chunkConfig, chunkSize: Number(e.target.value) })
                  }
                  className="w-full accent-blue-600"
                />
              </div>

              <div className="rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700">Chunk Overlap (chars)</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {chunkConfig.overlap}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={400}
                  step={20}
                  value={chunkConfig.overlap}
                  onChange={(e) =>
                    onChangeChunkConfig({ ...chunkConfig, overlap: Number(e.target.value) })
                  }
                  className="w-full accent-blue-600"
                />
              </div>
            </div>

            {/* Live Chunk Preview */}
            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-xs font-medium text-slate-600">
                  Live Chunk Boundary Preview
                </span>
                {draftFiles.length > 1 && activeDraft && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-500">File:</span>
                    <select
                      value={activeDraft.id}
                      onChange={(e) => onSelectDraftFile(e.target.value)}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-mono text-slate-800 max-w-[220px]"
                    >
                      {draftFiles.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.fileName} ({(perFileChunks.get(f.id) ?? []).length} chunks)
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {!activeDraft ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  Upload one or more files or select a built-in example above to inspect chunk boundaries before indexing.
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                  {previewChunks.slice(0, 12).map((chunk) => (
                    <div
                      key={chunk.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500 mb-1">
                        <span>Node {chunk.id}</span>
                        <span className="tabular-nums">
                          [{chunk.startOffset}..{chunk.endOffset}] · ~{chunk.tokenEstimate} tok
                        </span>
                      </div>
                      <p className="text-slate-700 line-clamp-2 leading-relaxed">{chunk.text}</p>
                    </div>
                  ))}
                  {previewChunks.length > 12 && (
                    <p className="text-xs text-slate-500 text-center py-1">
                      Showing first 12 of {previewChunks.length} chunks in {activeDraft.fileName}.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {selection.embedProvider === 'gemini' && aggregateStats.totalNodes > 85 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              Large batch ({aggregateStats.totalNodes} chunks): Gemini Free Tier allows 100 embeddings/min, so indexing will automatically pause between rate-limit windows (~60s per 100 chunks). You can also increase Chunk Size or switch the Embedding Model above.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
            <div className="text-xs text-slate-500 flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span>
                {indexingStage ||
                  (draftFiles.length > 1
                    ? `Generates SummaryIndex + Chroma TextNode embeddings for all ${draftFiles.length} files`
                    : 'Generates SummaryIndex + Chroma TextNode embeddings in one run')}
              </span>
            </div>

            <button
              type="button"
              disabled={draftFiles.length === 0 || isIndexing || isParsing}
              onClick={onBuildIndex}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {isIndexing
                ? 'Building Indexes...'
                : draftFiles.length > 1
                  ? `Build Summary & Vector Index (${draftFiles.length} Files)`
                  : 'Build Summary & Vector Index'}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
