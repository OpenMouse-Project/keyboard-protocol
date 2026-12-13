# `@openmouse/keyboard-protocol`

Transport-independent analog gaming keyboard protocol codecs used by OpenMouse.

The package owns packet layouts, command constants, encoders, decoders,
protocol-specific value types, the device catalog, and the HID drivers used by
OpenMouse. Pure codec entry points do not depend on WebHID, so browser,
Node.js, and TypeScript projects can use them independently from the optional
driver layer.

## Installation

```sh
npm install @openmouse/keyboard-protocol
```

```ts
import { encodeWootingCommand } from "@openmouse/keyboard-protocol/wooting";

import {
  createSupportedClient,
  SUPPORTED_HID_FILTERS,
} from "@openmouse/keyboard-protocol/drivers";
```

## Development

Use Node.js 24 for development and release tooling, matching the mouse protocol CI.

```sh
npm ci
npm run check
```

Codec sources are grouped by brand under `src/<brand>/`; HID drivers, discovery
filters, the driver registry, and shared status types live under
`src/drivers/`.

## Protocol entry points

| Brand | Import |
| --- | --- |
| Arbiter Studio | `@openmouse/keyboard-protocol/arbiter` |
| ATK (Hall-effect and RS series) | `@openmouse/keyboard-protocol/atk` |
| Attack Shark (R82 HE, K85) | `@openmouse/keyboard-protocol/attackshark` |
| AULA (HERO 68 XS, F99 Pro, MINI60HE MAX) | `@openmouse/keyboard-protocol/aula` |
| Glorious (stock firmware) | `@openmouse/keyboard-protocol/glorious` |
| Holtek (Cosmic Byte Artemis) | `@openmouse/keyboard-protocol/holtek` |
| Keychron (Hall-effect) | `@openmouse/keyboard-protocol/keychron` |
| Kochi Hummingbird 68 | `@openmouse/keyboard-protocol/kochi` |
| Logitech | `@openmouse/keyboard-protocol/logitech` |
| MCHOSE | `@openmouse/keyboard-protocol/mchose` |
| Razer | `@openmouse/keyboard-protocol/razer` |
| Redragon K721WRB (M484) | `@openmouse/keyboard-protocol/redragon` |
| SteelSeries | `@openmouse/keyboard-protocol/steelseries` |
| VIA (QMK/VIA firmware, any vendor) | `@openmouse/keyboard-protocol/via` |
| Wooting | `@openmouse/keyboard-protocol/wooting` |
| Wuque Studio | `@openmouse/keyboard-protocol/wuque` |

An exported protocol means OpenMouse implements that wire format. It does not
claim every keyboard from that brand works. When a catalog provides a
`verified` field, use it to distinguish hardware-tested support from USB
recognition.

## Brand notes

### Arbiter Studio

Polar 65, Nimbus 65, Polar 65 PRO and Polar 75 PRO (vendor ids `0x1A81` and
`0x371C`, usage pages `0xFF01`/`0xFF02`) are implemented from the vendor's web
configurator, not from hardware exercised through this package. Every catalog
entry is `verified: false`. The driver reads identity, per-key travel, the light
effect and SuperTap, and writes travel, light effects, SuperTap and key
bindings (including the PRO models' FN layer) with read-back. See
[the Arbiter ledger](docs/arbiter-support.md).

### ATK

ATK, EDGE, RS, Velota and MADLIONS keyboards (vendor id `0x373B`, 108 catalogued
product ids) answer the VIA-framed raw-HID collection (`0xFF60:0x61`) with their
own custom commands, not VIA's command set. The codec and driver are written
from the OpenATK keyboard configurator, whose request frames the tests compare
byte for byte. Reads were exercised on one board, a MADLIONS MAD68 HE (`0x105C`,
firmware 1.06); writes are not yet exercised on hardware through this package.
The driver reads identity, travel limits, dead zones, polling rate, sleep,
lighting and feature flags, and writes them with read-back, along with per-key
travel, rapid trigger and advanced keys. QMK-based boards that only carry ATK
branding (the Hex80 collaboration) are not catalogued and stay on the VIA
driver. See [the ATK ledger](docs/atk-support.md).

### Attack Shark

The wired R82 HE (`3151:502D`) is identified by its GET_INFOR device id and
supports per-key magnetic actuation and release point. The K85 is a second
protocol family covering identity, keymap, actuation, release point, rapid
trigger, lighting, macros and calibration. See
[the Attack Shark ledger](docs/attackshark-support.md).

### AULA

AULA boards use three separate protocols, all exported from
`@openmouse/keyboard-protocol/aula`:

- **HERO 68 XS** (`0x372E:0x106C`, 8K receiver): Bytech V3 / Wireless8K,
  verified on hardware. See [the AULA ledger](docs/aula-support.md).
- **F99 Pro** (`3554:FA09`, 2.4 GHz receiver): identity, battery and global
  lighting with full-page read-back. See
  [the F99 Pro notes](docs/aula-f99pro-support.md).
- **MINI60HE MAX** (`0x0C45:0x80A1` USB, `0x0C45:0xFEFC` receiver): SONiX HFD
  status, game mode, lighting, per-key RGB, magnetic RT, keymap and SOCD,
  verified on firmware 1.53. See [the HFD notes](docs/aula-hfd-support.md).

### Glorious

GMMK Pro, GMMK 2 (65% and 96%), GMMK 3 / 3 Pro (wired, and the Pro Wireless by
cable), GMMK 3 HE / Pro HE, GMMK Numpad, GMBK 75% and GMMK Eternal 96 on their
stock Glorious CORE firmware. Ported from
[Wheelguard](https://github.com/djshiye/wheelguard) (MIT), which decoded the
frames by reading Glorious CORE; nothing is verified on hardware yet. The boards
can't report their settings, so the driver only sends: polling rate, debounce,
lights-off timer, profile and layer, key assignments, macros and (HE) actuation
and rapid trigger. A board flashed with QMK is left to the VIA driver. See
[the Glorious ledger](docs/glorious-support.md).

### Holtek

The Cosmic Byte CB-GK-31 Artemis (`0x04D9:0xA1CE`) uses 8-byte feature reports
on the `0xFF01:0x0001` vendor collection, implemented from the vendor's setup
tool and checked against live hardware.

### Keychron

Keychron's Hall-effect (HE/TMR) boards share the `KC_HE` command group (`0xA9`)
on the VIA raw-HID collection. It is implemented from Keychron Launcher and has
not been run on a physical board yet. Non-HE QMK boards such as the K3 Max use
the VIA driver. See [the Keychron ledger](docs/keychron-support.md) and
[the K3 Max notes](docs/keychron-k3-max-support.md).

### Kochi Hummingbird 68

The Hummingbird 68 (`1CA2:0901`) supports reading and changing Windows/Mac mode
on its `FFA0:1` USB configuration collection. Both directions and the mode
read-back were exercised on hardware on macOS. This is not full keyboard
configuration support; see [the evidence and limitations](docs/kochi-hb68.md).

### Logitech

Logitech (`0x046D`): HID++ 2.0 identity, battery, polling rate,
brightness, receiver pairing-slot discovery, `0x1B08` analog switches,
`0x8081` solid per-key lighting, `0x8071` effects, `0x8070` legacy zone
effects with RAM read-back, and `0x1B04` remapping. Per-key FKC analog tags
remain open. See [the Logitech ledger](docs/logitech-support.md).

Implemented from vendor-shipped or public protocol sources, not from hardware
exercised through this package. Every catalog entry is `verified: false`, and
further feature work is paused.

### MCHOSE

The Ace 68 Air III (`0x41E4:0x2132`) speaks a 64-byte command protocol on its
USB interface 1 collection (usage page `0x0001`, usage 0), reverse-engineered
from the vendor's M HUB web configurator. It covers identity, profiles and their
names, polling, keyboard settings, per-key travel and rapid trigger, keymaps on
all four layers, macros, DKS, mod-tap, toggle and pair keys, lighting, per-key
colours, calibration and factory reset. Every write is confirmed by read-back.
It was tested on an Air III with firmware 116; the ledger lists exactly which
reads and writes were exercised on hardware. The Air II (`0x2120`) is catalogued
from the same bundle and is untested.

The Ace 68 V2 III (`0x3837:0x3024`, firmware 116) and the Mix 87 III
(`0x3837:0x300D`, firmware 1.22) use the same `glw` command set under MCHOSE's
other vendor id. Their identity, profile table, function config, key travel and
keymap were read on hardware, and on the V2 III a lighting and a per-key colour
write were confirmed by read-back and restored. Both are catalogued as
unverified until the rest is exercised. The V2 III bootloader (`0x3837:0x3025`)
is not claimed. See [the MCHOSE ledger](docs/mchose-support.md).

### Razer

Razer (`0x1532`): 90-byte control reports. Identity, polling rate and
brightness read with write/read-back; RGB matrix effects, model-gated custom
RGB rows and standard/analog key bindings. Game-mode LED state has read-back;
binding get-direction commands remain unverified on hardware. See
[the Razer ledger](docs/razer-support.md).

Implemented from vendor-shipped or public protocol sources, not from hardware
exercised through this package. Every catalog entry is `verified: false`, and
further feature work is paused.

### Redragon K721WRB (M484)

The driver selects the K721WRB by its complete identity on the shared
`0416:7372` vendor collection. On the verified firmware it supports per-key
actuation and Rapid Trigger, lighting, polling rate and anti-shake with
read-back; managed base/Fn keymaps with key disabling, mouse buttons and wheel
outputs, media-mode rotary remapping, macros and DKS/MT/TGL assignments on both
layers; live travel, native all-key calibration and raw Hall telemetry.

Keymap, macro and advanced assignment images are host-managed because no
onboard read-back was identified. Consecutive full-image replacement, including
macro removal and reuse, was verified on hardware through OpenMouse. No onboard
profile switching was identified. RS, RKRT, PRCS, switch selection and
configurable dead zones are unsupported on the reference firmware. See the
[M484 protocol notes](docs/redragon-support.md).

### SteelSeries

SteelSeries (`0x1038`): wired Apex Pro TKL (`0x1628`, `0x1642`) on-board
profile read/write, per-key actuation, rapid trigger/Key Guard, sensitivity,
Rapid Tap, direct per-key lighting and profile persistence. The `0x1628`
additionally has schema-gated second-layer actuation, Rapid Tap pairs and
profile/direct OLED frames. `saveProfile()` verifies the read-back. See
[the SteelSeries ledger](docs/steelseries-support.md).

Implemented from vendor-shipped or public protocol sources, not from hardware
exercised through this package. Every catalog entry is `verified: false`, and
further feature work is paused.

### VIA

The VIA driver matches the raw-HID collection (`0xFF60:0x61`) on any board and
covers keymaps, keycode names, encoders, macros and custom-menu lighting. Layout
and menu meaning come from a VIA definition parsed with `parseViaDefinition`.
It has been exercised on one board (Anvil Native, VIA protocol 11); see
[the VIA ledger](docs/via-support.md).

### Wooting

Discovery covers the Standard and ARM configuration collections and the model
families cataloged by Wootility 5.4.2. Only the 60HE+ protocol has prior
hardware captures in this repository; the [Wooting ledger](docs/wooting-support.md)
tracks the remaining configuration and device validation work.

### Wuque Studio

Wuque boards (`0x1CA6`, `0x36B5`) speak a 64-byte command protocol on usage
page `0xFFB0`, reverse-engineered from the vendor web configurator and
validated against a BABAO60 HE (`0x1CA6:0x1B10`, firmware protocol 1.2.1.0):
identity, key layout and keycodes, per-key travel and rapid trigger, lighting,
macros, advanced keys and global settings. The driver reads all of it and sends
only the safe write subset. It never issues factory reset, firmware, voice,
haptics, displayer or high-polling-rate commands.

Tested through the OpenMouse UI on that BABAO60 HE: actuation travel, polling
rate, rapid trigger press and release, and press and release dead zones work,
including slider dragging and applying trigger settings to several selected
keys. Key mapping, macros and lighting still need work; their codecs and driver
APIs do not mean those flows are finished or validated.

## Releases

This package follows the same release pipeline as `@openmouse/protocol`:
CI builds, tests, inspects the package, and audits runtime dependencies. After a
validated push to `main`, semantic-release derives the next npm version from
Conventional Commits and publishes that exact commit, with a matching GitHub
release. The release job ignores superseded CI runs.

The source version `0.1.0` is a development placeholder. Published versions are
recorded in npm and GitHub release tags; do not update source versions manually.
See [CONTRIBUTING.md](./CONTRIBUTING.md) for commit and release conventions.

The Release workflow publishes through GitHub Actions OIDC rather than an
`NPM_TOKEN` secret. The npm trusted publisher for `@openmouse/keyboard-protocol`
is configured as:

- Organization/user: `OpenMouse-Project`
- Repository: `keyboard-protocol`
- Workflow filename: `release.yml`
- Environment: none (the workflow does not declare one)
- Allowed actions: direct `npm publish` for semantic-release

See [npm's trusted-publisher instructions](https://docs.npmjs.com/trusted-publishers/).

## License

[AGPL-3.0-or-later](./LICENSE), matching the mouse protocol package.
