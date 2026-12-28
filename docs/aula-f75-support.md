# AULA F75 support

The AULA F75 tri-mode uses USB feature reports for configuration and shares
its 2.4 GHz receiver with the [F99 Pro](./aula-f99pro-support.md). Both USB
IDs require a model check. The F75 identity is `03 00 00 00 00 cd`.

| Mode | Vendor:Product | Config collection | Report | Hardware verification |
| --- | --- | --- | --- | --- |
| USB cable | `258A:010C` | `FF00:0001` | Feature `0x06`, 520 bytes | Reads, writes, read-back and restore |
| 2.4 GHz receiver | `3554:FA09` | `FF02:0002` | `0x13`, 20 bytes | Reads only |

## Transport

### USB cable

WebHID passes report ID `06` separately. Each request has a 519-byte body
with a seven-byte header and space for 512 bytes of data. Reads carry zero
padding. Replies echo the header and may stop after the advertised length.
The following captures include the report ID. Commands and parameters are hex.

| Page | Read header | Write command | Data bytes | Receiver read |
| --- | --- | --- | ---: | --- |
| Identity | `06 82 01 00 01 00 06 00` | | 6 | `05` |
| Power | `06 87 02 00 01 00 02 00` | | 2 | `4a` |
| Lighting and settings | `06 84 00 00 01 00 80 00` | `04` | 128 | `44` |
| Base / Fn | `06 83 00 00 01 00 00 02` (Fn parameter `01`) | `03` | 512 | `41` |
| Custom RGB | `06 86 00 00 01 00 7a 01` | `06` | 378 | `42` |
| Palettes | `06 8a 00 00 01 00 00 02` | `0a` | 512 | `49` |
| Macro block 0 | `06 85 00 00 01 00 00 02` | | 512 | `43` |

The identity and power replies were 14 and 10 bytes including the ID.
`AulaF75WiredHidClient` waits 30 ms before reading and retries invalid or
stale replies up to twice, after 80 ms and then 320 ms. An all-zero page is
also read again, because the board may hand back the unanswered request.
It checks all six identity bytes before each
transaction. Writes patch a fresh page, poll read-back after 80 ms (falling back to an
additional 320 ms settle window if the board still reports the pre-write page)
and verify every byte.
The host observed LED notices `06 0a 07 00 11 00 00 00` about 217 to 346 ms
after writes. Other pages produced no such notice. These timings do not
establish a minimum delay.

### 2.4 GHz receiver

`AulaF99ProHidClient.readStatus()` selects the model with command `05`.
The F75 returned `03 00 00 00 00 cd 01 00 00 00`. The four trailing bytes
are outside the model ID. Use `readF75State()`, `readF75Keymap(0 | 1)`,
`readF75CustomRgb()`, `readF75Palettes()` and `readF75MacroStore()` for F75
data. Changes require the USB cable.

Frames contain `13 cmd count index (sub << 4 | length)`, 14 data bytes
including padding, and the low byte of the sum of the preceding 19 bytes.
The base request began `13 41 01 00 00`, the Fn request `13 41 01 00 10`.
All 36 unique chunks per layer carried `0e` for base and `1e` for Fn.

All 248 captured frames passed checksum validation. The first Fn burst
missed chunks 2, 18, 21 and 25. RGB missed 9 and 11, then 2, 4 and 12.
The driver merges matching chunks across up to four attempts when partial
fragments arrive (failing fast on the first timeout when the receiver is
silent) and rejects conflicting duplicates. The unsolicited battery frame was
`13 0a 01 00 04 05 64 01 00 00 00 00 00 00 00 00 00 00 00 8c`.

## Hardware-verified operations

The USB run matched all 37 identity reads, 21 test writes and 14 restores.
The final 2,042 bytes across five writable pages matched the original backup.
Offsets below are decimal and exclude the header.

- **Power** returned `64 11` over USB and `64 01` over radio at 100%, and
  `00 11` over USB after switching back from 2.4 GHz while externally powered.
  Bit 4 tracked external power. Bit 0 stayed set. The battery-present
  interpretation of bit 0 remains provisional. `readStatus()` maps wired `00`
  with external power to `batteryPercent: null` so hosts do not report 0%.
- **Lighting** ended in `5a a5`. Effect selections 0, 1, 2 and 32 changed
  only byte 10. Effect slots start at `58 + 2 * (effect - 1)` for 1 through
  34. The first byte holds brightness, the second packs speed above color.
  Static changed `37` to `30` at 59. Twinkle brightness changed `03` to
  `04` at 72. Custom brightness changed `04` to `05` at 120, leaving 117
  unchanged. Off has no editable slot, so `readStatus()` reports no
  brightness while it is active.
- **Settings** changed Win lock at 15, side mode at 18, sleep at 24
  (30-second units, tested at 120 and 300 seconds), knob mode at 26 and
  OS mode at 27. Sleep writes allow 60 to 1200 seconds in 30-second steps.
  Byte 14 changed from `00` to `01` over radio and is read-only.
- **RGB** has three 126-byte planes. Esc red, W green and A blue changed
  only offsets 0, 140 and 261. The receiver returned the same 378 bytes.
- **Palettes** store 23 groups of seven RGB triples. Palette 1, color 0
  changed from `ff 00 00` to `fe 01 02` at 21. Bytes 483 through 511 are
  preserved, including `5a a5` at 506. Radio returned the first 490 bytes.
- **Keymaps** contain 126 four-byte records. Both layers accepted a change
  at slot 120, affecting only byte 483. USB adds `00 00 00 00 00 00 5a a5`
  after the 504 bytes shared with the receiver. The captured base map has
  80 ANSI positions, knob press 84 and ISO positions 75 and 76. Fn is 53
  and right Ctrl is 59. These are configured records, not a switch count.
- **Macro block 0** returned 512 zero bytes on both transports.

## Known boundaries

The evidence comes from Linux `hidraw` captures and a live Linux `hidraw`
WebHID-shim run of `AulaF75WiredHidClient` (reads, reversible brightness and
RGB writes, and full-page restores). The browser WebHID path and Windows/macOS
runs are covered by simulated devices only. Live browser runs, visual
confirmation of Off and other effect labels, reconnect persistence, radio
writes, error-bit behavior and charging below 100% remain unverified. Factory
reset (`11`), live memory writes (`08`), firmware reads and macro writes are
omitted.
