import type { PendingInteraction } from '../../state/store';

/** All pending interactions (permissions, plan review, ask-user) dock over the composer like Tern omp.dock.dialog. */
export function isFooterInteraction(
  interaction: PendingInteraction | undefined,
): boolean {
  return interaction !== undefined;
}
