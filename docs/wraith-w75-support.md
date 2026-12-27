# Wraith W75 V1 (M484)

The Wraith W75 V1 is a 75% Hall-effect keyboard on the same M484 platform as the
[Redragon K721WRB](redragon-support.md). It uses the same driver, transport and
register formats; this page records only what differs and what has been checked
on W75 hardware. A feature is enabled for the W75 only after a write trial on
the owner's keyboard confirmed it (below); the rest stay read-only or off.

The W75 V2 and the W75 under `2e3c:c365` are different hardware and have no
catalog entry.

## Feature status

| Feature | Read | Change |
| --- | --- | --- |
| Identity and layout | Yes | – |
| Per-key actuation | Yes | Yes, verified |
| Rapid trigger (independent and linked) | Yes | Yes, verified |
| Polling rate (1, 2, 4 and 8 kHz) | Yes | Yes, verified |
| Main lighting (all 14 effects and their controls) | Yes | Yes, verified |
| Anti-shake | Yes | Yes, verified |
| Live travel, raw Hall telemetry | Yes, verified | – |
| Settings backup and restore | Yes | Yes, verified |
| Calibration | – | Not offered yet: calibration coefficients cannot be read back, so a trial cannot be undone |
| Keymaps (normal and Fn layer), macros, DKS, MT, TGL | – (the keyboard cannot send its keymap back) | Yes, verified: whole-map upload |
| Per-key RGB | – | Not implemented yet. Planned |

Each "verified" entry passed a trial on the owner's keyboard; see
[Write trials](#write-trials) and [Keymap trials](#keymap-trials).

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
catalogued; other builds are recognised and read-only, with no verified feature.

## Layout

81 switches, from the vendor app's key layout for product `GM081XHERGB`, using
the K721WRB's `row × 22 + column` slots. Escape is 0, W 46, A 68, Enter 80 and Fn
121, as on the K721WRB. The right column differs: Delete 15, Home 37, Page Up 59,
Page Down 81 (the K721WRB has its knob, Insert, Delete and Page Up there and Page
Down at 103).

The W75's per-key RGB uses a different matrix from its switches on the bottom
row: Fn has a switch slot (5, 11) but no LED, so the LEDs for Right Ctrl, Left,
Down and Right sit at (5, 11)–(5, 14). Per-key RGB is not implemented yet; the
offset matters only for future work.

## Knob

The volume knob is a fixed control: press is mute, rotation is volume up and
down. The vendor app has no setting for it and its layout gives it no matrix
slot, so the W75 layout has no knob entry and no rotary actions. The K721WRB's
rotary slots (15–21) must not be written on the W75: slot 15 is Delete. Keymap
uploads leave slots 16–21 empty, and the knob kept working after every keymap
trial below.

## First read on hardware

Before any write trial, a read-only session through this driver on the owner's
keyboard (Linux hidraw, firmware and build above) sent 90 requests, all reads:
identification, status, Fn mask, both effect lists, the main lighting register,
travel limits, the 81 per-key records, polling rate and anti-shake. The values
below are what the keyboard held at that time.

| Item | Read-back |
| --- | --- |
| Status | Flags at offsets 17 and 18 both clear. Offset 14 is 1, so `advertisedPrcs` is set (clear on the K721WRB). Snap Tap is not implemented or tested. |
| Main effect list | `02 01 03 09 04 00 0E 0F 06 07 0B 0C 10 08`, maximum speed 4, maximum brightness 4: the same 14 effects as the K721WRB |
| Side effect list | Empty, so side lighting is not offered |
| Main lighting register | Decoded normally (Static, white, brightness 1) |
| Travel limits | 40 steps of 0.1 mm |
| Per-key records | 81 records; all keys at 20 steps (2.0 mm) actuation with rapid trigger off |
| Polling rate | 8 kHz configured, answered with the status polling flag clear (as on the K721WRB). The owner reports that the keyboard scans its keys at 1 kHz internally, so rates above 1 kHz only change USB reporting (not measured here). |
| Anti-shake | 2 |
| Fn mask | Decoded; 28 protected positions |

## Write trials

Each trial went through this driver and a local transport that let through only
the reads and the writes of the feature under trial. Each recorded every
readable setting first, made its changes, confirmed each by reading it back,
restored the original and compared a fresh read with the record: every trial
below ended with the keyboard exactly as found.

| Feature | Trial |
| --- | --- |
| Raw Hall telemetry | 1 s capture: all six rows at about 1,000 sweeps a second; no reports within 1 s of stopping |
| Live travel | F1 watched for 30 s: 47 samples, a full press peaked at 32 of 40 steps; no reports within 1 s of stopping |
| Per-key actuation and rapid trigger | F1 at 1.0 mm, rapid trigger independent (press 1, release 2), linked (2/2) and off; F1 and F2 together at 1.5 mm |
| Polling rate | 4, 2 and 1 kHz each read back, then 8 kHz; 4 kHz survived an unplug and replug |
| Main lighting | All 14 effects and each of their brightness, speed, direction, colour and multicolour controls (133 writes) read back. Wave direction 0 moved right and 1 moved left, matching the shared labels; brightness changed visibly |
| Anti-shake | 0 and 7 read back, then 2; 7 survived an unplug and replug |
| Backup and restore | A backup with F1 at 1.2 mm, another brightness and 4 kHz was restored, then the original backup restored every setting exactly |

Turning rapid trigger off keeps the key's rapid thresholds (as on the K721WRB);
they have no effect while it is off.

## Keymap trials

The keyboard cannot send its keymap back (neither can the vendor app, which
keeps the last map on the computer), so OpenMouse keeps a host-managed image and
every upload replaces all of it: 20 keymap pages (`18`, bank 0 normal, bank 2
Fn), 50 macro pages (`19`) and 40 advanced-key records (`22`). The W75
acknowledges each of the 110 reports. The evidence below is the owner's key
presses, each checked again after an unplug and replug; every upload also
confirmed that polling, lighting, anti-shake and key settings were unchanged.

| Upload | Result |
| --- | --- |
| Factory map | Every key typed its own label; Fn shortcuts, Caps Lock and the knob worked |
| Normal-layer remaps | Delete (slot 15) gave Print Screen, Page Down gave Delete, a disabled Caps Lock gave nothing |
| Fn remap | Fn+J typed `z`, J alone `j` |
| Macros | Page Up typed `hi`, Fn+M typed `w75` |
| MT, TGL | Right Ctrl: tap typed `t`, hold acted as Shift. Right Alt toggled Shift on and off |
| DKS | On 0 and on Home, points at 1.0 and 3.0 mm typed `1` near 1 mm and added `2` near the bottom |

Notes from the trials:

- **Factory map.** The vendor app builds its default map from the same key
  layout as this driver; its normal layer matches `m484FactoryKeymap` byte for
  byte, with no knob, media or lighting records. It writes its Fn layer as a copy
  of the normal layer, while this driver writes empty Fn records (as on the
  K721WRB): the firmware's own Fn shortcuts keep working, and Fn plus an
  unassigned key gives no output.
- **Fn shortcuts.** The Fn mask protects 28 positions (F1–F12, Delete, `-`, `=`,
  Backspace, Home, `\`, A, S, right Shift, Up, left Win, Space, Fn and the three
  lower arrows); the firmware keeps those shortcuts and the editor refuses them.
  Keys with an Fn-layer assignment light up white while Fn is held: firmware
  behaviour.
- **Full press depth.** The keyboard reports 40 steps of 0.1 mm, but a full press
  of Home, 0 and F1 read 3.2–3.3 mm, with aftermarket keycaps and with bare
  switches alike. DKS points deeper than that may never fire: with points at 1.5
  and 3.6 mm on Home, the deep action never fired (the first one also felt
  early; not explained). The catalog records `measuredFullPressMm: 3.2`.
- **Snap Tap.** The vendor app also sends two Snap Tap reports (`24`) to this
  product; OpenMouse does not, and Snap Tap is not offered.
- **Factory reset.** The user manual says holding Fn+Space for 3 seconds resets
  the keyboard. Tested over a custom config (remaps, Fn+J, two macros, 1 kHz
  polling, anti-shake 3, brightness 1, F1 at 1.0 mm with rapid trigger): the
  keymap, Fn layer and macros returned to factory, and lighting, polling
  (8 kHz) and anti-shake (2) read back as the factory values. F1's actuation and
  rapid trigger were kept, also after a replug: the reset leaves per-key travel
  settings alone. After an unconfirmed upload, reconnect and upload a saved map
  or the factory map again, or use this reset.
