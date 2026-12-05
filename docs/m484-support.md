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
| `01` | Heartbeat and status. Nominal length 6 in the capture. The vendor also checks fixed offsets 17 and 18 for extension flags, which were both zero. Offset 17 bits 0–4 are per-key calibration, custom lighting, switch selection, polling rate and dead zones. Offset 18 bit 0 selects high-precision units. |
| `0a`, `02` | Main and side lighting effect lists. The declared body ends in `a5 5a`, maximum speed, maximum brightness. The side list was empty. |
| `07 01`, `08 01` | Main and side lighting registers. Body of 12 bytes starts at 5. Effect, brightness, speed, foreground RGB, background RGB, direction, colour mode, power. Power byte 0 enables lighting. Numeric brightness and speed are device steps. The side read did return a register in the capture. The driver requires a nonempty side effect list before offering side lighting. |
| `0e` | Fn protection mask. 22 column bytes, each holding six row bits. The vendor uses set bits to mark positions that cannot be remapped on the Fn layer. The mask conveys neither current bindings nor a layer count. |
| `21 00 00 00 18 04` | With reply byte 4 equal to 2, maximum steps are low at payload 6 and high at 9. Unit code at 7 uses 10 when encoded as zero, divided by 100 or 1000 depending on high precision. Minimum at 10 can be unspecified (zero). The capture gives 40 steps of 0.1 mm. |
| `21 00 00 00 18 05 <row> <col>` | With reply byte 4 equal to 4, mode at 6 and four unsigned 16-bit values with split low/high bytes at 7/11, 8/12, 9/13, 10/14. Values are actuation, second actuation field, rapid press and rapid release. The capture has identical first and second actuation fields. The vendor uses modes 0 (rapid trigger off), `0c` and `0d` (rapid trigger on), and displays the press and release values separately. |
| asynchronous `21 00 00 00 03 01` | Row and column at 6 and 7, with little-endian travel at 8–9 in the reported travel units. This family produced 2,607 frames in the capture, with a peak of 40 steps. A generic capture ACK was `21 00 00 00 01 00`. |

Reference read-back includes main effect 2, brightness step 0, speed step 3,
red foreground, black background, and **W/A/S/D** at 0.1 mm actuation with
0.1 mm press and 0.3 mm release sensitivity. Escape and Enter reported
0.5 mm actuation with 0.1 mm press and 0.2 mm release. Polling rate was not
reported. The code only tries the vendor's `21 00 00 00 01 09` query when
the status flag is set, and accepts only known 1/2/4/8 kHz response codes.

## Research and support limits

| Feature | Evidence and remaining work |
| --- | --- |
| Actuation and rapid trigger writes | The vendor's `21` sender uses byte 4 `18`, byte 5 mode `00`, `0c` or `0d`, a 22-byte per-column row-bit mask, then four low bytes and four high bytes. The capture contains all three command shapes. Only a generic ACK follows, and the capture has no action markers or post-write reads of the changed key. Check persistence, paired actuation bytes and unchanged keys before exposing writes. |
| Travel test | Vendor arm/disarm use `21` subcommands 2/3 with request selector `18`. Arm sends a row-bit mask per column. It matches the layout, so the trailing bytes should be interpreted as a matrix mask. The capture has arm and samples, but no disarm or application-exit check. The codec decodes samples. The driver does not arm a stream. |
| Polling and dead zones | Zero feature flags on the captured firmware. Womier's polling query uses selector `18` where this web vendor uses `01`. The web dead-zone handler uses `26` and packs top/bottom bytes by slot when its capability flag is present. Neither operation has a K721WRB capture response. |
| Lighting writes | The vendor uses `07` or `08` with flag 0 and length `0e`, based on the 12-byte register. A write, verification of visual output, and a reconnect test are needed to establish persistence and preservation of other settings. |
| Base and Fn bindings | The vendor queries `18 80` and `18 82`. Expected pages use a big-endian page index and four bytes per binding, 14 bindings per full page. There are no `18` replies in the capture. An empty map or a map equal to the factory layout cannot be inferred. |
| Macros | The vendor queries `19 80` through `19 89` and expects slot/offset headers and four-byte events. No replies were captured. |
| Advanced magnetic actions | The vendor queries `22 80` for a 40-slot table. The capture contains only an empty-header `22` reply without the requested flag. This supplies no evidence for DKS, MT, TGL, RS or RKRT on this firmware. |
| Profiles | `21` subcommand `11` requests an active preset and `12` sets one in the vendor application; local-storage profiles use a separate path. There was no `11` reply. Profile count, switching and persistence are unverified. |
| Calibration | The vendor has model-dependent `21` calibration paths. No calibration was attempted. |
| Rotary knob | Physical position is established. Turn and push bindings and their configurability are unknown. |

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
it. A fresh live session and visual comparison with the official configurator
are pending. No device writes, firmware changes, resets or calibration were
performed during development.
