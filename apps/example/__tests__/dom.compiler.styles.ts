import { css } from 'nitro-strict-dom'
import { bp, colors, fade } from './dom.compiler.tokens.css'

export const styles = css.create({
  root: {
    paddingInline: 16,
    paddingBlock: 8,
    borderRadius: 8,
    backgroundColor: { default: colors.accent, ':hover': 'navy', ':active': 'midnightblue' },
    flexDirection: { default: 'column', [bp.wide]: 'row' },
    transitionProperty: 'background-color',
    transitionDuration: '150ms',
    animationName: fade,
  },
  width: (w: number) => ({ width: w }),
  tint: (c: import('nitro-strict-dom').Color) => ({ backgroundColor: c }),
})
