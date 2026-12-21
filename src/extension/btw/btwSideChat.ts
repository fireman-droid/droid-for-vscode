import type { BtwAnswerEvent, BtwPromptOptions } from '../../runtime/btw/BtwSidecar';
import { ModelAvailabilityError } from '../models/DisabledModelsStore';
import {
  EMPTY_SESSION_BTW_STATE,
  type SessionBtwState,
  type BtwAskOptions,
} from '../../shared/protocol/btwProtocol';
import {
  appendBtwAnswerDelta,
  applyBtwThinking,
  applyBtwTool,
  appendBtwQuestion,
  completeBtwEntry,
  failBtwEntry,
  setBtwEntryProgress,
  setBtwPendingQuestion,
  setBtwStatus,
} from './btwCardState';

/**
 * Host-side driver of the `/btw` side-chat card
 * (side-question-design.md §5.2–5.3).
 *
 * Owns the hidden-fork sidecar lifecycle and the bounded card
 * projection; `ChatController` only routes `btw.ask`/`btw.dismiss`
 * into it, mirrors emitted card states onto the Bridge, and calls
 * `reset()` when the bound session changes. Panel visibility does not
 * affect the fork or entries.
 * The fork session id never leaves this module, so no session list
 * or transcript can surface it.
 */

/** Sidecar surface consumed here; `BtwSidecar` satisfies it. */
export interface BtwSideChatSidecar {
  ask(text: string, options?: BtwPromptOptions): AsyncGenerator<BtwAnswerEvent, void>;
  /** Optional: interrupts the streaming answer (side-pane Stop). */
  interrupt?(): Promise<void>;
  dispose(): Promise<void>;
}

export type BtwSidecarFactory = (
  cwd: string,
  mainSessionId: string,
) => Promise<BtwSideChatSidecar>;

const BTW_START_FAILED_MESSAGE =
  'The side chat could not start. Retry, or ask in the main chat.';
const BTW_ANSWER_FAILED_MESSAGE = 'Droid could not answer this side question.';
const BTW_STOP_FAILED_MESSAGE = 'Stopping the side answer could not be confirmed. Try Stop again.';
const BTW_PREPARE_TIMEOUT_MS = 90_000;
/**
 * Delta coalescing cadence: the card is a whole-state projection, so
 * per-token emits would resend the growing answer on every delta.
 */
const BTW_EMIT_INTERVAL_MS = 50;

export class BtwSideChat {
  private state: SessionBtwState = EMPTY_SESSION_BTW_STATE;
  private sidecar: BtwSideChatSidecar | null = null;
  private sidecarPreparation: Promise<BtwSideChatSidecar | null> | null = null;
  /** Bound main session; asks for other sessions are stale. */
  private boundSessionId: string | null = null;
  /** Bumped by every teardown; async continuations check it. */
  private generation = 0;
  private asking = false;
  private pendingRequest: { text: string; options: BtwAskOptions } | null = null;
  /** A user-initiated Stop is in flight for the current entry. */
  private stopping = false;
  private entryCounter = 0;
  private emitTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly createSidecar: BtwSidecarFactory,
    private readonly emit: (sessionId: string, btw: SessionBtwState) => void,
    private readonly resolveEnabledModel?: (modelId: string | undefined) => Promise<string | undefined>,
  ) {}

  /** Prepares the hidden fork as soon as the side pane opens. */
  async handlePrepare(cwd: string, mainSessionId: string): Promise<void> {
    this.bindSession(mainSessionId);
    await this.ensureSidecar(cwd, mainSessionId, this.generation);
  }

  /**
   * Streams one side question. While it runs, the latest overlapping
   * ask occupies the card's one-item pending slot and is dispatched
   * automatically after the current answer settles.
   */
  async handleAsk(cwd: string, mainSessionId: string, text: string, options: BtwAskOptions = {}): Promise<void> {
    if (this.asking) {
      if (this.boundSessionId === mainSessionId) {
        this.pendingRequest = { text, options };
        this.setState(setBtwPendingQuestion(this.state, text, options), true);
      }
      return;
    }
    this.bindSession(mainSessionId);
    const generation = this.generation;
    this.asking = true;
    try {
      let question = text;
      let questionOptions = options;
      let entryId = `btw-${(this.entryCounter += 1)}`;
      this.setState(appendBtwQuestion(this.state, entryId, question, questionOptions), true);
      const sidecar = await this.ensureSidecar(cwd, mainSessionId, generation);
      if (this.generation !== generation) {
        return;
      }
      if (sidecar === null) {
        this.pendingRequest = null;
        this.setState(
          this.stopping
            ? completeBtwEntry(this.state, entryId, true)
            : failBtwEntry(this.state, entryId, BTW_START_FAILED_MESSAGE),
          true,
        );
        return;
      }
      while (this.generation === generation) {
        let settled = false;
        try {
          // Stop can arrive while the fork is preparing, before any
          // question has been dispatched to the sidecar.
          const modelId = await this.resolveEnabledModel?.(questionOptions.modelId) ?? questionOptions.modelId;
          if (this.generation !== generation) return;
          if (!this.stopping) {
            for await (const event of sidecar.ask(question, {
              ...(modelId === undefined ? {} : { modelId }),
              ...(questionOptions.reasoningEffort === undefined ? {} : { reasoningEffort: questionOptions.reasoningEffort }),
              ...(questionOptions.images?.length ? { images: questionOptions.images.map((image) => ({
                type: 'base64' as const, mediaType: image.mediaType, data: image.dataBase64,
              })) } : {}),
            })) {
              if (this.generation !== generation) {
                return;
              }
              if (event.kind === 'delta') {
                this.setState(appendBtwAnswerDelta(this.state, entryId, event.text), false);
                continue;
              }
              if (event.kind === 'thinking') {
                this.setState(applyBtwThinking(this.state, entryId, event), false);
                continue;
              }
              if (event.kind === 'progress') {
                this.setState(setBtwEntryProgress(this.state, entryId, event.progress), false);
                continue;
              }
              if (event.kind === 'tool') {
                this.setState(applyBtwTool(this.state, entryId, event.tool), false);
                continue;
              }
              if (event.kind === 'done' || (this.stopping && !event.connectionLost)) {
                // Stop preserves whatever partial answer arrived.
                this.setState(completeBtwEntry(this.state, entryId, this.stopping), true);
              } else {
                this.setState(failBtwEntry(this.state, entryId, event.message), true);
              }
              settled = true;
              break;
            }
          }
          if (!settled && this.generation === generation) {
            this.setState(completeBtwEntry(this.state, entryId, this.stopping), true);
          }
        } catch (error) {
          if (this.generation === generation) {
            this.setState(
              this.stopping && error instanceof Error && error.name === 'AbortError'
                ? completeBtwEntry(this.state, entryId, true)
                : failBtwEntry(this.state, entryId, error instanceof ModelAvailabilityError ? error.message : BTW_ANSWER_FAILED_MESSAGE),
              true,
            );
          }
        }
        if (this.generation !== generation) {
          return;
        }
        if (this.state.message === BTW_STOP_FAILED_MESSAGE) {
          this.setState({ ...this.state, message: null }, true);
        }
        this.stopping = false;
        const pending = this.pendingRequest;
        if (pending === null) {
          return;
        }
        // Clear without an intermediate emit: appending the next
        // streaming entry publishes the consumed slot atomically.
        this.state = setBtwPendingQuestion(this.state, null);
        this.pendingRequest = null;
        question = pending.text;
        questionOptions = pending.options;
        entryId = `btw-${(this.entryCounter += 1)}`;
        this.setState(appendBtwQuestion(this.state, entryId, question, questionOptions), true);
      }
    } finally {
      if (this.generation === generation) {
        this.asking = false;
        this.stopping = false;
      }
    }
  }

  /**
   * Stops the streaming answer (side-pane Stop). The interrupted turn
   * still terminates through its own event stream, which settles the
   * entry with whatever partial answer arrived.
   */
  handleStop(sessionId: string): void {
    const sidecar = this.sidecar;
    if (
      this.boundSessionId !== sessionId ||
      !this.asking ||
      this.stopping ||
      (sidecar !== null && sidecar.interrupt === undefined)
    ) {
      return;
    }
    this.stopping = true;
    this.pendingRequest = null;
    let state = setBtwPendingQuestion(this.state, null);
    if (state.message === BTW_STOP_FAILED_MESSAGE) state = { ...state, message: null };
    if (sidecar === null) {
      const preparing = state.entries.find((entry) => entry.state === 'streaming');
      if (preparing !== undefined) {
        state = completeBtwEntry(state, preparing.id, true);
      }
    }
    this.setState(state, true);
    const generation = this.generation;
    const entryId = state.entries.find((entry) => entry.state === 'streaming')?.id;
    void sidecar?.interrupt?.().catch(() => {
      if (this.generation !== generation || this.sidecar !== sidecar ||
        !this.state.entries.some((entry) => entry.id === entryId && entry.state === 'streaming')) return;
      this.stopping = false;
      this.setState({ ...this.state, message: BTW_STOP_FAILED_MESSAGE }, true);
    });
  }

  /** Explicit discard request; merely hiding the panel does not call this. */
  handleDismiss(sessionId: string): void {
    if (this.boundSessionId === sessionId) {
      this.teardown();
    }
  }

  isBusy(): boolean {
    return this.asking || this.stopping || this.sidecarPreparation !== null;
  }

  /** Session binding changed or the host is going away. */
  reset(): void {
    this.teardown();
  }

  private teardown(): void {
    this.generation += 1;
    if (this.emitTimer !== null) {
      clearTimeout(this.emitTimer);
      this.emitTimer = null;
    }
    const sidecar = this.sidecar;
    this.sidecar = null;
    // A new conversation must not wait for the discarded fork's preparation.
    // Its generation check still disposes the old fork if it finishes later.
    this.sidecarPreparation = null;
    this.boundSessionId = null;
    this.state = EMPTY_SESSION_BTW_STATE;
    this.asking = false;
    this.pendingRequest = null;
    this.stopping = false;
    if (sidecar !== null) {
      // Best-effort: the fork and its subprocess die with the close.
      void sidecar.dispose().catch(() => undefined);
    }
  }

  private bindSession(mainSessionId: string): void {
    if (this.boundSessionId !== mainSessionId) {
      this.teardown();
      this.boundSessionId = mainSessionId;
    }
  }

  private async ensureSidecar(
    cwd: string,
    mainSessionId: string,
    generation: number,
  ): Promise<BtwSideChatSidecar | null> {
    if (this.sidecar !== null) {
      return this.sidecar;
    }
    if (this.sidecarPreparation !== null) {
      const prepared = await this.sidecarPreparation;
      if (prepared !== null || this.generation !== generation) {
        return prepared;
      }
      return this.ensureSidecar(cwd, mainSessionId, generation);
    }
    this.setState(setBtwStatus(this.state, 'forking'), true);
    const preparation = (async (): Promise<BtwSideChatSidecar | null> => {
      let sidecar: BtwSideChatSidecar;
      try {
        sidecar = await this.createSidecarBeforeTimeout(cwd, mainSessionId);
      } catch {
        if (this.generation === generation) {
          this.setState(
            setBtwStatus(
              setBtwPendingQuestion(this.state, null),
              'error',
              BTW_START_FAILED_MESSAGE,
            ),
            true,
          );
        }
        return null;
      }
      if (this.generation !== generation) {
        void sidecar.dispose().catch(() => undefined);
        return null;
      }
      this.sidecar = sidecar;
      this.setState(setBtwStatus(this.state, 'ready'), true);
      return sidecar;
    })();
    this.sidecarPreparation = preparation;
    try {
      return await preparation;
    } finally {
      if (this.sidecarPreparation === preparation) {
        this.sidecarPreparation = null;
      }
    }
  }

  private async createSidecarBeforeTimeout(
    cwd: string,
    mainSessionId: string,
  ): Promise<BtwSideChatSidecar> {
    const pending = this.createSidecar(cwd, mainSessionId);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), BTW_PREPARE_TIMEOUT_MS);
    });
    try {
      const sidecar = await Promise.race([pending, timeout]);
      if (sidecar === null) {
        // A fork that finishes after the host gave up still owns a daemon
        // session and local analysis server, so release it on arrival.
        void pending.then(
          (late) => late.dispose().catch(() => undefined),
          () => undefined,
        );
        throw new Error('Side chat preparation timed out.');
      }
      return sidecar;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  /**
   * Applies one card transition. Terminal transitions flush
   * immediately; streaming deltas coalesce on a short timer so the
   * growing answer is not resent per token.
   */
  private setState(next: SessionBtwState, urgent: boolean): void {
    if (next === this.state) {
      return;
    }
    const { stopping: _stopping, ...rest } = next;
    this.state = this.stopping && next.entries.some(entry => entry.state === 'streaming')
      ? { ...rest, stopping: true } : rest;
    if (urgent) {
      this.flush();
      return;
    }
    this.emitTimer ??= setTimeout(() => {
      this.emitTimer = null;
      this.flush();
    }, BTW_EMIT_INTERVAL_MS);
  }

  private flush(): void {
    if (this.emitTimer !== null) {
      clearTimeout(this.emitTimer);
      this.emitTimer = null;
    }
    if (this.boundSessionId !== null) {
      this.emit(this.boundSessionId, this.state);
    }
  }
}
