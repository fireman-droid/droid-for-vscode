import { Checkbox as CheckboxPrimitive, Select as SelectPrimitive, Tabs as TabsPrimitive } from 'radix-ui';
import { Check, ChevronDown } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from './cn';
import { usePortalContainer } from './overlays';
import { SelectionIndicator } from './selection-indicator';

export function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className={cn('dvx-control dvx-choice flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border bg-input-background disabled:opacity-45 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground', className)}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="dvx-choice-indicator"><Check className="size-3" /></CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export function Select({ onValueChange, value, ...props }: ComponentProps<typeof SelectPrimitive.Root>) {
  // Radix SelectBubbleInput dispatches a synthetic change on controlled updates before new <option>s mount, producing "".
  return <SelectPrimitive.Root value={value} onValueChange={next => { if (next && next !== value) onValueChange?.(next); }} {...props} />;
}
export const SelectValue = SelectPrimitive.Value;

export function SelectTrigger({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      className={cn('dvx-control dvx-field inline-flex h-7 min-w-0 select-none items-center justify-between gap-2 rounded-[var(--control-radius)] border bg-input-background px-2 text-[13px] disabled:opacity-45 [&>span]:truncate', className)}
      {...props}
    >
      {children}<SelectPrimitive.Icon className="dvx-select-icon"><ChevronDown className="size-3" /></SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export function SelectContent({ align = 'end', children, className, ...props }: ComponentProps<typeof SelectPrimitive.Content>) {
  const container = usePortalContainer();
  return (
    <SelectPrimitive.Portal container={container}>
      <SelectPrimitive.Content
        data-webview-overlay=""
        data-slot="select-content"
        data-motion="anchored"
        position="popper"
        align={align}
        sideOffset={4}
        collisionPadding={8}
        className={cn('dvx-overlay-surface z-50 max-h-[var(--radix-select-content-available-height)] w-max min-w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-16px)] overflow-auto rounded-[14px] p-1.5 text-popover-foreground outline-none', className)}
        {...props}
      >
        <SelectPrimitive.Viewport className="w-full min-w-0">{children}</SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

export function SelectItem({ children, className, ...props }: ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn('dvx-menu-item relative flex min-w-0 select-none items-center gap-2 rounded-[7px] py-1.5 pl-2 pr-6 text-left text-[13px] whitespace-nowrap [&>span]:min-w-0 data-[disabled]:pointer-events-none data-[disabled]:opacity-45', className)}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="absolute right-1"><Check className="size-3" /></SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}

export const Tabs = TabsPrimitive.Root;
export function TabsList({ className, children, animatedIndicator = true, indicatorVariant = 'underline', ...props }: ComponentProps<typeof TabsPrimitive.List> & {
  readonly animatedIndicator?: boolean;
  readonly indicatorVariant?: 'underline' | 'surface';
}) {
  return <TabsPrimitive.List className={cn('dvx-tabs-list flex min-w-0 select-none gap-1 border-b border-border', className)}
    data-animated-indicator={animatedIndicator || undefined}
    data-indicator-variant={animatedIndicator ? indicatorVariant : undefined}
    {...props}>
    {children}{animatedIndicator && <SelectionIndicator activeSelector='[role="tab"][aria-selected="true"]' variant={indicatorVariant} />}
  </TabsPrimitive.List>;
}
export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  // Tooltip's asChild trigger also owns data-state; aria-selected belongs to Tabs.
  return <TabsPrimitive.Trigger className={cn('dvx-control dvx-tab border-b-2 border-transparent px-2 py-1.5 text-xs text-muted-foreground disabled:pointer-events-none disabled:opacity-45 aria-selected:border-primary aria-selected:text-foreground', className)} {...props} />;
}
export const TabsContent = TabsPrimitive.Content;
