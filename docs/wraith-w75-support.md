# Wraith W75 V1 (M484)

The Wraith W75 V1 is a 75% Hall-effect keyboard on the same M484 platform as the
[Redragon K721WRB](redragon-support.md). It uses the same driver, transport and
register formats; this page records only what differs and what has been checked
on W75 hardware. It is **read-only** in OpenMouse until each feature is verified
on this model.

The W75 V2 and the W75 under `2e3c:c365` are different hardware and have no
catalog entry.

## Identity

| | W75 V1 | K721WRB, for comparison |
| --- | --- | --- |
| USB ID, interface | `0416:7372`, interface 2, `ff1b:91` | same |
| USB product string | `Wraith W75` | – |
| Page 0 | `M484,22,KB,ML,GM081XHERGB,V1.13.12` | `M484,22,KB,FR,7272USZAXNHJHERGB,V1_13_00` |
| Page 1 (build) | `Apr  9 2025,14:22:32` | `Aug 19 2024,13:42:28` |

The catalog matches board, hardware code, class, maker `ML` and product
`GM081XHERGB`. The firmware field uses dots (`V1.13.12`), which the identity
decoder accepts in that field only. Only the exact firmware and build above are
catalogued; other builds are recognised and read-only.

## Layout

81 switches, from the vendor app's key layout for product `GM081XHERGB`, using
the K721WRB's `row × 22 + column` slots. Escape is 0, W 46, A 68, Enter 80 and Fn
121, as on the K721WRB. The right column differs: Delete 15, Home 37, Page Up 59,
Page Down 81 (the K721WRB has its knob, Insert, Delete and Page Up there and Page
Down at 103).

The W75's per-key RGB uses a different matrix from its switches on the bottom
row: Fn has a switch slot (5, 11) but no LED, so the LEDs for Right Ctrl, Left,
Down and Right sit at (5, 11)–(5, 14). Per-key RGB is not implemented here; the
offset matters only for future work.

## Knob

The volume knob is a fixed control: press is mute, rotation is volume up and
down. The vendor app has no setting for it and its layout gives it no matrix
slot, so the W75 layout has no knob entry and no rotary actions. The K721WRB's
rotary slots (15–21) must not be written on the W75: slot 15 is Delete.

## Read on hardware

A read-only session through this driver on the owner's keyboard (Linux hidraw,
firmware and build above) sent 90 requests, all reads: identification, status,
Fn mask, both effect lists, the main lighting register, travel limits, the 81
per-key records, polling rate and anti-shake. No write was sent.

| Item | Read-back |
| --- | --- |
| Status | Flags at offsets 17 and 18 both clear. Offset 14 is 1, so `advertisedPrcs` is set (clear on the K721WRB). Snap Tap is not implemented or tested. |
| Main effect list | `02 01 03 09 04 00 0E 0F 06 07 0B 0C 10 08`, maximum speed 4, maximum brightness 4: the same 14 effects as the K721WRB |
| Side effect list | Empty, so side lighting is not offered |
| Main lighting register | Decoded normally (Static, white, brightness 1 at the time) |
| Travel limits | 40 steps of 0.1 mm |
| Per-key records | 81 records; all keys at 20 steps (2.0 mm) actuation with rapid trigger off at the time |
| Polling rate | 8 kHz configured, answered with the status polling flag clear (as on the K721WRB) |
| Anti-shake | 2 |
| Fn mask | Decoded; 28 protected positions |

## Feature status

| Feature | W75 status |
| --- | --- |
| Identity, layout, reading settings | Read on hardware (above) |
| Per-key actuation and rapid trigger | Read only; write not yet verified |
| Polling rate | Read only; write not yet verified |
| Main lighting | Read only; write not yet verified. The W75's Wave direction is mirrored compared with other Witmod boards, so direction labels need checking before writes are enabled. |
| Anti-shake | Read only; write not yet verified |
| Live travel, raw Hall telemetry | Not yet verified (they arm and disarm streams) |
| Backup and restore, calibration | Not yet verified |
| Keymaps, macros, advanced keys | Not offered: the keymap code is specific to the K721WRB layout |
| Per-key RGB | Not implemented |

## Provenance

Layout slots, sizes and factory usages come from the W75's key layout file in
the vendor configurator (Wraith app V2.05.01). Identity and read-back come from
the owner's keyboard. No vendor binaries, images, configuration files or raw
captures are distributed. Analysis and code were written with AI assistance
(Claude); every hardware result above was run on the owner's keyboard.
