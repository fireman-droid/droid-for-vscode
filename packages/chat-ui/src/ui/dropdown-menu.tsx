import { DropdownMenu as MenuPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from './cn';
import { usePortalContainer } from './overlays';

export const DropdownMenu = MenuPrimitive.Root;
export const DropdownMenuTrigger = MenuPrimitive.Trigger;
export const DropdownMenuRadioGroup = MenuPrimitive.RadioGroup;
export function DropdownMenuRadioItem({ className, ...props }: ComponentProps<typeof MenuPrimitive.RadioItem>) {
  return <MenuPrimitive.RadioItem className={cn('dvx-menu-item flex select-none items-center gap-1.5 rounded-[7px] px-2 py-1.5 text-xs data-[disabled]:pointer-events-none data-[disabled]:opacity-45', className)} {...props} />;
}
export const DropdownMenuItemIndicator = MenuPrimitive.ItemIndicator;
export const DropdownMenuSub = MenuPrimitive.Sub;
export function DropdownMenuSubTrigger({ className, ...props }: ComponentProps<typeof MenuPrimitive.SubTrigger>) {
  return <MenuPrimitive.SubTrigger className={cn('dvx-menu-item flex select-none items-center gap-1.5 rounded-[7px] px-2 py-1.5 text-xs data-[disabled]:pointer-events-none data-[disabled]:opacity-45', className)} {...props} />;
}
export function DropdownMenuSubContent({ className, sideOffset = 4, ...props }: ComponentProps<typeof MenuPrimitive.SubContent>) {
  const container = usePortalContainer();
  return <MenuPrimitive.Portal container={container}>
    <MenuPrimitive.SubContent data-webview-overlay="" data-slot="dropdown-menu-content" data-motion="anchored" sideOffset={sideOffset} collisionPadding={8}
      className={cn('dvx-overlay-surface z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] max-w-[calc(100vw-16px)] overflow-auto rounded-[12px] border border-[var(--glass-edge,var(--panel-edge))] p-1.5 text-popover-foreground outline-none', className)} {...props} />
  </MenuPrimitive.Portal>;
}
export function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof MenuPrimitive.Separator>) {
  return <MenuPrimitive.Separator className={cn('my-1 h-px bg-[var(--hairline,var(--edge))]', className)} {...props} />;
}
export function DropdownMenuContent({ align = 'end', className, sideOffset = 4, ...props }: ComponentProps<typeof MenuPrimitive.Content>) {
  const container = usePortalContainer();
  return <MenuPrimitive.Portal container={container}>
    <MenuPrimitive.Content data-webview-overlay="" data-slot="dropdown-menu-content" data-motion="anchored" align={align} sideOffset={sideOffset} collisionPadding={8}
      className={cn('dvx-overlay-surface z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] max-w-[calc(100vw-16px)] overflow-auto rounded-[12px] border border-[var(--glass-edge,var(--panel-edge))] p-1.5 text-popover-foreground outline-none', className)} {...props} />
  </MenuPrimitive.Portal>;
}
export function DropdownMenuItem({ className, ...props }: ComponentProps<typeof MenuPrimitive.Item>) {
  return <MenuPrimitive.Item className={cn('dvx-menu-item flex select-none items-center gap-1.5 rounded-[7px] px-2 py-1.5 text-xs data-[disabled]:pointer-events-none data-[disabled]:opacity-45', className)} {...props} />;
}
