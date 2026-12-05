# Redragon K721WRB (M82, M484)

The catalog entry covers retail **Redragon K721WRB** for the Redragon web database's
**M82**, OEM `fengrun_redragon`, product `7272USZAXNHJHERGB`. The reference
capture identifies board `M484`, hardware code `22`, class `KB`, and maker
code `FR`. It reports firmware `V1_13_00`, built August 19, 2024 at 13:42:28.
The database also calls products under `2e3c:c365` with identifiers
`7502USHEXYXK721JCARGB` and `7502USHEXYXAK721JCARGB` **K721WRB-RGB-M**. They
are distinct hardware and have no catalog entries here. Other M82 and
`0416:7372` products have no catalog entries either.

## Transport and addressing

Use USB interface 2, vendor HID collection `ff1b:91`. Its input and output
reports are ID `01` and contain 63 bytes each. A native HID handle passes the
ID as the first byte of the 64-byte frame. WebHID passes the ID separately.
Interrupt IN is `83` and OUT is `04`. Discover the interface by descriptor.
Configuration uses input and output reports.

Offsets here start at the first **payload** byte. Byte 0 is the opcode,
1 is an operation or bank flag, and 2–3 form a big-endian page or sequence
number when used. Byte 4 is often the body length. For magnetic commands it
can be a selector in the request, or a legacy format byte in the reply.
The rest of the report is zero padded on short requests.

The driver checks the descriptor, sends a single `0d` identification request,
and collects both pages. The catalog matches board, hardware, class, maker and
product. Name and USB ID are insufficient. Each request installs its input
listener before sending and uses a one-second deadline for send and receive.
The capture's 82 per-key queries answered in 0.4–3.8 ms. Requests are serialized
because there is no transaction ID. In particular, per-key settings replies
carry no matrix address. A timeout ends the session to prevent a late answer
from being assigned to another key. Opcode, header, format and subcommand
filter unrelated reports.

The matrix has 6 rows by 22 columns. Convert the sparse index into row
`floor(index / 22)` and column `index % 22`. Geometry is model-specific.
Escape is slot 0, W 46, A 68, S 69, D 70, Enter 80, Fn 121 and the rotary
knob 15. Factory keyboard-page usages describe keys and the layout describes
their physical positions. Current logical bindings would have to come from a
keymap read. The vendor queries the knob's trigger slot during its sweep, but
the reply looks like a placeholder and gives no rotary behavior.

## Capture-backed read operations

| Payload prefix | Reply and interpretation |
| --- | --- |
| `0d 00 00 00 00` | Pages 0 and 1, each with length `32` hex. Data starts at 5. Page 0 contains six comma-separated fields ending in product and firmware. Page 1 begins with build date and time. Both are ASCII, ending at the first NUL. |
| `01` | Heartbeat and status. Nominal length 6 in the capture. The vendor also checks fixed offsets 17 and 18 for extension flags, which were both zero. Offset 17 bits 0–4 are per-key calibration, custom lighting, switch selection, polling rate and dead zones. Offset 18 bit 0 selects high-precision units and bit 2 advertises native gamepad support. |
| `0a`, `02` | Main and side lighting effect lists. The declared body ends in `a5 5a`, maximum speed, maximum brightness. The side list was empty. |
| `07 01`, `08 01` | Main and side lighting registers. Body of 12 bytes starts at 5. Effect, brightness, speed, foreground RGB, background RGB, direction, colour mode, power. Power byte 0 enables lighting. Numeric brightness and speed are device steps. The side read did return a register in the capture. The driver requires a nonempty side effect list before offering side lighting. |
| `0e` | Fn protection mask. 22 column bytes, each holding six row bits. The vendor uses set bits to mark positions that cannot be remapped on the Fn layer. The mask conveys neither current bindings nor a layer count. |
| `21 00 00 00 18 04` | With reply byte 4 equal to 2, maximum steps are low at payload 6 and high at 9. Unit code at 7 uses 10 when encoded as zero, divided by 100 or 1000 depending on high precision. Minimum at 10 can be unspecified (zero). The capture gives 40 steps of 0.1 mm. |
| `21 00 00 00 18 05 <row> <col>` | With reply byte 4 equal to 4, mode at 6 and four unsigned 16-bit values with split low/high bytes at 7/11, 8/12, 9/13, 10/14. Values are actuation, second actuation field, rapid press and rapid release. The capture has identical first and second actuation fields. The vendor uses modes 0 (rapid trigger off), `0c` and `0d` (rapid trigger on), and displays the press and release values separately. |
| `21 00 00 00 01 09` | Polling query. Reply `21 00 00 00 02 09 08` reports a configured 8 kHz. The setting is in kHz at byte 6. |
| asynchronous `21 00 00 00 03 01` | Row and column at 6 and 7, with little-endian travel at 8–9 in the reported travel units. This family produced 2,607 frames in the capture, with a peak of 40 steps. A generic capture ACK was `21 00 00 00 01 00`. |

Reference read-back includes main effect 2, brightness step 0, speed step 3,
red foreground, black background, and **W/A/S/D** at 0.1 mm actuation with
0.1 mm press and 0.3 mm release sensitivity. Escape and Enter reported
0.5 mm actuation with 0.1 mm press and 0.2 mm release. All 81 key records and
the other decoded fields matched a fresh Linux hidraw session. The hardware
probe then read **8 kHz** using the vendor query despite the clear polling
flag. The driver queries this firmware on that evidence. The reported rate is
the configured value. It is not a measurement of keyboard interrupt delivery.

## Hardware-verified writes and monitoring

The owner validated individual edits on the K721WRB with firmware `V1_13_00`.
The original configuration was snapshotted. Each test checked the full
configuration for changes outside its target and restored the snapshot.

| Test | Change | Read-back and restoration | USB reconnect |
| --- | --- | --- | --- |
| F2 actuation | 0.5 to 0.6 mm | Passed | Passed |
| F2 rapid trigger | Independent mode to off and back | Passed | |
| F2 rapid press | 0.1 to 0.2 mm | Passed | Passed |
| F2 rapid release | 0.2 to 0.3 mm | Passed | |
| Main RGB brightness | Step 0 to 1, which visibly lit the board | Passed | Passed |

Key writes use `21 00 00 00 18 <mode>`, a 22-byte per-column row-bit mask,
then the four threshold low bytes followed by their four high bytes. The
driver sets one bit per request, reads the current key first and preserves both
rapid thresholds unless changed. It changes both actuation fields together
when their original values agree. The reference firmware confirmed mode 0
and independent mode `0d`. The generic `21 00 00 00 01 00` ACK arrived
roughly 50–62 ms after sampled writes. The driver then reads the entire key
record to verify the result.

Main RGB brightness uses the `07` write with flag 0 and length `0e`. The
12-byte register is followed by two zero bytes. The brightness edit retains
all other bytes and verifies the returned register. Brightness zero left the
keyboard dark even though the register's power flag allowed illumination.

The live travel probe armed only D with `21` subcommand 2 and a column
mask. Four presses produced 206 samples, reached 40 steps and returned to
zero. Subcommand 3 acknowledged disarm, and repeating D presses produced
zero samples afterwards. The complete decoded configuration was identical
before and after the probe. The app monitors one key at a time and
disarms when stopping the monitor or closing its session.

## Research and support limits

| Feature | Evidence and remaining work |
| --- | --- |
| Linked rapid trigger | The vendor uses mode `0c` for linked sensitivities. The capture has a write and ACK in that mode, but no post-write key read. The driver can display its settings and leaves them read-only. |
| Polling and dead zones | The latest probe returned 8 kHz using the vendor's selector `01`. Womier uses selector `18` for its Read on different firmware. The Redragon setter uses selector zero and sends `09 01 <code>`. Dead-zone capability is clear. The vendor references `26` for both reading and reset-related UI, so no dead-zone command was sent in the probe. |
| Lighting writes | Main brightness is verified. Individual effect, colour, speed and power writes have not been independently tested. Side lighting has no advertised effect list on this model. |
| Base and Fn bindings | The vendor queries `18 80` and `18 82`. Expected pages use a big-endian page index and four bytes per binding, 14 bindings per full page. Both queries were silent in the vendor capture and in the targeted hardware probe. The Fn protection mask does not establish a keymap read path. |
| Macros | The vendor queries `19 80` through `19 89` and expects slot/offset headers and four-byte events. No replies were captured. |
| Advanced magnetic actions | The `22 80` request returned an empty `22` reply without the requested flag in both captures. No DKS, MT, TGL, RS or RKRT slots were established. |
| Profiles | `21` subcommand `11` requests an active preset and `12` sets one in the vendor application; local-storage profiles use a separate path. `11` was silent in both traces. Profile count, switching and persistence remain unverified. |
| Calibration | The vendor has model-dependent `21` calibration paths. No calibration was attempted. |
| Rotary knob | Physical position is established. Turn and push bindings and their configurability are unknown. |

## Native gamepad and a separate Bridge contribution

The attached firmware reports a clear native gamepad capability bit. Its
three USB interfaces expose mouse, consumer-control, system-control, keyboard,
and vendor configuration collections. None declares a joystick or gamepad
application collection. The vendor bundle has a gamepad-mode switch for other
models and gates it on the firmware flag. The observed keyboard gives no
evidence of native analog gamepad output. No undocumented gamepad-mode switch
was sent, since it can change USB enumeration.

A separate OpenMouse Bridge contribution could accept normalized analog key
samples from any supported driver and map them to virtual gamepad axes and
buttons. A Linux prototype could use the kernel's uinput interface.
It would need explicit user-selected mappings, calibrated travel ranges,
axis centering and virtual-device cleanup on stream loss, and separate
platform adapters. The keyboard's native report stream and this host-side
output would have independent lifecycles. [OpenMouse Bridge](https://github.com/OpenMouse-Project/OpenMouse-Bridge) · [Linux uinput](https://docs.kernel.org/input/uinput.html)

## Provenance and verification

Format the local vendor JavaScript for inspection and use `wmIndex.min.js`
for initialization and product selection and `agreement.min.js` for packet
senders and response handlers. Independently implemented codecs and a layout
table of dimensions and addresses are included here. The vendor bundles and
complete capture are kept out of the repository.

- Redragon [configurator](https://30135.redragonzone.com/),
  [device catalog](https://30135.redragonzone.com/config/device.json) and
  [layout measurements](https://30135.redragonzone.com/config/keys/7272USZAXNHJHERGB.json?t=v1).
- [Womier M68 HE notes](https://github.com/gtalusan/womier-m68-webhid/tree/main/notes)
  document shared transport, identification and several register formats.
  Its tested product ID, feature behavior and firmware are different. The reference
  was used for comparison without vendoring code.
- [KeyAxis protocol notes](https://github.com/RigZeeel/KeyAxis/blob/main/PROTOCOL.md)
  corroborate the travel framing and usage page on their hardware. Its warnings
  about WebHID access are model/platform-dependent. The Redragon configurator
  obtained this capture through WebHID on Linux.

The owner-supplied capture contains 178 output and 2,777 input reports, all ID 1
with 63-byte payloads. Register and transport tests exercise compact examples from
it. A live Linux hidraw session matched the reference values. The owner's
write and travel results are summarized above. Raw reports and validation
artifacts are kept outside the repository. Firmware, reset and calibration
commands were outside the validation scope.
