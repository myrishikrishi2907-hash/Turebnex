import type {
  CamGcodeValidationIssue,
  CamMachineSetup,
  CamMoveSegment,
  CamPostOutput,
  CamPostProcessorId,
  CamTool,
} from '../types/cam';

export interface PostProcessorMeta {
  id: CamPostProcessorId;
  label: string;
  controllerFamily: string;
  fileExtension: string;
  description: string;
  supportsCannedCycles: boolean;
  supportsToolChangeM6: boolean;
  caveat?: string;
}

export const POST_PROCESSORS: PostProcessorMeta[] = [
  {
    id: 'fanuc',
    label: 'Fanuc',
    controllerFamily: 'FANUC 0i / 31i / Robodrill',
    fileExtension: 'nc',
    description: 'Standard ISO G-code with O-program number, G43 H# tool length comp, and G81/G83 cycles.',
    supportsCannedCycles: true,
    supportsToolChangeM6: true,
  },
  {
    id: 'haas',
    label: 'Haas',
    controllerFamily: 'Haas NGC / Classic Mill',
    fileExtension: 'nc',
    description: 'Haas-compatible program header, G54-G59, G43 H#, coolant M8/M9, and G81/G83 canned cycles.',
    supportsCannedCycles: true,
    supportsToolChangeM6: true,
  },
  {
    id: 'siemens',
    label: 'Siemens',
    controllerFamily: 'SINUMERIK 840D / 828D',
    fileExtension: 'mpf',
    description: 'Siemens style semicolon comments, SUPA/D1 tool offsets, and CYCLE81/CYCLE83 annotations.',
    supportsCannedCycles: true,
    supportsToolChangeM6: true,
    caveat: 'Verify SINUMERIK D-offset table and CYCLE81/83 modal syntax on your specific control revision.',
  },
  {
    id: 'grbl',
    label: 'GRBL',
    controllerFamily: 'GRBL 1.1 / FluidNC',
    fileExtension: 'gcode',
    description: 'Lightweight G-code subset expanding drill cycles to G0/G1 moves with M0 manual tool changes.',
    supportsCannedCycles: false,
    supportsToolChangeM6: false,
    caveat: 'GRBL does not natively execute M6 auto tool changes or G81/G83 canned cycles; expanded linearly.',
  },
  {
    id: 'linuxcnc',
    label: 'LinuxCNC',
    controllerFamily: 'LinuxCNC / PathPilot',
    fileExtension: 'ngc',
    description: 'RS274NGC dialect with G64 path blending, tool length offsets, and G81/G83 canned cycles.',
    supportsCannedCycles: true,
    supportsToolChangeM6: true,
  },
  {
    id: 'marlin',
    label: 'Marlin',
    controllerFamily: 'Marlin CNC Firmware',
    fileExtension: 'gcode',
    description: 'Semicolon-commented G0/G1 moves using G92 offset notes and M3/M5 spindle controls.',
    supportsCannedCycles: false,
    supportsToolChangeM6: false,
    caveat: 'Marlin is primarily a 3D-printer firmware. Confirm CNC spindle pin safety, G92 offsets, and endstops.',
  },
];

export function getPostMeta(id: CamPostProcessorId): PostProcessorMeta {
  return POST_PROCESSORS.find((p) => p.id === id) ?? POST_PROCESSORS[0];
}

function fmtCoord(mm: number, isInch: boolean): string {
  const val = isInch ? mm / 25.4 : mm;
  const fixed = isInch ? val.toFixed(4) : val.toFixed(3);
  return fixed === '-0.000' || fixed === '-0.0000' ? (isInch ? '0.0000' : '0.000') : fixed;
}

function fmtFeed(mmMin: number, isInch: boolean): string {
  const val = isInch ? mmMin / 25.4 : mmMin;
  return isInch ? val.toFixed(2) : Math.round(val).toString();
}

function wrapComment(text: string, post: CamPostProcessorId): string {
  const clean = text.replace(/[();]/g, ' ').trim();
  if (post === 'siemens' || post === 'marlin') return `; ${clean}`;
  return `(${clean})`;
}

export function generateGcode(
  segments: CamMoveSegment[],
  setup: CamMachineSetup,
  tools: CamTool[],
): CamPostOutput {
  const meta = getPostMeta(setup.postProcessor);
  const { postConfig } = setup;
  const isInch = postConfig.unitMode === 'in';
  const post = setup.postProcessor;
  const lines: string[] = [];
  const warnings: string[] = [];
  const segmentToLine: Record<number, number> = {};
  const lineToSegment: Record<number, number> = {};

  if (meta.caveat) warnings.push(meta.caveat);
  if (setup.machineType === '4-axis-mill' || setup.machineType === '5-axis-mill') {
    warnings.push(
      `Postprocessor currently outputs 3-axis XYZ coordinates only; rotary A/B/C moves for ${setup.machineType} are not yet implemented.`,
    );
  }
  if (setup.machineType === 'cnc-lathe') {
    warnings.push(
      'Lathe turning cycles (G71/G76/G96) are not yet implemented; output is 3-axis milling XYZ.',
    );
  }

  let nCounter = 10;
  const pushLine = (raw: string, segIndex?: number, skipLineNum = false) => {
    let text = raw;
    if (
      postConfig.lineNumbers &&
      !skipLineNum &&
      raw.length > 0 &&
      !raw.startsWith('%') &&
      !raw.startsWith('(') &&
      !raw.startsWith(';')
    ) {
      text = `N${nCounter} ${raw}`;
      nCounter += 10;
    }
    const idx = lines.length;
    lines.push(text);
    if (segIndex !== undefined) {
      segmentToLine[segIndex] = idx;
      lineToSegment[idx] = segIndex;
    }
  };

  // Header
  if (post === 'fanuc' || post === 'haas' || post === 'linuxcnc') {
    pushLine('%', undefined, true);
  }
  if (post === 'fanuc' || post === 'haas') {
    const oNum = String(Math.max(1, Math.min(9999, Math.round(postConfig.programNumber)))).padStart(4, '0');
    pushLine(`O${oNum} ${wrapComment(setup.name || 'TUREBNEX CAM', post)}`, undefined, true);
  }
  if (post === 'siemens') {
    pushLine(`; TurebNex CAM - ${setup.name}`, undefined, true);
  }

  if (postConfig.includeComments) {
    pushLine(wrapComment(`POST: ${meta.label} (${meta.controllerFamily})`, post), undefined, true);
    pushLine(wrapComment('NOT VERIFIED FOR REAL MACHINE - SIMULATE & DRY-RUN FIRST', post), undefined, true);
    pushLine(
      wrapComment(
        `STOCK: ${setup.stock.sizeMm[0].toFixed(1)} x ${setup.stock.sizeMm[1].toFixed(1)} x ${setup.stock.sizeMm[2].toFixed(1)} mm (${setup.stock.material})`,
        post,
      ),
      undefined,
      true,
    );
    pushLine(
      wrapComment(
        `WCS: ${setup.wcs} OFFSET X${setup.workOffsetMm[0]} Y${setup.workOffsetMm[1]} Z${setup.workOffsetMm[2]}`,
        post,
      ),
      undefined,
      true,
    );
  }

  // Safe preamble
  const unitCmd = isInch ? 'G20' : 'G21';
  if (post === 'marlin') {
    pushLine(`${unitCmd} G90`);
    if (postConfig.includeComments) {
      pushLine(wrapComment(`Apply work zero manually at WCS ${setup.wcs}`, post), undefined, true);
    }
    pushLine('G92 X0 Y0 Z0');
  } else if (post === 'grbl') {
    pushLine(`${unitCmd} G90 G17 G94`);
    pushLine(`${setup.wcs}`);
  } else if (post === 'siemens') {
    pushLine(`${unitCmd} G90 G17 G40 G64`);
    pushLine(`${setup.wcs}`);
  } else if (post === 'linuxcnc') {
    pushLine(`${unitCmd} G90 G17 G40 G49 G80 G64 P0.05`);
    pushLine(`${setup.wcs}`);
  } else {
    pushLine(`${unitCmd} G90 G17 G40 G49 G80 G94`);
    pushLine(`${setup.wcs}`);
  }

  const toolMap = new Map(tools.map((t) => [t.id, t]));
  let activeToolId: string | null = null;
  let lastOpId: string | null = null;
  let lastMotion: 'G0' | 'G1' | null = null;
  let lastFeed = -1;
  let spindleOn = false;

  const coolantCmd =
    postConfig.coolant === 'flood' ? 'M8' : postConfig.coolant === 'mist' ? 'M7' : null;

  for (const seg of segments) {
    if (seg.opId !== lastOpId) {
      lastOpId = seg.opId;
      if (postConfig.includeComments) {
        pushLine('', undefined, true);
        pushLine(wrapComment(`OPERATION: ${seg.opName}`, post), undefined, true);
      }
    }

    if (seg.kind === 'tool-change') {
      const tool = toolMap.get(seg.toolId);
      if (spindleOn) {
        pushLine(coolantCmd ? 'M9' : 'M5');
        if (coolantCmd) pushLine('M5');
        spindleOn = false;
      }
      if (postConfig.includeComments && tool) {
        pushLine(
          wrapComment(
            `T${tool.number} ${tool.name} D=${tool.diameterMm.toFixed(2)}mm FL=${tool.fluteLengthMm.toFixed(1)}mm`,
            post,
          ),
          undefined,
          true,
        );
      }
      if (post === 'fanuc' || post === 'haas' || post === 'linuxcnc') {
        pushLine('G91 G28 Z0');
        pushLine('G90');
        pushLine(`T${seg.toolNumber} M6`, seg.index);
        pushLine(`G43 H${seg.toolNumber} Z${fmtCoord(setup.safeHeights.clearanceMm, isInch)}`);
      } else if (post === 'siemens') {
        pushLine(`T${seg.toolNumber} M6 D1`, seg.index);
      } else if (post === 'grbl') {
        pushLine(`G0 Z${fmtCoord(setup.safeHeights.clearanceMm, isInch)}`);
        pushLine(`M0 ${wrapComment(`CHANGE TO T${seg.toolNumber}`, post)}`, seg.index);
      } else {
        pushLine(`G0 Z${fmtCoord(setup.safeHeights.clearanceMm, isInch)}`);
        pushLine(`M0 ${wrapComment(`MANUAL TOOL CHANGE T${seg.toolNumber}`, post)}`, seg.index);
      }
      activeToolId = seg.toolId;
      lastMotion = null;
      lastFeed = -1;
      continue;
    }

    if (seg.kind === 'spindle') {
      const tool = toolMap.get(seg.toolId ?? activeToolId ?? '');
      const dir = tool?.direction === 'ccw' ? 'M4' : 'M3';
      const rpm = Math.max(0, Math.round(seg.spindleRpm));
      pushLine(`S${rpm} ${dir}`, seg.index);
      if (coolantCmd && post !== 'marlin') {
        pushLine(coolantCmd);
      }
      spindleOn = true;
      continue;
    }

    const tx = fmtCoord(seg.to[0], isInch);
    const ty = fmtCoord(seg.to[1], isInch);
    const tz = fmtCoord(seg.to[2], isInch);

    if (seg.kind === 'rapid') {
      const modal = lastMotion === 'G0' && post !== 'marlin' ? '' : 'G0 ';
      pushLine(`${modal}X${tx} Y${ty} Z${tz}`, seg.index);
      lastMotion = 'G0';
    } else {
      const modal = lastMotion === 'G1' && post !== 'marlin' ? '' : 'G1 ';
      const fVal = Math.max(1, seg.feedMmMin);
      const feedPart = Math.abs(fVal - lastFeed) > 0.5 || post === 'marlin' ? ` F${fmtFeed(fVal, isInch)}` : '';
      const commentPart =
        postConfig.includeComments && seg.comment && (seg.kind === 'entry' || seg.kind === 'exit')
          ? ` ${wrapComment(seg.comment, post)}`
          : '';
      pushLine(`${modal}X${tx} Y${ty} Z${tz}${feedPart}${commentPart}`, seg.index);
      lastMotion = 'G1';
      lastFeed = fVal;
    }
  }

  // Footer
  if (postConfig.includeComments) pushLine('', undefined, true);
  pushLine(`G0 Z${fmtCoord(setup.safeHeights.clearanceMm, isInch)}`);
  if (coolantCmd && post !== 'marlin') pushLine('M9');
  pushLine('M5');
  if (post === 'fanuc' || post === 'haas' || post === 'linuxcnc') {
    pushLine('G91 G28 Z0');
    pushLine('G28 X0 Y0');
    pushLine('G90');
    pushLine('M30');
    pushLine('%', undefined, true);
  } else if (post === 'siemens') {
    pushLine('G75 Z1=0');
    pushLine('M30');
  } else if (post === 'grbl') {
    pushLine('G0 X0 Y0');
    pushLine('M30');
  } else {
    pushLine('M84');
  }

  const code = lines.join('\n');
  return {
    postProcessor: post,
    fileExtension: meta.fileExtension,
    code,
    lines,
    segmentToLine,
    lineToSegment,
    warnings,
  };
}

export function validateGcode(
  code: string,
  setup: CamMachineSetup,
): CamGcodeValidationIssue[] {
  const issues: CamGcodeValidationIssue[] = [];
  const rawLines = code.split(/\r?\n/);
  const isInch = setup.postConfig.unitMode === 'in';
  const scaleToMm = isInch ? 25.4 : 1;

  let currentMotion: 'G0' | 'G1' | 'G2' | 'G3' | null = null;
  let currentFeed = 0;
  let activeRpm = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const lineNum = i + 1;
    const line = rawLines[i].trim();
    if (!line || line === '%' || line.startsWith(';')) continue;

    // Check unbalanced parentheses comments
    const openCount = (line.match(/\(/g) ?? []).length;
    const closeCount = (line.match(/\)/g) ?? []).length;
    if (openCount !== closeCount) {
      issues.push({
        lineNumber: lineNum,
        severity: 'error',
        message: 'Unbalanced comment parentheses.',
      });
    }

    // Strip comments for token check
    const stripped = line.replace(/\([^)]*\)/g, '').split(';')[0].trim().toUpperCase();
    if (!stripped) continue;

    const tokens = stripped.split(/\s+/);
    let hasMove = false;
    let hasFeed = false;

    for (const tok of tokens) {
      if (!/^[A-Z][-+]?\d*\.?\d*$/.test(tok)) {
        issues.push({
          lineNumber: lineNum,
          severity: 'warning',
          message: `Unrecognized word syntax "${tok}".`,
        });
        continue;
      }
      const letter = tok[0];
      const num = parseFloat(tok.slice(1));
      if (!Number.isFinite(num)) {
        issues.push({
          lineNumber: lineNum,
          severity: 'error',
          message: `Missing numeric value on word "${tok}".`,
        });
        continue;
      }

      if (letter === 'G') {
        if (num === 0) currentMotion = 'G0';
        else if (num === 1) currentMotion = 'G1';
        else if (num === 2) currentMotion = 'G2';
        else if (num === 3) currentMotion = 'G3';
      } else if (letter === 'F') {
        hasFeed = true;
        currentFeed = num * scaleToMm;
        if (currentFeed <= 0) {
          issues.push({ lineNumber: lineNum, severity: 'error', message: 'Feed rate must be > 0.' });
        } else if (currentFeed > setup.maxFeedMmMin) {
          issues.push({
            lineNumber: lineNum,
            severity: 'warning',
            message: `Feed F${Math.round(currentFeed)} exceeds machine max (${setup.maxFeedMmMin} mm/min).`,
          });
        }
      } else if (letter === 'S') {
        activeRpm = num;
        if (activeRpm > setup.maxRpm) {
          issues.push({
            lineNumber: lineNum,
            severity: 'warning',
            message: `Spindle S${Math.round(activeRpm)} exceeds machine max (${setup.maxRpm} RPM).`,
          });
        }
      } else if (letter === 'X' || letter === 'Y' || letter === 'Z') {
        hasMove = true;
        const axisIdx = letter === 'X' ? 0 : letter === 'Y' ? 1 : 2;
        const machineCoord = num * scaleToMm + setup.workOffsetMm[axisIdx];
        if (
          machineCoord < setup.travelMinMm[axisIdx] - 0.01 ||
          machineCoord > setup.travelMaxMm[axisIdx] + 0.01
        ) {
          issues.push({
            lineNumber: lineNum,
            severity: 'error',
            message: `${letter} machine coordinate (${machineCoord.toFixed(1)} mm) exceeds travel limits [${setup.travelMinMm[axisIdx]}, ${setup.travelMaxMm[axisIdx]}].`,
          });
        }
      }
    }

    if (hasMove && (currentMotion === 'G1' || currentMotion === 'G2' || currentMotion === 'G3')) {
      if (!hasFeed && currentFeed <= 0) {
        issues.push({
          lineNumber: lineNum,
          severity: 'error',
          message: `Cutting move (${currentMotion}) issued with no active feed rate (F).`,
        });
      }
    }
  }

  return issues;
}
