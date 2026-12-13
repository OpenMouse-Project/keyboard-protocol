/**
 * AULA HUB Bytech V3 / Wireless8K transport framing (USB Report 0x09).
 *
 * Two layers carry configuration traffic over the 0xFF60:0x61 collection:
 * 1. Report 0x09 fragmentation with 3-bit sequence numbers, 14-byte chunks,
 *    bidirectional zero-length ACKs, and 8-bit additive checksums.
 * 2. 63-byte V3 business packets (`0x09 || B[0..62]` on TX, `B[0..62]` on RX)
 *    carrying command, param, aux, page counters, payload length, up to 56
 *    payload bytes, and a complemented checksum.
 *
 * Evidence: hardware captures and independent read-back tests on an AULA
 * HERO 68 XS through its 8K wireless receiver (372E:106C, firmware 0x0117).
 */

export const AULA_VENDOR_ID = 0x372e;
export const AULA_HERO_68_XS_RECEIVER_PID = 0x106c;
export const AULA_CONFIG_USAGE_PAGE = 0xff60;
export const AULA_CONFIG_USAGE = 0x61;

/** HID report ID for Wireless8K fragmented packets and receiver link events. */
export const AULA_REPORT_ID = 0x09;
/** WebHID payload size for report 0x09 (hidraw prepends 0x09 for 20 bytes). */
export const AULA_REPORT_DATA_SIZE = 19;
export const AULA_FRAGMENT_MAGIC = 0x66;
export const AULA_RECEIVER_EVENT_MAGIC = 0x0a;
export const AULA_FRAGMENT_MAX_DATA = 14;

/** Host-to-device V3 business packet length (`0x09` prefix + 63-byte body). */
export const AULA_TX_PACKET_SIZE = 64;
/** Device-to-host V3 business packet length (63-byte body). */
export const AULA_RX_PACKET_SIZE = 63;
/** Maximum payload bytes in a single V3 business packet. */
export const AULA_V3_MAX_PAYLOAD = 56;

export interface AulaDataFragment {
  kind: "data";
  seq: number;
  total: number;
  index: number;
  data: Uint8Array;
}

export interface AulaAckFragment {
  kind: "ack";
  seq: number;
  total: number;
  index: number;
}

export interface AulaReceiverLinkEvent {
  kind: "receiver-link";
  connected: boolean;
}

export type AulaReport09Frame = AulaDataFragment | AulaAckFragment | AulaReceiverLinkEvent;

export interface AulaFragmentEntry {
  seq: number;
  total: number;
  index: number;
  frame: Uint8Array<ArrayBuffer>;
}

export interface AulaV3Packet {
  cmd: number;
  param: number;
  aux: number;
  pages: number;
  page: number;
  len: number;
  /** Full 56-byte data region `B[6..61]`. Some `0x82` replies populate bytes while setting `len = 0`. */
  data: Uint8Array;
  /** Slice `B[6..6+len]` when `len <= 56`. */
  payload: Uint8Array;
  raw: Uint8Array;
}

export type AulaV3Event =
  | { kind: "link"; connected: boolean }
  | { kind: "battery"; percent: number; charging: boolean; full: boolean; statusByte: number }
  | { kind: "system"; system: number }
  | { kind: "profile"; profileIndex: number }
  | { kind: "lighting"; selector: number; value: number; rgb?: readonly [number, number, number] }
  | { kind: "flags"; winLock: boolean; wasdSwap: boolean; fullKeyLock: boolean; sideSync: boolean; raw: number };

/** Low 8 bits of the sum of `bytes[0..length-1]`. */
export function aulaSum8(bytes: ArrayLike<number>, length = bytes.length): number {
  let sum = 0;
  for (let i = 0; i < length; i += 1) sum = (sum + (bytes[i]! & 0xff)) & 0xff;
  return sum;
}

/**
 * V3 business packet checksum over the 62-byte body prefix `B[0..61]`:
 * `(0xFF - ((0x09 + sum(B[0..61])) & 0xFF)) & 0xFF`.
 */
export function aulaV3Checksum(bodyPrefix62: ArrayLike<number>): number {
  if (bodyPrefix62.length < 62) throw new RangeError("V3 checksum requires 62 body bytes.");
  return (0xff - ((AULA_REPORT_ID + aulaSum8(bodyPrefix62, 62)) & 0xff)) & 0xff;
}

/** Encodes one 19-byte Report 0x09 fragment (or ACK when `chunk` is empty). */
export function encodeAulaFragment(
  seq: number,
  total: number,
  index: number,
  chunk: ArrayLike<number> = [],
): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(seq) || seq < 0 || seq > 7) throw new RangeError(`Invalid AULA fragment seq ${seq}.`);
  if (!Number.isInteger(total) || total < 1 || total > 0x7f) throw new RangeError(`Invalid AULA fragment total ${total}.`);
  if (!Number.isInteger(index) || index < 1 || index > total) throw new RangeError(`Invalid AULA fragment index ${index}.`);
  if (chunk.length > AULA_FRAGMENT_MAX_DATA) throw new RangeError(`AULA fragment data too long (${chunk.length}).`);

  const out = new Uint8Array(AULA_REPORT_DATA_SIZE);
  out[0] = AULA_FRAGMENT_MAGIC;
  out[1] = (((seq >> 2) & 1) << 7) | (total & 0x7f);
  out[2] = (((seq >> 1) & 1) << 7) | (index & 0x7f);
  out[3] = ((seq & 1) << 7) | (chunk.length & 0x7f);
  for (let i = 0; i < chunk.length; i += 1) out[4 + i] = chunk[i]! & 0xff;
  out[4 + chunk.length] = aulaSum8(out, 4 + chunk.length);
  return out;
}

/** Encodes a 19-byte Report 0x09 ACK frame matching `(seq, total, index)`. */
export function encodeAulaAck(seq: number, total: number, index: number): Uint8Array<ArrayBuffer> {
  return encodeAulaFragment(seq, total, index);
}

/** Normalises a Report 0x09 buffer to its 19 data bytes (dropping a leading `0x09` report ID when 20 bytes). */
export function normalizeAulaReport09(source: DataView | Uint8Array): Uint8Array {
  const bytes = source instanceof Uint8Array
    ? source
    : new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  if (bytes.length === AULA_REPORT_DATA_SIZE + 1 && bytes[0] === AULA_REPORT_ID) {
    return bytes.subarray(1);
  }
  return bytes;
}

/** Decodes a 19-byte (or 20-byte with report ID) Report 0x09 frame, or returns `null` if invalid. */
export function decodeAulaReport09(source: DataView | Uint8Array): AulaReport09Frame | null {
  const data = normalizeAulaReport09(source);
  if (data.length < AULA_REPORT_DATA_SIZE) return null;

  if (data[0] === AULA_RECEIVER_EVENT_MAGIC) {
    const expectedChecksum = (AULA_REPORT_ID + aulaSum8(data, 18)) & 0xff;
    if (data[18] !== expectedChecksum) return null;
    if (data[4] === 0x02) {
      return { kind: "receiver-link", connected: data[5] !== 0 };
    }
    return null;
  }

  if (data[0] !== AULA_FRAGMENT_MAGIC) return null;
  const seq = (((data[1]! >> 7) & 1) << 2) | (((data[2]! >> 7) & 1) << 1) | ((data[3]! >> 7) & 1);
  const total = data[1]! & 0x7f;
  const index = data[2]! & 0x7f;
  const length = data[3]! & 0x7f;
  if (total < 1 || index < 1 || index > total || length > AULA_FRAGMENT_MAX_DATA) return null;
  const checksumIndex = 4 + length;
  if (data[checksumIndex] !== aulaSum8(data, checksumIndex)) return null;

  if (length === 0) {
    return { kind: "ack", seq, total, index };
  }
  return {
    kind: "data",
    seq,
    total,
    index,
    data: data.slice(4, 4 + length),
  };
}

/** Splits a host-to-device V3 business packet (typically 64 bytes) into 19-byte Report 0x09 fragments. */
export function fragmentAulaPacket(
  packet: Uint8Array,
  startSeq = 1,
): { fragments: AulaFragmentEntry[]; nextSeq: number } {
  if (packet.length === 0) throw new RangeError("Cannot fragment an empty AULA packet.");
  const total = Math.ceil(packet.length / AULA_FRAGMENT_MAX_DATA);
  const fragments: AulaFragmentEntry[] = [];
  let seq = startSeq & 7;
  for (let i = 0; i < total; i += 1) {
    const chunk = packet.subarray(i * AULA_FRAGMENT_MAX_DATA, (i + 1) * AULA_FRAGMENT_MAX_DATA);
    const index = i + 1;
    fragments.push({
      seq,
      total,
      index,
      frame: encodeAulaFragment(seq, total, index, chunk),
    });
    seq = (seq + 1) & 7;
  }
  return { fragments, nextSeq: seq };
}

/** Builds a 64-byte host-to-device V3 business packet (`0x09 || B[0..62]`). */
export function encodeAulaV3Request(options: {
  cmd: number;
  param?: number;
  aux?: number;
  pages?: number;
  page?: number;
  data?: ArrayLike<number>;
}): Uint8Array<ArrayBuffer> {
  const { cmd, param = 0, aux = 0, pages = 1, page = 0, data = [] } = options;
  if (data.length > AULA_V3_MAX_PAYLOAD) {
    throw new RangeError(`AULA V3 payload length ${data.length} exceeds ${AULA_V3_MAX_PAYLOAD} bytes.`);
  }
  const out = new Uint8Array(AULA_TX_PACKET_SIZE);
  out[0] = AULA_REPORT_ID;
  const body = out.subarray(1);
  body[0] = cmd & 0xff;
  body[1] = param & 0xff;
  body[2] = aux & 0xff;
  body[3] = pages & 0xff;
  body[4] = page & 0xff;
  body[5] = data.length & 0xff;
  for (let i = 0; i < data.length; i += 1) body[6 + i] = data[i]! & 0xff;
  body[62] = aulaV3Checksum(body);
  return out;
}

/** Decodes a reassembled 63-byte device-to-host V3 business packet, or returns `null` if invalid. */
export function decodeAulaV3Reply(body: Uint8Array): AulaV3Packet | null {
  if (body.length !== AULA_RX_PACKET_SIZE) return null;
  if (body[62] !== aulaV3Checksum(body)) return null;
  const len = body[5]!;
  const safeLen = Math.min(len, AULA_V3_MAX_PAYLOAD);
  const data = body.slice(6, 62);
  return {
    cmd: body[0]!,
    param: body[1]!,
    aux: body[2]!,
    pages: body[3]!,
    page: body[4]!,
    len,
    data,
    payload: data.subarray(0, safeLen),
    raw: body.slice(),
  };
}

/** Decodes an unsolicited `0xFE` V3 event packet, or returns `null` when not a recognised event. */
export function decodeAulaV3Event(packet: AulaV3Packet): AulaV3Event | null {
  if (packet.cmd !== 0xfe) return null;
  const b = packet.raw;
  switch (packet.param) {
    case 0x02:
      return { kind: "link", connected: b[2] !== 0 };
    case 0x05: {
      const statusByte = b[3]!;
      return {
        kind: "battery",
        percent: Math.min(100, b[2]!),
        charging: (statusByte & 0xf0) !== 0,
        full: (statusByte & 0x0f) !== 0,
        statusByte,
      };
    }
    case 0x07:
      return { kind: "system", system: b[2]! };
    case 0x09:
      return { kind: "profile", profileIndex: b[2]! };
    case 0x0b: {
      const selector = b[2]!;
      const value = b[3]!;
      const isColor = selector === 4 || selector === 9 || selector === 14 || selector === 38;
      return isColor
        ? { kind: "lighting", selector, value, rgb: [b[4]!, b[5]!, b[6]!] }
        : { kind: "lighting", selector, value };
    }
    case 0x0e: {
      const raw = (b[2]! << 8) | b[3]!;
      return {
        kind: "flags",
        winLock: (raw & 0x01) !== 0,
        wasdSwap: (raw & 0x02) !== 0,
        fullKeyLock: (raw & 0x04) !== 0,
        sideSync: (raw & 0x08) !== 0,
        raw,
      };
    }
    default:
      return null;
  }
}

/**
 * AULA F99 Pro 2.4 GHz receiver protocol (HID report 0x13).
 *
 * The receiver sends 20-byte frames containing up to 14 data bytes. This
 * transport is separate from the wired feature-report protocol and the AULA
 * HERO 68 XS Wireless8K protocol in `../aula`.
 */

export const AULA_F99_PRO_VENDOR_ID = 0x3554;
export const AULA_F99_PRO_RECEIVER_PID = 0xfa09;
export const AULA_F99_PRO_USAGE_PAGE = 0xff02;
export const AULA_F99_PRO_USAGE = 0x0002;
export const AULA_F99_PRO_REPORT_ID = 0x13;
export const AULA_F99_PRO_FRAME_SIZE = 20;
export const AULA_F99_PRO_FRAME_DATA_SIZE = 14;

export type AulaF99ProOperation = "read" | "write";

export interface AulaF99ProFrame {
  command: number;
  operation: AulaF99ProOperation;
  total: number;
  index: number;
  payload: Uint8Array;
  rejected: boolean;
}

export function aulaF99ProChecksum(bytes: ArrayLike<number>, length = bytes.length): number {
  let sum = 0;
  for (let i = 0; i < length; i += 1) sum = (sum + (bytes[i]! & 0xff)) & 0xff;
  return sum;
}

/** Encodes a full 20-byte frame, including its report ID and checksum. */
export function encodeAulaF99ProFrame(options: {
  command: number;
  operation: AulaF99ProOperation;
  total: number;
  index: number;
  payload?: ArrayLike<number>;
}): Uint8Array<ArrayBuffer> {
  const { command, operation, total, index, payload = [] } = options;
  if (!Number.isInteger(command) || command < 0 || command > 0x7f) throw new RangeError("Invalid AULA F99 Pro command.");
  if (!Number.isInteger(total) || total < 1 || total > 0xff) throw new RangeError("Invalid AULA F99 Pro fragment count.");
  if (!Number.isInteger(index) || index < 0 || index >= total) throw new RangeError("Invalid AULA F99 Pro fragment index.");
  if (payload.length > AULA_F99_PRO_FRAME_DATA_SIZE) throw new RangeError("AULA F99 Pro fragment data is too long.");

  const frame = new Uint8Array(AULA_F99_PRO_FRAME_SIZE);
  frame[0] = AULA_F99_PRO_REPORT_ID;
  frame[1] = command;
  frame[2] = total;
  frame[3] = index;
  frame[4] = ((operation === "write" ? 1 : 0) << 4) | payload.length;
  for (let i = 0; i < payload.length; i += 1) frame[5 + i] = payload[i]! & 0xff;
  frame[19] = aulaF99ProChecksum(frame, 19);
  return frame;
}

/** Normalizes a WebHID payload (19 bytes) or full HID frame (20 bytes). */
export function decodeAulaF99ProFrame(source: DataView | Uint8Array): AulaF99ProFrame | null {
  const bytes = source instanceof Uint8Array
    ? source
    : new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  let frame: Uint8Array;
  if (bytes.length === AULA_F99_PRO_FRAME_SIZE && bytes[0] === AULA_F99_PRO_REPORT_ID) {
    frame = bytes;
  } else if (bytes.length === AULA_F99_PRO_FRAME_SIZE - 1) {
    frame = new Uint8Array(AULA_F99_PRO_FRAME_SIZE);
    frame[0] = AULA_F99_PRO_REPORT_ID;
    frame.set(bytes, 1);
  } else {
    return null;
  }
  if (frame[19] !== aulaF99ProChecksum(frame, 19)) return null;

  const operation: AulaF99ProOperation = (frame[4]! >> 4) & 0x0f ? "write" : "read";
  const length = frame[4]! & 0x0f;
  const total = frame[2]!;
  const index = frame[3]!;
  if (length > AULA_F99_PRO_FRAME_DATA_SIZE || total < 1 || index >= total) return null;
  return {
    command: frame[1]! & 0x7f,
    operation,
    total,
    index,
    payload: frame.slice(5, 5 + length),
    rejected: (frame[1]! & 0x80) !== 0,
  };
}

export function encodeAulaF99ProReadRequest(command: number): Uint8Array<ArrayBuffer> {
  return encodeAulaF99ProFrame({ command, operation: "read", total: 1, index: 0 });
}

/** Splits a write into the receiver's 14-byte HID frames (zero-based indexes). */
export function fragmentAulaF99ProWrite(command: number, data: ArrayLike<number>): readonly Uint8Array<ArrayBuffer>[] {
  const total = Math.max(1, Math.ceil(data.length / AULA_F99_PRO_FRAME_DATA_SIZE));
  if (total > 0xff) throw new RangeError("AULA F99 Pro write exceeds the frame limit.");
  const frames: Uint8Array<ArrayBuffer>[] = [];
  for (let index = 0; index < total; index += 1) {
    const start = index * AULA_F99_PRO_FRAME_DATA_SIZE;
    const end = Math.min(data.length, start + AULA_F99_PRO_FRAME_DATA_SIZE);
    frames.push(encodeAulaF99ProFrame({
      command,
      operation: "write",
      total,
      index,
      payload: Array.from({ length: end - start }, (_, offset) => data[start + offset]!),
    }));
  }
  return frames;
}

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
