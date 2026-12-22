import { Dialog as DialogPrimitive, HoverCard as HoverCardPrimitive, Popover as PopoverPrimitive, Tooltip as TooltipPrimitive } from 'radix-ui';
import { createContext, useContext, useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from './cn';
import { useI18n } from '../i18n';
import { Button } from './button';
import { copyWithoutUiNotices } from './copySelection';

const PortalContainerContext = createContext<HTMLElement | undefined>(undefined);

export function usePortalContainer(): HTMLElement | undefined {
  return useContext(PortalContainerContext);
}

export function PortalContainerProvider({
  container,
  children,
}: {
  readonly container: HTMLElement;
  readonly children: ReactNode;
}) {
  useEffect(() => {
    container.addEventListener('copy', copyWithoutUiNotices);
    return () => container.removeEventListener('copy', copyWithoutUiNotices);
  }, [container]);
  return <PortalContainerContext.Provider value={container}>{children}</PortalContainerContext.Provider>;
}

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;

export const HoverCard = HoverCardPrimitive.Root;
export const HoverCardTrigger = HoverCardPrimitive.Trigger;

export function HoverCardContent({
  className,
  align = 'start',
  sideOffset = 8,
  ...props
}: ComponentProps<typeof HoverCardPrimitive.Content>) {
  const container = usePortalContainer();
  return (
    <HoverCardPrimitive.Portal container={container}>
      <HoverCardPrimitive.Content
        data-webview-overlay=""
        data-slot="hover-card-content"
        align={align}
        sideOffset={sideOffset}
        collisionPadding={8}
        className={cn(
          'dvx-overlay-surface z-50 max-h-[var(--radix-hover-card-content-available-height)] max-w-[calc(100vw-16px)] overflow-auto rounded-[16px] p-3 text-popover-foreground outline-none',
          className,
        )}
        {...props}
      />
    </HoverCardPrimitive.Portal>
  );
}

export function PopoverContent({
  className,
  align = 'start',
  sideOffset = 4,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Content>) {
  const container = usePortalContainer();
  return (
    <PopoverPrimitive.Portal container={container}>
      <PopoverPrimitive.Content
        data-webview-overlay=""
        data-slot="popover-content"
        data-motion="anchored"
        align={align}
        sideOffset={sideOffset}
        collisionPadding={8}
        className={cn(
          'dvx-overlay-surface v2-popover z-40 max-h-[var(--radix-popover-content-available-height)] max-w-[calc(100vw-16px)] overflow-auto rounded-[16px] p-2 text-popover-foreground outline-none',
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogTitle = DialogPrimitive.Title;
export function DialogDescription(props: ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description data-ui-notice="" {...props} />;
}

export function DialogContent({
  children,
  className,
  closeDisabled = false,
  closeLabel = 'Close',
  centered = false,
  hideClose = false,
  overlayClassName,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & {
  readonly closeDisabled?: boolean;
  readonly closeLabel?: string;
  readonly centered?: boolean;
  readonly hideClose?: boolean;
  readonly overlayClassName?: string;
}) {
  const { t } = useI18n();
  const container = usePortalContainer();
  return (
    <DialogPrimitive.Portal container={container}>
      <DialogPrimitive.Overlay
        data-webview-overlay=""
        data-slot="dialog-overlay"
        className={cn('v2-dialog-overlay fixed inset-0 z-40 bg-black/32 backdrop-blur-[6px]', overlayClassName)}
      />
      <DialogPrimitive.Content
        data-webview-overlay=""
        data-slot="dialog-content"
        className={cn(
          centered
            ? 'dvx-overlay-surface v2-dialog fixed inset-0 z-50 m-auto h-fit max-h-[min(520px,calc(100vh-32px))] w-[min(416px,calc(100vw-24px))] overflow-y-auto rounded-[16px] p-0 text-popover-foreground outline-none'
            : 'dvx-overlay-surface v2-dialog fixed inset-x-2 top-[10%] z-50 mx-auto max-h-[80%] max-w-lg overflow-auto rounded-[16px] p-4 text-popover-foreground outline-none',
          className,
        )}
        {...props}
      >
        {children}
        {hideClose ? null : (
          <DialogClose asChild>
            <Button variant="ghost" size="icon" aria-label={t(closeLabel)} disabled={closeDisabled} className="absolute right-2 top-2">
              <X />
            </Button>
          </DialogClose>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export const TooltipProvider = TooltipPrimitive.Provider;

export function Tooltip({ children, content, disabled = false }: { readonly children: ReactNode; readonly content: string; readonly disabled?: boolean }) {
  const container = usePortalContainer();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  return (
    <TooltipPrimitive.Root open={open && !disabled} onOpenChange={value => setOpen(value && !disabled)}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal container={container}>
        <TooltipPrimitive.Content
          data-slot="tooltip-content"
          sideOffset={5}
          collisionPadding={8}
          className="dvx-overlay-surface z-50 max-w-64 rounded-[10px] px-2.5 py-1 text-xs text-popover-foreground"
        >
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
