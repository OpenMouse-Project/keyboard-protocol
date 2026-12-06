# M484 reverse-engineering notebook

Historical experiments, including failed and superseded approaches. For the current supported contract, see [m484-support.md](m484-support.md). This notebook is not included in the npm package.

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
product. Name and USB ID are insufficient. Configuration writes and native
sensor operations additionally require the exact verified firmware version
and build timestamp. A different build is not implicitly writable. Each request installs its input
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
| `21 00 00 00 18 0a 00` | Global anti-shake query. One matching ID-1 reply began `21 00 00 00 02 0a 03`. Byte 6 contains the setting value. Range 0–7 and writes verified; see Anti-shake control below. Physical units are not established. |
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

A later reconnect during the isolated rotary trial changed the main effect
from Static to Wave while retaining the stored foreground color. A subsequent
RGB-only reconnect trial retained Static and matched the full readable baseline.
The later isolated keymap trial also left RGB unchanged across reconnect.
The vendor WebHID effect picker sends a standalone `07 00 00 00 0e` write
with the full register, with no additional save request in that handler.

Key writes use `21 00 00 00 18 <mode>`, a 22-byte per-column row-bit mask,
then the four threshold low bytes followed by their four high bytes. The
driver sets one bit per request, reads the current key first and preserves both
rapid thresholds unless changed. It changes both actuation fields together
when their original values agree. The reference firmware confirmed mode 0,
linked mode `0c`, and independent mode `0d`. Switching to linked mode uses
the press threshold for both directions unless a shared threshold is given.
The generic `21 00 00 00 01 00` ACK arrived
roughly 50–62 ms after sampled writes. The driver then reads the entire key
record to verify the result.

Main RGB brightness uses the `07` write with flag 0 and length `0e`. The
12-byte register is followed by two zero bytes. The brightness edit retains
all other bytes and verifies the returned register. Brightness zero left the
keyboard dark even though the register's power flag allowed illumination.

A later hardware batch checked Wave power, speed, direction, colour mode,
and both RGB colours individually. Each changed register matched in full
and the original configuration was restored. The batch also wrote and
restored 1 and 2 kHz using the same command as the verified 4 and 8 kHz
settings. Only the earlier 8 to 4 kHz trial included a reconnect. The rate
read-back establishes the configured setting.

All fourteen advertised lighting effects were selected in the hardware
parity batch or used as its Wave baseline. Eight transitions preserved all
other bytes. The other five made these changes from the captured Wave register.
Offsets are relative to the 12-byte lighting register.

| Target | Offset and captured wire value → read-back |
| --- | --- |
| Radar (4) | Direction `[9]` 0 → 6 |
| Static (0) | Colour mode `[10]` 1 → 0 |
| Aurora (7) | Direction `[9]` 0 → 4 |
| Striation (15) | Direction `[9]` 0 → 6 |
| Speed Respond (12) | Speed `[2]` 3 → 2 and direction `[9]` 0 → 2 |

The driver reproduces the captured entry values for the directional
transitions and checks all twelve returned bytes against the expected
register. Direction codes above 5 are reset to 0 when switching to an
effect that uses the ordinary direction codes. A complete register from an
externally selected effect can be used as the starting state. On an unexpected
change the driver attempts to restore the previous register and checks it in
full.

The follow-up RGB batch verified 116 field and transition trials and
restored the complete readable configuration after each trial. The owner
also confirmed Radar's visible animation. Power and brightness are available
in all fourteen effects. Static exposes foreground colour. Speed Respond
exposes vertical direction, multicolor and both colours. The other animated
effects expose speed, multicolor and both colours, with direction choices
for Wave, Radar, Aurora and Striation.

Radar and Striation report directions `6` and `7`. Their write selectors
are `0` and `1`. Radar uses clockwise and counterclockwise, while
Striation uses right and left. Wave uses right, left, up, down, outward and
inward in that order. Aurora uses outward and inward. Speed Respond uses
up and down. The direction meanings come from the corresponding controls in
the vendor configurator.

The Overview tab exports a versioned OpenMouse settings file containing
actuation, rapid trigger, polling rate and the main lighting register.
Restore uses a fresh device read, matches board, firmware, build and key
positions, preflights both directions with the verified write paths, and
reads the resulting configuration back. It can stage carried RGB settings
through Wave when the saved effect has no editor for those fields. Each
intermediate register is verified before proceeding. An interrupted restore
reports whether the original settings could be verified. The owner's hardware
round trip changed F1 and F2 actuation, polling rate and Radar settings using
the production restore path, then matched the full readable baseline. The
separate recovery path was exercised in replay.

The live travel probe armed only D with `21` subcommand 2 and a column
mask. Four presses produced 206 samples, reached 40 steps and returned to
zero. Subcommand 3 acknowledged disarm, and repeating D presses produced
zero samples afterwards. The complete decoded configuration was identical
before and after the probe. The owner also confirmed simultaneous travel
for multiple selected keys in OpenMouse. The app disarms when stopping the
monitor or closing its session.

## Feature matrix for M82 firmware V1_13_00 (current support)

The vendor app is shared by many products. The table distinguishes an actual
model gate from a visible editor whose hardware path is still unverified.
The model entry sets `hasLight`. Its status replies set none of the optional
bits at offsets 17 and 18.

| Feature | Vendor configurator on this product | Driver and OpenMouse | Hardware evidence |
| --- | --- | --- | --- |
| Identity and firmware | Product match and firmware display | Read and display | Live identity and reference capture agree |
| Actuation and independent rapid trigger | Per-key, multiple keys, all-key edits | Single-key and selection edits, using verified one-key writes per target | F2 actuation, enable/disable, press and release validated and restored. A separate two-key mask test also passed for equal settings |
| Linked rapid trigger | Offers linked thresholds in mode `0c` | Toggle linked mode or edit a shared threshold with full record confirmation | A linked-mode write on F1 read back equal press and release thresholds and was restored |
| Live travel | Travel test sends an arm mask, with explicit disarm | Selected keys have live meters | 206 D samples while armed, none after stop. The earlier capture contains 2,607 samples across 16 slots with the full layout armed |
| Main lighting | Mode list from firmware, brightness, power, speed, direction and colour controls chosen by mode | Fourteen effects and the applicable controls listed above | All 116 trials read back and restored the baseline. Radar animation and brightness were confirmed visually |
| Side lighting | Side-effect menu hidden when the device list is empty | Omitted | Side effect list is empty. A generic register reply exists |
| Per-key RGB | Custom mode inserted in the generic effect list, but custom register reads gated by status bit 1. UI also hides the custom tile when this bit is clear | Omitted | Model has clear custom-lighting flag and no `0x0a` custom effect in its main effect reply |
| Polling | Polling menu gated by status bit 3, which is clear on this firmware | Read and write the configured 1, 2, 4 and 8 kHz rates | All four read back and restored. The 8 → 4 kHz change persisted across USB reconnect |
| Dead zones | Controls gated by status bit 4 | Omitted | Flag clear. Vendor uses `26 00` in both the read routine and the reset UI, so it was not safe to treat as a generic read-write capability |
| Calibration | General calibration page has separate all-key and per-key paths. Clear per-key bit selects the all-key variant | Native all-key calibration in Advanced, with explicit confirmation and progress | 81/81 positions and terminal completion confirmed. Coefficient readback, rollback and accuracy are unverified |
| Base and Fn mappings | Generic editor and per-product browser cache. Default immediately runs Apply and can stop keyboard input | Host-managed complete image with Fn protection mask and recovery journal | No onboard map readback. Full 110-report uploads retained tested base and ordinary Fn remaps across USB reconnection |
| Rotary knob | Geometry 15, with reserved records at sparse slots 16–21 | Media-mode press and rotation in the managed image | Isolated page writes reverted; full managed upload retained F13 press. Mouse wheel output in both directions verified by owner, including reconnect |
| Anti-shake | Windows names a global one-byte setting and uses distinct read and write selectors | Verified integer control 0–7 | Writes to 0 and 7, readback, restoration to 3 and persistence of 7 verified |
| Macros | Generic editor, browser-local profile data, and ten slot queries `19 80`–`19 89` | Managed play-once keyboard macros | No slot readback. Tested macro assignment survived a full OpenMouse upload and reconnect; advanced Fn assignments unverified |
| DKS, MT, TGL | General advanced editor for magnetic models with 40 records referenced from the base/Fn map | Managed single-key advanced assignments; DKS taps only | Tested base DKS, MT and TGL persisted through OpenMouse upload and reconnect. Advanced Fn behavior unverified; no bank readback |
| SOCD and paired-key functions | PRCS, RS and RKRT use separate capability gates and two command families | RS encoder and recovery support; no RS installation when the advertisement is clear. PRCS and RKRT omitted | Reference flags clear; PRCS reads silent. Unsupported RS trial suppressed A/D input until removed |
| Profiles | Five browser-local profiles. Vendor switches via `21 12` when firmware reports a preset; otherwise it reapplies cached bindings, lighting and triggers | Portable OpenMouse files for Hall settings, polling and main lighting | The active-preset command `21 11` was silent in both traces. The hardware profile count is unresolved |
| Analog gamepad | Firmware-gated mode | Omitted | Clear gamepad flag and no gamepad collection on this USB configuration |
| Raw Hall diagnostics | Separate sensor stream | Read-only capture with bounded per-key statistics in Advanced | Native capture confirmed six ordered rows per nominal millisecond; WebHID integration still requires regression testing |

The following reverse-engineering sections preserve the chronology of earlier trials. Statements about then-unverified operations are superseded by the current support matrix and subsequent reference-build results.

### Initialization and address variants

After the identity exchange, `wmIndex.min.js` loads the product key layout,
attaches the HID listener, issues status and the Fn mask, queries macro slots,
then requests advanced keys and the two mapping planes. Lighting and travel
reads follow. The preset-index query comes later after constructing the layout.
The original vendor capture contains these requests on the correct interrupt
interface, so the silent keymap and macro paths cannot be explained by a
missing status exchange alone.

The base and Fn requests use byte 1 of `0x18` as plane names `80` and `82`.
The vendor parser expects matching flags, a big-endian page number in bytes
2–3, and four-byte entries at byte 5. There are 14 entries per full page and
10 pages for 132 sparse slots. The vendor **write** path instead sends byte 1
values 0 and 2, rewriting the complete table. The scoped page encoder uses
the same addressing and can plan only the pages that differ between two
complete supplied profiles, including the matching recovery frames. The
vendor's ability to display cached or factory bindings supplies no onboard
keymap data.

The advanced query similarly uses byte 1 `80`. The parser only accepts
responses with that flag and a slot index, which the captured zero-length
reply lacks. The calibration handler uses subcommands `0f` and `10` for the
per-key mode and `08` for all-key mode. Entering calibration is not part of a
read-only inspection.

### Vendor Default and explicit binding restoration

On `V1_13_00` the owner observed loss of keyboard input after **Default →
Apply**, including with an ordinary assignment. An earlier reproduction with
MT also failed. The Default handler in `wmIndex.min.js` updates the display,
clears the pending key combination, drops the selected index from the active
layer's override map, and removes that index from the shared macro assignment
map. For MT it leaves the advanced record in the browser's bank. Default
then dispatches a click on Apply immediately, with no separate hardware
reset opcode. The Apply handler persists its browser state and calls
`setKeyValue`, `setFnKeyValue`, `setMacroValue`, and `setAdvancedKeys` in order.

The mapping serializers in `agreement.min.js` build both 132-entry tables
from zero-filled buffers, model metadata, and the browser's override maps.
They write 10 base pages and 10 Fn pages, including holes and their default
encodings. There are 14 entries per page except the last, which has six.
The model's X is physical slot 91 (row 4, column 3), page 6, entry 7, at
payload offset 33. Its factory keyboard-page usage is `1b`. An omitted
ordinary base override gives `00 00 00 00` at that address. An explicit X
assignment serializes as `00 1b 00 00`. The rotary path additionally supplies
fixed entries in six base slots. The Windows compiler at `0049dc80` emits
the same values in both plane iterations for this product. Slots 16 through
21 are `07 12 00 00`, `07 11 00 00`, `07 10 00 00`, `02 02 00 00`,
`03 01 00 00` and `03 00 00 00`. The vendor dictionary identifies these as
mute, volume down, volume up, lighting effect cycle, brightness down and
brightness up respectively. The WebHID Fn serializer has no rotary block.
The Windows Fn-plane defaults
provide no evidence of independently editable encoder actions. The live
Fn protection mask marks every slot from 16 through 21 protected.
The serializers have no read-modify-write
step to preserve raw bytes the browser never read.

With a mock HID device, the downloaded handlers generated 20 keymap, 50
macro, and 40 advanced output reports for the Default click itself. A
separate Apply generated a byte-for-byte identical sequence in both the
ordinary X-to-B and X-to-MT fixtures, which had no macros configured. There
was no special final commit frame. The macro path waits briefly for each
acknowledgment and continues after a timeout, while the keymap and advanced
writers wait for the sends to resolve. None reads back the changed bindings. With macros
present, the keymap writers can use the previous macro slot indices because
`setMacroValue` rebuilds that lookup after both planes were sent.

The Windows Download path handles `18` page acknowledgments independently
from an inbound Download status carried in a nonzero byte 13 of a `01`
status report. The traced completion path has no explicit post-download
save request. A single explicit `18 00` page write took effect until
the K721WRB reconnected, both immediately and after a 60-second idle period.
The Windows packet builder uses the same command and layer flag for its
full and remainder pages. The retail SDK maps the Windows keymap builder's
internal `17` to wire `18`. A complete-base trial is prepared with an explicit
factory recovery plane. At this stage firmware-side completion and persistence using our own keymap uploader were unverified; the later full managed upload succeeded (see below).

The reset-to-zero encoding, the full-table rewrite, and when the firmware
makes individual writes active are separate questions. The captured `18`
reads provide no table data, and the offline comparison cannot identify the
first write that stops keyboard input or establish whether a second Apply
is needed on hardware. An explicit factory assignment avoids the zero
encoding for the target slot. Using the vendor's normal Apply still invokes
the same whole-table sequence, so its hardware safety remains unverified.

The internal transition tests use an isolated-write simulator. Factory
restore uses a known model usage on the base layer. Restoring a saved
ordinary or advanced assignment uses the four explicit bytes from the original
binding. Unknown assignments and the all-zero form are rejected as
restoration targets. Both layers and the advanced bank must be read back
in full, along with the Fn protection mask. An assignment verifies its new
record before binding it. Replacement stages a separate record, and removal
restores the prior binding with the bank untouched. The simulator tests
restoring an allocated slot to its original empty state as a separate step
after read-back, only when every base and Fn reference is gone and the record
still matches. A live adapter needs exclusive access and verification that
isolated binding, record, and slot restoration writes preserve their peers.

The offline RS planner stages one shared record before writing either of its
key assignments. The macro planner uses an explicitly supplied vendor-format
record and a complete bank, reserves one unused slot, and frames only its five
pages. Reclaiming a macro or advanced slot requires that neither plane still
references it. RKRT carries separate keyboard usages for press and release.
On the reference K721WRB build, an isolated base page using explicit
bindings preserved neighboring inputs and assigned knob press to F13. The
owner confirmed that writing the original explicit page brought mute back.
The full base template covers all populated physical positions, the Fn
modifier and six sparse rotary assignments. The Fn layer remains an
independently addressed plane whose factory and current bytes are unknown.
The base page encoder rejects zero records at populated positions and
requires explicit base records on recovery pages as well.

OpenMouse can display the base template and edit, save and reopen an
opt-in host-side base draft. Draft backups carry the full reference-build
identity and the base plane. The integration stops at the draft editor while
live restoration, persistence and broader hardware behavior are under
validation. Authoritative read-back still requires complete addressed replies.

### Advanced records and native key pairs

An advanced keymap entry uses tag `17` and carries the slot number in byte 1
of its four-byte entry. The vendor also sets byte 2 to the slot for new MT,
DKS, and TGL links. The `22 80` reader accepts the slot as a big-endian value
in payload bytes 2–3. The sender writes each slot with its index at payload
byte 1 and a 50-byte record starting at payload byte 5. Offsets in this table
are relative to the **record**, whose first byte is its type.

| Type | Payload layout and behavior from the vendor code |
| --- | --- |
| `01` DKS | Offsets 1–4 are shallow press, deep press, deep release, and shallow release in 0.1 mm units. The editor links the two shallow depths and initializes the deep pair from model travel. Four rows at offsets 5, 13, 21, and 29 each contain a four-byte output action and four stage bytes. The browser uses 0 for no action, 1 for a tap, and 2 or 3 for sustained actions and overlapping stage markers. Timing at the thresholds still needs physical validation. |
| `02` MT | Hold action at 1–4, tap at 5–8, and hold time in 10 ms units at 9. |
| `03` TGL | Toggle output action at 1–4. |
| `04` RS | Two four-byte physical-key descriptors at 1–4 and 7–10, followed by each key's matrix row and column at 5–6 and 11–12. The help text describes reporting the more deeply pressed key. Tie handling and hysteresis are unknown. |
| `05` RKRT | Two actions at 1–4 and 7–10. The help text describes a single physical key sending another key on release. This differs from two-key priority. |

The shared codecs interpret ordinary keyboard-page outputs for MT, DKS,
and TGL. Other action types and slot bytes remain opaque. Each implemented
50-byte record matched an independent mock-HID run of the vendor serializer.
That comparison establishes packet layout. Physical behavior is separately
confirmed only for the owner's MT example.

PRCS has its own `24` command. The vendor polls `24 02` for power and a
two-usage shortcut, and `24 01` for two pages of ten pair records each. Each
pair record is four bytes containing a state, mode, and two keyboard usages.
Based on the English, Chinese, and Japanese descriptions, mode 0 is
last-input priority, modes 1 and 2 favor a fixed key, and mode 3 neutralizes
the pair while both are active. Some translations disagree, and release
fallback and simultaneous events need physical validation. RS uses depth
instead of key order and is stored in the `22` bank. RKRT uses the same bank
for a press/release behavior. Status payload byte 14 equals `01` for the
PRCS editor, and bits `08` and `10` at payload byte 18 advertise RS and
RKRT. As with polling, a clear flag is only an advertisement result. The
original vendor capture omitted `24` entirely. A subsequent Linux hidraw
capture on the identified `V1_13_00` device explicitly tried both `24`
reads with one second per query. Status and the Fn-protection mask replied,
and the two `24` queries and both `18` mapping queries were silent. The
sole `22` reply was opcode `22` followed by 62 zero bytes, identical to the
original capture. It carries no identified slot. The results characterize
these query paths, including PRCS with its flag clear. They cannot establish
an empty bank, the absence of native behavior, or a safe rollback.

After the reads, the Redragon initialization path can fill empty in-memory
maps from its browser profile. This accounts for a populated editor even
with silent map reads. The related Womier `X82HERGB` investigation found an
upload sequence that stages referenced records before their map pages. Its
notes still list device keymap read-back as unresolved. That different
firmware and the Redragon browser cache give no authoritative snapshot for
the tested M82.

### Windows transport comparison

#### Redragon K721 installer V2.06.02

The official ZIP contains the V2.06.02 installer and a separate updater for
`7502USHEXYXREHJARGB`. The updater was excluded from inspection. Static
extraction verified all 122 installer members against their stored SHA-1
digests. The 32-bit Qt application imports `witmodSdk.dll` for the vendor
interface. The SDK's built-in USB list includes `0416:7372` and its product
database includes the exact M82 identifier `7272USZAXNHJHERGB`. The bundled
layout agrees with the WebHID file on 81 physical slots and usage values.
Both place Fn at 121. Windows encodes Fn as a special `-10` layout marker.
The layout's onboard-profile UI flags do not describe device read-back.
The proprietary installer, extracted files and decompilation remain local.

The exact Windows app opens the HID interface, reads identity, obtains a
serial with `15`, and uses the serial and layout to open its local XML
profiles, including base, Fn, Senior Keys, macros and Snap Tap. Its device
receive dispatcher processes status, lighting, the Fn mask and Hall settings.
This differs from Redragon WebHID's early `19`, `22` and `18` table queries
before it reads lighting and Hall settings. Both ultimately use host profile
data for mappings. The Windows SDK uses `ReadFile` and `WriteFile` for
normal report traffic. The apparent extra raw `ReadFile` and `WriteFile`
imports in the application are used for file transfers. The following
addresses are from the extracted x86 images at their preferred load bases.

| Windows path | Static finding for read-back and preservation |
| --- | --- |
| HID serializer at SDK `100083a0` | Internal IDs `17`, `18`, `2a`, `90`, `91`, `92` map to wire `18`, `19`, `22`, `24`, `25`, `26`. Reports are 64 bytes with report ID 1 on the M82 collection. Internal IDs are not HID commands. |
| Receive dispatcher at `00485c70` | For `18` and `19`, it emits completion signals with no arguments, leaving all reply payload bytes unused. There is no `22` record parser in this dispatcher. It processes `24` status and write acknowledgment, but skips subtype `01`, the web protocol's pair-table reply. |
| Profile compiler at `0049dc80` | Builds the base and Fn planes from local XML and the product layout, sends them as `18` segments 0 and 2, and writes four-byte entries in 14-entry pages. It places referenced macro and advanced records before the corresponding map pages and fills unused bank slots afterward. It has no read-modify-write pass. |
| Factory fallback in the Windows compiler | For ordinary physical keys without an XML override, the compiler uses an explicit usage. For X at sparse slot 91 that is `00 1b 00 00`. Holes use zero-filled entries except the model's special rotary slots. This differs from WebHID's ordinary default encoding, but the Windows upload still rewrites both planes and the slot banks. |
| Advanced serializer at `004b03e0` | Types 1, 2 and 3 build DKS, MT and TGL records with the same 50-byte shape. Windows map links emit `17 <slot> 00 00`. WebHID also repeats the slot in byte 2. Both choose the record using byte 1 of the map entry. This difference is another reason to preserve the entire original entry on restoration. |
| Macro upload at `0049dc80` and `004b0250` | Local XML supplies key bindings and macro event data. Ten 256-byte slots are sent in up to five chunks of 58, 58, 58, 58 and 24 bytes each. The app supplies the records for a full upload. The generic `19` response is used only as confirmation. |

The macro record builder at `004af530` starts the events after an eight-byte
header. Both clients use four-byte events containing the output code,
press/release and event-type nibbles, and a two-byte delay. The Windows
builder sets the first header byte to zero and uses mouse button values
1, 4, and 2 for left, middle, and right. WebHID carries a macro identifier
and reuse bit in that header byte and its parser uses 0, 1, and 2 for those
buttons. The shared `19` envelope is insufficient to assume that records
can be exchanged between the two applications byte for byte.

The exact Windows app therefore provides no complete base/Fn, advanced or
macro snapshot for rollback. Its explicit factory format and ordering offer
useful wire evidence, while any isolated write and full restoration still
need verification. The client's lack of a download path does not rule out
an undocumented firmware read.

#### Paired-key and Hall commands in Windows

The Windows Snap Tap pane is the same command family as WebHID PRCS. The
UI gate uses the same status byte at payload offset 14, with a separate
allowlist for four product IDs that excludes this M82. Windows shows
last-input, two directional-priority modes and neutral. The explanatory
copy for directional priority differs between the two clients. Actual
release behavior still needs hardware evidence. The Windows build does not
encode RS or RKRT as Senior Keys records. Its lack of those editors leaves
the corresponding WebHID paths and native support unresolved.

| Operation | Exact Windows evidence, shown without report ID |
| --- | --- |
| Snap Tap power query | `24 02 00 00 01 00` at `0049bac0`. WebHID previously sent the same opcode and flag with length byte zero. The Windows parser consumes power at payload 5 and two shortcut usages at 9–10. |
| Snap Tap pairs | The compiler stages two 40-byte pages, each with ten PRCS entries from local Snap Tap XML. This Windows path does not acquire the current pairs from the keyboard. |
| Switch selection | `25 00 00 00 01 00` at `00484e40` queries the switch catalogue. The response handler reads the count at payload 6 and the IDs from 7. It then asks for switch assignments using flag `02`. The Windows editor consumes the switch-advertisement bit at payload 17, bit 2. |
| Dead zones | `26 00 00 00 01 00` at `00484f40` is the Windows query when the dead-zone flag is set. Its dispatcher accepts flag 0 and top/bottom pairs in up to five pages. WebHID uses the same opcode and flag with length zero for both read and Reset. The Windows variant has not been sent to this firmware. |
| Anti-shake | Windows query at `00484bc0` sends `21 00 00 00 18 0a 00` and treats the byte at payload 6 of the response as the setting. The writer at `00499a20` uses selector 1 and one setting byte. Qt calls it Key anti shake. The read returned 3 on this firmware. |
| Calibration | Windows has selected-key and all-key workflows. The outbound Hall subcommands include `07` and `08`, and the input parser handles calibration progress for `08` and `0f`. The payloads are stateful operations, separate from ordinary per-key settings reads. No calibration request was sent. |

The follow-up hidraw capture identified `7272USZAXNHJHERGB` running
`V1_13_00` before sending the two Windows-format queries. Each had a
one-second capture window. Neither the Snap Tap power query nor the switch
catalogue query returned a matching 63-byte ID-1 input report. This confirms
that the Windows length byte did not recover Snap Tap status and leaves
switch entries, Snap Tap state, and native support unresolved. The probe did
not query switch assignments or send any configuration write. Future probes
need a new command, address, or initialization sequence backed by evidence.

#### Related Womier Windows implementation

The related Womier Windows startup trace reads `0d`, `15` for serial, `07 01`
and `0a` for lighting, then side lighting, Hall settings, Fn protection and
sleep. Where the commands overlap, this uses the same 64-byte ID-1 frame as
the Redragon WebHID session. The Redragon capture runs `01` and `0e` before
the `19`, `22` and `18` table queries, then reads lighting and Hall settings.
The Womier app compiles its base and Fn uploads from XML and the Windows
trace does not show a corresponding table read. The SDK's generic feature
and input APIs do not identify a table download. The M82 USB configuration
has no feature report item in any of its three HID report descriptors.

The Womier trace also shows a `17` frame associated with lighting sessions.
The M82 vendor WebHID bundle uses its `17` sender to change music-lighting
state. There is no evidence that sending it would unlock a keymap read.
The Womier SDK remaps application IDs before HID output, so its internal
command numbers are not wire opcodes. Base and Fn page flags and advanced
slot indices must be kept distinct from application IDs and HID report IDs.
That SDK's documented remapping table contains no wire `24` case. Its
Senior Keys notes cover DKS, MT, and TGL. The available Windows evidence
adds no PRCS, RS, or RKRT read-back path for this device.

These observations support treating keymap and advanced-bank configuration
as unavailable for read-modify-write on the observed M82 paths. They cannot
establish that every firmware entry point is write-only. The Windows-format
read-only diagnostic has a separate option for the captured anti-shake query.
Dead-zone and calibration remain outside these diagnostics. [Redragon software downloads](https://redragon.com/pages/software-download) · [Womier Windows session notes](https://github.com/gtalusan/womier-m68-webhid/blob/main/notes/09-session-flow.md)

For hardware validation, first capture both mapping planes, the Fn mask,
and all advanced records with reads. Check any PRCS replies separately.
Once isolated writes and restoration can be verified, validate one function
at a time on an unprotected key with a saved explicit binding. Check MT tap
and hold separately, DKS shallow and deep actions in both directions, and
two presses for TGL to verify activation and release. Repeat on the Fn
layer, check USB reconnect behavior against read-back, then restore and
compare both maps and the full bank to the starting snapshot. The vendor
Default handler is outside this procedure.

## Native gamepad and a separate Bridge contribution

The attached firmware reports a clear native gamepad capability bit. Its
three USB interfaces expose mouse, consumer-control, system-control, keyboard,
and vendor configuration collections. None declares a joystick or gamepad
application collection. The vendor bundle has a gamepad-mode switch for other
models and gates it on the firmware flag. The observed keyboard gives no
evidence of native analog gamepad output. No undocumented gamepad-mode switch
was sent, since it can change USB enumeration.

A separate OpenMouse Bridge contribution could accept normalized analog key
samples from any driver that exposes travel. It could implement software
SOCD neutralization, last-input and fixed-key priority, depth-based priority
with hysteresis, and virtual gamepad axes and buttons. A Linux prototype
could use uinput for the virtual devices and would need a way to suppress
duplicate output from mapped physical keys. The proposal requires explicit
profiles, calibrated ranges, deterministic tie rules, release and centering
on stream loss, and platform-specific output adapters. [OpenMouse Bridge](https://github.com/OpenMouse-Project/OpenMouse-Bridge) · [Linux uinput](https://docs.kernel.org/input/uinput.html)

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
artifacts are kept outside the repository. Firmware update and reset commands were outside the original capture validation scope. Later hardware calibration and managed upload trials are described below.

### Controlled keymap persistence investigation

On the exact reference build, isolated base pages and a complete explicit
base plane activated remaps but reverted after a USB power cycle. A later
vendor WebHID test retained an ordinary F12-to-F13 remap across reconnect;
a separate owner-confirmed test retained macros, DKS, MT and TGL. The vendor
also disabled keys omitted from its sparse base map, so its complete payload
must not be replayed as a recovery image. Fn+Esc recovered ordinary typing.

Six captured vendor uploads each sent 20 mapping reports, 50 macro reports
and 40 advanced reports in that order. Their Fn payloads were all zero.
This establishes the vendor's transmitted bytes, not the original factory
Fn plane or bank contents. Acknowledgments can be missing and the ordinary
status byte 13 was zero; neither establishes persistence.

The offline `planM484CleanKeymapTrial` generates matched control, candidate
and recovery transactions for 20, 70 or 110 reports. It changes exactly
physical F12's ordinary base usage (0x45 to 0x68), uses the explicit
factory base template, and deliberately initializes the selected Fn/bank
domains to zero under explicit clean-managed-baseline authorization.
The 20-report extent leaves both banks untouched; the 70-report extent
initializes macros; the 110-report extent initializes both banks. These
are hypotheses for controlled hardware tests, not verified persistence
paths or full hardware backups. Do not run them over custom assignments.

Before each new extent, establish a factory-reset baseline with the owner,
save readable settings separately, and verify a recovery method. Use the
matched unchanged-F12 control first, verify ordinary input and a previously
working Fn shortcut live and after USB power cycling, and only then try
the candidate. If any input is lost or settings drift unexpectedly, stop
and recover instead of escalating. Compare F12/F13, F11, Enter and the
same Fn shortcut. Check the actual USB re-enumeration. The matched recovery
restores the proposed managed baseline, not unknown original Fn/bank data.
These were the experimental gates; the full-upload path subsequently succeeded as described below.

### Full managed upload (reference build only)

The owner confirmed that our explicit base + zero Fn + empty macro and
advanced banks (all 110 reports) retained F12-to-F13 after USB reconnection,
with normal typing, Fn+F3 volume and the rotary knob still working. A previous
20-report control failed after replug and required Fn+Esc; its cause is unknown.
The successful trial had 20 keymap, 49 macro and 40 advanced acknowledgments,
zero Download-status bytes and no immediate readable settings drift. Post-boot
Hall/RGB readback was not obtained.

The managed image is a host-authored JSON recovery file, not device readback.
The initial live scope supported ordinary base keys and media-mode rotary slots;
Fn and lighting-mode rotary bindings are protected. The supported advanced bank
formats are now accepted as described below, and unsupported records are rejected. The combination format
13 e0 04 00 was captured for Ctrl+A; other single modifiers and output types
require additional physical validation. All writes replace both maps and both
banks and require explicit authorization. Save the previous managed image
before uploading. A failed transfer faults the session without automatic replay.
The normal status probes are not a save command. Successful submission checks
readable configuration and anti-shake, not the contents of the keymap or its
persistence. After reconnect, physically verify the remap and sentinels.

### Managed advanced assignments

The full ordinary transaction and subsequent Ctrl+A and rotary-press edits
were owner-confirmed persistent through OpenMouse. The advanced vendor capture
also contains keyboard event macros and MT/DKS/TGL records, with owner-reported
persistence. The managed model now retains these records across ordinary edits,
uses one owner per ordinary advanced or macro slot, reuses a replaced slot and
clears only an unreferenced removed record. RKRT, unsupported shared/opaque bank records, and unknown macro modes are rejected. Fn overrides are supported with live mask checks; advanced Fn execution remains unverified. RS has a
separate experimental two-owner model below. The first macro scope is keyboard press/release events
with delay-after (big-endian milliseconds), balanced key state and play once.
DKS is initially limited to tap actions at up to four thresholds, validated
against the live travel range. Other DKS step codes remain offline only.
The owner subsequently confirmed that macro, MT, TGL, DKS and the existing
F13 rotary-press assignment survived unplugging, waiting and reconnecting after
an OpenMouse upload. This verifies the tested assignments on the reference
firmware, not every possible action, threshold, macro timing or removal path.
Owner validation on V1_13_00 (2026-12-06): isolated base page writes mapped
F12 to left and right mouse click, and media-mode rotary slots 17/18 to scroll
down/up. The owner confirmed actual input for all four outputs. The restoration
writes were acknowledged, and readable settings remained unchanged. Wheel
bindings use 12 01 FF 00 (down) and 12 01 01 00 (up). Other mouse buttons, Fn-layer mouse outputs and mouse-button persistence after a full managed upload remain unverified. Managed-image validation rejects additional mouse buttons and all Fn-layer mouse/wheel bindings, including imported drafts. The owner subsequently confirmed media-mode knob scroll in both directions after USB reconnection. Explicit 18 80/82 reads of pages 0, 1 and 9 returned
no reports. Unsupported playback modes and advanced records remain out of scope.

### Experimental Rapid Switch

The complete managed image now supports one RS record shared by exactly two
physical keys, using the existing type-04 codec. Both keys must initially
have default bindings; removal restores both together and clears their shared
slot. The exact K721WRB reference build does not advertise RS, so RS submission is blocked on it. If advertised on a compatible build, separate experimental authorization is still required. This is not hardware-confirmed
support; behavior, depth priority, persistence and removal need physical
validation. PRCS/SOCD remains gated because power and table reads are silent.

### Anti-shake control (verified K721WRB firmware)

The exact reference V1_13_00 device supports the global sensor stability
register: read `21 00 00 00 18 0a 00`, write
`21 00 00 00 18 0a 01 <value>`. The vendor exposes integer positions 0–7.
Hardware tests read the original value 3, confirmed writes to 0 and 7,
restored 3, and verified that 7 survived USB disconnection/reconnection.
The driver gates this operation to the existing verified writable identity,
validates the range, serializes writes, checks readback and compares other
readable settings. It does not write keymaps or calibration coefficients.

Static analysis of the separately obtained V1.13.01 firmware indicates
directional persistence filtering, with a configurable counter threshold
of value + 3 and adaptive fixed thresholds. At its nominal 1 kHz scan
rate the configurable branch requires 4–11 samples from a reset counter.
This is not a guaranteed input latency; algorithm equivalence on V1_13_00
is unverified. Do not label the register in milliseconds. The Hall settings
backup still excludes this separate register. Native calibration is exposed with explicit authorization; dead-zone probes remain excluded.

### Native all-key calibration (verified operation; coefficients opaque)

The archived vendor WebHID serializer and button handler establish output
reports 21 00 00 00 18 08 00 (start) and 21 00 00 00 18 08 01 (stop).
The receiver uses subcommand 08, status byte 6: 1 = progress, 0 = terminal
completion/stop, 2 or 4 = failure. Progress carries 22 column bytes from 7,
with six row bits per column. The precise live reply length and the meaning
of individual progress bits still require a physical capture. Do not infer
completion from the mask. Only the exact writable reference identity can
enter the experimental operation; the session is exclusive and listens
before starting. Stopping may retain changed coefficients. No original
calibration readback or rollback exists. No factory reset is sent.

Owner validation on the exact reference firmware: 81 of 81 magnetic positions
appeared in a monotonically increasing progress mask, with a terminal status
of zero after 110.5 seconds. The readable configuration and anti-shake (0)
were unchanged. This establishes native all-key calibration completion, not
calibration quality or persistence of the coefficients. Static analysis of
V1.13.01 identifies a dedicated calibration flash sector at 0x42000 and a
1056-byte table; persistence of the actual coefficients on V1_13_00 is
not independently verified. The restored UI requires explicit confirmation,
shows the firmware progress mask, distinguishes completion from cancellation,
and compares readable settings and anti-shake before and after the operation.

### Dead-zone query (excluded from production driver)

The Windows-format candidate `26 00 00 00 01 00` returned no frames on the
reference device, with readable settings unchanged. The capability bit is
clear. The vendor also uses the zero-length command in its reset path.
Neither query nor writes are exposed in production; silence does not
establish that a command is read-only.

### Ordinary Fn overrides (verified on reference build)

The managed image now permits canonical ordinary overrides on physical keys
with a factory keyboard usage. Zero restores the no-custom-override encoding;
this is not a readback of the built-in Fn shortcuts. The physical Fn key, protected positions, rotary slots and holes remain excluded. Advanced Fn bindings share the managed banks but their execution is experimental. Every live upload validates the entire Fn
plane against a freshly read protection mask before sending any of the 110
reports. The host editor also checks the displayed mask. The owner confirmed Fn+K mapped to F13 and persisted across USB reconnection. Other ordinary Fn outputs have not all been individually tested.

### Shared assignment banks and RS capability gate

Owner confirmed Fn+K mapped to F13 and survived USB reconnection. In a separate
RS trial, A and D stopped producing ordinary input after installing a pair;
removing the pair restored both keys. The live uploader now rejects RS images
when the advertised RS bit is clear, even with experimental authorization.
The offline codec still accepts previous RS images so users can remove pairs
and recover without losing unrelated assignments. Ordinary, macro, MT, TGL
and DKS bindings now use the same host editor and bank allocator on both layers.
Each macro or single-key advanced slot has exactly one owner across the two
planes; RS remains base-only. Fn special execution and persistence are not yet
validated on hardware. No additional device commands or upload stages are used.

### Raw Hall telemetry (verified K721WRB firmware)

Volatile command `23 00 00 00 01 01` starts the sensor stream;
`23 00 00 00 01 00` stops it. There is no command acknowledgement.
The 63-byte WebHID payload is `23 00 00 <row 1–6> 2c`, followed by
22 big-endian unsigned 16-bit sensor counts, then padding. The decoder
returns zero-based matrix rows. Counts are not normalized travel or
millimetres. On the exact V1_13_00 reference device, native captures
confirmed six ordered rows per nominal millisecond, 81 populated
positions and a clean stop. This is a reporting rate, not proof of ADC
sampling or browser delivery rate.

The diagnostic is exclusive with other configuration operations and
travel monitoring. It installs its listener before enabling, times out
if no rows arrive, and attempts disable even when enabling fails.
After disable it allows a 250 ms drain and observes a 250 ms quiet
window; a continuing stream faults the session. No persistent settings
or calibration writes are involved. Browser throughput and cleanup
still require a live WebHID test.

### Managed upload acknowledgment policy

The production uploader requires 20 keymap ACKs, 49–50 macro ACKs, 40
advanced ACKs and at least one status response, matching the successful
reference capture (one missing macro ACK). Insufficient or excess counts
fault the session and leave the browser recovery journal pending. These
counts are unaddressed and cannot establish individual-record correctness
or flash persistence. Do not retry automatically. This stricter acceptance
policy requires live regression testing before release.

### USB scheduling versus sensor processing

The reference keyboard enumerates at USB high speed (480 Mbit/s); interrupt
endpoints advertise bInterval=1, permitting one service opportunity every
125 microseconds (8 kHz). The raw Hall stream delivered approximately 1000
complete six-row sweeps per second. V1.13.01 static analysis indicates eight
acquisition groups per complete sweep. The USB descriptor and observed raw
stream do not establish an 8 kHz fresh key-state report rate or measured
end-to-end latency. The ideal independent-phase USB scheduling benefit of
125 microseconds rather than 1 millisecond is 437.5 microseconds on average;
actual keyboard report scheduling remains unverified.
