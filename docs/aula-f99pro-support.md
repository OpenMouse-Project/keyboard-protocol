# AULA F99 Pro support

OpenMouse supports the AULA F99 Pro through its 2.4 GHz receiver (`3554:FA09`).
The [F75](./aula-f75-support.md) shares this receiver. Command `0x05` identifies
the paired board before status reads and lighting writes. Identity byte 5 is
`0x58` for F99 Pro. The F75 prefix `03 00 00 00 00 cd` selects read-only support.

The receiver uses HID report `0x13`, with 20-byte frames, 14-byte fragments,
and an additive checksum. This is a separate protocol from the wired `258A:010C`
feature-report interface and from the HERO 68 XS Wireless8K protocol.

The driver reads the F99 Pro identity, battery status, and 128-byte lighting
page. It can update the global lighting effect, brightness, and speed. Each
write re-reads the page, preserves fields the UI does not edit, and checks the
full page read-back before reporting success.

F99 Pro key remapping, macros, and per-key RGB are not exposed through the
receiver. This support is limited to the receiver path and does not claim wired
F99 Pro support. The protocol is documented from public device measurements in
[`xx12ek/aula-f99-pro-hub`](https://github.com/xx12ek/aula-f99-pro-hub),
independently implemented here, and still needs validation against an F99 Pro
on the OpenMouse WebHID driver.
