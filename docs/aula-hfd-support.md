# AULA MINI60HE MAX / SONiX HFD (`0xAA`/`0x55`) support

OpenMouse supports the **AULA MINI60HE MAX** (firmware `1.53`) and compatible
SONiX/HFD Hall-effect keyboards over both USB wired and its 2.4 GHz wireless
receiver (`@openmouse/keyboard-protocol/aula-hfd`).

This uses the HFD `0xAA`/`0x55` chunked HID protocol, separate from the HERO 68 XS
Bytech V3 protocol ([`aula-support.md`](./aula-support.md)) and the F99 Pro `0x13`
receiver protocol ([`aula-f99pro-support.md`](./aula-f99pro-support.md)).

| Mode | Vendor:Product | Config Collection | Report / Chunk Size | Status |
| --- | --- | --- | --- | --- |
| USB Wired | `0x0C45:0x80A1` | `0xFF68:0x0061` | 64 bytes / 56-byte chunks | Verified on hardware (`FW 1.53`) |
| 2.4 GHz Receiver | `0x0C45:0xFEFC` | `0xFF80:0x0001` | 32 bytes / 24-byte chunks | Verified on hardware (`FW 1.53`) |

## Transport (`0xAA` TX / `0x55` RX)

All transfers use WebHID Report ID `0x00` with an 8-byte header:

```text
TX: [0xAA, cmd, chunkLen, addrLo, addrHi, 0x00, isLast ? 1 : 0, 0x00, ...payload]
RX: [0x55, cmd, chunkLen, addrLo, addrHi, 0x00, isLast, 0x00, ...payload]
```

- Unsolicited battery/status notifications begin with `0xFA` and are skipped
  while awaiting the `(cmd, addr)` `0x55` ACK.
- Over the 2.4 GHz receiver, chunks require `>= 25ms` pacing and per-key LED
  flash writes (`0x24`) require a `300ms` commit delay before applying effect
  mode `0x23`.

## Hardware-verified operations

All read, write, and read-back persistence checks were verified on a physical
AULA MINI60HE MAX (firmware `1.53`) over both `0x0C45:0xFEFC` and `0x0C45:0x80A1`:

- Device identity, firmware version (`BCD` minor/major), work mode, battery %,
  and charging state (`0x10`, `56B`).
- Game mode & performance (`0x11`/`0x21`, `56B`): polling rate (`125–8000 Hz`),
  wireless sleep timeout (`0–30 min`), Windows/macOS layout, Win/Alt+Tab/Alt+F4
  locks, NKRO, top/bottom deadzones (`0.00–1.00 mm`), stability mode, and
  adaptive auto-calibration (preserving non-zero hidden byte `b[15] = 0x01`).
- Native lighting modes `1..19` and Custom mode `20` (`0x13`/`0x23`, `16B`) plus
  per-key 128-slot RGB matrix (`0x14`/`0x24`, `512B`).
- Magnetic actuation (`0.10–3.80 mm`), Rapid Trigger press/release (`0.02–2.00 mm`),
  Continuous RT (`IsWholeFast`), and Turbo/Rampage (`0x17`/`0x27`, `1024B`),
  preserving each switch's non-zero `axisType` (e.g. `5`).
- Main keymap (`0x12`/`0x22`, `512B`), FN keymap (`0x16`/`0x26`, `512B`), and
  hardware SOCD pairs (`0x0B <mode> <hidKey1> <hidKey2>` with modes `1..4`:
  key 1 priority, key 2 priority, last-input priority, cancel), preserving
  internal `0x0D` and `0xAF` entries during read-modify-write.

## Known boundaries

- Calibration (`0x64`–`0x6A`), OTA (`0x80`–`0x86`), and factory reset (`0x0F`)
  commands are omitted for safety.
- Direct RAM live RGB streaming (`0x30`/`0x35`) blanks LEDs over the 2.4 GHz
  receiver on firmware `1.53` and is intentionally not exposed on this driver.

## WebHID driver verification

Protocol-level hardware captures were collected on both USB wired (`0x0C45:0x80A1`)
and the 2.4 GHz receiver (`0x0C45:0xFEFC`, firmware `1.53`), and direct Chromium
WebHID execution through `AulaHfdKeyboardHidClient` has been verified live on the
2.4 GHz receiver (`MINI60HE MAX Dongle`, `0x0C45:0xFEFC`, firmware `1.53`):

- Discovery via `SUPPORTED_HID_FILTERS` and `createSupportedClient` resolving to
  `AulaHfdKeyboardHidClient` (`brand=AULA`).
- `readStatus()` (`492 ms`), `readCustomLed()`, `readMagneticRt()` (`1238 ms`),
  and `readKeyMatrix("main")`.
- `setCustomLed()` writing per-key RGB to slots `49` (`A`) and `51` (`D`),
  waiting for the `300 ms` flash commit delay, switching to Custom mode `20`,
  confirming via read-back, and restoring the prior per-key RGB and lighting state.

Remaining write paths (`setPollingRate`, `setGameMode`, standalone `setLighting`,
`setMagneticRt`, `setKeyMatrix`, `setSocdPair`, `clearSocd`) and USB wired
(`0x0C45:0x80A1`) 64-byte framing are backed by native hardware captures and
fake-`HIDDevice` unit tests in `src/drivers/aula-hfd/hid.test.ts`, pending live
browser WebHID runs.
