import { useI18n } from '@droidvisx/chat-ui/i18n';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { ChevronDown } from 'lucide-react';
import type { PermissionInteractionRequest } from '../../shared/protocol/interactions';
import { isNegativePermissionOption } from './interactions/permissionPresentation';
import { Button } from '../ui/button';

export function PermissionOptions({ options, plan, disabled, onSelect }: {
  readonly options: PermissionInteractionRequest['options'];
  readonly plan: boolean;
  readonly disabled: (option: PermissionInteractionRequest['options'][number]) => boolean;
  readonly onSelect: (option: PermissionInteractionRequest['options'][number]) => void;
}) {
  const { t } = useI18n();
  const separate = options.filter((option) => isNegativePermissionOption(option) || (plan && option.requiresEditedSpec));
  const positive = options.filter((option) => !separate.includes(option));
  const primary = positive[0];
  return (
    <div className="flex w-full flex-wrap items-center justify-end gap-1.5">
      {separate.map((option, index) => {
        const negative = isNegativePermissionOption(option);
        return (
          <Button
            key={option.value}
            variant="plain"
            size="sm"
            className={`h-7 rounded-[8px] px-2.5 text-[12.5px] font-medium transition-colors ${negative
              ? `${index === 0 ? 'mr-auto ' : ''}text-muted-foreground hover:bg-[color-mix(in_srgb,var(--error-ink)_10%,transparent)] hover:text-[var(--error-ink)]`
              : 'bg-[var(--fill-2)] text-foreground hover:bg-[var(--fill-3)]'}`}
            disabled={disabled(option)}
            onClick={() => onSelect(option)}
          >
            {option.label}
          </Button>
        );
      })}
      {primary ? (
        <div className="dvx-dock-split flex overflow-hidden rounded-[8px]">
          <Button
            variant="plain"
            size="sm"
            className={`h-7 bg-[var(--accent)] px-3 text-[12.5px] font-medium text-[light-dark(#ffffff,#0a111d)] hover:bg-[color-mix(in_srgb,var(--accent)_88%,#000)] ${positive.length > 1 ? 'rounded-r-none' : 'rounded-[8px]'}`}
            disabled={disabled(primary)}
            onClick={() => onSelect(primary)}
          >
            {plan ? t("Approve plan") : primary.label}
          </Button>
          {positive.length > 1 ? (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="plain"
                  size="icon-sm"
                  className="size-7 rounded-l-none rounded-r-[8px] border-l border-[light-dark(rgb(255_255_255/22%),rgb(10_17_29/22%))] bg-[var(--accent)] text-[light-dark(#ffffff,#0a111d)] hover:bg-[color-mix(in_srgb,var(--accent)_88%,#000)]"
                  aria-label={plan ? t("More plan approval options") : t("More permission options")}
                  disabled={positive.slice(1).every(disabled)}
                >
                  <ChevronDown className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-64">
                {positive.slice(1).map((option) => (
                  <DropdownMenuItem key={option.value} disabled={disabled(option)} onSelect={() => onSelect(option)}>
                    {option.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
