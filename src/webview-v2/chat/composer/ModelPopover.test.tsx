// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ModelCatalogItem, SessionSettingsState } from '../../../shared/protocol/settings';
import { ModelPopover } from './ModelPopover';

afterEach(cleanup);
const settings: SessionSettingsState = { status: 'ready', value: {
  modelId: 'builtin', interactionMode: 'auto', autonomyLevel: 'low', reasoningEffort: 'low',
  specModeModelId: null, specModeReasoningEffort: null,
} };
const builtin: ModelCatalogItem = {
  id: 'builtin', displayName: 'Built-in model', supportedReasoningEfforts: ['low', 'high'],
  defaultReasoningEffort: 'high', isCustom: false, supportsImages: false, supportsImageGeneration: false, disabled: false,
};

describe('model selection capabilities', () => {
  it('shows unavailable reasons and refuses disabled models in main and Spec selection', async () => {
    const user = userEvent.setup(), onUpdate = vi.fn();
    render(<ModelPopover id="models" settings={settings} disabled={false} onUpdate={onUpdate} onManageModels={vi.fn()}
      modelCatalog={{ status: 'ready', items: [builtin, { ...builtin, id: 'other', displayName: 'Other model' }, { ...builtin, id: 'retired', displayName: 'Retired model', disabled: true, disabledReason: 'Blocked by account policy' }] }} />);
    expect(screen.getAllByRole('listitem').every(row => row.title.includes('Text only'))).toBe(true);
    expect(screen.getByTitle(/Blocked by account policy/)).toBeDefined();
    const disabled = screen.getByRole('button', { name: 'Retired model, retired' });
    expect(disabled.hasAttribute('disabled')).toBe(true);
    await user.click(disabled);
    expect(onUpdate).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Spec drafting' }));
    await user.click(screen.getByRole('button', { name: 'Retired model, retired' }));
    expect(onUpdate).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Other model, other' }));
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith({ field: 'specModeModelId', value: 'other' });
  });

  it('allows resetting the Spec override back to the session model from the inline bar', async () => {
    const user = userEvent.setup(), onUpdate = vi.fn();
    render(<ModelPopover id="models" settings={{
      status: 'ready',
      value: { ...settings.value!, specModeModelId: 'other' },
    }} disabled={false} onUpdate={onUpdate} onManageModels={vi.fn()}
      modelCatalog={{ status: 'ready', items: [builtin, { ...builtin, id: 'other', displayName: 'Other model' }] }} />);
    await user.click(screen.getByRole('button', { name: 'Spec drafting' }));
    await user.click(screen.getByRole('button', { name: 'Use main model for Spec' }));
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith({ field: 'specModeModelId', value: null });
  });

  it('shows the official default reasoning level in the bottom bar and sends a supported choice without an extra edit button', async () => {
    const user = userEvent.setup(), onUpdate = vi.fn();
    render(<ModelPopover id="models" settings={settings} disabled={false} onUpdate={onUpdate} onManageModels={vi.fn()}
      modelCatalog={{ status: 'ready', items: [builtin] }} />);
    expect(screen.queryByRole('button', { name: /Edit reasoning/i })).toBeNull();
    const slider = screen.getByRole('slider', { name: 'Reasoning' });
    expect(slider.getAttribute('aria-valuetext')).toBe('Low');
    slider.focus();
    await user.keyboard('{ArrowRight}');
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith({ field: 'reasoningEffort', value: 'high' });
  });

  it('curates the provider rail to major families plus Other, routing Grok to xAI and Kimi/DeepSeek under Other', async () => {
    const user = userEvent.setup();
    const items: ModelCatalogItem[] = [
      { ...builtin, id: 'factory/gpt-5.6', displayName: 'GPT-5.6' },
      { ...builtin, id: 'factory/claude-opus-4-6', displayName: 'Claude Opus 4.6' },
      { ...builtin, id: 'factory/gemini-2.5-pro', displayName: 'Gemini 2.5 Pro' },
      { ...builtin, id: 'factory/grok-4', displayName: 'Grok 4' },
      { ...builtin, id: 'factory/kimi-k2-5', displayName: 'Kimi K2.5' },
      { ...builtin, id: 'custom:deepseek-r1', displayName: 'DeepSeek R1', isCustom: true },
    ];
    render(<ModelPopover id="models" settings={{
      status: 'ready',
      value: { ...settings.value!, modelId: 'factory/gpt-5.6', reasoningEffort: 'high' },
    }} disabled={false} onUpdate={vi.fn()} onManageModels={vi.fn()} modelCatalog={{ status: 'ready', items }} />);
    expect(screen.queryByRole('button', { name: 'Kimi' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'DeepSeek' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Grok' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Grok 4, factory/grok-4' })).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Other' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Kimi K2.5, factory/kimi-k2-5' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'DeepSeek R1, custom:deepseek-r1' })).toBeDefined();
  });

  it('displays official billing multipliers only on non-BYOK models', () => {
    const items: ModelCatalogItem[] = [
      { ...builtin, id: 'factory/gpt-5.6', displayName: 'GPT-5.6', isCustom: false, tokenMultiplier: 1.3 },
      { ...builtin, id: 'factory/claude-opus-4-6', displayName: 'Claude Opus 4.6', isCustom: false, tokenMultiplier: 2 },
      { ...builtin, id: 'custom:deepseek-r1', displayName: 'DeepSeek R1', isCustom: true },
    ];
    render(<ModelPopover id="models" settings={{
      status: 'ready',
      value: { ...settings.value!, modelId: 'factory/gpt-5.6', reasoningEffort: 'high' },
    }} disabled={false} onUpdate={vi.fn()} onManageModels={vi.fn()} modelCatalog={{ status: 'ready', items }} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows[0].textContent).toContain('×1.3');
    expect(rows[1].textContent).toContain('×2');
    expect(rows[2].textContent).toContain('DeepSeek R1');
    expect(rows[2].textContent).toContain('BYOK');
    expect(rows[2].textContent).not.toContain('×');
  });

  it('preserves the current model and offers a retry after catalog failure', async () => {
    const user = userEvent.setup(), onRefresh = vi.fn();
    render(<ModelPopover id="models" settings={settings} disabled={false} onUpdate={vi.fn()} onManageModels={vi.fn()}
      modelCatalog={{ status: 'error', items: [], message: 'Could not load models. Retry to load the list.' }} onRefresh={onRefresh} />);
    expect(screen.getByRole('alert').textContent).toContain('Could not load models');
    expect(screen.getByText('Builtin')).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Retry models' }));
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it('scrolls the model list container to keep the selected model and its reasoning control in view on open', () => {
    const items: ModelCatalogItem[] = Array.from({ length: 12 }, (_, index) => ({
      ...builtin,
      id: `model-${index + 1}`,
      displayName: `Model ${index + 1}`,
    }));
    render(<ModelPopover id="models" settings={{
      status: 'ready',
      value: { ...settings.value!, modelId: 'model-10', reasoningEffort: 'high' },
    }} disabled={false} onUpdate={vi.fn()} onManageModels={vi.fn()} modelCatalog={{ status: 'ready', items }} />);
    const list = screen.getByRole('list', { name: 'Available models' });
    const current = screen.getAllByRole('listitem').find(row => row.getAttribute('aria-current') === 'true')!;
    expect(current.textContent).toContain('Model 10');
    expect(screen.getByRole('slider', { name: 'Reasoning' }).getAttribute('aria-valuetext')).toBe('High(default)');
    expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Search models' }));
    expect(list.scrollTop).toBeGreaterThanOrEqual(0);
  });
});
