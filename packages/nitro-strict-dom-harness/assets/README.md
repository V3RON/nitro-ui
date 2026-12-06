# Assets

`Ahem.ttf` is the Ahem font of the CSS working group's test suites (every glyph is a square of 1 em, ascent 0.8 em, descent 0.2 em, so a string of n characters is exactly n em wide on every platform). It is copied from Yoga's gentest fonts, which use it for the same reason. The text fixtures (`src/fixtures/layout/engine/text.ts`) set it on the browser page (`src/browser/reset.css`) and on the device (`Text` with `font`), so text widths agree to the pixel and only layout differences show.
