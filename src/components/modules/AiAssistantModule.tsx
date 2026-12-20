import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Play,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Terminal,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { executeAiCadActions } from '../../cad/aiCommandExecutor';
import { buildModelSummaryText, parseNaturalCadCommand } from '../../cad/aiCommandParser';
import { useParametricStore } from '../../store/useParametricStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { AiCadAction, AiModelId, AiThinkingLevel } from '../../types/ai';
import type { AssistantMessage } from '../../types/workspace';

const CAD_COMMAND_EXAMPLES = [
  'Create a 50 mm cube',
  'Create a sketch on the XY plane',
  'Draw a 20 mm diameter circle',
  'Extrude the sketch by 40 mm',
  'Create a 10 mm hole in the centre',
  'Change the extrusion depth to 60 mm',
  'Generate a front engineering drawing',
  'Calculate the model volume',
  'Create a basic assembly',
  'Explain this CAD model',
  'Find possible manufacturing problems',
];

const ENGINEERING_QUESTIONS = [
  'Suggest spindle RPM and feed rate for roughing 6061-T6 with a 12 mm 4-flute carbide endmill.',
  'Recommend GD&T flatness and concentricity callouts for an axial turbine rotor shaft journal.',
  'Compare Ti-6Al-4V vs 7075-T6 aluminum for a cantilevered aerospace bracket.',
];

export const AiAssistantModule: React.FC = () => {
  const messages = useWorkspaceStore((s) => s.assistantMessages);
  const loading = useWorkspaceStore((s) => s.assistantLoading);
  const aiConfig = useWorkspaceStore((s) => s.aiConfig);
  const aiStatus = useWorkspaceStore((s) => s.aiStatus);
  const setAiConfig = useWorkspaceStore((s) => s.setAiConfig);
  const checkAiStatus = useWorkspaceStore((s) => s.checkAiStatus);
  const sendMessage = useWorkspaceStore((s) => s.sendAssistantMessage);
  const appendAssistantMessage = useWorkspaceStore((s) => s.appendAssistantMessage);
  const markAssistantActionsApplied = useWorkspaceStore((s) => s.markAssistantActionsApplied);
  const clearHistory = useWorkspaceStore((s) => s.clearAssistantHistory);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const project = useWorkspaceStore(
    (s) => s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0],
  );
  const builtBodies = useParametricStore((s) => s.builtBodies);

  const [input, setInput] = useState('');
  const [showConfig, setShowConfig] = useState(false);
  const [applyingMsgId, setApplyingMsgId] = useState<string | null>(null);
  const [dismissedMsgIds, setDismissedMsgIds] = useState<Record<string, boolean>>({});
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void checkAiStatus();
  }, [checkAiStatus]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  const modelSummary = useMemo(
    () => buildModelSummaryText(project, builtBodies),
    [project, builtBodies],
  );

  const lastUserPrompt = useMemo(() => {
    const rev = [...messages].reverse().find((m) => m.role === 'user');
    return rev?.content ?? '';
  }, [messages]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;
    setInput('');
    await sendMessage(text, modelSummary);
  };

  const handleRunLocalParser = (promptText: string, recordUserTurn = true) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    if (recordUserTurn) {
      appendAssistantMessage({
        id: `msg-${Date.now()}-u`,
        role: 'user',
        content: trimmed,
        timestamp: Date.now(),
        contextModule: 'ai-assistant',
      });
    }
    const parsed = parseNaturalCadCommand(trimmed, { project, builtBodies });
    const reply: AssistantMessage = {
      id: `msg-${Date.now()}-local`,
      role: 'assistant',
      content: parsed.summary,
      timestamp: Date.now(),
      contextModule: 'ai-assistant',
      proposedActions: parsed.actions,
      actionsApplied: false,
      source: 'local-parser',
    };
    appendAssistantMessage(reply);
  };

  const handleApplyActions = async (msgId: string, actions: AiCadAction[]) => {
    if (applyingMsgId || actions.length === 0) return;
    setApplyingMsgId(msgId);
    try {
      const logs = await executeAiCadActions(actions);
      markAssistantActionsApplied(msgId, logs.join('\n'));
      pushToast(`Applied ${actions.length} CAD operation${actions.length === 1 ? '' : 's'}.`, 'success');
    } catch (err: unknown) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to execute CAD operation.',
        'warning',
      );
    } finally {
      setApplyingMsgId(null);
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-[var(--tn-bg)] overflow-hidden">
      {/* Header Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--tn-border)] bg-[var(--tn-panel)] px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] text-[var(--tn-highlight)]">
            <Cpu className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-sm font-semibold text-[var(--tn-text)]">
                TurebNex AI Engineering Assistant
              </h1>
              <span
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                  aiStatus?.configured
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    aiStatus?.configured ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                {aiStatus == null
                  ? 'Checking AI Backend...'
                  : aiStatus.configured
                    ? 'Server Gemini Ready'
                    : 'Key Missing (Offline CAD Parser Active)'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--tn-text-subtle)]">
              Active Context: {project.name} · {project.material} · {project.units} ·{' '}
              {builtBodies.length} parametric solid{builtBodies.length === 1 ? '' : 's'} ·{' '}
              {(project.cadObjects ?? []).length} primitive{(project.cadObjects ?? []).length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void checkAiStatus()}
            title="Refresh AI Backend Status"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--tn-border)] px-2.5 text-xs text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Status</span>
          </button>

          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs cursor-pointer ${
              showConfig
                ? 'border-[var(--tn-highlight)] bg-[var(--tn-panel-alt)] text-[var(--tn-text)]'
                : 'border-[var(--tn-border)] text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Model & Safety</span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => void clearHistory()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--tn-border)] px-2.5 text-xs text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible AI Model & Confirmation Configuration */}
      {showConfig && (
        <div className="shrink-0 border-b border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-4 py-3 sm:px-6">
          <div className="mx-auto grid max-w-4xl grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--tn-text-subtle)]">
                Gemini Model (Server-Side)
              </label>
              <select
                value={aiConfig.model}
                onChange={(e) => setAiConfig({ model: e.target.value as AiModelId })}
                className="h-8 w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 text-xs text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none"
              >
                <option value="gemini-helium">Gemini Helium (Fast CAD & Queries)</option>
                <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Deep Reasoning)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--tn-text-subtle)]">
                Thinking Effort
              </label>
              <select
                value={aiConfig.thinkingLevel}
                onChange={(e) => setAiConfig({ thinkingLevel: e.target.value as AiThinkingLevel })}
                className="h-8 w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 text-xs text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none"
              >
                <option value="low">Low (Fastest)</option>
                <option value="medium">Medium (Balanced)</option>
                <option value="high">High (Thorough)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--tn-text-subtle)]">
                CAD Action Confirmation
              </label>
              <select
                value={aiConfig.requireConfirmation}
                onChange={(e) =>
                  setAiConfig({
                    requireConfirmation: e.target.value as 'complex-and-destructive' | 'always',
                  })
                }
                className="h-8 w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2 text-xs text-[var(--tn-text)] focus:border-[var(--tn-highlight)] focus:outline-none"
              >
                <option value="complex-and-destructive">Preview All & Require Explicit Apply</option>
                <option value="always">Strict Confirmation Before Every Step</option>
              </select>
            </div>
          </div>
          <p className="mx-auto mt-2 max-w-4xl text-[11px] text-[var(--tn-text-subtle)]">
            API credentials remain strictly server-side (`GEMINI_API_KEY` in Settings &gt; Secrets). When backend AI is unavailable, all CAD/Sketch/CAM/CAE tools remain usable and local command parsing works offline.
          </p>
        </div>
      )}

      {/* Backend Unconfigured Banner */}
      {aiStatus && !aiStatus.configured && (
        <div className="shrink-0 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-[11px] text-amber-200 sm:px-6">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                Server Gemini API key is not configured in <strong className="font-semibold">Settings &gt; Secrets</strong> (`GEMINI_API_KEY`). Use <strong className="font-semibold">Parse Local CAD</strong> to execute CAD commands offline.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Conversation Area */}
      <div className="tn-scrollbar flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-4xl space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-6 pt-2">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--tn-text)]">
                  Natural-Language CAD Control & Engineering Intelligence
                </h2>
                <p className="mt-1 text-xs text-[var(--tn-text-muted)] leading-relaxed">
                  Issue parametric CAD commands or ask about machining, GD&amp;T, FEA boundary conditions, and DFM. Every geometry command previews structured parameters for your confirmation before modifying the model.
                </p>
              </div>

              <div>
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--tn-text-subtle)]">
                  <Wrench className="h-3.5 w-3.5 text-[var(--tn-highlight)]" />
                  <span>Interactive CAD Commands</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {CAD_COMMAND_EXAMPLES.map((cmd) => (
                    <button
                      key={cmd}
                      type="button"
                      onClick={() => {
                        if (aiStatus?.configured) {
                          void sendMessage(cmd, modelSummary);
                        } else {
                          handleRunLocalParser(cmd, true);
                        }
                      }}
                      className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] px-3 py-2 text-left text-xs text-[var(--tn-text-muted)] hover:border-[var(--tn-highlight)] hover:text-[var(--tn-text)] transition-colors cursor-pointer"
                    >
                      {cmd}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--tn-text-subtle)]">
                  Engineering Advisory Prompts (Requires Server Gemini)
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {ENGINEERING_QUESTIONS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt, modelSummary)}
                      className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] p-3 text-left text-xs text-[var(--tn-text-muted)] leading-relaxed hover:border-[var(--tn-highlight)] hover:text-[var(--tn-text)] transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const actions = msg.proposedActions ?? [];
              const dismissed = Boolean(dismissedMsgIds[msg.id]);

              return (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[90%] sm:max-w-[82%] rounded-lg border px-4 py-3 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'border-[var(--tn-primary)] bg-[var(--tn-primary)] text-[var(--tn-on-primary)]'
                        : msg.error
                          ? 'border-red-500/40 bg-red-500/10 text-[var(--tn-text)]'
                          : 'border-[var(--tn-border)] bg-[var(--tn-panel)] text-[var(--tn-text)]'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-3 text-[10px] font-medium opacity-75">
                      <span>
                        {msg.role === 'user'
                          ? 'Engineer'
                          : msg.error
                            ? 'AI Backend Notice'
                            : msg.source === 'local-parser'
                              ? 'Local CAD Command Parser (Offline)'
                              : 'TurebNex AI (Gemini)'}
                      </span>
                    </div>

                    <div className="whitespace-pre-wrap">{msg.content}</div>

                    {/* Offline Fallback button when backend returns an error */}
                    {msg.error && lastUserPrompt && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-red-500/20 pt-2">
                        <button
                          type="button"
                          onClick={() => handleRunLocalParser(lastUserPrompt, false)}
                          className="inline-flex h-7 items-center gap-1.5 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2.5 text-[11px] font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] cursor-pointer"
                        >
                          <Terminal className="h-3 w-3 text-[var(--tn-highlight)]" />
                          <span>Parse &amp; Preview Locally as CAD Command</span>
                        </button>
                      </div>
                    )}

                    {/* Proposed Structured CAD Operation Plan */}
                    {actions.length > 0 && !dismissed && (
                      <div className="mt-3 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-3">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[var(--tn-text)]">
                            Proposed CAD Operation Plan ({actions.length})
                          </span>
                          {msg.actionsApplied ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Applied
                            </span>
                          ) : (
                            <span className="text-[10px] text-[var(--tn-text-subtle)]">
                              Review parameters before applying
                            </span>
                          )}
                        </div>

                        <div className="space-y-2">
                          {actions.map((act) => (
                            <div
                              key={act.id}
                              className="rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] p-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="font-semibold text-[var(--tn-text)]">
                                  {act.title}
                                </span>
                                <div className="flex items-center gap-1.5 text-[10px]">
                                  <span className="rounded bg-[var(--tn-panel-alt)] px-1.5 py-0.5 font-mono text-[var(--tn-text-muted)]">
                                    {act.kind}
                                  </span>
                                  {act.destructive && (
                                    <span className="rounded bg-red-500/20 px-1.5 py-0.5 font-semibold text-red-300">
                                      DESTRUCTIVE
                                    </span>
                                  )}
                                  {act.complex && !act.destructive && (
                                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-semibold text-amber-300">
                                      COMPLEX
                                    </span>
                                  )}
                                </div>
                              </div>
                              <p className="mt-0.5 text-[11px] text-[var(--tn-text-muted)]">
                                {act.description}
                              </p>
                              {Object.keys(act.params ?? {}).length > 0 && (
                                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 border-t border-[var(--tn-border)] pt-1.5 font-mono text-[10px] text-[var(--tn-text-subtle)]">
                                  {Object.entries(act.params).map(([k, v]) => (
                                    <span key={k}>
                                      {k}: <strong className="text-[var(--tn-text)]">{String(v)}</strong>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>

                        {!msg.actionsApplied && (
                          <div className="mt-2.5 flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setDismissedMsgIds((prev) => ({ ...prev, [msg.id]: true }))
                              }
                              className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tn-border)] px-2.5 text-[11px] text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                              <span>Dismiss</span>
                            </button>
                            <button
                              type="button"
                              disabled={applyingMsgId === msg.id}
                              onClick={() => void handleApplyActions(msg.id, actions)}
                              className="inline-flex h-7 items-center gap-1.5 rounded bg-[var(--tn-primary)] px-3 text-[11px] font-semibold text-[var(--tn-on-primary)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                            >
                              <Play className="h-3 w-3" />
                              <span>
                                {applyingMsgId === msg.id ? 'Applying...' : 'Confirm & Apply'}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {loading && (
            <div className="flex justify-start">
              <div className="rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)] px-4 py-3 text-xs text-[var(--tn-text-muted)]">
                Processing request with {aiConfig.model} ({aiConfig.thinkingLevel} thinking)...
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      {/* Input Composer */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="shrink-0 border-t border-[var(--tn-border)] bg-[var(--tn-panel)] p-3 sm:px-6"
      >
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Command CAD ('Create a 50 mm cube', 'Extrude by 40 mm', 'Find DFM issues') or ask engineering..."
            disabled={loading}
            className="h-10 min-w-[220px] flex-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3.5 text-xs text-[var(--tn-text)] placeholder:text-[var(--tn-text-subtle)] focus:border-[var(--tn-highlight)] focus:outline-none disabled:opacity-60"
          />
          <button
            type="button"
            disabled={loading || !input.trim()}
            onClick={() => {
              const text = input.trim();
              if (!text) return;
              setInput('');
              handleRunLocalParser(text, true);
            }}
            title="Parse & preview CAD command locally without network AI"
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 text-xs font-medium text-[var(--tn-text)] hover:border-[var(--tn-highlight)] disabled:opacity-45 cursor-pointer"
          >
            <Terminal className="h-3.5 w-3.5 text-[var(--tn-highlight)]" />
            <span className="hidden sm:inline">Parse Local CAD</span>
          </button>
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex h-10 items-center gap-1.5 rounded-md bg-[var(--tn-primary)] px-4 text-xs font-semibold text-[var(--tn-on-primary)] hover:opacity-90 disabled:opacity-45 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Ask AI</span>
          </button>
        </div>
      </form>
    </div>
  );
};
