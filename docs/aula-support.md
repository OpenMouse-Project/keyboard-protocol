# AULA keyboards

The HERO 68 XS uses the Bytech V3 command set over its USB cable and 2.4 GHz
8K receiver. The F99 Pro's receiver uses its own protocol, documented in
[`aula-f99pro-support.md`](./aula-f99pro-support.md).

Both connections were verified on an **AULA HERO 68 XS** running firmware
`0x0117` (`V1.170`) using Linux `hidraw`.

| Model | Vendor:product | Model ID (`82 01`) | Status |
| --- | --- | --- | --- |
| AULA HERO 68 XS (USB) | `0x372E:0x103E` | `0x120000000010` | Verified on hardware |
| AULA HERO 68 XS (8K receiver) | `0x372E:0x106C` | `0x120000000010` | Verified on hardware |

The driver checks the 48-bit big-endian model ID via command `0x82 0x01`
before returning status or accepting writes on either transport. The receiver
PID `0x106C` can be shared across multiple AULA models.

## Transport (Report `0x09`)

Both configuration channels use USB interface 2, usage page `0xFF60`,
usage `0x61`, and report ID `0x09`.

### USB cable

Each request, reply, or unsolicited V3 event fits in a single HID report.
Interrupt OUT endpoint `0x02` sends requests, and interrupt IN endpoint
`0x83` returns replies and events. Linux `hidraw` reads and writes
`0x09 || B[0..62]` (64 bytes) in both directions. WebHID passes the report ID
separately from the 63-byte body. Fragmentation and ACKs apply only to the
8K receiver. The vendor feature report `0x03` on collection `0xFF00:0x01`
is outside this configuration path.

The following model-ID exchange was observed on firmware `0x0117`. Both
reports include the ID, zero padding, and the final complemented checksum.

```text
TX 09 82 01 00 01 00 06 [00 × 56]                         6c
RX 09 82 01 00 01 00 06 12 00 00 00 00 10 [00 × 50]      4a
```

### 8K receiver fragmentation and ACK

Report `0x09` carries 19 data bytes in WebHID, or 20 bytes including the
report ID in `hidraw`.

Every 64-byte host business packet (`0x09 || B[0..62]`) is split into 14-byte
chunks (`14 + 14 + 14 + 14 + 8`). Every 63-byte device business reply (`B[0..62]`)
is split into `14 + 14 + 14 + 14 + 7`.

```text
[0x66, (seq[2]<<7)|total, (seq[1]<<7)|index, (seq[0]<<7)|len, data[0..len-1], sum8, 0...]
```

- `seq` is a 3-bit counter (`0..7`), starting at 1 on the host and incrementing
  per new fragment.
- Both directions acknowledge every valid data fragment with a zero-length
  fragment echoing `(seq, total, index)` and recomputing `sum8`.
- Unsolicited receiver link events arrive on Report `0x09` starting with `0x0A`,
  event type `0x02` at data offset 4, and connection state at data offset 5.

### Shared V3 business packet

```text
B[0..62] = [cmd, param, aux, pages, page, len, payload[0..55], sum8]
sum8     = (0xFF - ((0x09 + sum(B[0..61])) & 0xFF)) & 0xFF
```

## USB hardware verification

- Status reads returned the model, firmware, battery and charging state,
  capabilities, active profile, OS mode, polling rate, and both lighting zones.
  Unsolicited battery events (`FE 05`) arrived on the same report.
- Paged reads returned all 68 keymap, actuation, Rapid Trigger, deadzone, and
  per-key RGB entries. The driver also read an individual advanced-key record.
- Write, independent read-back, and restoration passed for main brightness,
  side lighting, polling rate (2000 → 8000 → 2000 Hz), active profile, and OS
  mode. Single-key checks covered keymap, actuation, Rapid Trigger, deadzone,
  per-key RGB, and TGL. The USB polling-rate check read the stored setting
  without measuring USB report frequency or cycling power.

## 8K receiver hardware verification

All 17 write/read-back/restore checks were performed on `0x372E:0x106C`
(model `0x120000000010`, firmware `0x0117`), including power-cycle persistence
for 8000 Hz polling (`04 17 [04]` -> `84 17`):

- Identity, firmware version, battery, capabilities (`82 00..0F`, `87 00`)
- Main zone (`04 01`/`84 01`, modes `0..19`, brightness `0..20`, speed `0..4`)
  and side/ambient zone (`04 06`/`84 06`, modes `0..5`, brightness `0..4`,
  speed `0..4`) lighting
- Per-key custom RGB (`06 00`/`86 00`)
- Normal-layer keymap (`03 ls`/`83 ls`, 68-key physical ID table)
- Magnetic actuation travel (`13 ls`/`93 ls`, µm), Rapid Trigger (`19 ls`/`99 ls`, µm),
  and top/bottom deadzone (`16 00`/`96 00`, µm)
- Polling rate (`04 17`/`84 17`: 125–8000 Hz) and onboard profile switch (`10 00`/`90 00`)
- All 7 advanced key types (`12 ls`/`92 ls`: TGL, MT, DKS, SOCD, MPT, END, RS)
- Action macro table codec (`05 00`/`85 00`)

## Known boundaries

- Calibration (`94 00`/`94 04`), factory reset (`11 ls`), and direct-stream RGB
  (`0x08` frames) were not executed on hardware and are not exposed on the driver.
- USB testing covered TGL and macro capacity. The other advanced key types
  and macro table transfers were not exercised over USB.
- Firmware `0x0117` returns `len = 0` on several `0x82` info replies while still
  populating the fixed-layout bytes in `B[6..61]`; the driver reads those fixed
  offsets directly.
- Writing main lighting Custom mode (`0x13`) echoes the requested speed in the
  write reply, then normalizes speed to `0x00` on independent read-back; `setLighting`
  returns the independent read-back state.
