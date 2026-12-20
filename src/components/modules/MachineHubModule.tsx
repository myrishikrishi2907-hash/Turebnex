import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Cpu,
  Download,
  FolderOpen,
  HardDrive,
  Network,
  Plug,
  Plus,
  RefreshCw,
  Send,
  Server,
  Trash2,
  Unplug,
  Usb,
  WifiOff,
} from 'lucide-react';
import {
  PYTHON_FASTAPI_BRIDGE_FILENAME,
  PYTHON_FASTAPI_BRIDGE_SCRIPT,
  type MachineBridgeTelemetry,
} from '../../cad/machineBridgeScript';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { MachineProfile } from '../../types/workspace';

type ConnectivityProtocol = 'serial' | 'bridge' | 'shared-folder' | 'mtconnect' | 'opcua' | 'modbus';
type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

interface LogEntry {
  id: string;
  ts: number;
  level: 'info' | 'success' | 'warn' | 'error';
  message: string;
}

interface SharedFolderFile {
  name: string;
  sizeBytes: number;
  modifiedAt: number;
}

interface BridgeHealthInfo {
  ok: boolean;
  service: string;
  serial_available: boolean;
  opcua_available: boolean;
  modbus_available: boolean;
  shared_dir?: string;
}

interface SerialPortLike {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
}

interface BrowserWithSerial {
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
  };
  showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
}

const PROTOCOL_TABS: {
  id: ConnectivityProtocol;
  label: string;
  subtitle: string;
}[] = [
  { id: 'serial', label: 'Web Serial', subtitle: 'USB / RS-232 Direct' },
  { id: 'bridge', label: 'Python Bridge', subtitle: 'FastAPI Local Agent' },
  { id: 'shared-folder', label: 'Shared Folder', subtitle: 'DNC / Network Drop' },
  { id: 'mtconnect', label: 'MTConnect', subtitle: 'HTTP XML Agent' },
  { id: 'opcua', label: 'OPC UA', subtitle: 'opc.tcp:// Industrial' },
  { id: 'modbus', label: 'Modbus TCP', subtitle: 'PLC / Controller Registers' },
];

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function parseGrblStatusLine(line: string, prev: MachineBridgeTelemetry): MachineBridgeTelemetry {
  const next: MachineBridgeTelemetry = {
    ...prev,
    rawSummary: line,
    updatedAt: Date.now(),
  };
  const stateMatch = line.match(/^<([A-Za-z0-9:_-]+)/);
  if (stateMatch) {
    next.executionState = stateMatch[1].toUpperCase();
  }
  const posMatch = line.match(/(?:MPos|WPos):([-.\d]+),([-.\d]+),([-.\d]+)/i);
  if (posMatch) {
    next.axesMm = {
      x: Number(posMatch[1]),
      y: Number(posMatch[2]),
      z: Number(posMatch[3]),
    };
  }
  const fsMatch = line.match(/FS:([-.\d]+),([-.\d]+)/i);
  if (fsMatch) {
    next.feedMmMin = Number(fsMatch[1]);
    next.spindleRpm = Number(fsMatch[2]);
  }
  if (/ALARM:/i.test(line) || /^error:/i.test(line)) {
    next.alarm = line;
  }
  return next;
}

export const MachineHubModule: React.FC = () => {
  const machines = useWorkspaceStore((s) => s.machines);
  const addMachine = useWorkspaceStore((s) => s.addMachine);
  const removeMachine = useWorkspaceStore((s) => s.removeMachine);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const activeProject = useWorkspaceStore(
    (s) => s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0],
  );

  // Registered Machine Profiles state
  const [showProfileForm, setShowProfileForm] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<MachineProfile['type']>('5-Axis Mill');
  const [controller, setController] = useState('');
  const [envelopeMm, setEnvelopeMm] = useState('500 × 500 × 400');
  const [maxRpm, setMaxRpm] = useState(15000);
  const [postProcessor, setPostProcessor] = useState('custom-5x.cps');

  // Machine Connectivity state
  const [protocol, setProtocol] = useState<ConnectivityProtocol>('serial');
  const [connState, setConnState] = useState<ConnectionState>('disconnected');
  const [lastError, setLastError] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: 'init-log',
      ts: Date.now(),
      level: 'info',
      message: 'Machine Connectivity ready. Select a protocol and perform a real handshake to connect.',
    },
  ]);
  const [telemetry, setTelemetry] = useState<MachineBridgeTelemetry>({
    connected: false,
    protocol: 'serial',
    executionState: 'DISCONNECTED',
    axesMm: { x: null, y: null, z: null },
    spindleRpm: null,
    feedMmMin: null,
    updatedAt: Date.now(),
  });

  // Web Serial refs/settings
  const webSerialSupported =
    typeof navigator !== 'undefined' && Boolean((navigator as unknown as BrowserWithSerial).serial);
  const fsAccessSupported =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as BrowserWithSerial).showDirectoryPicker);
  const [baudRate, setBaudRate] = useState(115200);
  const [serialInfo, setSerialInfo] = useState<string>('No USB/Serial port opened');
  const [manualCommand, setManualCommand] = useState('?');
  const serialPortRef = useRef<SerialPortLike | null>(null);
  const serialReaderRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);

  // Python FastAPI Bridge state
  const [bridgeUrl, setBridgeUrl] = useState('http://127.0.0.1:8765');
  const [bridgeHealth, setBridgeHealth] = useState<BridgeHealthInfo | null>(null);
  const [bridgePorts, setBridgePorts] = useState<{ device: string; description: string }[]>([]);
  const [selectedBridgePort, setSelectedBridgePort] = useState('');
  const [bridgePolling, setBridgePolling] = useState(false);
  const [bridgeCopied, setBridgeCopied] = useState(false);

  // Shared Folder state
  const [sharedFiles, setSharedFiles] = useState<SharedFolderFile[]>([]);
  const [sharedDirLabel, setSharedDirLabel] = useState('shared_cnc');
  const [sharedConfigured, setSharedConfigured] = useState(false);
  const [ncFilename, setNcFilename] = useState(
    `${(activeProject?.code || 'TUREBNEX_PART').replace(/[^a-zA-Z0-9_-]/g, '_')}.nc`,
  );
  const [browserDirHandle, setBrowserDirHandle] = useState<FileSystemDirectoryHandle | null>(null);

  // MTConnect state
  const [mtconnectUrl, setMtconnectUrl] = useState('http://127.0.0.1:5000');
  const [mtconnectPolling, setMtconnectPolling] = useState(false);

  // OPC UA state
  const [opcuaEndpoint, setOpcuaEndpoint] = useState('opc.tcp://127.0.0.1:4840');
  const [opcuaNodeId, setOpcuaNodeId] = useState('i=2258');
  const [opcuaValues, setOpcuaValues] = useState<Record<string, string>>({});

  // Modbus TCP state
  const [modbusHost, setModbusHost] = useState('127.0.0.1');
  const [modbusPort, setModbusPort] = useState(502);
  const [modbusUnitId, setModbusUnitId] = useState(1);
  const [modbusStartReg, setModbusStartReg] = useState(0);
  const [modbusCount, setModbusCount] = useState(8);
  const [modbusFc, setModbusFc] = useState<3 | 4>(3);
  const [modbusRegisters, setModbusRegisters] = useState<number[]>([]);

  const appendLog = useCallback((level: LogEntry['level'], message: string) => {
    setLogs((prev) =>
      [{ id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ts: Date.now(), level, message }, ...prev].slice(0, 60),
    );
  }, []);

  const disconnectActiveTransport = useCallback(async () => {
    setBridgePolling(false);
    setMtconnectPolling(false);
    if (serialReaderRef.current) {
      try {
        await serialReaderRef.current.cancel();
      } catch {
        // ignore cancel error
      }
      serialReaderRef.current = null;
    }
    if (serialPortRef.current) {
      try {
        await serialPortRef.current.close();
      } catch {
        // ignore close error
      }
      serialPortRef.current = null;
    }
    setConnState('disconnected');
    setTelemetry((prev) => ({
      ...prev,
      connected: false,
      executionState: 'DISCONNECTED',
      updatedAt: Date.now(),
    }));
    setSerialInfo('No USB/Serial port opened');
    appendLog('info', 'Machine connection closed.');
  }, [appendLog]);

  useEffect(() => {
    return () => {
      if (serialReaderRef.current) {
        void serialReaderRef.current.cancel().catch(() => undefined);
      }
      if (serialPortRef.current) {
        void serialPortRef.current.close().catch(() => undefined);
      }
    };
  }, []);

  // Refresh server shared folder listing when shared-folder tab is active
  const refreshServerSharedFolder = useCallback(async () => {
    try {
      const resp = await fetch('/api/machine/shared-folder');
      const data = (await resp.json()) as {
        configured?: boolean;
        directory?: string;
        files?: SharedFolderFile[];
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || `HTTP ${resp.status}`);
      }
      setSharedConfigured(Boolean(data.configured));
      setSharedDirLabel(data.directory || 'shared_cnc');
      setSharedFiles(data.files ?? []);
      setConnState('connected');
      setLastError(null);
      setTelemetry({
        connected: true,
        protocol: 'shared-folder',
        executionState: 'FOLDER_READY',
        machineInfo: `Server Folder (${data.directory || 'shared_cnc'})`,
        axesMm: { x: null, y: null, z: null },
        spindleRpm: null,
        feedMmMin: null,
        rawSummary: `${data.files?.length ?? 0} CNC program file(s) visible`,
        updatedAt: Date.now(),
      });
      appendLog(
        'success',
        `Shared folder verified (${data.files?.length ?? 0} file(s) in ${data.directory || 'shared_cnc'}).`,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to access shared folder.';
      setConnState('error');
      setLastError(msg);
      appendLog('error', msg);
    }
  }, [appendLog]);

  // 1. Web Serial Connect
  const handleConnectWebSerial = async () => {
    const navSerial = (navigator as unknown as BrowserWithSerial).serial;
    if (!navSerial) {
      const msg =
        'Web Serial API is unavailable in this browser or context (requires Chromium desktop over HTTPS/localhost, not Safari/iPadOS). Use the Python FastAPI Bridge instead.';
      setConnState('error');
      setLastError(msg);
      appendLog('warn', msg);
      return;
    }

    setConnState('connecting');
    setLastError(null);
    appendLog('info', `Requesting browser USB/RS-232 serial port at ${baudRate} baud...`);

    try {
      const port = await navSerial.requestPort();
      await port.open({ baudRate });
      serialPortRef.current = port;
      const info = port.getInfo?.();
      const vidPid =
        info?.usbVendorId !== undefined
          ? `USB VID:0x${info.usbVendorId.toString(16)} PID:0x${(info.usbProductId ?? 0).toString(16)}`
          : 'Serial Device';
      setSerialInfo(`${vidPid} @ ${baudRate} baud`);
      setConnState('connected');
      setTelemetry({
        connected: true,
        protocol: 'serial',
        executionState: 'PORT_OPEN',
        machineInfo: vidPid,
        axesMm: { x: null, y: null, z: null },
        spindleRpm: null,
        feedMmMin: null,
        rawSummary: 'Serial stream opened — awaiting controller status frames',
        updatedAt: Date.now(),
      });
      appendLog('success', `Web Serial connected (${vidPid} @ ${baudRate} baud).`);

      if (port.readable) {
        const reader = port.readable.getReader();
        serialReaderRef.current = reader;
        const decoder = new TextDecoder();
        let buffer = '';
        void (async () => {
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split(/\r?\n/);
              buffer = lines.pop() ?? '';
              for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line) continue;
                setTelemetry((prev) => parseGrblStatusLine(line, prev));
                appendLog('info', `RX: ${line}`);
              }
            }
          } catch (readErr: unknown) {
            const rMsg = readErr instanceof Error ? readErr.message : 'Serial read stream closed.';
            setConnState('error');
            setLastError(rMsg);
            appendLog('error', rMsg);
          }
        })();
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Serial connection canceled or failed to open.';
      setConnState('error');
      setLastError(msg);
      appendLog('error', `Web Serial error: ${msg}`);
    }
  };

  const sendWebSerialLine = async (payload: string) => {
    const port = serialPortRef.current;
    if (!port?.writable) {
      setLastError('No active writable Web Serial stream.');
      return;
    }
    const writer = port.writable.getWriter();
    try {
      const encoded = new TextEncoder().encode(`${payload.trim()}\n`);
      await writer.write(encoded);
      appendLog('info', `TX: ${payload.trim()}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to write to serial port.';
      setLastError(msg);
      appendLog('error', msg);
    } finally {
      writer.releaseLock();
    }
  };

  // 2. Python FastAPI Bridge
  const checkFastApiBridge = async () => {
    const base = bridgeUrl.trim().replace(/\/+$/, '');
    if (!base) return;
    setConnState('connecting');
    setLastError(null);
    appendLog('info', `Probing Local Python FastAPI Bridge at ${base}/health...`);

    try {
      const resp = await fetch(`${base}/health`, { signal: AbortSignal.timeout(3000) });
      if (!resp.ok) {
        throw new Error(`Bridge returned HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as BridgeHealthInfo;
      if (!data.ok) {
        throw new Error('Bridge health check returned ok=false.');
      }
      setBridgeHealth(data);
      setConnState('connected');
      setTelemetry({
        connected: true,
        protocol: 'bridge',
        executionState: 'BRIDGE_ONLINE',
        machineInfo: `${data.service} (Serial:${data.serial_available ? 'Yes' : 'No'}, OPCUA:${data.opcua_available ? 'Yes' : 'No'}, Modbus:${data.modbus_available ? 'Yes' : 'No'})`,
        axesMm: { x: null, y: null, z: null },
        spindleRpm: null,
        feedMmMin: null,
        rawSummary: `Shared dir: ${data.shared_dir || 'default'}`,
        updatedAt: Date.now(),
      });
      appendLog('success', `Python FastAPI Bridge connected at ${base}.`);

      if (data.serial_available) {
        try {
          const portsResp = await fetch(`${base}/serial/ports`);
          if (portsResp.ok) {
            const pData = (await portsResp.json()) as {
              ports?: { device: string; description: string }[];
            };
            const list = pData.ports ?? [];
            setBridgePorts(list);
            if (list.length > 0 && !selectedBridgePort) {
              setSelectedBridgePort(list[0].device);
            }
          }
        } catch {
          // optional port list failure
        }
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? `${err.message}. Start the local bridge with: uvicorn turebnex_machine_bridge:app --host 127.0.0.1 --port 8765`
          : 'Unable to reach Python FastAPI Bridge.';
      setBridgeHealth(null);
      setConnState('error');
      setLastError(msg);
      setTelemetry((prev) => ({
        ...prev,
        connected: false,
        protocol: 'bridge',
        executionState: 'DISCONNECTED',
        updatedAt: Date.now(),
      }));
      appendLog('error', msg);
    }
  };

  const connectBridgeSerialPort = async () => {
    const base = bridgeUrl.trim().replace(/\/+$/, '');
    if (!selectedBridgePort) return;
    try {
      const resp = await fetch(`${base}/serial/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ port: selectedBridgePort, baudrate: baudRate }),
      });
      const data = (await resp.json()) as { connected?: boolean; detail?: string; error?: string };
      if (!resp.ok || !data.connected) {
        throw new Error(data.detail || data.error || `HTTP ${resp.status}`);
      }
      appendLog('success', `Bridge opened controller serial port ${selectedBridgePort} @ ${baudRate}.`);
      setBridgePolling(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to open bridge serial port.';
      setLastError(msg);
      appendLog('error', msg);
    }
  };

  const pollBridgeTelemetry = useCallback(async () => {
    const base = bridgeUrl.trim().replace(/\/+$/, '');
    try {
      const resp = await fetch(`${base}/telemetry`, { signal: AbortSignal.timeout(2500) });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as {
        connected?: boolean;
        executionState?: string;
        raw?: string;
      };
      setTelemetry((prev) => {
        const updated: MachineBridgeTelemetry = {
          ...prev,
          protocol: 'bridge',
          connected: Boolean(bridgeHealth?.ok),
          executionState: data.executionState || 'BRIDGE_ONLINE',
          rawSummary: data.raw || 'Bridge alive',
          updatedAt: Date.now(),
        };
        return data.raw ? parseGrblStatusLine(data.raw, updated) : updated;
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Bridge telemetry poll failed.';
      setBridgePolling(false);
      setConnState('error');
      setLastError(msg);
      appendLog('error', msg);
    }
  }, [appendLog, bridgeHealth?.ok, bridgeUrl]);

  useEffect(() => {
    if (!bridgePolling) return;
    void pollBridgeTelemetry();
    const timer = window.setInterval(() => {
      void pollBridgeTelemetry();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [bridgePolling, pollBridgeTelemetry]);

  // 3. MTConnect Poll
  const pollMtconnect = useCallback(async () => {
    if (!mtconnectUrl.trim()) return;
    setConnState((prev) => (prev === 'connected' ? 'connected' : 'connecting'));
    setLastError(null);
    try {
      const resp = await fetch('/api/machine/mtconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentUrl: mtconnectUrl.trim() }),
      });
      const data = (await resp.json()) as MachineBridgeTelemetry & { error?: string };
      if (!resp.ok || !data.connected) {
        throw new Error(data.error || `HTTP ${resp.status}`);
      }
      setTelemetry(data);
      setConnState('connected');
      appendLog('success', `MTConnect synced: ${data.machineInfo || mtconnectUrl} [${data.executionState}]`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'MTConnect connection failed.';
      setMtconnectPolling(false);
      setConnState('error');
      setLastError(msg);
      setTelemetry((prev) => ({
        ...prev,
        connected: false,
        protocol: 'mtconnect',
        executionState: 'DISCONNECTED',
        updatedAt: Date.now(),
      }));
      appendLog('error', `MTConnect error: ${msg}`);
    }
  }, [appendLog, mtconnectUrl]);

  useEffect(() => {
    if (!mtconnectPolling) return;
    const timer = window.setInterval(() => {
      void pollMtconnect();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [mtconnectPolling, pollMtconnect]);

  // 4. OPC UA Handshake (+ Optional FastAPI asyncua node read)
  const handleOpcUaConnect = async () => {
    setConnState('connecting');
    setLastError(null);
    appendLog('info', `Sending OPC UA binary HEL handshake to ${opcuaEndpoint}...`);
    try {
      const resp = await fetch('/api/machine/opcua', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: opcuaEndpoint.trim() }),
      });
      const data = (await resp.json()) as {
        connected: boolean;
        handshake?: string;
        serverProtocolVersion?: number;
        maxMessageSize?: number;
        note?: string;
        error?: string;
      };
      if (!resp.ok || !data.connected) {
        throw new Error(data.error || `HTTP ${resp.status}`);
      }
      setConnState('connected');
      setTelemetry({
        connected: true,
        protocol: 'opcua',
        executionState: `OPCUA_${data.handshake || 'ACKF'}`,
        machineInfo: `${opcuaEndpoint} (Proto v${data.serverProtocolVersion ?? 0})`,
        axesMm: { x: null, y: null, z: null },
        spindleRpm: null,
        feedMmMin: null,
        rawSummary: data.note,
        updatedAt: Date.now(),
      });
      appendLog('success', `OPC UA HEL/ACKF handshake succeeded on ${opcuaEndpoint}.`);

      if (bridgeHealth?.opcua_available) {
        try {
          const base = bridgeUrl.trim().replace(/\/+$/, '');
          const nodeResp = await fetch(`${base}/opcua/read`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              endpoint: opcuaEndpoint.trim(),
              node_ids: opcuaNodeId
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            }),
          });
          if (nodeResp.ok) {
            const nodeData = (await nodeResp.json()) as { values?: Record<string, string> };
            setOpcuaValues(nodeData.values ?? {});
            appendLog('success', `Read OPC UA node values via FastAPI asyncua bridge.`);
          }
        } catch {
          // TCP handshake still succeeded
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'OPC UA handshake failed.';
      setConnState('error');
      setLastError(msg);
      setTelemetry((prev) => ({
        ...prev,
        connected: false,
        protocol: 'opcua',
        executionState: 'DISCONNECTED',
        updatedAt: Date.now(),
      }));
      appendLog('error', msg);
    }
  };

  // 5. Modbus TCP Register Read
  const handleModbusRead = async () => {
    setConnState('connecting');
    setLastError(null);
    appendLog(
      'info',
      `Reading ${modbusCount} Modbus FC${modbusFc} registers from ${modbusHost}:${modbusPort} (Unit ${modbusUnitId})...`,
    );
    try {
      const resp = await fetch('/api/machine/modbus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: modbusHost.trim(),
          port: modbusPort,
          unitId: modbusUnitId,
          startRegister: modbusStartReg,
          registerCount: modbusCount,
          functionCode: modbusFc,
        }),
      });
      const data = (await resp.json()) as {
        connected: boolean;
        registers?: number[];
        error?: string;
      };
      if (!resp.ok || !data.connected) {
        throw new Error(data.error || `HTTP ${resp.status}`);
      }
      const regs = data.registers ?? [];
      setModbusRegisters(regs);
      setConnState('connected');
      setTelemetry({
        connected: true,
        protocol: 'modbus',
        executionState: 'MODBUS_ONLINE',
        machineInfo: `${modbusHost}:${modbusPort} (Unit ${modbusUnitId})`,
        axesMm: { x: null, y: null, z: null },
        spindleRpm: null,
        feedMmMin: null,
        rawSummary: `FC${modbusFc} [${modbusStartReg}..${modbusStartReg + regs.length - 1}] = ${regs.join(', ')}`,
        updatedAt: Date.now(),
      });
      appendLog('success', `Modbus TCP read ${regs.length} register(s): [${regs.join(', ')}]`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Modbus TCP read failed.';
      setModbusRegisters([]);
      setConnState('error');
      setLastError(msg);
      setTelemetry((prev) => ({
        ...prev,
        connected: false,
        protocol: 'modbus',
        executionState: 'DISCONNECTED',
        updatedAt: Date.now(),
      }));
      appendLog('error', msg);
    }
  };

  // Send active CAM G-Code or command
  const activeGcode = activeProject?.camData?.customGcodeOverride?.trim() || '';

  const handleWriteGcodeToSharedFolder = async () => {
    const content =
      activeGcode ||
      `%\nO1001 (${activeProject?.name || 'TUREBNEX_PART'})\nG21 G90 G17 G94\nG00 Z25.0\nM30\n%\n`;

    if (browserDirHandle) {
      try {
        const cleanName = ncFilename.trim() || 'program.nc';
        const fileHandle = await browserDirHandle.getFileHandle(cleanName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(content);
        await writable.close();
        appendLog('success', `Wrote ${cleanName} (${content.length} chars) to browser-selected folder.`);
        pushToast(`Saved ${cleanName} to selected shared folder.`, 'success');
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Browser folder write failed.';
        setLastError(msg);
        appendLog('error', msg);
        return;
      }
    }

    try {
      const resp = await fetch('/api/machine/shared-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: ncFilename.trim() || 'program.nc', content }),
      });
      const data = (await resp.json()) as {
        written?: boolean;
        filename?: string;
        bytes?: number;
        error?: string;
      };
      if (!resp.ok || !data.written) {
        throw new Error(data.error || `HTTP ${resp.status}`);
      }
      appendLog('success', `Wrote ${data.filename} (${data.bytes} bytes) to server shared folder.`);
      pushToast(`Wrote ${data.filename} to shared CNC folder.`, 'success');
      await refreshServerSharedFolder();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to write CNC file.';
      setLastError(msg);
      appendLog('error', msg);
    }
  };

  const handleSendManualCommand = async () => {
    const cmd = manualCommand.trim();
    if (!cmd || connState !== 'connected') return;
    if (protocol === 'serial') {
      await sendWebSerialLine(cmd);
    } else if (protocol === 'bridge') {
      const base = bridgeUrl.trim().replace(/\/+$/, '');
      try {
        const resp = await fetch(`${base}/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command: cmd }),
        });
        const data = (await resp.json()) as { reply?: string; detail?: string };
        if (!resp.ok) throw new Error(data.detail || `HTTP ${resp.status}`);
        appendLog('success', `Bridge TX "${cmd}" -> RX "${data.reply || 'ok'}"`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Bridge command failed.';
        setLastError(msg);
        appendLog('error', msg);
      }
    }
  };

  const downloadPythonBridge = () => {
    const blob = new Blob([PYTHON_FASTAPI_BRIDGE_SCRIPT], { type: 'text/x-python' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = PYTHON_FASTAPI_BRIDGE_FILENAME;
    a.click();
    URL.revokeObjectURL(url);
    pushToast(`Downloaded ${PYTHON_FASTAPI_BRIDGE_FILENAME}.`, 'success');
  };

  const copyPythonBridge = async () => {
    await navigator.clipboard.writeText(PYTHON_FASTAPI_BRIDGE_SCRIPT);
    setBridgeCopied(true);
    pushToast('Copied FastAPI Machine Bridge script to clipboard.', 'success');
    window.setTimeout(() => setBridgeCopied(false), 1800);
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await addMachine({
      name: name.trim(),
      type,
      controller: controller.trim() || 'Standard CNC',
      envelopeMm: envelopeMm.trim() || '500 × 500 × 400',
      maxRpm: Number(maxRpm) || 0,
      postProcessor: postProcessor.trim() || 'generic.cps',
      availability: 'Ready',
      notes: 'Registered locally in Machine Hub.',
    });
    setName('');
    setController('');
    setShowProfileForm(false);
  };

  const connStatusBadge = () => {
    switch (connState) {
      case 'connected':
        return {
          cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
          icon: CheckCircle2,
          text: 'Connected (Verified)',
        };
      case 'connecting':
        return {
          cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
          icon: RefreshCw,
          text: 'Handshaking...',
        };
      case 'error':
        return {
          cls: 'border-red-500/40 bg-red-500/15 text-red-300',
          icon: AlertTriangle,
          text: 'Connection Failed',
        };
      default:
        return {
          cls: 'border-[var(--tn-border-strong)] bg-[var(--tn-panel-alt)] text-[var(--tn-text-subtle)]',
          icon: WifiOff,
          text: 'Disconnected',
        };
    }
  };

  const badge = connStatusBadge();
  const BadgeIcon = badge.icon;

  return (
    <div className="tn-scrollbar h-full w-full overflow-y-auto bg-[var(--tn-bg)] p-4 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header & Strict Live Connection Status */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-bold text-[var(--tn-text)]">
              Machine Connectivity & Hub
            </h1>
            <p className="mt-1 text-xs text-[var(--tn-text-subtle)]">
              Connect to shop-floor controllers via Web Serial, Python FastAPI Bridge, Shared DNC Folders, MTConnect, OPC UA, or Modbus TCP. Connections verify real handshakes before reporting Connected.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold ${badge.cls}`}
            >
              <BadgeIcon className={`h-3.5 w-3.5 ${connState === 'connecting' ? 'animate-spin' : ''}`} />
              <span>{badge.text}</span>
            </span>
            {connState === 'connected' && (
              <button
                type="button"
                onClick={() => void disconnectActiveTransport()}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel)] px-3 text-xs font-medium text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
              >
                <Unplug className="h-3.5 w-3.5" />
                <span>Disconnect</span>
              </button>
            )}
          </div>
        </div>

        {/* Browser Limitations Advisory */}
        <div className="rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)] p-3.5 text-xs text-[var(--tn-text-muted)] leading-relaxed">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-[var(--tn-text)]">
              Browser Hardware Capability Check
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono-tech text-[11px]">
              <span className={webSerialSupported ? 'text-emerald-400' : 'text-amber-400'}>
                Web Serial: {webSerialSupported ? 'Supported' : 'Unavailable'}
              </span>
              <span className={fsAccessSupported ? 'text-emerald-400' : 'text-amber-400'}>
                Directory Picker: {fsAccessSupported ? 'Supported' : 'Server Fallback'}
              </span>
            </div>
          </div>
          <p className="mt-1 text-[11px] text-[var(--tn-text-subtle)]">
            Browsers cannot open raw OS COM/USB ports in Safari/iPadOS or reach isolated shop-floor LAN controllers from cloud-hosted tabs. When browser APIs cannot reach your CNC directly, run the local Python FastAPI Bridge on your shop-floor PC.
          </p>
        </div>

        {/* Protocol Tabs + Live Connectivity Panel */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left 7 cols: Protocol Selector + Connection Controls */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {PROTOCOL_TABS.map((tab) => {
                const active = protocol === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setProtocol(tab.id);
                      setLastError(null);
                    }}
                    className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--tn-highlight)] bg-[var(--tn-surface-active)] text-[var(--tn-text)]'
                        : 'border-[var(--tn-border)] bg-[var(--tn-panel)] text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[var(--tn-text)]">{tab.label}</div>
                    <div className="mt-0.5 text-[10px] text-[var(--tn-text-subtle)] truncate">
                      {tab.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)] p-4 space-y-4">
              {protocol === 'serial' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--tn-text)]">
                      <Usb className="h-4 w-4 text-[var(--tn-highlight)]" />
                      <span>Web Serial API (GRBL / Marlin / RS-232)</span>
                    </div>
                    <span className="font-mono-tech text-[11px] text-[var(--tn-text-subtle)]">
                      {serialInfo}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] text-[var(--tn-text-subtle)] mb-1">
                        Baud Rate
                      </label>
                      <select
                        value={baudRate}
                        onChange={(e) => setBaudRate(Number(e.target.value))}
                        className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2.5 py-1.5 text-xs font-mono-tech text-[var(--tn-text)]"
                      >
                        {[9600, 19200, 38400, 57600, 115200, 250000].map((b) => (
                          <option key={b} value={b}>
                            {b} baud
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2 flex items-end gap-2">
                      <button
                        type="button"
                        onClick={() => void handleConnectWebSerial()}
                        className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md bg-[var(--tn-primary)] px-3 text-xs font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
                      >
                        <Plug className="h-3.5 w-3.5" />
                        <span>Select & Connect Serial Port</span>
                      </button>
                      <button
                        type="button"
                        disabled={connState !== 'connected'}
                        onClick={() => void sendWebSerialLine('?')}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--tn-border)] px-3 text-xs font-medium text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] disabled:opacity-45 cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Query (?)</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {protocol === 'bridge' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--tn-text)]">
                      <Server className="h-4 w-4 text-[var(--tn-highlight)]" />
                      <span>Local Python FastAPI Machine Bridge</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void copyPythonBridge()}
                        className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tn-border)] px-2.5 text-[11px] font-medium text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
                      >
                        {bridgeCopied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        <span>{bridgeCopied ? 'Copied' : 'Copy Script'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={downloadPythonBridge}
                        className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tn-border)] px-2.5 text-[11px] font-medium text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
                      >
                        <Download className="h-3 w-3" />
                        <span>Download .py</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <input
                      value={bridgeUrl}
                      onChange={(e) => setBridgeUrl(e.target.value)}
                      placeholder="http://127.0.0.1:8765"
                      className="min-w-[200px] flex-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-xs font-mono-tech text-[var(--tn-text)]"
                    />
                    <button
                      type="button"
                      onClick={() => void checkFastApiBridge()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--tn-primary)] px-3.5 text-xs font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
                    >
                      <Plug className="h-3.5 w-3.5" />
                      <span>Verify Bridge</span>
                    </button>
                  </div>

                  {bridgeHealth && (
                    <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-3 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-emerald-400">
                          Bridge Handshake OK ({bridgeHealth.service})
                        </span>
                        <span className="font-mono-tech text-[var(--tn-text-subtle)]">
                          pyserial:{bridgeHealth.serial_available ? 'OK' : 'missing'} · asyncua:{bridgeHealth.opcua_available ? 'OK' : 'missing'} · pymodbus:{bridgeHealth.modbus_available ? 'OK' : 'missing'}
                        </span>
                      </div>
                      {bridgePorts.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <select
                            value={selectedBridgePort}
                            onChange={(e) => setSelectedBridgePort(e.target.value)}
                            className="flex-1 rounded border border-[var(--tn-border)] bg-[var(--tn-panel)] px-2.5 py-1 text-xs font-mono-tech text-[var(--tn-text)]"
                          >
                            {bridgePorts.map((p) => (
                              <option key={p.device} value={p.device}>
                                {p.device} — {p.description}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void connectBridgeSerialPort()}
                            className="rounded border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-3 py-1 text-xs font-medium text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
                          >
                            Open Port
                          </button>
                          <button
                            type="button"
                            onClick={() => setBridgePolling((v) => !v)}
                            className="rounded border border-[var(--tn-border)] px-3 py-1 text-xs text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
                          >
                            {bridgePolling ? 'Stop Poll' : 'Live Poll'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-2.5 text-[11px] font-mono-tech text-[var(--tn-text-muted)]">
                    <div className="flex items-center gap-1.5 text-[var(--tn-text-subtle)] mb-1 font-sans">
                      <Code2 className="h-3.5 w-3.5" />
                      <span>Run locally on the shop-floor PC connected to your machine:</span>
                    </div>
                    <div>pip install fastapi uvicorn pyserial asyncua pymodbus</div>
                    <div>uvicorn turebnex_machine_bridge:app --host 127.0.0.1 --port 8765</div>
                  </div>
                </div>
              )}

              {protocol === 'shared-folder' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--tn-text)]">
                      <HardDrive className="h-4 w-4 text-[var(--tn-highlight)]" />
                      <span>Configured Shared DNC Folder</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {fsAccessSupported && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const picker = (window as unknown as BrowserWithSerial).showDirectoryPicker;
                              if (!picker) return;
                              const handle = await picker();
                              setBrowserDirHandle(handle);
                              setConnState('connected');
                              appendLog('success', `Mounted local folder "${handle.name}" via File System Access API.`);
                            } catch (err: unknown) {
                              if (err instanceof Error && err.name !== 'AbortError') {
                                appendLog('error', err.message);
                              }
                            }
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tn-border)] px-2.5 text-[11px] font-medium text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
                        >
                          <FolderOpen className="h-3 w-3" />
                          <span>Pick Local Folder</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void refreshServerSharedFolder()}
                        className="inline-flex h-7 items-center gap-1 rounded bg-[var(--tn-primary)] px-2.5 text-[11px] font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Verify Server Folder</span>
                      </button>
                    </div>
                  </div>

                  <div className="text-[11px] text-[var(--tn-text-subtle)]">
                    Active Target:{' '}
                    <span className="font-mono-tech text-[var(--tn-text)]">
                      {browserDirHandle
                        ? `Local Folder: ${browserDirHandle.name}`
                        : `${sharedDirLabel} (${sharedConfigured ? 'TUREBNEX_SHARED_DIR' : 'default ./shared_cnc'})`}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={ncFilename}
                      onChange={(e) => setNcFilename(e.target.value)}
                      placeholder="part_program.nc"
                      className="min-w-[180px] flex-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-xs font-mono-tech text-[var(--tn-text)]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleWriteGcodeToSharedFolder()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel-alt)] px-3 text-xs font-medium text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Write Active CAM G-Code</span>
                    </button>
                  </div>

                  {sharedFiles.length > 0 && (
                    <div className="max-h-36 overflow-y-auto rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] divide-y divide-[var(--tn-border)]">
                      {sharedFiles.map((f) => (
                        <div
                          key={f.name}
                          className="flex items-center justify-between px-3 py-1.5 text-[11px] font-mono-tech"
                        >
                          <span className="text-[var(--tn-text)] truncate">{f.name}</span>
                          <span className="text-[var(--tn-text-subtle)]">
                            {f.sizeBytes.toLocaleString()} B · {formatClock(f.modifiedAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {protocol === 'mtconnect' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--tn-text)]">
                    <Activity className="h-4 w-4 text-[var(--tn-highlight)]" />
                    <span>MTConnect HTTP XML Agent</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={mtconnectUrl}
                      onChange={(e) => setMtconnectUrl(e.target.value)}
                      placeholder="http://192.168.1.40:5000"
                      className="min-w-[220px] flex-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-xs font-mono-tech text-[var(--tn-text)]"
                    />
                    <button
                      type="button"
                      onClick={() => void pollMtconnect()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--tn-primary)] px-3.5 text-xs font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
                    >
                      <Plug className="h-3.5 w-3.5" />
                      <span>Poll /current</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMtconnectPolling((v) => !v)}
                      className="inline-flex h-8 items-center rounded-md border border-[var(--tn-border)] px-3 text-xs text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
                    >
                      {mtconnectPolling ? 'Stop Auto-Poll' : 'Auto-Poll (2s)'}
                    </button>
                  </div>
                </div>
              )}

              {protocol === 'opcua' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--tn-text)]">
                    <Network className="h-4 w-4 text-[var(--tn-highlight)]" />
                    <span>OPC UA Industrial Endpoint (opc.tcp://)</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] text-[var(--tn-text-subtle)] mb-1">
                        Endpoint URL
                      </label>
                      <input
                        value={opcuaEndpoint}
                        onChange={(e) => setOpcuaEndpoint(e.target.value)}
                        placeholder="opc.tcp://192.168.1.50:4840"
                        className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-xs font-mono-tech text-[var(--tn-text)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--tn-text-subtle)] mb-1">
                        Node IDs (via FastAPI asyncua Bridge)
                      </label>
                      <input
                        value={opcuaNodeId}
                        onChange={(e) => setOpcuaNodeId(e.target.value)}
                        placeholder="i=2258, ns=2;s=SpindleRPM"
                        className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-xs font-mono-tech text-[var(--tn-text)]"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleOpcUaConnect()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--tn-primary)] px-3.5 text-xs font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
                    >
                      <Plug className="h-3.5 w-3.5" />
                      <span>Verify OPC UA Handshake</span>
                    </button>
                  </div>
                  {Object.keys(opcuaValues).length > 0 && (
                    <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-2.5 text-[11px] font-mono-tech space-y-1">
                      {Object.entries(opcuaValues).map(([nid, val]) => (
                        <div key={nid} className="flex justify-between gap-3">
                          <span className="text-[var(--tn-text-subtle)]">{nid}</span>
                          <span className="text-[var(--tn-text)]">{val}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {protocol === 'modbus' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--tn-text)]">
                    <Cpu className="h-4 w-4 text-[var(--tn-highlight)]" />
                    <span>Modbus TCP Register Polling</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
                    <div className="col-span-2">
                      <label className="block text-[11px] text-[var(--tn-text-subtle)] mb-1">
                        Host / IP
                      </label>
                      <input
                        value={modbusHost}
                        onChange={(e) => setModbusHost(e.target.value)}
                        className="w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2.5 py-1.5 text-xs font-mono-tech text-[var(--tn-text)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--tn-text-subtle)] mb-1">
                        Port
                      </label>
                      <input
                        type="number"
                        value={modbusPort}
                        onChange={(e) => setModbusPort(Number(e.target.value))}
                        className="w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 py-1.5 text-xs font-mono-tech text-[var(--tn-text)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--tn-text-subtle)] mb-1">
                        Unit
                      </label>
                      <input
                        type="number"
                        value={modbusUnitId}
                        onChange={(e) => setModbusUnitId(Number(e.target.value))}
                        className="w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 py-1.5 text-xs font-mono-tech text-[var(--tn-text)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--tn-text-subtle)] mb-1">
                        Start Reg
                      </label>
                      <input
                        type="number"
                        value={modbusStartReg}
                        onChange={(e) => setModbusStartReg(Number(e.target.value))}
                        className="w-full rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2 py-1.5 text-xs font-mono-tech text-[var(--tn-text)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--tn-text-subtle)] mb-1">
                        FC / Count
                      </label>
                      <div className="flex gap-1">
                        <select
                          value={modbusFc}
                          onChange={(e) => setModbusFc(Number(e.target.value) === 4 ? 4 : 3)}
                          className="w-1/2 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1 py-1.5 text-[11px] font-mono-tech text-[var(--tn-text)]"
                        >
                          <option value={3}>FC3</option>
                          <option value={4}>FC4</option>
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={32}
                          value={modbusCount}
                          onChange={(e) => setModbusCount(Number(e.target.value))}
                          className="w-1/2 rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-1.5 py-1.5 text-xs font-mono-tech text-[var(--tn-text)]"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleModbusRead()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--tn-primary)] px-3.5 text-xs font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
                    >
                      <Plug className="h-3.5 w-3.5" />
                      <span>Read Modbus Registers</span>
                    </button>
                  </div>
                  {modbusRegisters.length > 0 && (
                    <div className="grid grid-cols-4 gap-2 pt-1">
                      {modbusRegisters.map((val, idx) => (
                        <div
                          key={idx}
                          className="rounded border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-2.5 py-1.5 font-mono-tech text-[11px]"
                        >
                          <div className="text-[10px] text-[var(--tn-text-subtle)]">
                            R{modbusStartReg + idx}
                          </div>
                          <div className="font-semibold text-[var(--tn-text)]">
                            {val} <span className="text-[10px] text-[var(--tn-text-subtle)]">(0x{val.toString(16).toUpperCase()})</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Error Banner */}
              {lastError && (
                <div className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
                  <span>{lastError}</span>
                </div>
              )}

              {/* Direct G-Code / MDI Transmit Bar for live bidirectional streams */}
              {(protocol === 'serial' || protocol === 'bridge') && (
                <div className="border-t border-[var(--tn-border)] pt-3 flex flex-wrap items-center gap-2">
                  <input
                    value={manualCommand}
                    onChange={(e) => setManualCommand(e.target.value)}
                    disabled={connState !== 'connected'}
                    placeholder="Manual CNC / MDI command (e.g. ?, $$, G00 X10)"
                    className="min-w-[200px] flex-1 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-xs font-mono-tech text-[var(--tn-text)] disabled:opacity-50"
                  />
                  <button
                    type="button"
                    disabled={connState !== 'connected'}
                    onClick={() => void handleSendManualCommand()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 text-xs font-medium text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] disabled:opacity-45 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send MDI</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right 5 cols: Live Machine Status, Telemetry & Connection Logs */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--tn-text-subtle)]">
                  Live Machine Telemetry
                </h2>
                <span className="font-mono-tech text-[11px] text-[var(--tn-text-subtle)]">
                  {formatClock(telemetry.updatedAt)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-2.5">
                  <div className="text-[10px] text-[var(--tn-text-subtle)]">Machine State</div>
                  <div className="mt-0.5 font-mono-tech font-bold text-[var(--tn-text)]">
                    {telemetry.executionState}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-2.5">
                  <div className="text-[10px] text-[var(--tn-text-subtle)]">Mode / Program</div>
                  <div className="mt-0.5 font-mono-tech font-semibold text-[var(--tn-text)] truncate">
                    {telemetry.controllerMode || telemetry.programName || '—'}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-2.5">
                  <div className="text-[10px] text-[var(--tn-text-subtle)]">Spindle Speed</div>
                  <div className="mt-0.5 font-mono-tech font-semibold text-[var(--tn-highlight)]">
                    {telemetry.spindleRpm !== null ? `${telemetry.spindleRpm} RPM` : '—'}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-2.5">
                  <div className="text-[10px] text-[var(--tn-text-subtle)]">Feedrate</div>
                  <div className="mt-0.5 font-mono-tech font-semibold text-[var(--tn-text)]">
                    {telemetry.feedMmMin !== null ? `${telemetry.feedMmMin} mm/min` : '—'}
                  </div>
                </div>
              </div>

              <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-2.5">
                <div className="text-[10px] text-[var(--tn-text-subtle)] mb-1">
                  Axis Coordinates (mm)
                </div>
                <div className="grid grid-cols-3 gap-2 font-mono-tech text-xs">
                  <div>
                    <span className="text-[var(--tn-text-subtle)]">X </span>
                    <span className="font-semibold text-[var(--tn-text)]">
                      {telemetry.axesMm.x !== null ? telemetry.axesMm.x.toFixed(3) : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--tn-text-subtle)]">Y </span>
                    <span className="font-semibold text-[var(--tn-text)]">
                      {telemetry.axesMm.y !== null ? telemetry.axesMm.y.toFixed(3) : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--tn-text-subtle)]">Z </span>
                    <span className="font-semibold text-[var(--tn-text)]">
                      {telemetry.axesMm.z !== null ? telemetry.axesMm.z.toFixed(3) : '—'}
                    </span>
                  </div>
                </div>
              </div>

              {(telemetry.machineInfo || telemetry.rawSummary) && (
                <div className="rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-2.5 text-[11px] space-y-1">
                  {telemetry.machineInfo && (
                    <div className="font-medium text-[var(--tn-text)] truncate">
                      {telemetry.machineInfo}
                    </div>
                  )}
                  {telemetry.rawSummary && (
                    <div className="font-mono-tech text-[var(--tn-text-subtle)] break-all">
                      {telemetry.rawSummary}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Timestamped Connection Logs */}
            <div className="rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--tn-text-subtle)]">
                  Connection Logs
                </h2>
                <button
                  type="button"
                  onClick={() => setLogs([])}
                  className="text-[11px] text-[var(--tn-text-subtle)] hover:text-[var(--tn-text)] cursor-pointer"
                >
                  Clear
                </button>
              </div>
              <div className="tn-scrollbar max-h-48 overflow-y-auto rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] p-2 space-y-1 font-mono-tech text-[11px]">
                {logs.length === 0 ? (
                  <div className="text-[var(--tn-text-subtle)] py-2 text-center">No log events</div>
                ) : (
                  logs.map((entry) => (
                    <div key={entry.id} className="leading-snug break-words">
                      <span className="text-[var(--tn-text-subtle)] mr-1.5">
                        [{formatClock(entry.ts)}]
                      </span>
                      <span
                        className={
                          entry.level === 'error'
                            ? 'text-red-400'
                            : entry.level === 'warn'
                              ? 'text-amber-300'
                              : entry.level === 'success'
                                ? 'text-emerald-400'
                                : 'text-[var(--tn-text-muted)]'
                        }
                      >
                        {entry.message}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Registered Shop Floor Machine Profiles (Preserved CRUD) */}
        <div className="space-y-4 border-t border-[var(--tn-border)] pt-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--tn-text)]">
                Registered Machine Profiles
              </h2>
              <p className="mt-0.5 text-xs text-[var(--tn-text-subtle)]">
                Local shop-floor CNC machine definitions, work envelopes, controllers, and post-processors stored in IndexedDB.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowProfileForm((v) => !v)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-3 text-xs font-semibold text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{showProfileForm ? 'Cancel' : 'Register Machine'}</span>
            </button>
          </div>

          {showProfileForm && (
            <form
              onSubmit={(e) => void handleCreateProfile(e)}
              className="grid grid-cols-1 gap-4 rounded-lg border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] p-5 sm:grid-cols-2 lg:grid-cols-3"
            >
              <div>
                <label className="block text-[11px] font-medium text-[var(--tn-text-subtle)] mb-1">
                  Machine Name
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Mazak Variaxis i-300"
                  className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-xs text-[var(--tn-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--tn-text-subtle)] mb-1">
                  Machine Class
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as MachineProfile['type'])}
                  className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-xs text-[var(--tn-text)]"
                >
                  <option>5-Axis Mill</option>
                  <option>3-Axis Mill</option>
                  <option>CNC Lathe</option>
                  <option>Metal Additive</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--tn-text-subtle)] mb-1">
                  Controller
                </label>
                <input
                  value={controller}
                  onChange={(e) => setController(e.target.value)}
                  placeholder="e.g. Fanuc 31i-B5"
                  className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-xs text-[var(--tn-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--tn-text-subtle)] mb-1">
                  Work Envelope (mm)
                </label>
                <input
                  value={envelopeMm}
                  onChange={(e) => setEnvelopeMm(e.target.value)}
                  className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-xs font-mono-tech text-[var(--tn-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--tn-text-subtle)] mb-1">
                  Max Spindle RPM
                </label>
                <input
                  type="number"
                  value={maxRpm}
                  onChange={(e) => setMaxRpm(Number(e.target.value))}
                  className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-xs font-mono-tech text-[var(--tn-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--tn-text-subtle)] mb-1">
                  Post-Processor File
                </label>
                <input
                  value={postProcessor}
                  onChange={(e) => setPostProcessor(e.target.value)}
                  className="w-full rounded-md border border-[var(--tn-border)] bg-[var(--tn-panel-alt)] px-3 py-1.5 text-xs font-mono-tech text-[var(--tn-text)]"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                <button
                  type="submit"
                  className="rounded-md bg-[var(--tn-primary)] px-4 py-2 text-xs font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
                >
                  Save Machine Profile
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-lg border border-[var(--tn-border)] bg-[var(--tn-panel)]">
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--tn-border)] text-[11px] font-medium text-[var(--tn-text-subtle)]">
                  <th className="py-2.5 pl-4 pr-3 font-medium">Machine</th>
                  <th className="px-3 py-2.5 font-medium">Type</th>
                  <th className="px-3 py-2.5 font-medium">Controller</th>
                  <th className="px-3 py-2.5 font-medium">Envelope (mm)</th>
                  <th className="px-3 py-2.5 font-medium">Max RPM</th>
                  <th className="px-3 py-2.5 font-medium">Post</th>
                  <th className="py-2.5 pl-3 pr-4 text-right font-medium">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--tn-border)]">
                {machines.map((m) => (
                  <tr key={m.id} className="hover:bg-[var(--tn-surface-hover)] transition-colors">
                    <td className="py-3 pl-4 pr-3">
                      <div className="font-semibold text-[var(--tn-text)]">{m.name}</div>
                      <div className="text-[11px] text-[var(--tn-text-subtle)]">{m.notes}</div>
                    </td>
                    <td className="px-3 py-3 text-[var(--tn-text-muted)]">{m.type}</td>
                    <td className="px-3 py-3 text-[var(--tn-text-muted)]">{m.controller}</td>
                    <td className="px-3 py-3 font-mono-tech text-[var(--tn-text-muted)]">
                      {m.envelopeMm}
                    </td>
                    <td className="px-3 py-3 font-mono-tech text-[var(--tn-text-muted)]">
                      {m.maxRpm > 0 ? m.maxRpm.toLocaleString() : 'N/A'}
                    </td>
                    <td className="px-3 py-3 font-mono-tech text-[var(--tn-highlight)]">
                      {m.postProcessor}
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <span className="text-[11px] text-[var(--tn-text-muted)]">
                          {m.availability}
                        </span>
                        <button
                          type="button"
                          onClick={() => void removeMachine(m.id)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--tn-text-subtle)] hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                          aria-label={`Remove ${m.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
