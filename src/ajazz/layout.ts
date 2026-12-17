/**
 * Physical 81-key layout of the AJAZZ AK820 Pro (extracted from official
 * `layouts/rgb-keyboard.xml`). Coordinates are in the original 800×300 canvas
 * (`rect_left`, `rect_top`, `rect_width`, `rect_height`).
 */

export interface AjazzKeyDef {
  readonly keyIndex: number;
  readonly lightIndex: number;
  readonly code: number;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly fnLocked: boolean;
}

export const AJAZZ_AK820_PRO_KEYS: readonly AjazzKeyDef[] = [
  // Row 0
  { keyIndex: 1, lightIndex: 1, code: 0x29, name: "Esc", x: 95, y: 22, w: 28, h: 28, fnLocked: true },
  { keyIndex: 2, lightIndex: 2, code: 0x3a, name: "F1", x: 141, y: 22, w: 28, h: 28, fnLocked: false },
  { keyIndex: 3, lightIndex: 3, code: 0x3b, name: "F2", x: 179, y: 22, w: 28, h: 28, fnLocked: false },
  { keyIndex: 4, lightIndex: 4, code: 0x3c, name: "F3", x: 217, y: 22, w: 28, h: 28, fnLocked: false },
  { keyIndex: 5, lightIndex: 5, code: 0x3d, name: "F4", x: 255, y: 22, w: 28, h: 28, fnLocked: false },
  { keyIndex: 6, lightIndex: 6, code: 0x3e, name: "F5", x: 302, y: 22, w: 28, h: 28, fnLocked: false },
  { keyIndex: 7, lightIndex: 7, code: 0x3f, name: "F6", x: 339, y: 22, w: 28, h: 28, fnLocked: false },
  { keyIndex: 8, lightIndex: 8, code: 0x40, name: "F7", x: 377, y: 22, w: 28, h: 28, fnLocked: false },
  { keyIndex: 9, lightIndex: 9, code: 0x41, name: "F8", x: 415, y: 22, w: 28, h: 28, fnLocked: false },
  { keyIndex: 10, lightIndex: 10, code: 0x42, name: "F9", x: 462, y: 22, w: 28, h: 28, fnLocked: false },
  { keyIndex: 11, lightIndex: 11, code: 0x43, name: "F10", x: 500, y: 22, w: 28, h: 28, fnLocked: false },
  { keyIndex: 12, lightIndex: 12, code: 0x44, name: "F11", x: 538, y: 22, w: 28, h: 28, fnLocked: false },
  { keyIndex: 13, lightIndex: 13, code: 0x45, name: "F12", x: 576, y: 22, w: 28, h: 28, fnLocked: false },
  { keyIndex: 119, lightIndex: 119, code: 0x4c, name: "Del", x: 623, y: 22, w: 28, h: 28, fnLocked: true },
  // Row 1
  { keyIndex: 19, lightIndex: 19, code: 0x35, name: "`", x: 95, y: 69, w: 28, h: 28, fnLocked: false },
  { keyIndex: 20, lightIndex: 20, code: 0x1e, name: "1", x: 132, y: 69, w: 28, h: 28, fnLocked: false },
  { keyIndex: 21, lightIndex: 21, code: 0x1f, name: "2", x: 170, y: 69, w: 28, h: 28, fnLocked: false },
  { keyIndex: 22, lightIndex: 22, code: 0x20, name: "3", x: 208, y: 69, w: 28, h: 28, fnLocked: false },
  { keyIndex: 23, lightIndex: 23, code: 0x21, name: "4", x: 246, y: 69, w: 28, h: 28, fnLocked: false },
  { keyIndex: 24, lightIndex: 24, code: 0x22, name: "5", x: 283, y: 69, w: 28, h: 28, fnLocked: false },
  { keyIndex: 25, lightIndex: 25, code: 0x23, name: "6", x: 321, y: 69, w: 28, h: 28, fnLocked: false },
  { keyIndex: 26, lightIndex: 26, code: 0x24, name: "7", x: 359, y: 69, w: 28, h: 28, fnLocked: false },
  { keyIndex: 27, lightIndex: 27, code: 0x25, name: "8", x: 397, y: 69, w: 28, h: 28, fnLocked: false },
  { keyIndex: 28, lightIndex: 28, code: 0x26, name: "9", x: 434, y: 69, w: 28, h: 28, fnLocked: false },
  { keyIndex: 29, lightIndex: 29, code: 0x27, name: "0", x: 472, y: 69, w: 28, h: 28, fnLocked: false },
  { keyIndex: 30, lightIndex: 30, code: 0x2d, name: "-", x: 510, y: 69, w: 28, h: 28, fnLocked: false },
  { keyIndex: 31, lightIndex: 31, code: 0x2e, name: "=", x: 547, y: 69, w: 28, h: 28, fnLocked: false },
  { keyIndex: 103, lightIndex: 103, code: 0x2a, name: "Bksp", x: 585, y: 69, w: 66, h: 28, fnLocked: true },
  { keyIndex: 117, lightIndex: 117, code: 0x4a, name: "Home", x: 677, y: 69, w: 28, h: 28, fnLocked: true },
  // Row 2
  { keyIndex: 37, lightIndex: 37, code: 0x2b, name: "Tab", x: 95, y: 108, w: 46, h: 28, fnLocked: false },
  { keyIndex: 38, lightIndex: 38, code: 0x14, name: "Q", x: 151, y: 108, w: 28, h: 28, fnLocked: false },
  { keyIndex: 39, lightIndex: 39, code: 0x1a, name: "W", x: 189, y: 108, w: 28, h: 28, fnLocked: false },
  { keyIndex: 40, lightIndex: 40, code: 0x08, name: "E", x: 227, y: 108, w: 28, h: 28, fnLocked: false },
  { keyIndex: 41, lightIndex: 41, code: 0x15, name: "R", x: 265, y: 108, w: 28, h: 28, fnLocked: false },
  { keyIndex: 42, lightIndex: 42, code: 0x17, name: "T", x: 302, y: 108, w: 28, h: 28, fnLocked: false },
  { keyIndex: 43, lightIndex: 43, code: 0x1c, name: "Y", x: 340, y: 108, w: 28, h: 28, fnLocked: false },
  { keyIndex: 44, lightIndex: 44, code: 0x18, name: "U", x: 378, y: 108, w: 28, h: 28, fnLocked: false },
  { keyIndex: 45, lightIndex: 45, code: 0x0c, name: "I", x: 416, y: 108, w: 28, h: 28, fnLocked: false },
  { keyIndex: 46, lightIndex: 46, code: 0x12, name: "O", x: 453, y: 108, w: 28, h: 28, fnLocked: false },
  { keyIndex: 47, lightIndex: 47, code: 0x13, name: "P", x: 491, y: 108, w: 28, h: 28, fnLocked: false },
  { keyIndex: 48, lightIndex: 48, code: 0x2f, name: "[", x: 529, y: 108, w: 28, h: 28, fnLocked: false },
  { keyIndex: 49, lightIndex: 49, code: 0x30, name: "]", x: 566, y: 108, w: 28, h: 28, fnLocked: false },
  { keyIndex: 67, lightIndex: 67, code: 0x31, name: "\\", x: 604, y: 108, w: 47, h: 28, fnLocked: true },
  { keyIndex: 118, lightIndex: 118, code: 0x4b, name: "PgUp", x: 677, y: 108, w: 28, h: 28, fnLocked: false },
  // Row 3
  { keyIndex: 55, lightIndex: 55, code: 0x39, name: "Caps", x: 95, y: 145, w: 55, h: 28, fnLocked: false },
  { keyIndex: 56, lightIndex: 56, code: 0x04, name: "A", x: 160, y: 145, w: 28, h: 28, fnLocked: false },
  { keyIndex: 57, lightIndex: 57, code: 0x16, name: "S", x: 198, y: 145, w: 28, h: 28, fnLocked: false },
  { keyIndex: 58, lightIndex: 58, code: 0x07, name: "D", x: 236, y: 145, w: 28, h: 28, fnLocked: false },
  { keyIndex: 59, lightIndex: 59, code: 0x09, name: "F", x: 274, y: 145, w: 28, h: 28, fnLocked: false },
  { keyIndex: 60, lightIndex: 60, code: 0x0a, name: "G", x: 312, y: 145, w: 28, h: 28, fnLocked: false },
  { keyIndex: 61, lightIndex: 61, code: 0x0b, name: "H", x: 350, y: 145, w: 28, h: 28, fnLocked: false },
  { keyIndex: 62, lightIndex: 62, code: 0x0d, name: "J", x: 387, y: 145, w: 28, h: 28, fnLocked: false },
  { keyIndex: 63, lightIndex: 63, code: 0x0e, name: "K", x: 425, y: 145, w: 28, h: 28, fnLocked: false },
  { keyIndex: 64, lightIndex: 64, code: 0x0f, name: "L", x: 462, y: 145, w: 28, h: 28, fnLocked: false },
  { keyIndex: 65, lightIndex: 65, code: 0x33, name: ";", x: 500, y: 145, w: 28, h: 28, fnLocked: false },
  { keyIndex: 66, lightIndex: 66, code: 0x34, name: "'", x: 538, y: 145, w: 28, h: 28, fnLocked: false },
  { keyIndex: 85, lightIndex: 85, code: 0x28, name: "Enter", x: 576, y: 145, w: 75, h: 28, fnLocked: false },
  { keyIndex: 121, lightIndex: 121, code: 0x4e, name: "PgDn", x: 677, y: 145, w: 28, h: 28, fnLocked: false },
  // Row 4
  { keyIndex: 73, lightIndex: 73, code: 0xe1, name: "LShift", x: 95, y: 183, w: 75, h: 28, fnLocked: false },
  { keyIndex: 74, lightIndex: 74, code: 0x1d, name: "Z", x: 179, y: 183, w: 28, h: 28, fnLocked: false },
  { keyIndex: 75, lightIndex: 75, code: 0x1b, name: "X", x: 217, y: 183, w: 28, h: 28, fnLocked: false },
  { keyIndex: 76, lightIndex: 76, code: 0x06, name: "C", x: 255, y: 183, w: 28, h: 28, fnLocked: false },
  { keyIndex: 77, lightIndex: 77, code: 0x19, name: "V", x: 292, y: 183, w: 28, h: 28, fnLocked: false },
  { keyIndex: 78, lightIndex: 78, code: 0x05, name: "B", x: 330, y: 183, w: 28, h: 28, fnLocked: false },
  { keyIndex: 79, lightIndex: 79, code: 0x11, name: "N", x: 368, y: 183, w: 28, h: 28, fnLocked: false },
  { keyIndex: 80, lightIndex: 80, code: 0x10, name: "M", x: 406, y: 183, w: 28, h: 28, fnLocked: false },
  { keyIndex: 81, lightIndex: 81, code: 0x36, name: ",", x: 443, y: 183, w: 28, h: 28, fnLocked: false },
  { keyIndex: 82, lightIndex: 82, code: 0x37, name: ".", x: 481, y: 183, w: 28, h: 28, fnLocked: false },
  { keyIndex: 83, lightIndex: 83, code: 0x38, name: "/", x: 519, y: 183, w: 28, h: 28, fnLocked: false },
  { keyIndex: 84, lightIndex: 84, code: 0xe5, name: "RShift", x: 557, y: 183, w: 55, h: 28, fnLocked: false },
  { keyIndex: 101, lightIndex: 101, code: 0x52, name: "↑", x: 631, y: 192, w: 28, h: 28, fnLocked: false },
  // Row 5
  { keyIndex: 91, lightIndex: 91, code: 0xe0, name: "LCtrl", x: 95, y: 221, w: 37, h: 28, fnLocked: false },
  { keyIndex: 92, lightIndex: 92, code: 0xe3, name: "Win", x: 142, y: 221, w: 37, h: 28, fnLocked: true },
  { keyIndex: 93, lightIndex: 93, code: 0xe2, name: "LAlt", x: 189, y: 221, w: 37, h: 28, fnLocked: false },
  { keyIndex: 94, lightIndex: 94, code: 0x2c, name: "Space", x: 236, y: 221, w: 225, h: 28, fnLocked: false },
  { keyIndex: 95, lightIndex: 95, code: 0xe6, name: "RAlt", x: 472, y: 221, w: 28, h: 28, fnLocked: false },
  { keyIndex: 96, lightIndex: 96, code: 0xaf, name: "Fn", x: 510, y: 221, w: 28, h: 28, fnLocked: true },
  { keyIndex: 98, lightIndex: 98, code: 0xe4, name: "RCtrl", x: 548, y: 221, w: 28, h: 28, fnLocked: false },
  { keyIndex: 99, lightIndex: 99, code: 0x50, name: "←", x: 594, y: 230, w: 28, h: 28, fnLocked: false },
  { keyIndex: 100, lightIndex: 100, code: 0x51, name: "↓", x: 631, y: 230, w: 28, h: 28, fnLocked: false },
  { keyIndex: 102, lightIndex: 102, code: 0x4f, name: "→", x: 669, y: 230, w: 28, h: 28, fnLocked: false },
];
