import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Edit3, Eye, RefreshCw } from 'lucide-react';
import { validateGcode } from '../../cad/camPostProcessors';
import type { CamMachineSetup, CamPostOutput } from '../../types/cam';

function renderHighlightedLine(line: string): React.ReactNode {
  const trimmed = line.trim();
  if (!trimmed) return <span>&nbsp;</span>;
  if (trimmed.startsWith(';') || trimmed === '%') {
    return <span className="text-slate-500">{line}</span>;
  }

  // Split inline parenthesized comments cleanly
  const parts = line.split(/(\([^)]*\)|;.*$)/g);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('(') || part.startsWith(';')) {
      return (
        <span key={idx} className="text-slate-500">
          {part}
        </span>
      );
    }
    const tokens = part.split(/(\s+)/);
    return tokens.map((tok, tIdx) => {
      if (/^\s+$/.test(tok)) return tok;
      if (/^N\d+$/i.test(tok)) return <span key={`${idx}-${tIdx}`} className="text-slate-500">{tok}</span>;
      if (/^O\d+$/i.test(tok)) return <span key={`${idx}-${tIdx}`} className="text-purple-400 font-semibold">{tok}</span>;
      if (/^G0+$/i.test(tok)) return <span key={`${idx}-${tIdx}`} className="text-amber-400 font-semibold">{tok}</span>;
      if (/^G\d+/i.test(tok)) return <span key={`${idx}-${tIdx}`} className="text-sky-400 font-semibold">{tok}</span>;
      if (/^M\d+/i.test(tok)) return <span key={`${idx}-${tIdx}`} className="text-rose-400 font-semibold">{tok}</span>;
      if (/^T\d+/i.test(tok) || /^H\d+/i.test(tok) || /^D\d+/i.test(tok)) {
        return <span key={`${idx}-${tIdx}`} className="text-emerald-400 font-semibold">{tok}</span>;
      }
      if (/^[SF][-+.\d]+/i.test(tok)) {
        return <span key={`${idx}-${tIdx}`} className="text-fuchsia-300">{tok}</span>;
      }
      if (/^[XYZIJKR][-+.\d]+/i.test(tok)) {
        return <span key={`${idx}-${tIdx}`} className="text-[var(--tn-text)]">{tok}</span>;
      }
      return <span key={`${idx}-${tIdx}`}>{tok}</span>;
    });
  });
}

interface GCodeEditorProps {
  postOutput: CamPostOutput;
  setup: CamMachineSetup;
  customCode: string | null;
  onChangeCustomCode: (next: string | null) => void;
  activeSegmentIndex: number;
  onJumpToSegment: (segIndex: number) => void;
  onDownload: (code: string, ext: string) => void;
}

export const GCodeEditor: React.FC<GCodeEditorProps> = ({
  postOutput,
  setup,
  customCode,
  onChangeCustomCode,
  activeSegmentIndex,
  onJumpToSegment,
  onDownload,
}) => {
  const [editMode, setEditMode] = useState(false);
  const effectiveCode = customCode ?? postOutput.code;
  const effectiveLines = useMemo(() => effectiveCode.split(/\r?\n/), [effectiveCode]);
  const validationIssues = useMemo(
    () => validateGcode(effectiveCode, setup),
    [effectiveCode, setup],
  );

  const issueByLine = useMemo(() => {
    const map = new Map<number, typeof validationIssues[number]>();
    for (const iss of validationIssues) {
      const prev = map.get(iss.lineNumber);
      if (!prev || (iss.severity === 'error' && prev.severity !== 'error')) {
        map.set(iss.lineNumber, iss);
      }
    }
    return map;
  }, [validationIssues]);

  const activeLineIdx = customCode === null ? postOutput.segmentToLine[activeSegmentIndex] : undefined;
  const errCount = validationIssues.filter((i) => i.severity === 'error').length;
  const warnCount = validationIssues.filter((i) => i.severity === 'warning').length;

  return (
    <div className="flex h-full flex-col min-h-0">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2.5 py-1.5">
        <div className="flex items-center gap-1.5 text-[10px] font-mono-tech">
          {errCount === 0 && warnCount === 0 ? (
            <span className="inline-flex items-center gap-1 text-emerald-400">
              <CheckCircle2 className="h-3 w-3" /> Valid syntax
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-amber-400">
              <AlertTriangle className="h-3 w-3" /> {errCount} err · {warnCount} warn
            </span>
          )}
          <span className="text-[var(--tn-text-subtle)]">· {effectiveLines.length} lines</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setEditMode((v) => !v)}
            className={`inline-flex h-6 items-center gap-1 rounded border px-1.5 text-[10px] font-medium cursor-pointer ${
              editMode
                ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)] text-[var(--tn-highlight)]'
                : 'border-[var(--tn-border)] text-[var(--tn-text-muted)] hover:text-[var(--tn-text)]'
            }`}
          >
            {editMode ? <Eye className="h-3 w-3" /> : <Edit3 className="h-3 w-3" />}
            <span>{editMode ? 'Inspect' : 'Edit'}</span>
          </button>
          {customCode !== null && (
            <button
              type="button"
              onClick={() => onChangeCustomCode(null)}
              title="Discard manual edits and sync with regenerated toolpath"
              className="inline-flex h-6 items-center gap-1 rounded border border-[var(--tn-border)] px-1.5 text-[10px] text-[var(--tn-text-muted)] hover:text-[var(--tn-text)] cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Sync</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onDownload(effectiveCode, postOutput.fileExtension)}
            className="inline-flex h-6 items-center gap-1 rounded bg-[var(--tn-primary)] px-2 text-[10px] font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
          >
            <Download className="h-3 w-3" />
            <span>.{postOutput.fileExtension}</span>
          </button>
        </div>
      </div>

      {/* Editor or Highlighted Line-Synced Viewer */}
      {editMode ? (
        <textarea
          value={effectiveCode}
          onChange={(e) => onChangeCustomCode(e.target.value)}
          spellCheck={false}
          aria-label="G-code editor"
          className="tn-scrollbar flex-1 resize-none bg-[var(--tn-background)] p-2.5 font-mono-tech text-[11px] leading-5 text-[var(--tn-text)] outline-none"
        />
      ) : (
        <div className="tn-scrollbar flex-1 overflow-auto bg-[var(--tn-background)] font-mono-tech text-[11px] leading-5">
          {effectiveLines.map((line, idx) => {
            const linkedSeg = customCode === null ? postOutput.lineToSegment[idx] : undefined;
            const isActive = activeLineIdx === idx;
            const issue = issueByLine.get(idx + 1);
            return (
              <div
                key={idx}
                onClick={() => {
                  if (linkedSeg !== undefined) onJumpToSegment(linkedSeg);
                }}
                title={
                  issue
                    ? issue.message
                    : linkedSeg !== undefined
                      ? 'Click to jump 3D simulation to this toolpath move'
                      : undefined
                }
                className={`flex gap-2 px-2 ${
                  linkedSeg !== undefined ? 'cursor-pointer hover:bg-[var(--tn-surface-hover)]' : ''
                } ${
                  isActive
                    ? 'bg-[var(--tn-surface-active)] ring-1 ring-inset ring-[var(--tn-highlight)]'
                    : issue?.severity === 'error'
                      ? 'bg-red-950/35'
                      : ''
                }`}
              >
                <span className="w-8 shrink-0 select-none text-right text-[10px] text-[var(--tn-text-subtle)]">
                  {idx + 1}
                </span>
                <span className="whitespace-pre flex-1">{renderHighlightedLine(line)}</span>
                {issue && (
                  <AlertTriangle
                    className={`mt-1 h-3 w-3 shrink-0 ${
                      issue.severity === 'error' ? 'text-red-400' : 'text-amber-400'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Validation summary footer */}
      {validationIssues.length > 0 && (
        <div className="tn-scrollbar max-h-24 overflow-y-auto border-t border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2.5 py-1.5 space-y-1">
          {validationIssues.slice(0, 6).map((iss, i) => (
            <div key={i} className="flex items-start gap-1.5 text-[10px]">
              <span
                className={`font-mono-tech shrink-0 ${
                  iss.severity === 'error' ? 'text-red-400' : 'text-amber-400'
                }`}
              >
                L{iss.lineNumber}
              </span>
              <span className="text-[var(--tn-text-muted)]">{iss.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
