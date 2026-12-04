import React from 'react';
import type {
  CriteriaPolicy,
  ModelSelectionState,
  ProviderId,
  ProviderStatusItem,
} from '../types/indexing';

export const POLICY_OPTIONS: Array<{ id: CriteriaPolicy; label: string }> = [
  { id: 'balanced', label: 'Balanced' },
  { id: 'lowest_cost', label: 'Lowest Cost' },
  { id: 'highest_reasoning', label: 'Deep Reasoning' },
  { id: 'local_free', label: 'Local Zero-Cost' },
  { id: 'manual', label: 'Manual Selection' },
];

export function encodeModelKey(provider: ProviderId, modelId: string): string {
  return `${provider}::${modelId}`;
}

export function decodeModelKey(
  encoded: string,
): { provider: ProviderId; modelId: string } | null {
  const sep = encoded.indexOf('::');
  if (sep <= 0) return null;
  return {
    provider: encoded.slice(0, sep) as ProviderId,
    modelId: encoded.slice(sep + 2),
  };
}

interface ChatModelSelectProps {
  providers: ProviderStatusItem[];
  selection: ModelSelectionState;
  onChangeChatModel: (provider: ProviderId, modelId: string) => void;
  className?: string;
  ariaLabel?: string;
}

export const ChatModelSelect: React.FC<ChatModelSelectProps> = ({
  providers,
  selection,
  onChangeChatModel,
  className = '',
  ariaLabel = 'Select chat reasoning LLM model',
}) => {
  const currentKey = encodeModelKey(selection.chatProvider, selection.chatModel);
  const knownCurrent = providers.some(
    (p) => p.id === selection.chatProvider && p.chatModels.some((m) => m.id === selection.chatModel),
  );

  return (
    <select
      aria-label={ariaLabel}
      value={currentKey}
      onChange={(e) => {
        const parsed = decodeModelKey(e.target.value);
        if (parsed) onChangeChatModel(parsed.provider, parsed.modelId);
      }}
      className={className}
    >
      {!knownCurrent && (
        <option value={currentKey}>
          {selection.chatProvider}/{selection.chatModel}
        </option>
      )}
      {providers.map((p) => (
        <optgroup
          key={p.id}
          label={`${p.name}${p.configured ? '' : ' (Needs Env / Local)'}`}
        >
          {p.chatModels.map((m) => (
            <option key={`${p.id}:${m.id}`} value={encodeModelKey(p.id, m.id)}>
              {m.label} ({m.costTier} cost)
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
};

interface EmbedModelSelectProps {
  providers: ProviderStatusItem[];
  selection: ModelSelectionState;
  onChangeEmbedModel: (provider: ProviderId, modelId: string, dimensions: number) => void;
  className?: string;
  ariaLabel?: string;
}

export const EmbedModelSelect: React.FC<EmbedModelSelectProps> = ({
  providers,
  selection,
  onChangeEmbedModel,
  className = '',
  ariaLabel = 'Select embedding model',
}) => {
  const currentKey = encodeModelKey(selection.embedProvider, selection.embedModel);
  const knownCurrent = providers.some(
    (p) =>
      p.id === selection.embedProvider &&
      p.embeddingModels.some((m) => m.id === selection.embedModel),
  );

  return (
    <select
      aria-label={ariaLabel}
      value={currentKey}
      onChange={(e) => {
        const parsed = decodeModelKey(e.target.value);
        if (!parsed) return;
        const prov = providers.find((p) => p.id === parsed.provider);
        const mod = prov?.embeddingModels.find((m) => m.id === parsed.modelId);
        onChangeEmbedModel(parsed.provider, parsed.modelId, mod?.dimensions ?? 768);
      }}
      className={className}
    >
      {!knownCurrent && (
        <option value={currentKey}>
          {selection.embedProvider}/{selection.embedModel} ({selection.dimensions}d)
        </option>
      )}
      {providers.map((p) => (
        <optgroup
          key={p.id}
          label={`${p.name}${p.configured ? '' : ' (Needs Env / Local)'}`}
        >
          {p.embeddingModels.map((m) => (
            <option key={`${p.id}:${m.id}`} value={encodeModelKey(p.id, m.id)}>
              {m.id} ({m.dimensions}d · {m.costTier})
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
};
