import { describe, expect, it } from 'vitest';
import { ModelProvider, ReasoningEffort, type ModelInfo } from '@factory/droid-sdk';
import { MAX_RUNTIME_MODEL_CATALOG_ITEMS } from '../DroidRuntime';
import { projectModelCatalog } from './projections';

describe('official model catalog projection', () => {
  it('projects builtin, custom, disabled and image capabilities from the official catalog', () => {
    const models: ModelInfo[] = [
      { ...availableModel('model-sol', 'Model Sol', [ReasoningEffort.Low, ReasoningEffort.High]), noImageSupport: true },
      { ...availableModel('custom:model-pro', 'Model Pro', [ReasoningEffort.None]), supportsImageGeneration: true },
      { ...availableModel('retired', 'Retired', []), disabled: true, disabledReason: 'Account policy' },
    ];
    expect(projectModelCatalog(models)).toEqual([
        { id: 'model-sol', displayName: 'Model Sol', supportedReasoningEfforts: ['low', 'high'],
          defaultReasoningEffort: 'low', isCustom: false, supportsImages: false, supportsImageGeneration: false, disabled: false },
        { id: 'custom:model-pro', displayName: 'Model Pro', supportedReasoningEfforts: ['none'],
          defaultReasoningEffort: 'none', isCustom: true, supportsImages: true, supportsImageGeneration: true, disabled: false },
        { id: 'retired', displayName: 'Retired', supportedReasoningEfforts: [], defaultReasoningEffort: 'medium',
          isCustom: false, supportsImages: true, supportsImageGeneration: false, disabled: true, disabledReason: 'Account policy' },
      ],
    );
  });

  it('accepts built-in and custom models beyond the custom-model management cap', () => {
    const models = Array.from({ length: 111 }, (_, index) =>
      availableModel(index === 88 ? `custom:model-${index}` : `model-${index}`, `Model ${index}`, [ReasoningEffort.High]));
    expect(projectModelCatalog(models)).toHaveLength(111);
  });

  it('rejects catalogs beyond the session model catalog bound', () => {
    const models = Array.from({ length: MAX_RUNTIME_MODEL_CATALOG_ITEMS + 1 }, (_, index) =>
      availableModel(`model-${index}`, `Model ${index}`, [ReasoningEffort.High]));
    expect(() => projectModelCatalog(models)).toThrow('Invalid model catalog.');
  });

});

function availableModel(id: string, displayName: string, efforts: ReasoningEffort[]): ModelInfo {
  return { id, displayName, shortDisplayName: displayName, modelProvider: ModelProvider.FACTORY,
    supportedReasoningEfforts: efforts, defaultReasoningEffort: efforts[0] ?? ReasoningEffort.Medium,
    isCustom: id.startsWith('custom:') };
}
