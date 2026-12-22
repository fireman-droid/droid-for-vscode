import { describe, expect, it } from 'vitest';
import { ModelProvider, ReasoningEffort, type ModelInfo } from '@factory/droid-sdk';
import { projectModelCatalog } from './projections';

describe('official model catalog projection', () => {
  it('projects builtin, custom, disabled and image capabilities from the official catalog', () => {
    const models: ModelInfo[] = [
      { ...availableModel('model-sol', 'Model Sol', [ReasoningEffort.Low, ReasoningEffort.High]), noImageSupport: true, tokenMultiplier: 1.3 },
      { ...availableModel('custom:model-pro', 'Model Pro', [ReasoningEffort.None]), supportsImageGeneration: true, tokenMultiplier: 2 },
      { ...availableModel('retired', 'Retired', []), disabled: true, disabledReason: 'Account policy' },
    ];
    expect(projectModelCatalog(models)).toEqual([
        { id: 'model-sol', displayName: 'Model Sol', supportedReasoningEfforts: ['low', 'high'],
          defaultReasoningEffort: 'low', isCustom: false, supportsImages: false, supportsImageGeneration: false, disabled: false, tokenMultiplier: 1.3 },
        { id: 'custom:model-pro', displayName: 'Model Pro', supportedReasoningEfforts: ['none'],
          defaultReasoningEffort: 'none', isCustom: true, supportsImages: true, supportsImageGeneration: true, disabled: false },
        { id: 'retired', displayName: 'Retired', supportedReasoningEfforts: [], defaultReasoningEffort: 'medium',
          isCustom: false, supportsImages: true, supportsImageGeneration: false, disabled: true, disabledReason: 'Account policy' },
      ],
    );
  });

  it('normalizes forward-compatible efforts, whitespace names, blank disabled reasons, and out-of-range multipliers', () => {
    const models: ModelInfo[] = [
      {
        ...availableModel('custom:ws', '  Trimmed\tName  ', ['low', 'low', 'future_effort' as ReasoningEffort] as ReasoningEffort[]),
        defaultReasoningEffort: 'future_default' as ReasoningEffort,
        tokenMultiplier: Number.NaN,
      },
      {
        ...availableModel('disabled-blank', 'Disabled Model', [ReasoningEffort.High]),
        defaultReasoningEffort: ReasoningEffort.Medium,
        disabled: true,
        disabledReason: '   ',
        tokenMultiplier: -1,
      },
    ];
    expect(projectModelCatalog(models)).toEqual([
      {
        id: 'custom:ws',
        displayName: 'Trimmed Name',
        supportedReasoningEfforts: ['low'],
        defaultReasoningEffort: 'low',
        isCustom: true,
        supportsImages: true,
        supportsImageGeneration: false,
        disabled: false,
      },
      {
        id: 'disabled-blank',
        displayName: 'Disabled Model',
        supportedReasoningEfforts: ['high'],
        defaultReasoningEffort: 'medium',
        isCustom: false,
        supportsImages: true,
        supportsImageGeneration: false,
        disabled: true,
        disabledReason: 'Unavailable for this account.',
      },
    ]);
  });

});

function availableModel(id: string, displayName: string, efforts: ReasoningEffort[]): ModelInfo {
  return { id, displayName, shortDisplayName: displayName, modelProvider: ModelProvider.FACTORY,
    supportedReasoningEfforts: efforts, defaultReasoningEffort: efforts[0] ?? ReasoningEffort.Medium,
    isCustom: id.startsWith('custom:') };
}
