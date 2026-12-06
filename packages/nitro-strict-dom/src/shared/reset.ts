import {
  BOX_DEFAULTS,
  ENGINE_DEFAULTS,
  REPLACED_DEFAULTS,
  RESET_CLASSES,
  RESET_LAYER,
  TEXT_DEFAULTS,
  TEXT_ITEM_DEFAULTS,
  WEB_ONLY_RESETS,
} from './defaults'

/**
 * `@layer nitro-strict-dom.reset;` as the first thing the page loads. Layer order follows first
 * appearance, and without this statement the Vite dev server puts the reset after StyleX's layers
 * and `display: 'none'` computes as `flex` (spike 05).
 */
export const RESET_LAYER_STATEMENT = `@layer ${RESET_LAYER};`

const UNITLESS = new Set(['flexGrow', 'flexShrink', 'order', 'opacity', 'zIndex', 'lineClamp', 'fontWeight'])

function kebab(property: string): string {
  return property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
}

function cssValue(property: string, value: string | number): string {
  if (typeof value === 'string') return value
  if (UNITLESS.has(property) || value === 0) return String(value)
  return `${value}px`
}

/** `{ minWidth: 0 }` as CSS declarations, `min-width: 0`. */
export function toDeclarations(style: Readonly<Record<string, string | number>>): string[] {
  return Object.entries(style).map(([property, value]) => `${kebab(property)}: ${cssValue(property, value)}`)
}

interface ResetRule {
  readonly selector: string
  readonly declarations: readonly string[]
}

/** The rules of the reset, in order. The tests parse the generated file back and compare with the data. */
export function resetRules(): ResetRule[] {
  return [
    { selector: `.${RESET_CLASSES.box}`, declarations: [...toDeclarations(BOX_DEFAULTS), ...toDeclarations(ENGINE_DEFAULTS)] },
    { selector: `.${RESET_CLASSES.text}`, declarations: [...toDeclarations(TEXT_DEFAULTS), ...toDeclarations(ENGINE_DEFAULTS)] },
    { selector: `.${RESET_CLASSES.box} > .${RESET_CLASSES.text}`, declarations: ['display: block', ...toDeclarations(TEXT_ITEM_DEFAULTS)] },
    { selector: `.${RESET_CLASSES.replaced}`, declarations: [...toDeclarations(REPLACED_DEFAULTS), ...toDeclarations(ENGINE_DEFAULTS)] },
    ...WEB_ONLY_RESETS.map((entry) => ({ selector: entry.selector, declarations: entry.declarations })),
  ]
}

/** The text of `src/web/reset.css`. `bun run generate` writes it; `test/reset.test.ts` checks the file is current. */
export function renderResetCss(): string {
  const lines = [
    '/* Generated from src/shared/defaults.ts by `bun run generate`. Do not edit. */',
    '/* The page must also declare the layer first, before any other stylesheet: see RESET_LAYER_STATEMENT. */',
    RESET_LAYER_STATEMENT,
    '',
    `@layer ${RESET_LAYER} {`,
  ]
  for (const rule of resetRules()) {
    lines.push(`  ${rule.selector} {`)
    for (const declaration of rule.declarations) lines.push(`    ${declaration};`)
    lines.push('  }')
  }
  lines.push('}', '')
  return lines.join('\n')
}
