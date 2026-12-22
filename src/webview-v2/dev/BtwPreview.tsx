import { useEffect, useMemo, useState } from 'react';
import { MAX_BTW_ENTRIES, type BtwAskMessage, type BtwPrepareMessage, type BtwStopMessage, type SessionBtwState } from '../../shared/protocol/btwProtocol';
import type { ChatPort } from '../host/chatIntent';
import { ChatApp } from '../chat/ChatApp';
import { SideChatSheet } from '../chat/SideChatSheet';
import { useBtwPanel } from '../chat/btw/useBtwPanel';
import { Button } from '../ui/button';

const sample: SessionBtwState = {
  status: 'ready', message: null, pendingQuestion: null,
  entries: [
    {
      id: 'preview-context', state: 'done', message: null,
      question: '> Session ownership remains in the Extension Host.\n\n这句话具体是什么意思？',
      answer: '会话状态由 **Extension Host** 管理。界面只展示它发来的数据，并把你的操作交回去处理。\n\n这样切换视图或重新打开面板时，就不需要由两个地方分别维护同一段对话。',
    },
    {
      id: 'preview-follow-up', state: 'done', message: null,
      question: '那 BTW 会影响主对话吗？',
      answer: '先看一下 BTW 的会话来源。\n\nBTW 使用独立的侧问答会话，不会把这段追问写进主对话。\n\n- 可以继续阅读主对话，同时在这里追问。\n- 回答过程中可以先写下一条问题。\n- 关闭 BTW 仅隐藏面板，重新打开可继续草稿和侧问答。',
      tools: [
        { id: 'preview-read', name: 'Read', kind: 'read', state: 'done', target: 'src/extension/btw/btwSideChat.ts' },
        { id: 'preview-search', name: 'Grep', kind: 'search', state: 'done', target: 'forkSession' },
      ],
      parts: [
        { kind: 'thinking', id: 'thinking-0', text: '用户想确认侧问答是否写回主会话，先找 fork 的创建位置。', active: false, truncated: false, durationMs: 1_800 },
        { kind: 'tool', id: 'preview-read' },
        { kind: 'tool', id: 'preview-search' },
        { kind: 'text', start: 0 },
        { kind: 'thinking', id: 'thinking-1', text: 'fork 独立保存，主会话不会收到这些消息。', active: false, truncated: false, durationMs: 900 },
        { kind: 'text', start: 17 },
      ],
    },
    {
      id: 'preview-streaming', state: 'streaming', message: null, progress: 'tool',
      question: '停止回答时会保留哪些内容？', answer: '',
      tools: [{ id: 'preview-running', name: 'Read', kind: 'read', state: 'running', target: 'src/extension/btw/btwStopState.ts' }],
      parts: [
        { kind: 'thinking', id: 'thinking-0', text: '先看停止状态如何结算。', active: false, truncated: false, durationMs: 600 },
        { kind: 'tool', id: 'preview-running' },
      ],
    },
  ],
};

export function BtwPreview({ port, readOnly = false }: { readonly port: ChatPort; readonly readOnly?: boolean }) {
  const [state, setState] = useState(sample);
  const [blocked, setBlocked] = useState(false);
  const previewPort = useMemo(() => ({ postMessage(message: BtwAskMessage | BtwPrepareMessage | BtwStopMessage) {
    if (message.type === 'btw.ask') setState((current) => ({
      ...current, status: 'ready', entries: [...current.entries, {
        id: `preview-${crypto.randomUUID()}`, question: message.text, modelId: message.modelId,
        images: message.images?.map(({ id, name, mediaType }) => ({ id, name, mediaType })),
        state: 'done' as const, message: null,
        answer: '这是用于检查布局、引用和输入操作的示例回复。真实回答由扩展中的 Droid 提供。',
      }].slice(-MAX_BTW_ENTRIES),
    }));
    if (message.type === 'btw.stop') setState((current) => ({ ...current, pendingQuestion: null,
      entries: current.entries.map((entry) => ({ ...entry, state: 'done' })) }));
  } }), []);
  const btw = useBtwPanel(previewPort, 'btw-preview', { state });
  useEffect(() => { btw.openWithQuote('保持主对话不变，单独解释这里的问题。'); }, [btw.openWithQuote]);
  return <div className="flex h-full min-w-0 flex-col">
    <div data-ui-notice="" className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-1 text-[11px] text-muted-foreground">
      <span>BTW preview · 示例问答，不调用真实 Droid</span>
      <Button size="sm" variant="ghost" onClick={() => { setState(sample); btw.openPanel(); }}>Reset preview</Button>
    </div>
    <div className="v2-chat-layout flex min-h-0 flex-1">
      <div className="min-w-0 flex-1"><ChatApp port={port} /></div>
      {btw.open ? <>
        <div aria-hidden="true" className="v2-btw-backdrop" onClick={btw.dismiss} />
        <SideChatSheet state={state} draft={btw.draft} quotes={btw.quotes} width={btw.width}
          images={btw.images} selectedModel={btw.selectedModel} onModelChange={btw.setChosenModel}
          sending={btw.sending} notice={blocked ? 'Preview only: no question or stop request was sent.' : btw.notice} onDraftChange={btw.setDraft} onQuoteClear={btw.clearQuote}
          onQuoteRemove={btw.removeQuote} onWidthChange={btw.setWidth} onDismiss={btw.dismiss}
          onStop={readOnly ? () => setBlocked(true) : btw.stop} onAsk={readOnly ? () => setBlocked(true) : btw.sendDraft} />
      </> : null}
    </div>
  </div>;
}
