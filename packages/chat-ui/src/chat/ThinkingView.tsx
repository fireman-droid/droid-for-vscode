import { useI18n } from '../i18n';
import { memo, useContext, useEffect, useState } from 'react';
import { Brain } from 'lucide-react';
import { Tool, ToolContent, ToolHeader } from '../ai-elements/tool';
import { ActivityItem } from './ActivityItem';
import { ThinkingBody } from './ThinkingBody';
import { formatThinkingLabel } from './thinkingLabel';
import { ProcessGroupContext } from './processPresentation';

export const ThinkingView = memo(function ThinkingView({ text, status, durationMs, truncated = false, activity }: {
  readonly text: string;
  readonly status: 'active' | 'complete' | 'incomplete';
  readonly durationMs?: number;
  readonly truncated?: boolean;
  readonly activity?: { readonly id: string; readonly messageId: string };
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const running = status === 'active';
  useEffect(() => {
    setWaiting(false);
    if (!running || truncated) return;
    const timer = setTimeout(() => setWaiting(true), 10_000);
    return () => clearTimeout(timer);
  }, [running, text.length, truncated]);
  const inProcessGroup = useContext(ProcessGroupContext);
  const title = running ? t('Thinking') : formatThinkingLabel(status, durationMs ?? null, t);
  const hasDetails = running || truncated || /\S/u.test(text);
  if (activity && inProcessGroup) {
    if (hasDetails) return <ThinkingBody text={text} running={running} truncated={truncated} inline />;
    return <div data-ui-notice="" className="v2-thought-inline-empty">
      <Brain aria-hidden="true" className="v2-thought-brain" />
      <span className="v2-thought-inline-title">{title}</span>
    </div>;
  }
  const body = hasDetails ? <ThinkingBody text={text} running={running} truncated={truncated} /> : undefined;
  if (activity) return <ActivityItem {...activity} textSelectable={false} icon={null} title={title}
    status={truncated ? t('Safety limit') : running ? waiting ? t('Waiting') : t('Receiving') : undefined}>{body}</ActivityItem>;
  if (!hasDetails) return <p className="m-0 min-h-6 py-0.5 text-[13px] leading-[18px] text-muted-foreground">{title}</p>;
  return <Tool className="v2-thinking-row" open={expanded} onOpenChange={setExpanded}>
    <ToolHeader className="v2-thinking-trigger select-none" title={title}
      status={truncated ? t('Safety limit reached') : running ? waiting ? t('Waiting for model') : t('Receiving') : ''} />
    <ToolContent className="pb-1 pl-0">{body}</ToolContent>
  </Tool>;
});
