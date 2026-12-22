import { useI18n } from '../i18n';
import { Check, ChevronRight, CircleAlert, LoaderCircle, SquareTerminal, Terminal } from 'lucide-react';
import { Button } from '../ui/button';
import { Tooltip } from '../ui/overlays';
import { SlidingText } from '../ui/sliding-text';

function formatRoleLabel(role: string): string {
  const trimmed = role.trim();
  if (!trimmed) return '';
  return `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}`;
}

export interface AgentTaskProps {
  readonly title: string;
  readonly role: string;
  readonly statusLabel: string;
  readonly tone: 'running' | 'completed' | 'failed' | 'idle';
  readonly variant?: 'card' | 'row';
  readonly elapsed?: string;
  readonly toolCount?: number;
  readonly activity?: string;
  readonly activityTitle?: string;
  readonly feedback?: { readonly text: string; readonly opening: boolean; readonly failed: boolean };
  readonly onOpen?: () => void;
}

/** Presentation only: session resolution and lifecycle stay with the caller. */
export function AgentTask({ title, role, statusLabel, tone, variant = 'card', elapsed,
  toolCount, activity, activityTitle, feedback, onOpen }: AgentTaskProps) {
  const { t } = useI18n();
  const busy = tone === 'running' || feedback?.opening === true;
  const roleLabel = formatRoleLabel(role);
  const icon = busy ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />
    : tone === 'completed' ? <Check aria-hidden="true" className="dvx-agent-check" />
      : tone === 'failed' ? <CircleAlert aria-hidden="true" />
        : <SquareTerminal aria-hidden="true" />;
  const statusText = feedback?.opening ? feedback.text : statusLabel;
  const toolsText = toolCount !== undefined ? `${toolCount} ${toolCount === 1 ? t("tool") : t("tools")}` : null;
  return <div className="dvx-agent-task" data-variant={variant} data-tone={tone}>
    <Button variant="plain" size="none" className="dvx-agent-task-open"
      disabled={!onOpen} onClick={onOpen} aria-busy={feedback?.opening || undefined}>
      {variant === 'row' ? (
        <>
          <span className="dvx-agent-task-icon">{icon}</span>
          <span className="dvx-agent-task-row-main">
            <span className="dvx-agent-task-title">{title}</span>
            {roleLabel ? <span data-ui-notice="" className="dvx-agent-task-role">{roleLabel}<span className="sr-only"> {t("subagent")}</span></span> : null}
            <span data-ui-notice="" className="dvx-agent-task-status">{t(statusText)}</span>
          </span>
          <span data-ui-notice="" className="dvx-agent-task-trailing">
            {elapsed !== undefined ? <span>{elapsed}</span> : null}
            {onOpen ? <ChevronRight aria-hidden="true" className="dvx-agent-task-chevron" /> : null}
          </span>
        </>
      ) : (
        <>
          <span className="dvx-agent-task-head" data-ui-notice="">
            <span className="dvx-agent-task-identity">
              <span className="dvx-agent-task-icon">{icon}</span>
              {roleLabel ? <span className="dvx-agent-task-role">{roleLabel}<span className="sr-only"> {t("subagent")}</span></span> : null}
              <span className="dvx-agent-task-status">{t(statusText)}</span>
            </span>
            <span className="dvx-agent-task-trailing">
              {elapsed !== undefined ? <span>{elapsed}</span>
                : tone === 'running' && onOpen ? <span>{t("Click to see progress")}</span> : null}
              {elapsed !== undefined && toolsText ? <span aria-hidden="true" className="dvx-agent-task-sep">·</span> : null}
              {toolsText ? <span>{toolsText}</span> : null}
              {onOpen ? <ChevronRight aria-hidden="true" className="dvx-agent-task-chevron" /> : null}
            </span>
          </span>
          <span className="dvx-agent-task-title">{title}</span>
          {activity ? (
            <Tooltip content={activityTitle} disabled={!activityTitle || activityTitle === activity} side="bottom">
              <span data-ui-notice="" className="dvx-agent-task-activity-bar">
                <Terminal aria-hidden="true" className="dvx-agent-task-activity-glyph" />
                <SlidingText text={activity} title={activityTitle} className="dvx-agent-task-activity" />
              </span>
            </Tooltip>
          ) : null}
        </>
      )}
    </Button>
    {feedback && !feedback.opening ? <div className="dvx-agent-task-feedback" data-failed={feedback.failed || undefined}>
      <span data-ui-notice="" role="status" className="dvx-agent-task-feedback-message">
        <CircleAlert aria-hidden="true" />
        <span>{t(feedback.text)}</span>
      </span>
      {onOpen ? <Button variant="ghost" size="sm" className="dvx-agent-task-retry"
        onClick={onOpen} aria-label={t("Retry opening {p0}", { p0: title })}><SquareTerminal aria-hidden="true" />{t("Retry")}</Button> : null}
    </div> : null}
  </div>;
}
