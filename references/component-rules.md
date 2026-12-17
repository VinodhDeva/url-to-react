# Component rules

## Deciding the boundaries

Start from the spec, in this order:

1. **Existing components.** `stack.json` lists them. A button in the spec is the project's `Button`, with a new variant only if the look really is new.
2. **Repeated structures** (`c1`, `c2`...). Three cards are one `StatCard` rendered from an array. The "varies" list is the starting point for its props.
3. **Regions** (banner, navigation, main, dialog). Each usually becomes one composing component.
4. **Everything else** stays inside its parent. Do not make a component that is used once, has no state and is only a few elements.

If the source is a React development build, `sourceName` gives the original names. Reuse them when they fit the project's naming.

## Props

- Name props by meaning, not appearance: `trend="down"`, not `color="red"`. When several things vary together (background, colour and icon), that is one variant prop.
- "Optional" in the spec means some instances lack it: make the prop optional and render nothing when it is absent.
- Take data and callbacks as props. Do not invent API calls. Keep sample text out of the component, in the story or preview.
- Text that varies by user, date or count is data. In a project with i18n, fixed text goes through it.

## Layout

- Absolute boxes are measurements, not layout. Rebuild the flex or grid that produced them, and never position elements absolutely to match coordinates unless the original did.
- "written as" lines show the author's rule (`repeat(3, 1fr)`, `max-width: 72rem`). Prefer those to the computed pixels.
- A box that fills its parent is full width, not `373px`. Compare the same path at two widths to tell fixed from fluid.
- Use one set of markup with responsive rules from the "From X to Y" sections. Do not build separate mobile and desktop trees unless the original did.
- Use the project's breakpoints. If they differ from the source's, use the closest and say so.

## Tokens

Map every colour, size, radius and shadow to the project's tokens first. With no exact match:

- Off by a hair (1px, or a colour difference the eye cannot see): use the project's token and record it as a deliberate difference.
- Clearly different and used often: propose a new token in the project's token file.
- Clearly different and used once: a local value, in the way the project writes those.

## Icons

1. Known library name in the spec and the project has that library: import it.
2. Project has another library with the same drawing: use that, after comparing it with the captured file.
3. Otherwise use the captured SVG the way the project handles SVGs. Colours are already `currentColor` where they followed the text.

Icon-font icons are saved as a picture for recognition only: find the matching library icon or ask for the SVG. Logos, photos and fonts may be licensed, so reuse them only if the user may, and do not download web fonts from the source site.

## Semantics and accessibility

The source may be poorly marked up. Copy its look, not its mistakes:

- Anything clickable is a `<button>` or `<a>`, never a `<div>`.
- Controls marked "has no accessible name" get one.
- Decorative icons get `aria-hidden="true"`.
- Headings follow the order of the new page. Form fields have labels.
- Keep a visible focus style, even where the original has none.
- Dialogs, menus and tabs use the project's primitives for keyboard and focus handling. If there are none, implement the ARIA pattern and say so.
- If a text colour fails WCAG AA contrast, keep the look but tell the user.

## Before calling it done

No unused props, no hardcoded sample data in components, no leftover preview, no new dependency the user did not approve, types pass.
