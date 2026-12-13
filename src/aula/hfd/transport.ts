/**
 * AULA / SONiX HFD (`0xAA`/`0x55`) transport framing for WebHID.
 *
 * Used by Hall-effect keyboards such as the AULA MINI60HE MAX over both
 * USB wired (`0x0C45:0x80A1`, collection `0xFF68:0x0061`, 64-byte reports)
 * and 2.4 GHz wireless receiver (`0x0C45:0xFEFC`, collection `0xFF80:0x0001`,
 * 32-byte reports).
 *
 * Packet layout (Report ID `0x00` is passed separately to WebHID):
 * - TX chunk (`32` or `64` bytes):
 *   `[0xAA, cmd, chunkLen, addrLo, addrHi, 0x00, isLast ? 1 : 0, 0x00, ...payload]`
 * - RX reply (`32` or `64` bytes):
 *   `[0x55, cmd, chunkLen, addrLo, addrHi, 0x00, isLast, 0x00, ...payload]`
 */

export const AULA_HFD_VENDOR_ID = 0x0c45;
export const AULA_HFD_MINI60_HE_MAX_USB_PID = 0x80a1;
export const AULA_HFD_MINI60_HE_MAX_RECEIVER_PID = 0xfefc;

export const AULA_HFD_USB_USAGE_PAGE = 0xff68;
export const AULA_HFD_USB_USAGE = 0x0061;
export const AULA_HFD_RECEIVER_USAGE_PAGE = 0xff80;
export const AULA_HFD_RECEIVER_USAGE = 0x0001;

export const AULA_HFD_REPORT_ID = 0x00;
export const AULA_HFD_TX_MAGIC = 0xaa;
export const AULA_HFD_RX_MAGIC = 0x55;
export const AULA_HFD_NOTIFY_MAGIC = 0xfa;

export const AULA_HFD_HEADER_SIZE = 8;
export const AULA_HFD_USB_REPORT_SIZE = 64;
export const AULA_HFD_RECEIVER_REPORT_SIZE = 32;
export const AULA_HFD_USB_CHUNK_DATA = AULA_HFD_USB_REPORT_SIZE - AULA_HFD_HEADER_SIZE;
export const AULA_HFD_RECEIVER_CHUNK_DATA = AULA_HFD_RECEIVER_REPORT_SIZE - AULA_HFD_HEADER_SIZE;

export const AULA_HFD_COMMAND = {
  getDeviceInfo: 0x10,
  getGameMode: 0x11,
  getKey: 0x12,
  getLedEffect: 0x13,
  getCustomLed: 0x14,
  getMacro: 0x15,
  getFnKey: 0x16,
  getMagneticRt: 0x17,
  getDks: 0x18,
  setGameMode: 0x21,
  setKey: 0x22,
  setLedEffect: 0x23,
  setCustomLed: 0x24,
  setMacro: 0x25,
  setFnKey: 0x26,
  setMagneticRt: 0x27,
  setDks: 0x28,
} as const;

export const AULA_HFD_BLOCK_SIZE = {
  deviceInfo: 56,
  gameMode: 56,
  keyMatrix: 512,
  ledEffect: 16,
  customLed: 512,
  fnMatrix: 512,
  magneticRt: 1024,
} as const;

export type AulaHfdTransportKind = "usb" | "receiver";

export interface AulaHfdChunkPacket {
  addr: number;
  length: number;
  isLast: boolean;
  packet: Uint8Array<ArrayBuffer>;
}

export interface AulaHfdAckReply {
  kind: "ack";
  cmd: number;
  length: number;
  addr: number;
  isLast: boolean;
  data: Uint8Array;
}

export interface AulaHfdNotifyReply {
  kind: "notify";
  raw: Uint8Array;
}

export type AulaHfdReply = AulaHfdAckReply | AulaHfdNotifyReply;

function assertReportSize(reportSize: number): void {
  if (reportSize !== AULA_HFD_RECEIVER_REPORT_SIZE && reportSize !== AULA_HFD_USB_REPORT_SIZE) {
    throw new RangeError(`AULA HFD report size must be ${AULA_HFD_RECEIVER_REPORT_SIZE} or ${AULA_HFD_USB_REPORT_SIZE}.`);
  }
}

export function reportSizeForTransport(transport: AulaHfdTransportKind): number {
  return transport === "receiver" ? AULA_HFD_RECEIVER_REPORT_SIZE : AULA_HFD_USB_REPORT_SIZE;
}

export function encodeAulaHfdChunk(options: {
  cmd: number;
  chunkLen: number;
  addr: number;
  isLast: boolean;
  payload?: Uint8Array | null;
  reportSize?: number;
}): Uint8Array<ArrayBuffer> {
  const reportSize = options.reportSize ?? AULA_HFD_USB_REPORT_SIZE;
  assertReportSize(reportSize);
  const maxChunkData = reportSize - AULA_HFD_HEADER_SIZE;
  if (!Number.isInteger(options.chunkLen) || options.chunkLen < 0 || options.chunkLen > maxChunkData) {
    throw new RangeError(`AULA HFD chunk length ${options.chunkLen} out of range (0..${maxChunkData}).`);
  }
  if (!Number.isInteger(options.addr) || options.addr < 0 || options.addr > 0xffff) {
    throw new RangeError(`AULA HFD chunk address ${options.addr} out of range (0..65535).`);
  }
  if (options.payload && options.payload.length < options.chunkLen) {
    throw new RangeError(`AULA HFD chunk payload too short (${options.payload.length} < ${options.chunkLen}).`);
  }

  const packet = new Uint8Array(reportSize);
  packet[0] = AULA_HFD_TX_MAGIC;
  packet[1] = options.cmd & 0xff;
  packet[2] = options.chunkLen & 0xff;
  packet[3] = options.addr & 0xff;
  packet[4] = (options.addr >> 8) & 0xff;
  packet[5] = 0x00;
  packet[6] = options.isLast ? 0x01 : 0x00;
  packet[7] = 0x00;

  if (options.payload) {
    packet.set(options.payload.subarray(0, options.chunkLen), AULA_HFD_HEADER_SIZE);
  }
  return packet;
}

export function encodeAulaHfdTransfer(options: {
  cmd: number;
  totalSize: number;
  data?: Uint8Array | null;
  reportSize?: number;
  addrStart?: number;
}): AulaHfdChunkPacket[] {
  const reportSize = options.reportSize ?? AULA_HFD_USB_REPORT_SIZE;
  assertReportSize(reportSize);
  const maxChunkData = reportSize - AULA_HFD_HEADER_SIZE;
  if (!Number.isInteger(options.totalSize) || options.totalSize <= 0) {
    throw new RangeError(`AULA HFD block size must be positive (got ${options.totalSize}).`);
  }
  if (options.data && options.data.length < options.totalSize) {
    throw new RangeError(`AULA HFD TX buffer too short (${options.data.length} < ${options.totalSize}).`);
  }

  const addrStart = options.addrStart ?? 0;
  const chunkCount = Math.ceil(options.totalSize / maxChunkData);
  const packets: AulaHfdChunkPacket[] = [];

  for (let index = 0; index < chunkCount; index += 1) {
    const addr = addrStart + index * maxChunkData;
    const remaining = options.totalSize - index * maxChunkData;
    const chunkLen = index === chunkCount - 1 ? remaining : maxChunkData;
    const isLast = index === chunkCount - 1;
    const sliceStart = index * maxChunkData;
    const payload = options.data ? options.data.subarray(sliceStart, sliceStart + chunkLen) : null;

    packets.push({
      addr,
      length: chunkLen,
      isLast,
      packet: encodeAulaHfdChunk({
        cmd: options.cmd,
        chunkLen,
        addr,
        isLast,
        payload,
        reportSize,
      }),
    });
  }
  return packets;
}

export function decodeAulaHfdReply(viewOrBytes: DataView | Uint8Array): AulaHfdReply | null {
  const bytes = viewOrBytes instanceof Uint8Array
    ? viewOrBytes
    : new Uint8Array(viewOrBytes.buffer, viewOrBytes.byteOffset, viewOrBytes.byteLength);

  if (bytes.length === 0) return null;

  if (bytes[0] === AULA_HFD_NOTIFY_MAGIC || (bytes.length > 1 && bytes[0] === 0x00 && bytes[1] === AULA_HFD_NOTIFY_MAGIC)) {
    return { kind: "notify", raw: bytes.slice() };
  }

  if (bytes.length < AULA_HFD_HEADER_SIZE || bytes[0] !== AULA_HFD_RX_MAGIC) {
    return null;
  }

  const cmd = bytes[1]!;
  const length = bytes[2]!;
  const addr = bytes[3]! | (bytes[4]! << 8);
  const isLast = bytes[6] === 0x01;
  const data = bytes.slice(AULA_HFD_HEADER_SIZE);

  return { kind: "ack", cmd, length, addr, isLast, data };
}

export function assembleAulaHfdBlock(replies: readonly AulaHfdAckReply[], totalSize: number): Uint8Array {
  const output = new Uint8Array(totalSize);
  for (const reply of replies) {
    if (reply.addr < 0 || reply.addr >= totalSize) continue;
    const remaining = totalSize - reply.addr;
    const chunkLen = Math.min(reply.length, reply.data.length, remaining);
    if (chunkLen <= 0) continue;
    output.set(reply.data.subarray(0, chunkLen), reply.addr);
  }
  return output;
}
