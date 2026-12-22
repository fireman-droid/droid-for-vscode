import { RadioGroup as RadioPrimitive, Slider as SliderPrimitive, Switch as SwitchPrimitive, Toggle as ToggleButtonPrimitive, ToggleGroup as TogglePrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from './cn';
import { buttonVariants } from './button';
import { SelectionIndicator } from './selection-indicator';

export function RadioGroup({ className, children, animatedIndicator = false, indicatorVariant = 'surface', ...props }: ComponentProps<typeof RadioPrimitive.Root> & {
  readonly animatedIndicator?: boolean;
  readonly indicatorVariant?: 'underline' | 'surface';
}) {
  return <RadioPrimitive.Root
    data-animated-indicator={animatedIndicator || undefined}
    data-indicator-variant={animatedIndicator ? indicatorVariant : undefined}
    className={cn('grid select-none gap-1', className)}
    {...props}
  >
    {children}{animatedIndicator && <SelectionIndicator activeSelector='[role="radio"][aria-checked="true"]' variant={indicatorVariant} />}
  </RadioPrimitive.Root>;
}

export function RadioGroupItem({ className, children, ...props }: ComponentProps<typeof RadioPrimitive.Item>) {
  return <RadioPrimitive.Item className={cn('dvx-control dvx-choice disabled:opacity-45', children == null && 'flex size-3.5 shrink-0 items-center justify-center rounded-full border bg-input-background data-[state=checked]:border-primary', className)} {...props}>
    {children ?? <RadioPrimitive.Indicator className="dvx-choice-indicator size-1.5 rounded-full bg-primary" />}
  </RadioPrimitive.Item>;
}

export function ToggleGroup({ children, animatedIndicator, indicatorVariant = 'surface', ...props }: ComponentProps<typeof TogglePrimitive.Root> & {
  readonly animatedIndicator?: boolean;
  readonly indicatorVariant?: 'underline' | 'surface';
}) {
  const animate = animatedIndicator ?? props.type === 'single';
  return <TogglePrimitive.Root
    data-animated-indicator={animate || undefined}
    data-indicator-variant={animate ? indicatorVariant : undefined}
    {...props}
  >
    {children}{animate && <SelectionIndicator activeSelector='[data-state="on"]' variant={indicatorVariant} />}
  </TogglePrimitive.Root>;
}
export function ToggleGroupItem({ className, ...props }: ComponentProps<typeof TogglePrimitive.Item>) {
  return <TogglePrimitive.Item className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'data-[state=on]:bg-[var(--control-surface-active)] data-[state=on]:text-foreground', className)} {...props} />;
}

export function Toggle({ className, ...props }: ComponentProps<typeof ToggleButtonPrimitive.Root>) {
  return <ToggleButtonPrimitive.Root className={cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
    'data-[state=on]:bg-[var(--control-surface-active)] data-[state=on]:text-foreground', className)} {...props} />;
}

export function Slider({ className, 'aria-label': label, ...props }: ComponentProps<typeof SliderPrimitive.Root>) {
  return <SliderPrimitive.Root className={cn('relative flex touch-none select-none items-center data-[disabled]:opacity-45', className)} {...props}>
    <SliderPrimitive.Track className="relative h-1 w-full grow rounded-full bg-secondary">
      <SliderPrimitive.Range className="absolute h-full rounded-full bg-primary" />
    </SliderPrimitive.Track>
    <SliderPrimitive.Thumb aria-label={label} className="dvx-control dvx-choice dvx-slider-thumb block size-3 rounded-full border bg-background" />
  </SliderPrimitive.Root>;
}

export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return <SwitchPrimitive.Root className={cn('dvx-control dvx-choice inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full border-0 bg-[var(--fill-3)] p-[2px] disabled:opacity-50 data-[state=checked]:bg-[var(--accent)]', className)} {...props}>
    <SwitchPrimitive.Thumb className="dvx-switch-thumb block size-[14px] rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/28%)] data-[state=checked]:translate-x-[14px]" />
  </SwitchPrimitive.Root>;
}
