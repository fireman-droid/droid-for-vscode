import { describe, expect, it } from 'vitest';
import { readHostMessage } from './validateHostMessage';

const model = {
  id: 'model-1', displayName: 'Model One', supportedReasoningEfforts: ['high'],
  defaultReasoningEffort: 'high', isCustom: false, supportsImages: false,
  supportsImageGeneration: true, disabled: true, disabledReason: 'Account policy',
};
const officialWithMultiplier = {
  id: 'model-2', displayName: 'Model Two', supportedReasoningEfforts: ['high'],
  defaultReasoningEffort: 'high', isCustom: false, supportsImages: true,
  supportsImageGeneration: false, disabled: false, tokenMultiplier: 1.3,
};
const message = (item: unknown) => ({
  type: 'session.model-catalog', sessionId: 'session-1', sequence: 1,
  modelCatalog: { status: 'ready', items: [item] },
});

describe('model catalog bridge capabilities', () => {
  it('preserves official capabilities, multipliers, and models without configurable reasoning', () => {
    expect(readHostMessage(message(model))).toEqual(message(model));
    expect(readHostMessage(message(officialWithMultiplier))).toEqual(message(officialWithMultiplier));
    const noReasoning = { ...model, supportedReasoningEfforts: [] };
    expect(readHostMessage(message(noReasoning))).toEqual(message(noReasoning));
  });
  it.each([
    { ...model, disabledReason: undefined },
    { ...model, disabledReason: '' },
    { ...model, disabled: false },
    { ...model, supportsImages: 'true' },
    { ...model, defaultReasoningEffort: 'low' },
    { ...officialWithMultiplier, isCustom: true },
    { ...officialWithMultiplier, tokenMultiplier: -1 },
    { ...officialWithMultiplier, tokenMultiplier: Number.NaN },
    { ...officialWithMultiplier, tokenMultiplier: 1001 },
  ])('rejects inconsistent capability rows %#', (invalid) => {
    expect(readHostMessage(message(invalid))).toBeUndefined();
  });
});
