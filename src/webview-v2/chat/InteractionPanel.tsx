import { useI18n } from '@droidvisx/chat-ui/i18n';
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, FileCode2, ShieldAlert, Terminal } from 'lucide-react';
import type { PendingInteraction } from './interactions/interactionStore';
import type { AskUserQuestion, PermissionInteractionRequest } from '../../shared/protocol/interactions';
import { MAX_ASK_USER_ANSWER_LENGTH, MAX_EDITED_SPEC_LENGTH, type AskUserAnswer } from '../../shared/protocol/interactionProtocol';
import { copyText } from '../bridge/clipboard';
import { Button } from '../ui/button';
import { Input, Textarea } from '../ui/input';
import { Checkbox } from '../ui/selection';
import { RadioGroup, RadioGroupItem, ToggleGroup, ToggleGroupItem } from '../ui/controls';
import { presentAskUserQuestion, resolveAnswer } from './interactions/questionAnswers';
import { getPermissionPresentation, isNegativePermissionOption } from './interactions/permissionPresentation';
import { Markdown } from '../content/Markdown';
import { PermissionOptions } from './PermissionOptions';

export interface InteractionActions {
  readonly onPermission: (interaction: PendingInteraction, option: string, edited?: string) => void;
  readonly onAnswer: (interaction: PendingInteraction, cancelled: boolean, answers: readonly AskUserAnswer[]) => void;
  readonly onOpenPlan: (interaction: PendingInteraction) => void;
}

function parseRecommendedLabel(option: string): { readonly text: string; readonly recommended: boolean } {
  const trimmed = option.trim();
  const leading = /^\s*(?:\(Recommended\)|（推荐）)\s*(.+)$/iu.exec(trimmed);
  if (leading) return { text: leading[1]!.trim(), recommended: true };
  const trailing = /^(.+?)\s*(?:\(Recommended\)|（推荐）)\s*$/iu.exec(trimmed);
  if (trailing) return { text: trailing[1]!.trim(), recommended: true };
  return { text: option, recommended: false };
}

export function InteractionPanel({ requests, actions }: { readonly requests: readonly PendingInteraction[]; readonly actions: InteractionActions }) {
  const { t } = useI18n();
  const active = requests[0];
  const root = useRef<HTMLElement>(null);
  useEffect(() => { if (active) root.current?.focus({ preventScroll: true }); }, [active?.request.requestId]);
  if (!active) return null;
  return (
    <aside ref={root} tabIndex={-1} aria-label={t("Droid input request")} className="dvx-dock-sheet outline-none">
      {requests.length > 1 ? <p data-ui-notice="" className="dvx-dock-queued">{requests.length - 1} {t("requests queued")}</p> : null}
      {active.request.kind === 'permission'
        ? <PermissionCard key={active.request.requestId} interaction={active} request={active.request} actions={actions} />
        : <Questionnaire key={active.request.requestId} interaction={active} questions={active.request.questions} actions={actions} />}
    </aside>
  );
}

function PermissionCard({ request, interaction, actions }: {
  readonly request: PermissionInteractionRequest;
  readonly interaction: PendingInteraction;
  readonly actions: InteractionActions;
}) {
  const { t } = useI18n();
  const [waiting, setWaiting] = useState(false);
  const sent = useRef(false);
  const [editingOption, setEditingOption] = useState<string | null>(null);
  const [draft, setDraft] = useState(request.editableSpecContent ?? '');
  const [preview, setPreview] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [copiedPlan, setCopiedPlan] = useState(false);
  const presentation = getPermissionPresentation(request);
  const plan = interaction.planDocument;
  const submittedAfterRejection = useRef(-1);
  useEffect(() => {
    if (waiting && (plan?.rejectedSequence ?? -1) > submittedAfterRejection.current) {
      sent.current = false;
      setWaiting(false);
    }
  }, [plan?.rejectedSequence, waiting]);
  useEffect(() => {
    if (!copiedPlan) return;
    const timer = setTimeout(() => setCopiedPlan(false), 1800);
    return () => clearTimeout(timer);
  }, [copiedPlan]);
  const planContent = plan?.content ?? presentation.planPreview;
  const planTools = request.tools.filter((tool) => tool.confirmationKind === 'exit_spec_mode');
  const previewedTool = planContent !== undefined ? planTools.find((tool) => tool.detail === request.editableSpecContent)
    ?? (planTools.length === 1 ? planTools[0] : undefined) : undefined;
  const canOpenPlan = request.editableSpecContent !== undefined && request.options.filter((option) => option.requiresEditedSpec).length === 1;
  const respond = (value: string, content?: string) => {
    if (sent.current) return;
    submittedAfterRejection.current = plan?.rejectedSequence ?? -1;
    sent.current = true;
    setWaiting(true);
    actions.onPermission(interaction, value, content);
  };
  const totalApprovalLines = request.tools.reduce((sum, tool) => (
    sum + 1 + (tool.detail ? tool.detail.split('\n').length : 1) + (tool.riskNote ? 1 : 0)
  ), 0);
  const approvalIcon = request.tools.some((tool) => tool.confirmationKind === 'exec')
    ? <Terminal aria-hidden="true" className="size-3.5" />
    : request.tools.some((tool) => tool.confirmationKind === 'apply_patch')
      ? <FileCode2 aria-hidden="true" className="size-3.5" />
      : <ShieldAlert aria-hidden="true" className="size-3.5" />;
  const approvalHeader = request.tools.length === 1
    ? request.tools[0]!.toolName
    : request.tools.length > 1
      ? request.tools.map((tool) => tool.toolName).join(' · ')
      : presentation.title;

  return (
    <section aria-busy={waiting} className="dvx-approval flex min-h-0 flex-col overflow-hidden">
      {presentation.kind === 'permission' ? (
        <div className="dvx-approval-term">
          <header className="dvx-approval-bar">
            <span className="dvx-approval-ic">{approvalIcon}</span>
            <span data-ui-notice="" className="dvx-approval-title">{approvalHeader}</span>
            {request.tools.length > 1 ? (
              <span data-ui-notice="" className="dvx-approval-count">{request.tools.length} {t("calls")}</span>
            ) : null}
            {totalApprovalLines > 8 ? (
              <Button variant="plain" size="none" className="dvx-approval-expand" onClick={() => setExpanded((value) => !value)}>
                {expanded ? t("Show less") : t("Show all")}
              </Button>
            ) : null}
          </header>
          <div className="dvx-approval-code" data-expanded={expanded || undefined}>
            {request.tools.map((tool) => (
              <article key={tool.toolUseId} aria-label={tool.toolName} className="dvx-approval-entry">
                <div data-ui-notice="" className="dvx-approval-comment"># {tool.title}</div>
                {tool.detail ? (
                  <div data-ui-copy-content="" className="dvx-approval-cmd">
                    <span data-ui-notice="" aria-hidden="true" className={tool.confirmationKind === 'exec' ? 'dvx-approval-ps1' : 'dvx-approval-verb'}>
                      {tool.confirmationKind === 'exec' ? '$' : 'patch'}
                    </span>
                    <code>{tool.detail}</code>
                  </div>
                ) : (
                  <div className="dvx-approval-cmd">
                    <code>{tool.confirmationKind.replaceAll('_', ' ')}</code>
                  </div>
                )}
                {tool.riskNote ? <div data-ui-notice="" className="dvx-approval-risk"># ! {tool.riskNote}</div> : null}
              </article>
            ))}
          </div>
        </div>
      ) : presentation.kind === 'plan' ? (
        <>
          {editingOption === null && planContent ? (
            <div className="dvx-plan-review-shell">
              <div className="dvx-plan-review-tools" data-ui-notice="">
                <Button
                  variant="plain"
                  size="icon-sm"
                  className="size-7 rounded-[7px] text-muted-foreground hover:bg-[var(--fill-2)] hover:text-foreground"
                  aria-label={t("Copy plan")}
                  title={copiedPlan ? t("Copied") : t("Copy")}
                  onClick={() => { void copyText(planContent).then(() => setCopiedPlan(true)); }}
                >
                  {copiedPlan ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                </Button>
                {canOpenPlan ? (
                  <Button variant="plain" size="sm" className="h-7 rounded-[7px] px-2 text-[11.5px] font-medium text-muted-foreground hover:bg-[var(--fill-2)] hover:text-foreground" disabled={waiting} onClick={() => actions.onOpenPlan(interaction)}>
                    {t("Open in editor")}
                  </Button>
                ) : null}
              </div>
              <div className="dvx-plan-review-scroll">
                {request.tools.filter((tool) => tool !== previewedTool || Boolean(tool.riskNote)).map((tool) => (
                  <div key={tool.toolUseId} className="dvx-plan-note">
                    {tool === previewedTool ? tool.riskNote : `${tool.title}${tool.riskNote ? ` — ${tool.riskNote}` : ''}`}
                  </div>
                ))}
                <div data-ui-copy-content="" className="dvx-plan-review-body"><Markdown text={planContent} /></div>
              </div>
            </div>
          ) : (
            <>
              <header className="dvx-dock-head">
                <h2 className="dvx-dock-title">{presentation.title}</h2>
                {canOpenPlan ? (
                  <Button variant="ghost" size="sm" className="h-7 shrink-0 rounded-[7px] px-2 text-xs" disabled={waiting} onClick={() => actions.onOpenPlan(interaction)}>
                    {t("Open in editor")}
                  </Button>
                ) : null}
              </header>
              <div className="dvx-dock-body">
                {editingOption === null ? request.tools.map((tool) => (
                  <div key={tool.toolUseId} className="dvx-plan-note">
                    {tool.title}{tool.riskNote ? ` — ${tool.riskNote}` : ''}
                  </div>
                )) : (
                  <div className="dvx-plan-review-edit">
                    <ToggleGroup type="single" value={preview ? 'preview' : 'edit'} onValueChange={(value) => { if (value) setPreview(value === 'preview'); }} className="inline-flex gap-1 self-start rounded-[8px] bg-[var(--fill-1)] p-0.5" aria-label={t("Plan view")}>
                      <ToggleGroupItem value="edit">{t("Edit")}</ToggleGroupItem><ToggleGroupItem value="preview">{t("Preview")}</ToggleGroupItem>
                    </ToggleGroup>
                    {preview ? <div data-ui-copy-content="" className="max-h-64 overflow-auto rounded-[10px] bg-[var(--well-surface)] p-3"><Markdown text={draft} /></div> : <Textarea aria-label={t("Edit plan")} value={draft} onChange={(event) => setDraft(event.target.value)} rows={8} disabled={waiting} maxLength={MAX_EDITED_SPEC_LENGTH} />}
                    <p data-ui-notice="" className="text-[11px] tabular-nums text-muted-foreground">{draft.length.toLocaleString()} / {MAX_EDITED_SPEC_LENGTH.toLocaleString()}</p>
                    <div className="flex gap-2">
                      <Button size="sm" disabled={waiting || !draft.trim() || draft.length > MAX_EDITED_SPEC_LENGTH} onClick={() => respond(editingOption, draft)}>{t("Submit edited plan")}</Button>
                      <Button variant="ghost" size="sm" disabled={waiting} onClick={() => setEditingOption(null)}>{t("Cancel edit")}</Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <header className="dvx-dock-head">
            <h2 className="dvx-dock-title">{presentation.title}</h2>
          </header>
          <div className="dvx-dock-body">
            {request.tools.map((tool) => (
              <div key={tool.toolUseId} className="dvx-mission-confirm-row">
                <h3 data-ui-copy-content="" className="text-[13px] font-medium text-[var(--strong-ink)]">{tool.title}</h3>
                {tool.detail ? <pre data-ui-copy-content="" className="dvx-perm-well">{tool.detail}</pre> : null}
                {tool.riskNote ? <p className="dvx-perm-risk">{tool.riskNote}</p> : null}
              </div>
            ))}
          </div>
        </>
      )}
      {plan?.status === 'too-large' ? <p role="alert" className="dvx-dock-status text-destructive">{t("Shorten the edited plan in Cursor before approving.")}</p> : null}
      {plan?.status === 'failed' ? <p role="alert" className="dvx-dock-status text-destructive">{t("The plan document could not be opened.")}</p> : null}
      {plan?.status === 'closed' ? <p data-ui-notice="" className="dvx-dock-status text-muted-foreground">{t("Plan editor closed. Open it again to continue editing.")}</p> : null}
      <footer className="dvx-dock-foot">
        <PermissionOptions
          options={request.options}
          plan={presentation.kind === 'plan'}
          disabled={(option) => waiting || (presentation.kind === 'plan' && plan?.status === 'too-large' && !isNegativePermissionOption(option)) || (option.requiresEditedSpec && (plan?.status === 'too-large' || request.editableSpecContent === undefined))}
          onSelect={(option) => {
            if (!option.requiresEditedSpec) respond(option.value);
            else if (canOpenPlan) {
              if (plan?.status === 'ready' && plan.content !== undefined) respond(option.value, plan.content);
              else actions.onOpenPlan(interaction);
            } else setEditingOption(option.value);
          }}
        />
      </footer>
      {waiting ? <p role="status" className="dvx-dock-status text-muted-foreground">{t("Waiting for Droid to confirm…")}</p> : null}
    </section>
  );
}

function Questionnaire({ interaction, questions, actions }: {
  readonly interaction: PendingInteraction;
  readonly questions: readonly AskUserQuestion[];
  readonly actions: InteractionActions;
}) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<Record<number, readonly number[]>>({});
  const [custom, setCustom] = useState<Record<number, string>>({});
  const [step, setStep] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const sent = useRef(false);
  const displayed = questions.map((question) => ({ ...question, ...presentAskUserQuestion(question) }));
  const answers = displayed.map((question) => ({
    index: question.index,
    answer: resolveAnswer(question, { selected: selected[question.index] ?? [], custom: custom[question.index] ?? '' }),
  }));
  const currentStep = Math.min(step, Math.max(0, displayed.length - 1));
  const question = displayed[currentStep];
  const currentAnswer = answers[currentStep]?.answer ?? '';
  const isLastStep = currentStep >= displayed.length - 1;
  const respond = (cancelled: boolean) => {
    if (sent.current) return;
    sent.current = true;
    setWaiting(true);
    actions.onAnswer(interaction, cancelled, cancelled ? [] : answers);
  };
  const updateSelected = (questionIndex: number, multiSelect: boolean, update: readonly number[] | ((previous: readonly number[]) => readonly number[])) => {
    setSelected((previous) => ({
      ...previous,
      [questionIndex]: typeof update === 'function' ? update(previous[questionIndex] ?? []) : update,
    }));
    if (!multiSelect) {
      setCustom((previous) => (previous[questionIndex] ? { ...previous, [questionIndex]: '' } : previous));
    }
  };
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const questionRef = useRef(question);
  questionRef.current = question;
  const waitingRef = useRef(waiting);
  waitingRef.current = waiting;
  const respondRef = useRef(respond);
  respondRef.current = respond;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (waitingRef.current || event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        respondRef.current(true);
        return;
      }
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable)) return;
      const current = questionRef.current;
      if (!current) return;
      if (event.key >= '1' && event.key <= '9') {
        const idx = Number(event.key) - 1;
        if (idx < current.options.length) {
          event.preventDefault();
          if (current.multiSelect) {
            updateSelected(current.index, true, (prev) => (
              prev.includes(idx) ? prev.filter((item) => item !== idx) : [...prev, idx]
            ));
          } else {
            const prev = selectedRef.current[current.index] ?? [];
            updateSelected(current.index, false, prev.includes(idx) ? [] : [idx]);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  return (
    <form
      aria-busy={waiting}
      className="dvx-questions min-h-0"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isLastStep) {
          if (currentAnswer && currentAnswer.length <= MAX_ASK_USER_ANSWER_LENGTH) setStep(currentStep + 1);
          return;
        }
        if (answers.every((answer) => answer.answer && answer.answer.length <= MAX_ASK_USER_ANSWER_LENGTH)) respond(false);
      }}
    >
      {displayed.length > 1 ? (
        <header className="dvx-q-top">
          <div className="dvx-q-segs" role="tablist" aria-label={t("Question navigation")}>
            {displayed.map((item, idx) => {
              const answered = Boolean(answers[idx]?.answer);
              const active = idx === currentStep;
              return (
                <Button
                  key={item.index}
                  variant="plain"
                  size="none"
                  role="tab"
                  aria-selected={active}
                  aria-label={item.topic || t("Question {p0}", { p0: idx + 1 })}
                  data-answered={answered || undefined}
                  disabled={waiting}
                  onClick={() => setStep(idx)}
                  className="dvx-q-seg"
                />
              );
            })}
          </div>
          <span data-ui-notice="" className="dvx-q-count">{t("{current} of {total}", { current: currentStep + 1, total: displayed.length })}</span>
        </header>
      ) : null}
      {question ? (
        <div className="dvx-q-body">
          <fieldset key={question.index} disabled={waiting} className="dvx-q-fieldset">
            <legend className="dvx-q-head">
              <span data-ui-notice="" className="dvx-q-meta">
                <span className="dvx-q-topic">{question.topic || t("Question {p0}", { p0: currentStep + 1 })}</span>
                {question.multiSelect ? <span>· {t("Pick any that apply")}</span> : null}
              </span>
              <span data-ui-copy-content="" className="dvx-q-prompt">{question.question}</span>
            </legend>
            {question.options.length > 0 ? (
              <QuestionOptions
                question={question}
                selected={selected[question.index] ?? []}
                disabled={waiting}
                onChange={(update) => updateSelected(question.index, question.multiSelect, update)}
              />
            ) : null}
            <div className="dvx-q-other">
              <Input
                aria-label={t("Own answer for {p0}", { p0: question.topic })}
                placeholder={question.options.length ? t("Or enter a custom answer…") : t("Enter your answer…")}
                maxLength={MAX_ASK_USER_ANSWER_LENGTH}
                className="dvx-q-other-input"
                value={custom[question.index] ?? ''}
                onChange={(event) => {
                  const value = event.target.value;
                  setCustom((previous) => ({ ...previous, [question.index]: value }));
                  if (!question.multiSelect && value) setSelected((previous) => (previous[question.index]?.length ? { ...previous, [question.index]: [] } : previous));
                }}
              />
            </div>
          </fieldset>
        </div>
      ) : null}
      <footer className="dvx-dock-foot">
        {currentStep > 0 ? (
          <Button variant="ghost" size="sm" aria-label={t("Previous step")} className="mr-auto h-7 rounded-[8px] px-2.5 text-[12px]" disabled={waiting} onClick={() => setStep(currentStep - 1)}>
            {t("Back")}
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" className="h-7 rounded-[8px] px-2.5 text-[12px]" disabled={waiting} onClick={() => respond(true)}>
          {t("Cancel")}
        </Button>
        {!isLastStep ? (
          <Button size="sm" aria-label={t("Next step")} className="h-7 rounded-[8px] px-3 text-[12px] font-medium" disabled={waiting || !currentAnswer || currentAnswer.length > MAX_ASK_USER_ANSWER_LENGTH} onClick={() => setStep(currentStep + 1)}>
            {t("Next")}
          </Button>
        ) : (
          <Button type="submit" size="sm" aria-label={t("Submit answers")} className="h-7 rounded-[8px] px-3 text-[12px] font-medium" disabled={waiting || answers.some((answer) => !answer.answer || answer.answer.length > MAX_ASK_USER_ANSWER_LENGTH)}>
            {t("Submit")}
          </Button>
        )}
      </footer>
      {answers.some((answer) => answer.answer.length > MAX_ASK_USER_ANSWER_LENGTH) ? <p role="alert" className="dvx-dock-status text-destructive">{t("An answer is too long. Choose fewer options or shorten your answer.")}</p> : null}
      {waiting ? <p role="status" className="dvx-dock-status text-muted-foreground">{t("Waiting for Droid to confirm…")}</p> : null}
    </form>
  );
}

function QuestionOptions({ question, selected, disabled, onChange }: {
  question: AskUserQuestion; selected: readonly number[]; disabled: boolean;
  onChange(values: readonly number[] | ((previous: readonly number[]) => readonly number[])): void;
}) {
  const { t } = useI18n();
  const options = question.options.map((option, index) => {
    const id = `question-${question.index}-option-${index}`;
    const isSelected = selected.includes(index);
    const parsed = parseRecommendedLabel(option);
    return (
      <label
        key={index}
        htmlFor={id}
        data-selected={isSelected || undefined}
        data-disabled={disabled || undefined}
        onClick={(event) => { if (event.target instanceof HTMLInputElement) event.stopPropagation(); }}
        className="dvx-q-choice"
      >
        {question.multiSelect ? (
          <Checkbox
            id={id}
            aria-label={option}
            className="dvx-q-mark size-4 rounded-[4.5px] border-[var(--edge-strong)] bg-[var(--fill-1)] data-[state=checked]:border-[var(--accent)] data-[state=checked]:bg-[var(--accent)] data-[state=checked]:text-white"
            disabled={disabled}
            checked={isSelected}
            onCheckedChange={(checked) => onChange((previous) => checked === true ? (previous.includes(index) ? previous : [...previous, index]) : previous.filter((value) => value !== index))}
          />
        ) : (
          <RadioGroupItem
            id={id}
            aria-label={option}
            className="dvx-q-mark size-4 border-[var(--edge-strong)] bg-[var(--fill-1)] data-[state=checked]:border-[var(--accent)] data-[state=checked]:bg-[var(--accent)] [&>span]:bg-white"
            value={String(index)}
            onClick={(event) => { if (isSelected) { event.preventDefault(); onChange([]); } }}
          />
        )}
        <span className="dvx-q-label-wrap">
          <span className="dvx-q-label">{parsed.text}</span>
          {parsed.recommended ? <span aria-hidden="true" className="dvx-q-rec">{t("Recommended")}</span> : null}
        </span>
        {index < 9 ? <span aria-hidden="true" data-ui-notice="" className="dvx-q-key">{index + 1}</span> : null}
      </label>
    );
  });
  return question.multiSelect ? (
    <div className="dvx-q-choices">{options}</div>
  ) : (
    <RadioGroup
      aria-label={question.question}
      name={`question-${question.index}`}
      disabled={disabled}
      className="dvx-q-choices gap-[6px]"
      value={selected[0] === undefined ? '' : String(selected[0])}
      onValueChange={(value) => onChange([Number(value)])}
    >
      {options}
    </RadioGroup>
  );
}
