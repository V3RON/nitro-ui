/** Roles an author can set. Abstract roles are left out, as in RSD. */
export type AriaRole =
  | 'alert' | 'alertdialog' | 'application' | 'article' | 'banner' | 'blockquote' | 'button' | 'caption' | 'cell'
  | 'checkbox' | 'code' | 'columnheader' | 'combobox' | 'complementary' | 'contentinfo' | 'definition' | 'deletion'
  | 'dialog' | 'document' | 'emphasis' | 'feed' | 'figure' | 'form' | 'grid' | 'gridcell' | 'group' | 'heading'
  | 'img' | 'input' | 'insertion' | 'link' | 'list' | 'listbox' | 'listitem' | 'log' | 'main' | 'marquee' | 'math'
  | 'menu' | 'menubar' | 'menuitem' | 'menuitemcheckbox' | 'menuitemradio' | 'meter' | 'navigation' | 'none' | 'note'
  | 'option' | 'paragraph' | 'progressbar' | 'radio' | 'radiogroup' | 'region' | 'row' | 'rowgroup' | 'rowheader'
  | 'scrollbar' | 'search' | 'searchbox' | 'separator' | 'slider' | 'spinbutton' | 'status' | 'strong' | 'subscript'
  | 'superscript' | 'switch' | 'tab' | 'table' | 'tablist' | 'tabpanel' | 'term' | 'textbox' | 'time' | 'timer'
  | 'toolbar' | 'tooltip' | 'tree' | 'treegrid' | 'treeitem'

/**
 * The `aria-*` props of spec 13. The last four have no platform equivalent: they are accepted and
 * ignored on native. A prop outside this list is not accepted. (JSX does not report an unknown
 * hyphenated attribute, so a typo in an `aria-` name is caught by the lint rule, not the compiler.)
 */
export interface AriaProps {
  'aria-label'?: string
  /** Space separated element ids. */
  'aria-labelledby'?: string
  'aria-describedby'?: string
  'aria-description'?: string
  'aria-disabled'?: boolean
  'aria-checked'?: boolean | 'mixed'
  'aria-selected'?: boolean
  'aria-expanded'?: boolean
  'aria-pressed'?: boolean | 'mixed'
  'aria-busy'?: boolean
  'aria-current'?: boolean | 'page' | 'step' | 'location' | 'date' | 'time'
  'aria-invalid'?: boolean | 'grammar' | 'spelling'
  'aria-required'?: boolean
  'aria-readonly'?: boolean
  'aria-valuemin'?: number
  'aria-valuemax'?: number
  'aria-valuenow'?: number
  'aria-valuetext'?: string
  'aria-level'?: number
  'aria-posinset'?: number
  'aria-setsize'?: number
  'aria-modal'?: boolean
  'aria-hidden'?: boolean
  'aria-live'?: 'off' | 'assertive' | 'polite'
  'aria-atomic'?: boolean
  /** Accepted and ignored on native. */
  'aria-controls'?: string
  /** Accepted and ignored on native. */
  'aria-owns'?: string
  /** Accepted and ignored on native. */
  'aria-flowto'?: string
  /** Accepted and ignored on native. */
  'aria-activedescendant'?: string
}
