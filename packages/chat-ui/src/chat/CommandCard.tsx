import { CollapsibleTrigger } from '../ui/collapsible';
import { useContext, useId, type ReactNode, type Ref } from 'react';
import { ChevronDown, Terminal } from 'lucide-react';
import { Tool } from '../ai-elements/tool';
import { Button } from '../ui/button';
import { CommandActions, CommandOutput } from './CommandOutput';
import { ProcessGroupContext } from './processPresentation';
export interface CommandCardProps {
  readonly title: string; readonly target?: string; readonly chips: readonly string[];
  readonly running: boolean; readonly failed?: boolean; readonly statusLabel?: string;
  readonly command: string; readonly output?: string; readonly open: boolean;
  readonly onOpenChange: () => void; readonly fileActions?: ReactNode;
  readonly buttonRef?: Ref<HTMLButtonElement>; readonly contentRef?: Ref<HTMLDivElement>;
}
export function CommandCard({ title, target, chips, running, failed, statusLabel, command, output, open, onOpenChange, fileActions, buttonRef, contentRef }: CommandCardProps) {
  const bodyId = useId();
  const inline = useContext(ProcessGroupContext);
  const hideDuplicateTarget = open && target !== undefined && target.trim() === command.trim();
  const heading = <>
        <span className="v2-command-leading" data-running={running || undefined} data-failed={failed || undefined} aria-hidden="true">
          <Terminal className="v2-command-icon" />
        </span>
        <span className="v2-command-labels">
          <span className="v2-command-title" title={title}>{title}</span>
          {target && target !== title && !hideDuplicateTarget ? <span className="v2-command-target" title={target}>{target}</span> : null}
          {chips.length ? <span className="v2-command-chips" title={chips.join(', ')}>{chips.join(', ')}</span> : null}
        </span>
        {statusLabel ? <span className="v2-command-state" data-failed={failed || undefined}>
          {statusLabel}
        </span> : null}
        <ChevronDown className="v2-command-chevron" aria-hidden="true" />
  </>;
  return <Tool className="v2-command-card" data-activity-inline={inline || undefined} data-failed={failed || undefined} data-running={running || undefined} open={open} onOpenChange={onOpenChange}>
    <header data-ui-notice="" className="v2-command-head select-none">
      <CollapsibleTrigger asChild><Button ref={buttonRef} variant="plain" size="none" className="v2-command-toggle select-none" aria-controls={bodyId}>{heading}</Button></CollapsibleTrigger>
      {fileActions}
      <CommandActions command={command} running={running} />
    </header>
    <div ref={contentRef} id={bodyId} className="v2-command-body" data-state={open ? 'open' : 'closed'} data-failed={failed || undefined} aria-hidden={!open} inert={!open || undefined}>
      <div className="v2-command-body-inner">
        {open ? <CommandOutput command={command} output={output} running={running} failed={failed} statusLabel={statusLabel} /> : null}
      </div>
    </div>
  </Tool>;
}
