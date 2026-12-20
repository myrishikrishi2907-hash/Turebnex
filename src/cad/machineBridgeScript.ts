export interface MachineBridgeTelemetry {
  connected: boolean;
  protocol: 'serial' | 'bridge' | 'shared-folder' | 'mtconnect' | 'opcua' | 'modbus';
  executionState: string;
  controllerMode?: string;
  programName?: string;
  axesMm: { x: number | null; y: number | null; z: number | null };
  spindleRpm: number | null;
  feedMmMin: number | null;
  alarm?: string | null;
  machineInfo?: string;
  rawSummary?: string;
  updatedAt: number;
}

export const PYTHON_FASTAPI_BRIDGE_FILENAME = 'turebnex_machine_bridge.py';

export const PYTHON_FASTAPI_BRIDGE_SCRIPT = `"""
TurebNex Local Machine Connectivity Bridge (FastAPI)
-----------------------------------------------------
Allows TurebNex (browser / PWA) to talk to local CNC hardware over:
  - USB/RS-232 Serial (GRBL, Marlin, Smoothieware, Fanuc Drip) via pyserial
  - OPC UA (opc.tcp://...) via asyncua
  - Modbus TCP / RTU via pymodbus
  - MTConnect HTTP Agent proxy
  - Local Shared CNC Drop Folder

Install dependencies:
  pip install fastapi uvicorn pyserial asyncua pymodbus httpx

Run:
  uvicorn turebnex_machine_bridge:app --host 127.0.0.1 --port 8765
"""

import os
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

try:
    import serial
    import serial.tools.list_ports
except ImportError:
    serial = None

try:
    from asyncua import Client as OpcUaClient
except ImportError:
    OpcUaClient = None

try:
    from pymodbus.client import ModbusTcpClient
except ImportError:
    ModbusTcpClient = None

SHARED_FOLDER = Path(os.environ.get("TUREBNEX_SHARED_DIR", "./shared_cnc")).resolve()

app = FastAPI(title="TurebNex Machine Bridge", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

serial_conn = None


class SerialConnectReq(BaseModel):
    port: str
    baudrate: int = 115200


class CommandReq(BaseModel):
    command: str


class OpcUaReadReq(BaseModel):
    endpoint: str
    node_ids: list[str] = ["i=2258"]


class ModbusReadReq(BaseModel):
    host: str
    port: int = 502
    address: int = 0
    count: int = 8
    unit_id: int = 1


@app.get("/health")
def health():
    return {
        "ok": True,
        "service": "turebnex-machine-bridge",
        "serial_available": serial is not None,
        "opcua_available": OpcUaClient is not None,
        "modbus_available": ModbusTcpClient is not None,
        "shared_dir": str(SHARED_FOLDER),
    }


@app.get("/serial/ports")
def list_serial_ports():
    if serial is None:
        raise HTTPException(status_code=501, detail="pyserial is not installed")
    return {"ports": [{"device": p.device, "description": p.description} for p in serial.tools.list_ports.comports()]}


@app.post("/serial/connect")
def connect_serial(req: SerialConnectReq):
    global serial_conn
    if serial is None:
        raise HTTPException(status_code=501, detail="pyserial is not installed")
    if serial_conn and serial_conn.is_open:
        serial_conn.close()
    serial_conn = serial.Serial(req.port, req.baudrate, timeout=1.5)
    return {"connected": True, "port": req.port, "baudrate": req.baudrate}


@app.get("/telemetry")
def telemetry():
    if serial_conn and serial_conn.is_open:
        serial_conn.write(b"?\\n")
        line = serial_conn.readline().decode("utf-8", errors="ignore").strip()
        return {
            "connected": True,
            "executionState": "ACTIVE" if "Run" in line else "IDLE",
            "raw": line or "Serial open (no status payload)",
        }
    return {"connected": False, "executionState": "OFFLINE", "raw": "No active serial session"}


@app.post("/command")
def send_command(req: CommandReq):
    if not (serial_conn and serial_conn.is_open):
        raise HTTPException(status_code=409, detail="Serial port not connected")
    serial_conn.write((req.command.strip() + "\\n").encode("utf-8"))
    reply = serial_conn.readline().decode("utf-8", errors="ignore").strip()
    return {"sent": req.command, "reply": reply}


@app.post("/opcua/read")
async def read_opcua(req: OpcUaReadReq):
    if OpcUaClient is None:
        raise HTTPException(status_code=501, detail="asyncua is not installed")
    async with OpcUaClient(url=req.endpoint, timeout=4) as client:
        values = {}
        for nid in req.node_ids[:16]:
            node = client.get_node(nid)
            values[nid] = str(await node.read_value())
        return {"connected": True, "endpoint": req.endpoint, "values": values}


@app.post("/modbus/read")
def read_modbus(req: ModbusReadReq):
    if ModbusTcpClient is None:
        raise HTTPException(status_code=501, detail="pymodbus is not installed")
    client = ModbusTcpClient(req.host, port=req.port, timeout=3)
    if not client.connect():
        raise HTTPException(status_code=502, detail=f"Unable to connect to {req.host}:{req.port}")
    try:
        res = client.read_holding_registers(req.address, count=req.count, slave=req.unit_id)
        if res.isError():
            raise HTTPException(status_code=502, detail=str(res))
        return {"connected": True, "registers": res.registers}
    finally:
        client.close()


@app.get("/shared-folder/files")
def list_shared_files():
    SHARED_FOLDER.mkdir(parents=True, exist_ok=True)
    files = sorted([f.name for f in SHARED_FOLDER.iterdir() if f.is_file()])
    return {"directory": str(SHARED_FOLDER), "files": files}
`;
