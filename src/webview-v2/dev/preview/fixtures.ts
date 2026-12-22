import type { ManagementSettings } from '../../../shared/protocol/managementPageProtocol';
import type { ReviewScopeState } from '../../../shared/protocol/reviewProtocol';
import type { ReviewRecordedEntry } from '../../../shared/protocol/reviewPanelProtocol';
import type { StudioConfig } from '../studioRuntime';
import { MISSION_CONTROL_PANEL_PROTOCOL_VERSION } from '../../../shared/protocol/missionControlPanelProtocol';
import type { MissionControlSetupSnapshotMessage } from '../../../shared/protocol/missionControlSetupProtocol';

declare const __DVX_VERSION__: string;

export function previewSettings(config: StudioConfig): ManagementSettings {
  return {
    theme: config.theme, resolvedTheme: config.theme === 'light' ? 'light' : 'dark',
    version: typeof __DVX_VERSION__ === 'string' ? __DVX_VERSION__ : 'development',
    cwd: null, connection: 'disconnected', ide: 'unavailable', starfield: 'off',
    completion: {
      enabled: false,
      autoTrigger: true, relatedFiles: true, adaptiveDebounce: true, debounceMs: 300,
      protocol: 'fim', endpoint: 'https://example.invalid/completions', model: 'preview-completion',
    },
    completionHasKey: false, sessionManagementAvailable: true,
    reviewQuestion: { modelId: null, inheritedModelId: 'factory/gpt-5.6', models: [
      { id: 'factory/gpt-5.6', label: 'GPT-5.6', reasoning: ['low', 'medium', 'high'] },
      { id: 'factory/claude-opus-4-6', label: 'Claude Opus 4.6', reasoning: ['low', 'medium', 'high'] },
    ] },
  };
}

export function createMissionSetupPreview(settings: ManagementSettings, sequence: number, task = ''): MissionControlSetupSnapshotMessage {
  const models = settings.reviewQuestion.models;
  const orchestrator = { modelId: models[0]!.id, reasoningEffort: 'high' as const };
  const inherited = { mode: 'same-as-orchestrator' as const, ...orchestrator };
  return {
    type: 'missionControl.setup.snapshot', protocolVersion: MISSION_CONTROL_PANEL_PROTOCOL_VERSION,
    sequence, setupRevision: 1, workspaceAuthorityRevision: 1, chatOwnerRevision: 1,
    phase: 'draft', availability: 'ready', reason: null, readiness: null,
    draft: { task, orchestrator, worker: inherited, validator: inherited, scrutinyEnabled: true, userTestingEnabled: true },
    capabilities: {
      currentChat: orchestrator, catalogStatus: 'ready',
      catalog: models.map(model => ({ id: model.id, displayName: model.label, isCustom: false,
        supportedReasoningEfforts: ['low', 'medium', 'high'], defaultReasoningEffort: 'high' })),
      preferences: { worker: inherited, validator: inherited, scrutinyEnabled: true, userTestingEnabled: true },
    },
  };
}

export const reviewScope: ReviewScopeState = {
  sessionId: 'preview-review', reviewScopeId: 'preview-scope', scopeKind: 'operations',
  turnId: 'preview-turn', baseline: 'preview-baseline', baselineLabel: 'Fixed preview · recorded edits',
  lifecycle: 'settled', currentIndex: 0, reviewedCount: 2, reviewableCount: 6,
  files: [
    { path: 'src/navigation.ts', changeKind: 'modified', additions: 12, deletions: 4,
      status: 'unreviewed', version: 'preview-v1', restorable: false },
    { path: 'src/review/DiffView.tsx', changeKind: 'modified', additions: 18, deletions: 6,
      status: 'reviewed', version: 'preview-v1', restorable: false },
    { path: 'src/review/ReviewFiles.tsx', changeKind: 'added', additions: 42, deletions: 0,
      status: 'unreviewed', version: 'preview-v1', restorable: false },
    { path: 'packages/chat-ui/src/styles/review.css', changeKind: 'modified', additions: 24, deletions: 9,
      status: 'unreviewed', version: 'preview-v1', restorable: false },
    { path: 'packages/chat-ui/src/styles/legacy-diff.css', changeKind: 'deleted', additions: 0, deletions: 16,
      status: 'reviewed', version: 'preview-v1', restorable: false },
    { path: 'docs/DESIGN.md', changeKind: 'added', additions: 6, deletions: 0,
      status: 'unreviewed', version: 'preview-v1', restorable: false },
  ],
};

const navigationPatch = [
  '@@ -1,5 +1,6 @@ export function openPanel()',
  ' export function openPanel() {',
  '-  return "chat";',
  '+  const target = "review";',
  '+  return target;',
  ' }',
  '@@ -42,8 +44,14 @@ export function resolveReviewLayout(width: number, splitPreferred: boolean)',
  ' export function resolveReviewLayout(width: number, splitPreferred: boolean) {',
  '-  const sidebarOpen = width > 900;',
  '+  // Keep inspector docked whenever the viewport comfortably fits split panes.',
  '+  const compact = width <= 760;',
  '+  const sidebarOpen = !compact;',
  '+  const defaultSplit = compact ? false : splitPreferred;',
  '+  const columnHeader = true;',
  '   return {',
  '     sidebarOpen,',
  '-    split: splitPreferred,',
  '+    split: defaultSplit,',
  '+    columnHeader,',
  '   };',
  ' }',
  '@@ -118,6 +126,7 @@ export function syncNavigationTitle(scopeKind: string)',
  ' export function syncNavigationTitle(scopeKind: string) {',
  '   if (!scopeKind) return "Review";',
  '-  return `Review · ${scopeKind}`;',
  '+  return `Review · ${scopeKind} changes`;',
  '+  // Preserves keyboard focus target across scope transitions.',
  ' }',
].join('\n');

const diffViewPatch = [
  '@@ -109,7 +109,10 @@ export const DiffView = memo(function DiffView',
  ' export const DiffView = memo(function DiffView({',
  '-  patch, path, split = false,',
  '+  patch, path, split = false, showColumnHeader = false,',
  ' }: DiffViewProps) {',
  '   const lines = useMemo(() => inlineDiffLines(patch), [patch]);',
  '-  const blocks = useMemo(() => diffBlocks(lines), [lines]);',
  '+  const blocks = useMemo(() => diffBlocks(lines, showColumnHeader), [lines, showColumnHeader]);',
  '+  const counts = useMemo(() => summarizeDiffCounts(lines), [lines]);',
  '+  return <div className="review-diff" data-layout={split ? "split" : "unified"} />;',
  ' }',
].join('\n');

const reviewFilesPatch = [
  '@@ -0,0 +1,8 @@',
  '+export function ReviewFilesSummary({ reviewed, total }: { reviewed: number; total: number }) {',
  '+  return (',
  '+    <div className="review-files-summary" data-ui-notice="">',
  '+      <span>{reviewed} of {total} reviewed</span>',
  '+    </div>',
  '+  );',
  '+}',
].join('\n');

const reviewCssPatch = [
  '@@ -8,9 +8,13 @@',
  '   .review-diff {',
  '-    --diff-line-height: 21px;',
  '+    --diff-line-height: 20px;',
  '     --diff-code-font-size: 12.5px;',
  '+    --diff-hunk-bg: light-dark(rgb(59 111 212 / 8.5%), rgb(56 176 245 / 11%));',
  '   }',
  '+  .review-diff-cols {',
  '+    display: flex; height: 26px; align-items: stretch;',
  '+  }',
].join('\n');

const legacyCssPatch = [
  '@@ -1,5 +0,0 @@',
  '-/* Retired legacy diff surface rules */',
  '-.legacy-diff-hunk {',
  '-  border-left: 3px solid var(--accent);',
  '-  background: var(--soft-surface);',
  '-}',
].join('\n');

const designDocPatch = [
  '@@ -0,0 +1,4 @@',
  '+Review workbench layout calibration:',
  '+- 36px flat file headers, 26px Before/After bar, compact @@ hunk bars, and … N lines gaps.',
  '+- 260px inspector sidebar with reviewed summary row and color-coded status badges.',
].join('\n');

export const reviewEntries: readonly ReviewRecordedEntry[] = [{
  toolUseId: 'preview-edit', toolName: 'Edit', source: 'tool-result', outcome: 'applied',
  patch: navigationPatch,
  fullPatch: navigationPatch,
}];

export const reviewFilePatches: Readonly<Record<string, readonly ReviewRecordedEntry[]>> = {
  'src/navigation.ts': reviewEntries,
  'src/review/DiffView.tsx': [{
    toolUseId: 'preview-edit-diffview', toolName: 'Edit', source: 'tool-result', outcome: 'applied',
    patch: diffViewPatch, fullPatch: diffViewPatch,
  }],
  'src/review/ReviewFiles.tsx': [{
    toolUseId: 'preview-edit-reviewfiles', toolName: 'Edit', source: 'tool-result', outcome: 'applied',
    patch: reviewFilesPatch, fullPatch: reviewFilesPatch,
  }],
  'packages/chat-ui/src/styles/review.css': [{
    toolUseId: 'preview-edit-reviewcss', toolName: 'Edit', source: 'tool-result', outcome: 'applied',
    patch: reviewCssPatch, fullPatch: reviewCssPatch,
  }],
  'packages/chat-ui/src/styles/legacy-diff.css': [{
    toolUseId: 'preview-edit-legacycss', toolName: 'Edit', source: 'tool-result', outcome: 'applied',
    patch: legacyCssPatch, fullPatch: legacyCssPatch,
  }],
  'docs/DESIGN.md': [{
    toolUseId: 'preview-edit-designdoc', toolName: 'Edit', source: 'tool-result', outcome: 'applied',
    patch: designDocPatch, fullPatch: designDocPatch,
  }],
};
