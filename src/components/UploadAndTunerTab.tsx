import React, { useMemo, useState } from 'react';
import { ArrowRight, FileUp, Layers, Play, Sparkles } from 'lucide-react';
import { chunkTextDeterministic, fastDeterministicHash } from '../lib/chunker';
import type {
  ChunkConfig,
  ChunkStrategy,
  ModelSelectionState,
  SamplePreset,
} from '../types/indexing';

interface UploadAndTunerTabProps {
  presets: SamplePreset[];
  selection: ModelSelectionState;
  draftFile: {
    fileName: string;
    fileType: string;
    fileSize: number;
    rawText: string;
  } | null;
  chunkConfig: ChunkConfig;
  targetCollection: string;
  useFingerprintCollection: boolean;
  isParsing: boolean;
  isIndexing: boolean;
  indexingStage: string | null;
  errorMessage: string | null;
  onChangeChunkConfig: (next: ChunkConfig) => void;
  onChangeTargetCollection: (name: string) => void;
  onToggleFingerprintCollection: (value: boolean) => void;
  onUploadFile: (file: File) => void;
  onBuildIndex: () => void;
  onRunSamplePreset: (presetId: string) => void;
}

const ACCEPTED_EXTENSIONS =
  '.pdf,.docx,.txt,.md,.markdown,.csv,.json,.ts,.tsx,.js,.jsx,.py,.go,.rs,.java,.c,.cpp,.h,.cs,.rb,.php,.sql,.yaml,.yml,.toml,.xml,.html,.css,.sh,.ps1,.bat,.log';

export const UploadAndTunerTab: React.FC<UploadAndTunerTabProps> = ({
  presets,
  selection,
  draftFile,
  chunkConfig,
  targetCollection,
  useFingerprintCollection,
  isParsing,
  isIndexing,
  indexingStage,
  errorMessage,
  onChangeChunkConfig,
  onChangeTargetCollection,
  onToggleFingerprintCollection,
  onUploadFile,
  onBuildIndex,
  onRunSamplePreset,
}) => {
  const [isDragging, setIsDragging] = useState(false);

  const previewChunks = useMemo(() => {
    if (!draftFile) return [];
    const hash = fastDeterministicHash(`${draftFile.fileName}:${draftFile.rawText.slice(0, 2048)}`);
    return chunkTextDeterministic(draftFile.rawText, hash, chunkConfig);
  }, [draftFile, chunkConfig]);

  const totalTokens = useMemo(
    () => previewChunks.reduce((acc, c) => acc + c.tokenEstimate, 0),
    [previewChunks],
  );

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadFile(file);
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
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Built-In ChromaDB &amp; LLM Reasoning Examples
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Index curated sample files directly into ChromaDB using your active model policy and inspect Summary + Vector routing.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">
            Active: {selection.chatModel} · {selection.embedModel}
          </span>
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

      {/* Main Split: Dropzone + Chunk Tuner */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left: File Ingestion */}
        <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">1. Select Source File</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Supports PDF, DOCX, Markdown, Plain Text, CSV, JSON, and Source Code up to 20 MB.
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
                  ? 'Extracting document text...'
                  : 'Drag and drop a file here, or browse'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                PDF · DOCX · TXT · MD · CSV · JSON · PY · TS · JS · GO · RS
              </p>

              <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors">
                <span>Choose File</span>
                <input
                  type="file"
                  accept={ACCEPTED_EXTENSIONS}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadFile(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {draftFile && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 truncate">{draftFile.fileName}</span>
                <span className="font-mono text-slate-500 uppercase shrink-0">
                  {draftFile.fileType}
                </span>
              </div>
              <div className="flex items-center gap-2 text-slate-500 font-mono tabular-nums">
                <span>{(draftFile.fileSize / 1024).toFixed(1)} KB</span>
                <span aria-hidden="true">·</span>
                <span>{draftFile.rawText.length.toLocaleString()} chars</span>
                <span aria-hidden="true">·</span>
                <span>{previewChunks.length} chunks</span>
              </div>
            </div>
          )}

          {/* Collection Targeting */}
          <div className="space-y-3 pt-2 border-t border-slate-200">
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
              {draftFile && (
                <div className="text-xs font-mono tabular-nums text-slate-600">
                  {previewChunks.length} nodes · ~{totalTokens.toLocaleString()} tokens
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
                  max={2048}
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
              <div className="text-xs font-medium text-slate-600 mb-2">
                Live Chunk Boundary Preview
              </div>
              {!draftFile ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  Upload a file or select a built-in example above to inspect chunk boundaries before indexing.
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
                      Showing first 12 of {previewChunks.length} chunks.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
            <div className="text-xs text-slate-500 flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>
                {indexingStage || 'Generates SummaryIndex + Chroma TextNode embeddings in one run'}
              </span>
            </div>

            <button
              type="button"
              disabled={!draftFile || isIndexing || isParsing}
              onClick={onBuildIndex}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {isIndexing ? 'Building Indexes...' : 'Build Summary & Vector Index'}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
