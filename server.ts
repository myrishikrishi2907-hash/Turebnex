import 'dotenv/config';
import express from 'express';
import net from 'net';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

const app = express();
app.use(express.json({ limit: '1mb' }));

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ALLOWED_MODELS = ['gemini-helium', 'gemini-4-hydrogen'] as const;
type AllowedModel = (typeof ALLOWED_MODELS)[number];

const ALLOWED_THINKING = ['low', 'medium', 'high'] as const;
type AllowedThinking = (typeof ALLOWED_THINKING)[number];

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'turebnex' });
});

app.get('/api/assistant/status', (_req, res) => {
  const configured = Boolean(getGeminiClient());
  res.json({
    configured,
    defaultModel: 'gemini-helium',
    supportedModels: [
      { id: 'gemini-helium', label: 'Gemini Helium (Fast Engineering)' },
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Balanced Reasoning)' },
    ],
    checkedAt: Date.now(),
  });
});

async function callWithRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : '';
      if (/400|401|403|404|INVALID_ARGUMENT|PERMISSION_DENIED/i.test(msg) || i === retries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 450 * (i + 1)));
    }
  }
  throw lastErr;
}

app.post('/api/assistant', async (req, res) => {
  const { message, history, context, model: reqModel, thinkingLevel: reqThinking } = req.body ?? {};
  if (typeof message !== 'string' || !message.trim()) {
    res.status(400).json({ error: 'A non-empty message is required.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'TurebNex AI backend is not configured yet. Please check GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  const model: AllowedModel = ALLOWED_MODELS.includes(reqModel) ? reqModel : 'gemini-helium';
  const thinkingLevel: AllowedThinking = ALLOWED_THINKING.includes(reqThinking)
    ? reqThinking
    : 'medium';

  const systemInstruction = [
    'You are TurebNex AI, an engineering assistant inside a professional 3D CAD, Sketch, Modeling, Assembly, Drafting, CAM, CAE/DFM, and Machine Hub platform.',
    'Respond with JSON matching the schema: { "reply": string, "proposedActions": Array<{ id, kind, title, description, destructive, complex, paramsJson }> }.',
    'Allowed action kinds and paramsJson schemas:',
    '- create_primitive: { type: "block"|"cylinder"|"sphere"|"cone"|"torus"|"wedge", widthMm, heightMm, depthMm }',
    '- create_sketch: { plane: "XY"|"XZ"|"YZ", offsetMm }',
    '- draw_sketch_shape: { shape: "circle"|"rect", diameterMm, widthMm, heightMm, cx, cy }',
    '- extrude_sketch: { depthMm, symmetric, reverse } (complex: true)',
    '- create_hole: { diameterMm, depthMm, throughAll, cx, cy } (complex: true)',
    '- update_feature_depth: { featureKind: "extrude"|"pocket"|"hole", depthMm } (complex: true)',
    '- generate_drawing: { view: "front"|"top"|"right"|"isometric"|"section" }',
    '- calculate_volume: {}',
    '- create_assembly: { includeUserParts: true } (complex: true)',
    '- explain_model: {}',
    '- find_dfm_issues: {}',
    '- delete_object: { targetName } (destructive: true)',
    '- clear_sketch: {} (destructive: true)',
    'If the user asks an engineering question (feeds, speeds, GD&T, materials, FEA) with no CAD command, return proposedActions: [] and answer thoroughly in reply.',
    'Mark any delete/clear operation destructive=true and multi-step geometry edits complex=true.',
    context?.module ? `Active workspace module: ${context.module}.` : '',
    context?.projectName
      ? `Active project: ${context.projectName} (Material: ${context.material ?? 'unspecified'}, Units: ${context.units ?? 'mm'}).`
      : '',
    context?.modelSummary ? `Active CAD Context:\n${String(context.modelSummary).slice(0, 2000)}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const priorTurns = Array.isArray(history)
      ? history
          .slice(-8)
          .filter(
            (item): item is { role: 'user' | 'assistant'; content: string } =>
              (item?.role === 'user' || item?.role === 'assistant') &&
              typeof item?.content === 'string' &&
              item.content.trim().length > 0,
          )
      : [];

    const inputText =
      priorTurns.length > 0
        ? [
            ...priorTurns.map((t) => `${t.role === 'user' ? 'Engineer' : 'TurebNex AI'}: ${t.content}`),
            `Engineer: ${message.trim()}`,
          ].join('\n\n')
        : message.trim();

    const interaction = await callWithRetry(() =>
      ai.interactions.create({
        model,
        input: inputText,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: thinkingLevel },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              proposedActions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    kind: { type: 'string' },
                    title: { type: 'string' },
                    description: { type: 'string' },
                    destructive: { type: 'boolean' },
                    complex: { type: 'boolean' },
                    paramsJson: { type: 'string' },
                  },
                  required: ['kind', 'title', 'description', 'paramsJson'],
                },
              },
            },
            required: ['reply', 'proposedActions'],
          },
        },
      }),
    );

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'The assistant returned an empty response. Please try again.' });
      return;
    }

    let parsed: {
      reply?: string;
      proposedActions?: Array<{
        id?: string;
        kind: string;
        title: string;
        description: string;
        destructive?: boolean;
        complex?: boolean;
        paramsJson?: string;
      }>;
    };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      res.json({ reply: rawText, proposedActions: [] });
      return;
    }

    const normalizedActions = Array.isArray(parsed.proposedActions)
      ? parsed.proposedActions.map((a, idx) => {
          let params: Record<string, string | number | boolean | undefined> = {};
          try {
            if (typeof a.paramsJson === 'string' && a.paramsJson.trim()) {
              params = JSON.parse(a.paramsJson);
            }
          } catch {
            params = {};
          }
          return {
            id: a.id || `gem-act-${Date.now()}-${idx}`,
            kind: a.kind,
            title: a.title,
            description: a.description,
            destructive: Boolean(a.destructive),
            complex: Boolean(a.complex),
            params,
          };
        })
      : [];

    res.json({
      reply: parsed.reply || 'Done.',
      proposedActions: normalizedActions,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Assistant request failed.';
    if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)) {
      res.status(403).json({
        error: 'Unable to authorize TurebNex AI. Please verify GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }
    if (/429|RESOURCE_EXHAUSTED/i.test(msg)) {
      res.status(429).json({
        error: 'Rate limit reached on Gemini API. Wait a moment or check your billing quota in Settings > Secrets.',
      });
      return;
    }
    res.status(500).json({ error: msg });
  }
});

const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  '100.100.100.200',
  'metadata.google.internal',
  'metadata',
  'fd00:ec2::254',
]);

function isSafeMachineHost(host: string): boolean {
  const clean = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean || clean.length > 253) return false;
  if (BLOCKED_METADATA_HOSTS.has(clean)) return false;
  if (clean.startsWith('169.254.')) return false;
  return /^[a-z0-9.-]+$/.test(clean) || net.isIP(clean) !== 0;
}

function extractXmlTag(xml: string, tagPattern: string): string | null {
  const re = new RegExp(`<[^>]*${tagPattern}[^>]*>([^<]+)</[^>]+>`, 'i');
  const match = xml.match(re);
  return match ? match[1].trim() : null;
}

function extractXmlAttr(xml: string, tagPattern: string, attr: string): string | null {
  const re = new RegExp(`<[^>]*${tagPattern}[^>]*\\b${attr}=["']([^"']+)["']`, 'i');
  const match = xml.match(re);
  return match ? match[1].trim() : null;
}

function parseNumericTag(xml: string, pattern: string): number | null {
  const val = extractXmlTag(xml, pattern);
  if (!val || /UNAVAILABLE/i.test(val)) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function getSharedFolderRoot(): string {
  const raw = process.env.TUREBNEX_SHARED_DIR?.trim();
  return path.resolve(raw ? raw : path.join(process.cwd(), 'shared_cnc'));
}

const ALLOWED_CNC_EXTENSIONS = new Set(['.nc', '.gcode', '.tap', '.mpf', '.txt', '.cnc']);

app.post('/api/machine/mtconnect', async (req, res) => {
  const rawUrl = typeof req.body?.agentUrl === 'string' ? req.body.agentUrl.trim() : '';
  if (!rawUrl) {
    res.status(400).json({ connected: false, error: 'MTConnect Agent URL is required.' });
    return;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    res.status(400).json({ connected: false, error: 'Invalid MTConnect URL format.' });
    return;
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    res.status(400).json({ connected: false, error: 'MTConnect URL must use http:// or https://.' });
    return;
  }
  if (!isSafeMachineHost(parsedUrl.hostname)) {
    res.status(400).json({ connected: false, error: 'Disallowed or invalid MTConnect host address.' });
    return;
  }

  const base = parsedUrl.toString().replace(/\/+$/, '').replace(/\/(current|probe|sample)$/i, '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const currentResp = await fetch(`${base}/current`, {
      signal: controller.signal,
      headers: { Accept: 'application/xml, text/xml' },
    });
    if (!currentResp.ok) {
      res.status(502).json({
        connected: false,
        error: `MTConnect agent returned HTTP ${currentResp.status} (${currentResp.statusText}).`,
      });
      return;
    }
    const currentXml = await currentResp.text();
    if (!/<MTConnectStreams|<Streams|<DeviceStream/i.test(currentXml)) {
      res.status(502).json({
        connected: false,
        error: 'Endpoint responded but did not return valid MTConnectStreams XML.',
      });
      return;
    }

    let deviceName = extractXmlAttr(currentXml, 'DeviceStream', 'name') ?? 'MTConnect Device';
    let deviceModel: string | null = null;
    try {
      const probeResp = await fetch(`${base}/probe`, { signal: controller.signal });
      if (probeResp.ok) {
        const probeXml = await probeResp.text();
        deviceName = extractXmlAttr(probeXml, 'Device', 'name') ?? deviceName;
        deviceModel =
          extractXmlAttr(probeXml, 'Description', 'model') ??
          extractXmlAttr(probeXml, 'Device', 'uuid');
      }
    } catch {
      // Optional /probe metadata failure does not invalidate /current stream
    }

    const execution = extractXmlTag(currentXml, 'Execution') ?? 'UNKNOWN';
    const controllerMode = extractXmlTag(currentXml, 'ControllerMode') ?? 'UNKNOWN';
    const program = extractXmlTag(currentXml, 'Program') ?? undefined;
    const xPos =
      parseNumericTag(currentXml, 'Position[^>]*name=["\']?X["\']?') ??
      parseNumericTag(currentXml, 'Position[^>]*subType=["\']?ACTUAL["\']?');
    const yPos = parseNumericTag(currentXml, 'Position[^>]*name=["\']?Y["\']?');
    const zPos = parseNumericTag(currentXml, 'Position[^>]*name=["\']?Z["\']?');
    const spindleRpm =
      parseNumericTag(currentXml, 'RotaryVelocity') ??
      parseNumericTag(currentXml, 'SpindleSpeed');
    const feedMmMin = parseNumericTag(currentXml, 'PathFeedrate');
    const conditionErr = extractXmlTag(currentXml, 'Fault|Warning');

    res.json({
      connected: true,
      protocol: 'mtconnect',
      executionState: execution,
      controllerMode,
      programName: program,
      axesMm: { x: xPos, y: yPos, z: zPos },
      spindleRpm,
      feedMmMin,
      alarm: conditionErr,
      machineInfo: deviceModel ? `${deviceName} (${deviceModel})` : deviceName,
      rawSummary: `MTConnect ${base}/current (${currentXml.length} bytes)`,
      updatedAt: Date.now(),
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'MTConnect request timed out after 3.5 seconds.'
        : err instanceof Error
          ? err.message
          : 'Failed to reach MTConnect agent.';
    res.status(502).json({ connected: false, error: msg });
  } finally {
    clearTimeout(timeout);
  }
});

app.post('/api/machine/modbus', async (req, res) => {
  const host = typeof req.body?.host === 'string' ? req.body.host.trim() : '';
  const port = Number(req.body?.port ?? 502);
  const unitId = Number(req.body?.unitId ?? 1);
  const startRegister = Number(req.body?.startRegister ?? 0);
  const registerCount = Number(req.body?.registerCount ?? 8);
  const functionCode = Number(req.body?.functionCode ?? 3) === 4 ? 4 : 3;

  if (!isSafeMachineHost(host)) {
    res.status(400).json({ connected: false, error: 'Valid non-metadata Modbus host/IP is required.' });
    return;
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    res.status(400).json({ connected: false, error: 'TCP port must be between 1 and 65535.' });
    return;
  }
  if (!Number.isInteger(unitId) || unitId < 0 || unitId > 255) {
    res.status(400).json({ connected: false, error: 'Unit ID must be between 0 and 255.' });
    return;
  }
  if (!Number.isInteger(startRegister) || startRegister < 0 || startRegister > 65535) {
    res.status(400).json({ connected: false, error: 'Start register must be between 0 and 65535.' });
    return;
  }
  if (!Number.isInteger(registerCount) || registerCount < 1 || registerCount > 32) {
    res.status(400).json({ connected: false, error: 'Register count must be between 1 and 32.' });
    return;
  }

  const result = await new Promise<{
    connected: boolean;
    registers?: number[];
    error?: string;
  }>((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const txId = Math.floor(Math.random() * 65000) + 1;
    const chunks: Buffer[] = [];

    const finish = (payload: { connected: boolean; registers?: number[]; error?: string }) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(payload);
    };

    socket.setTimeout(3500);
    socket.on('timeout', () => {
      finish({ connected: false, error: `Modbus TCP connection timed out (${host}:${port}).` });
    });
    socket.on('error', (err) => {
      finish({ connected: false, error: `Modbus TCP error: ${err.message}` });
    });
    socket.on('connect', () => {
      // MBAP header (7 bytes) + PDU (5 bytes): FC 3 or FC 4
      const reqBuf = Buffer.alloc(12);
      reqBuf.writeUInt16BE(txId, 0);
      reqBuf.writeUInt16BE(0, 2); // Protocol ID = 0 (Modbus)
      reqBuf.writeUInt16BE(6, 4); // Remaining length
      reqBuf.writeUInt8(unitId, 6);
      reqBuf.writeUInt8(functionCode, 7);
      reqBuf.writeUInt16BE(startRegister, 8);
      reqBuf.writeUInt16BE(registerCount, 10);
      socket.write(reqBuf);
    });
    socket.on('data', (data) => {
      chunks.push(data);
      const buf = Buffer.concat(chunks);
      if (buf.length < 9) return;
      const respTxId = buf.readUInt16BE(0);
      const respFc = buf.readUInt8(7);
      if (respTxId !== txId) {
        finish({ connected: false, error: 'Modbus TCP transaction ID mismatch.' });
        return;
      }
      if (respFc === (functionCode | 0x80)) {
        const excCode = buf.readUInt8(8);
        finish({
          connected: false,
          error: `Modbus exception code 0x${excCode.toString(16).toUpperCase()} from unit ${unitId}.`,
        });
        return;
      }
      const byteCount = buf.readUInt8(8);
      if (buf.length < 9 + byteCount) return;
      const registers: number[] = [];
      for (let i = 0; i < byteCount; i += 2) {
        if (9 + i + 1 < buf.length) {
          registers.push(buf.readUInt16BE(9 + i));
        }
      }
      finish({ connected: true, registers });
    });

    socket.connect(port, host);
  });

  if (!result.connected) {
    res.status(502).json(result);
    return;
  }

  res.json({
    connected: true,
    protocol: 'modbus',
    host,
    port,
    unitId,
    startRegister,
    functionCode,
    registers: result.registers ?? [],
    updatedAt: Date.now(),
  });
});

app.post('/api/machine/opcua', async (req, res) => {
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
  if (!endpoint.toLowerCase().startsWith('opc.tcp://')) {
    res.status(400).json({
      connected: false,
      error: 'OPC UA endpoint must start with opc.tcp:// (e.g. opc.tcp://192.168.1.50:4840).',
    });
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    res.status(400).json({ connected: false, error: 'Invalid OPC UA endpoint URL.' });
    return;
  }

  const host = parsed.hostname;
  const port = parsed.port ? Number(parsed.port) : 4840;
  if (!isSafeMachineHost(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
    res.status(400).json({ connected: false, error: 'Invalid OPC UA host or port.' });
    return;
  }

  const result = await new Promise<{
    connected: boolean;
    messageType?: string;
    serverProtocolVersion?: number;
    maxMessageSize?: number;
    error?: string;
  }>((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (payload: {
      connected: boolean;
      messageType?: string;
      serverProtocolVersion?: number;
      maxMessageSize?: number;
      error?: string;
    }) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(payload);
    };

    socket.setTimeout(3500);
    socket.on('timeout', () => {
      finish({ connected: false, error: `OPC UA TCP handshake timed out (${host}:${port}).` });
    });
    socket.on('error', (err) => {
      finish({ connected: false, error: `OPC UA socket error: ${err.message}` });
    });
    socket.on('connect', () => {
      // OPC UA Binary TCP HEL ('HELF') frame
      const endpointBytes = Buffer.from(endpoint, 'utf8');
      const totalSize = 32 + endpointBytes.length;
      const hel = Buffer.alloc(totalSize);
      hel.write('HELF', 0, 'ascii');
      hel.writeUInt32LE(totalSize, 4);
      hel.writeUInt32LE(0, 8); // ProtocolVersion
      hel.writeUInt32LE(65536, 12); // ReceiveBufferSize
      hel.writeUInt32LE(65536, 16); // SendBufferSize
      hel.writeUInt32LE(16777216, 20); // MaxMessageSize
      hel.writeUInt32LE(4096, 24); // MaxChunkCount
      hel.writeInt32LE(endpointBytes.length, 28);
      endpointBytes.copy(hel, 32);
      socket.write(hel);
    });
    socket.on('data', (chunk) => {
      if (chunk.length < 8) return;
      const msgType = chunk.subarray(0, 4).toString('ascii');
      if (msgType === 'ACKF' && chunk.length >= 28) {
        finish({
          connected: true,
          messageType: msgType,
          serverProtocolVersion: chunk.readUInt32LE(8),
          maxMessageSize: chunk.readUInt32LE(20),
        });
      } else if (msgType === 'ERRF') {
        finish({
          connected: false,
          messageType: msgType,
          error: 'OPC UA server rejected the HEL handshake (ERRF).',
        });
      } else {
        finish({
          connected: false,
          error: `Unexpected OPC UA binary response header (${msgType}).`,
        });
      }
    });

    socket.connect(port, host);
  });

  if (!result.connected) {
    res.status(502).json(result);
    return;
  }

  res.json({
    connected: true,
    protocol: 'opcua',
    endpoint,
    handshake: result.messageType,
    serverProtocolVersion: result.serverProtocolVersion ?? 0,
    maxMessageSize: result.maxMessageSize ?? 0,
    note: 'OPC UA TCP HEL/ACK verified. Use the Local Python FastAPI Bridge (asyncua) to browse nodes and subscribe to encrypted CNC tags.',
    updatedAt: Date.now(),
  });
});

app.get('/api/machine/shared-folder', (_req, res) => {
  const root = getSharedFolderRoot();
  try {
    fs.mkdirSync(root, { recursive: true });
    const entries = fs.readdirSync(root, { withFileTypes: true });
    const files = entries
      .filter((e) => e.isFile() && ALLOWED_CNC_EXTENSIONS.has(path.extname(e.name).toLowerCase()))
      .map((e) => {
        const full = path.join(root, e.name);
        const stat = fs.statSync(full);
        return {
          name: e.name,
          sizeBytes: stat.size,
          modifiedAt: stat.mtimeMs,
        };
      })
      .sort((a, b) => b.modifiedAt - a.modifiedAt);
    res.json({
      configured: Boolean(process.env.TUREBNEX_SHARED_DIR?.trim()),
      directory: path.basename(root) || 'shared_cnc',
      files,
    });
  } catch (err: unknown) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to read configured shared folder.',
    });
  }
});

app.post('/api/machine/shared-folder', (req, res) => {
  const rawName = typeof req.body?.filename === 'string' ? req.body.filename.trim() : '';
  const content = typeof req.body?.content === 'string' ? req.body.content : '';
  if (!rawName || !content.trim()) {
    res.status(400).json({ error: 'Filename and G-code content are required.' });
    return;
  }

  const baseName = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = path.extname(baseName).toLowerCase();
  const safeName = ALLOWED_CNC_EXTENSIONS.has(ext) ? baseName : `${baseName}.nc`;

  const root = getSharedFolderRoot();
  fs.mkdirSync(root, { recursive: true });
  const resolved = path.resolve(root, safeName);
  if (!resolved.startsWith(root + path.sep)) {
    res.status(400).json({ error: 'Invalid file path outside configured shared folder.' });
    return;
  }

  try {
    fs.writeFileSync(resolved, content, 'utf8');
    res.json({
      written: true,
      filename: safeName,
      bytes: Buffer.byteLength(content, 'utf8'),
      writtenAt: Date.now(),
    });
  } catch (err: unknown) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to write file to shared folder.',
    });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TurebNex server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start TurebNex server:', error);
  process.exit(1);
});
