import { COLOR_CURRENT } from './format'

/**
 * The colour parser: CSS colour strings to `0xRRGGBBAA` (format.ts, "Value encodings"). It is in
 * `shared` because a compiled dynamic rule with a `Color` parameter calls it at run time
 * (`compileColorArgument`), and the style compiler and its runtime fallback call it at build time
 * and load time. Nothing here imports anything but the format constants.
 *
 * Accepted: `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`; `rgb()` and `rgba()` in the comma form and in
 * the space form with `/ alpha`, components as numbers or percentages; `hsl()` and `hsla()` in
 * both forms, the hue in `deg`, `rad`, `grad`, `turn` or unitless; the 148 named colours;
 * `transparent`; `currentcolor` (any case), which is `COLOR_CURRENT`. All case-insensitive.
 */

const NAMED = (
  'aliceblue:f0f8ff,antiquewhite:faebd7,aqua:00ffff,aquamarine:7fffd4,azure:f0ffff,beige:f5f5dc,bisque:ffe4c4,black:000000,' +
  'blanchedalmond:ffebcd,blue:0000ff,blueviolet:8a2be2,brown:a52a2a,burlywood:deb887,cadetblue:5f9ea0,chartreuse:7fff00,' +
  'chocolate:d2691e,coral:ff7f50,cornflowerblue:6495ed,cornsilk:fff8dc,crimson:dc143c,cyan:00ffff,darkblue:00008b,' +
  'darkcyan:008b8b,darkgoldenrod:b8860b,darkgray:a9a9a9,darkgreen:006400,darkgrey:a9a9a9,darkkhaki:bdb76b,darkmagenta:8b008b,' +
  'darkolivegreen:556b2f,darkorange:ff8c00,darkorchid:9932cc,darkred:8b0000,darksalmon:e9967a,darkseagreen:8fbc8f,' +
  'darkslateblue:483d8b,darkslategray:2f4f4f,darkslategrey:2f4f4f,darkturquoise:00ced1,darkviolet:9400d3,deeppink:ff1493,' +
  'deepskyblue:00bfff,dimgray:696969,dimgrey:696969,dodgerblue:1e90ff,firebrick:b22222,floralwhite:fffaf0,forestgreen:228b22,' +
  'fuchsia:ff00ff,gainsboro:dcdcdc,ghostwhite:f8f8ff,gold:ffd700,goldenrod:daa520,gray:808080,green:008000,greenyellow:adff2f,' +
  'grey:808080,honeydew:f0fff0,hotpink:ff69b4,indianred:cd5c5c,indigo:4b0082,ivory:fffff0,khaki:f0e68c,lavender:e6e6fa,' +
  'lavenderblush:fff0f5,lawngreen:7cfc00,lemonchiffon:fffacd,lightblue:add8e6,lightcoral:f08080,lightcyan:e0ffff,' +
  'lightgoldenrodyellow:fafad2,lightgray:d3d3d3,lightgreen:90ee90,lightgrey:d3d3d3,lightpink:ffb6c1,lightsalmon:ffa07a,' +
  'lightseagreen:20b2aa,lightskyblue:87cefa,lightslategray:778899,lightslategrey:778899,lightsteelblue:b0c4de,lightyellow:ffffe0,' +
  'lime:00ff00,limegreen:32cd32,linen:faf0e6,magenta:ff00ff,maroon:800000,mediumaquamarine:66cdaa,mediumblue:0000cd,' +
  'mediumorchid:ba55d3,mediumpurple:9370db,mediumseagreen:3cb371,mediumslateblue:7b68ee,mediumspringgreen:00fa9a,' +
  'mediumturquoise:48d1cc,mediumvioletred:c71585,midnightblue:191970,mintcream:f5fffa,mistyrose:ffe4e1,moccasin:ffe4b5,' +
  'navajowhite:ffdead,navy:000080,oldlace:fdf5e6,olive:808000,olivedrab:6b8e23,orange:ffa500,orangered:ff4500,orchid:da70d6,' +
  'palegoldenrod:eee8aa,palegreen:98fb98,paleturquoise:afeeee,palevioletred:db7093,papayawhip:ffefd5,peachpuff:ffdab9,peru:cd853f,' +
  'pink:ffc0cb,plum:dda0dd,powderblue:b0e0e6,purple:800080,rebeccapurple:663399,red:ff0000,rosybrown:bc8f8f,royalblue:4169e1,' +
  'saddlebrown:8b4513,salmon:fa8072,sandybrown:f4a460,seagreen:2e8b57,seashell:fff5ee,sienna:a0522d,silver:c0c0c0,skyblue:87ceeb,' +
  'slateblue:6a5acd,slategray:708090,slategrey:708090,snow:fffafa,springgreen:00ff7f,steelblue:4682b4,tan:d2b48c,teal:008080,' +
  'thistle:d8bfd8,tomato:ff6347,turquoise:40e0d0,violet:ee82ee,wheat:f5deb3,white:ffffff,whitesmoke:f5f5f5,yellow:ffff00,' +
  'yellowgreen:9acd32'
).split(',')

const namedColors = new Map<string, number>()
for (const entry of NAMED) {
  const separator = entry.indexOf(':')
  namedColors.set(entry.slice(0, separator), ((Number.parseInt(entry.slice(separator + 1), 16) << 8) | 0xff) >>> 0)
}

/** The CSS names this parser knows, for tests and error messages. */
export const NAMED_COLOR_NAMES: readonly string[] = [...namedColors.keys()]

function pack(red: number, green: number, blue: number, alpha: number): number {
  return (((red & 0xff) << 24) | ((green & 0xff) << 16) | ((blue & 0xff) << 8) | (Math.round(alpha * 255) & 0xff)) >>> 0
}

function clamp(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value
}

function parseHex(digits: string): number | undefined {
  if (!/^[0-9a-f]+$/.test(digits)) return undefined
  switch (digits.length) {
    case 3:
    case 4: {
      const part = (index: number): number => Number.parseInt((digits[index] ?? 'f').repeat(2), 16)
      return pack(part(0), part(1), part(2), digits.length === 4 ? part(3) / 255 : 1)
    }
    case 6:
      return ((Number.parseInt(digits, 16) << 8) | 0xff) >>> 0
    case 8:
      return Number.parseInt(digits, 16) >>> 0
    default:
      return undefined
  }
}

const NUMBER = '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?'
const NUMBER_PATTERN = new RegExp(`^(${NUMBER})(%|deg|rad|grad|turn)?$`)

interface Component {
  readonly value: number
  readonly unit: string
}

function component(text: string): Component | undefined {
  const match = NUMBER_PATTERN.exec(text)
  if (match === null) return undefined
  return { value: Number(match[1]), unit: match[2] ?? '' }
}

/** Splits the inside of a colour function into its components and an optional alpha, in the comma or the space form. */
function splitArguments(inner: string): { readonly parts: readonly string[]; readonly alpha: string | undefined } | undefined {
  if (inner.includes(',')) {
    if (inner.includes('/')) return undefined
    const parts = inner.split(',').map((part) => part.trim())
    if (parts.length === 3) return { parts: parts, alpha: undefined }
    if (parts.length === 4) return { parts: parts.slice(0, 3), alpha: parts[3] }
    return undefined
  }
  const slash = inner.split('/')
  if (slash.length > 2) return undefined
  const parts = (slash[0] ?? '').trim().split(/\s+/)
  if (parts.length !== 3) return undefined
  const alpha = slash[1]?.trim()
  if (slash.length === 2 && (alpha === undefined || alpha === '')) return undefined
  return { parts: parts, alpha: alpha }
}

function parseAlpha(text: string | undefined): number | undefined {
  if (text === undefined) return 1
  const parsed = component(text)
  if (parsed === undefined) return undefined
  if (parsed.unit === '%') return clamp(parsed.value / 100, 0, 1)
  if (parsed.unit !== '') return undefined
  return clamp(parsed.value, 0, 1)
}

function parseRgb(inner: string): number | undefined {
  const split = splitArguments(inner)
  if (split === undefined) return undefined
  const channels: number[] = []
  let percentCount = 0
  for (const part of split.parts) {
    const parsed = component(part)
    if (parsed === undefined || (parsed.unit !== '' && parsed.unit !== '%')) return undefined
    if (parsed.unit === '%') percentCount++
    channels.push(Math.round(clamp(parsed.unit === '%' ? (parsed.value * 255) / 100 : parsed.value, 0, 255)))
  }
  // the comma form does not mix numbers and percentages
  if (inner.includes(',') && percentCount !== 0 && percentCount !== 3) return undefined
  const alpha = parseAlpha(split.alpha)
  if (alpha === undefined) return undefined
  return pack(channels[0] ?? 0, channels[1] ?? 0, channels[2] ?? 0, alpha)
}

function hslChannel(offset: number, hue: number, saturation: number, lightness: number): number {
  const k = (offset + hue / 30) % 12
  const a = saturation * Math.min(lightness, 1 - lightness)
  return lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
}

function parseHsl(inner: string): number | undefined {
  const split = splitArguments(inner)
  if (split === undefined) return undefined
  const hueText = split.parts[0] ?? ''
  const saturationText = split.parts[1] ?? ''
  const lightnessText = split.parts[2] ?? ''
  const hueValue = component(hueText)
  const saturation = component(saturationText)
  const lightness = component(lightnessText)
  if (hueValue === undefined || saturation === undefined || lightness === undefined) return undefined
  if (hueValue.unit === '%' || saturation.unit !== '%' || lightness.unit !== '%') return undefined
  let hue = hueValue.value
  if (hueValue.unit === 'rad') hue = (hue * 180) / Math.PI
  else if (hueValue.unit === 'grad') hue = hue * 0.9
  else if (hueValue.unit === 'turn') hue = hue * 360
  hue = ((hue % 360) + 360) % 360
  const s = clamp(saturation.value, 0, 100) / 100
  const l = clamp(lightness.value, 0, 100) / 100
  const alpha = parseAlpha(split.alpha)
  if (alpha === undefined) return undefined
  return pack(Math.round(hslChannel(0, hue, s, l) * 255), Math.round(hslChannel(8, hue, s, l) * 255), Math.round(hslChannel(4, hue, s, l) * 255), alpha)
}

/**
 * A CSS colour string to `0xRRGGBBAA` (an unsigned 32-bit number), `COLOR_CURRENT` for
 * `currentcolor`, or `undefined` when the text is not a colour this parser accepts. Pure.
 */
export function parseColor(input: string): number | undefined {
  const text = input.trim().toLowerCase()
  if (text.startsWith('#')) return parseHex(text.slice(1))
  const named = namedColors.get(text)
  if (named !== undefined) return named
  if (text === 'transparent') return 0
  if (text === 'currentcolor') return COLOR_CURRENT
  const open = text.indexOf('(')
  if (open === -1 || !text.endsWith(')')) return undefined
  const name = text.slice(0, open)
  const inner = text.slice(open + 1, -1).trim()
  if (name === 'rgb' || name === 'rgba') return parseRgb(inner)
  if (name === 'hsl' || name === 'hsla') return parseHsl(inner)
  return undefined
}

declare const __DEV__: boolean | undefined

const memo = new Map<string, number>()
const MEMO_LIMIT = 256

/**
 * The per-call colour parse of a compiled dynamic rule (format.ts, "Dynamic rules"): a colour
 * argument to its encoding, `NaN` for a string that is not a colour. Memoized, so a repeated
 * colour costs one map lookup. The memo is bounded and cleared when full.
 */
export function compileColorArgument(argument: string): number {
  const hit = memo.get(argument)
  if (hit !== undefined) return hit
  const parsed = parseColor(argument)
  if (memo.size >= MEMO_LIMIT) memo.clear()
  const value = parsed === undefined ? Number.NaN : parsed
  memo.set(argument, value)
  if (parsed === undefined && typeof __DEV__ !== 'undefined' && __DEV__ && typeof console !== 'undefined') {
    console.warn(`nitro-strict-dom: "${argument}" is not a colour, the style has no colour for it.`)
  }
  return value
}
