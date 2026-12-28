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
| Attack Shark (R82 HE, X68 HE, K85) | `@openmouse/keyboard-protocol/attackshark` |
| AULA (HERO 68 XS, F75, F99 Pro, MINI60HE MAX) | `@openmouse/keyboard-protocol/aula` |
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
| Wraith W75 V1 (M484) | `@openmouse/keyboard-protocol/redragon` |
| Wuque Studio | `@openmouse/keyboard-protocol/wuque` |

An exported protocol means OpenMouse implements that wire format. It does not
claim every keyboard from that brand works. When a catalog provides a
`verified` field, use it to distinguish hardware-tested support from USB
recognition.

## Brand notes

### Arbiter Studio

Polar 65, Nimbus 65, Polar 65 PRO and Polar 75 PRO: identity, per-key travel,
light effects, SuperTap and key bindings with read-back. Built from the vendor
configurator, unverified on hardware. See [the Arbiter ledger](docs/arbiter-support.md).

### ATK

ATK, EDGE, RS, Velota and MADLIONS boards (`0x373B`, own commands on the VIA
raw-HID collection). Reads tested on a MADLIONS MAD68 HE; writes not yet
exercised on hardware. See [the ATK ledger](docs/atk-support.md).

### Attack Shark

R82 HE and X68 HE: per-key actuation and release point on firmware 3.00 and
newer. K85: keymap, actuation, release point, rapid trigger, lighting, macros
and calibration.
See [the Attack Shark ledger](docs/attackshark-support.md).

### AULA

HERO 68 XS over USB and its 8K receiver ([ledger](docs/aula-support.md)),
F75 over USB and read-only over its 2.4 GHz receiver
([notes](docs/aula-f75-support.md)), F99 Pro lighting over its 2.4 GHz receiver
([notes](docs/aula-f99pro-support.md)) and MINI60HE MAX over USB and receiver
([notes](docs/aula-hfd-support.md)).

### Glorious

GMMK Pro, GMMK 2, GMMK 3 (HE), GMMK Numpad, GMBK 75% and Eternal 96 on stock
firmware, ported from Wheelguard. Write-only, unverified on hardware.
See [the Glorious ledger](docs/glorious-support.md).

### Holtek

Cosmic Byte CB-GK-31 Artemis (`0x04D9:0xA1CE`): 8-byte feature reports on the
`0xFF01` vendor collection, built from the vendor's setup tool and checked
against live hardware.

### Keychron

Hall-effect boards via the `KC_HE` command group, built from Keychron Launcher
and not yet run on a board. Non-HE boards like the K3 Max use the VIA driver.
See [the Keychron ledger](docs/keychron-support.md) and [the K3 Max notes](docs/keychron-k3-max-support.md).

### Kochi Hummingbird 68

Reads and changes Windows/Mac mode only, tested on hardware on macOS.
Not full keyboard configuration. See [the evidence and limitations](docs/kochi-hb68.md).

### Logitech

HID++ 2.0 identity, battery, polling rate, lighting, analog switches and
remapping. Built from public sources, unverified on hardware, work paused.
See [the Logitech ledger](docs/logitech-support.md).

### MCHOSE

Ace 68 Air III: full configuration with read-back, tested on firmware 116.
Ace 68 V2 III and Mix 87 III share the protocol and are partly tested.
See [the MCHOSE ledger](docs/mchose-support.md).

### Razer

Identity, polling rate, brightness, RGB effects and key bindings over 90-byte
control reports. Built from public sources, unverified on hardware, work paused.
See [the Razer ledger](docs/razer-support.md).

### Redragon K721WRB (M484)

Per-key actuation and Rapid Trigger, lighting, keymaps, macros, advanced keys,
calibration and raw Hall telemetry, verified on hardware. Keymap and macro
images are host-managed. See [the M484 protocol notes](docs/redragon-support.md).

### SteelSeries

Apex Pro TKL profiles, per-key actuation, rapid trigger, Rapid Tap, lighting
and OLED frames. Built from public sources, unverified on hardware, work paused.
See [the SteelSeries ledger](docs/steelseries-support.md).

### VIA

Any QMK/VIA board on `0xFF60:0x61`: keymaps, encoders, macros and custom-menu
lighting, laid out from a VIA definition. Tested on an Anvil Native.
See [the VIA ledger](docs/via-support.md).

### Wooting

Standard and ARM collections and every model family in Wootility 5.4.2. Only
the 60HE+ has hardware captures so far.
See [the Wooting ledger](docs/wooting-support.md).

### Wraith W75 V1 (M484)

Supported through the Redragon M484 driver on firmware V1.13.12. Per-key
actuation and rapid trigger, polling, lighting, anti-shake, live travel, raw
Hall telemetry, backup restore, and keymaps with macros, DKS, MT and TGL each
passed a trial on W75 hardware. Calibration and per-key RGB are not offered
yet. See
[the W75 notes](docs/wraith-w75-support.md).

### Wuque Studio

Identity, keymap, per-key travel and rapid trigger, lighting, macros and
advanced keys; safe writes only. Travel, polling and dead zones tested in
OpenMouse on a BABAO60 HE; key mapping, macros and lighting still need work.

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
