# Writing for the detected stack

Read the general part, then only the sections that apply.

Contents: General · Tailwind · shadcn/ui · CSS Modules, Sass and plain CSS · styled-components and Emotion · MUI · Chakra, Mantine, Ant Design, Fluent, React-Bootstrap · vanilla-extract, Panda, StyleX · Next.js and server rendering · JavaScript projects · No styling found

## General

- Neighbouring components win over anything written here. Match their file naming, export style, prop typing, class helper, import order and quotes.
- Check the installed major version before using an API. Version 3 and version 4 of the same library often differ.
- Several styling methods in one project usually means a migration. Use the one in the most recently written components near the target, or ask.

## Tailwind

- **Version 4** keeps its theme in CSS (`@theme` in a token file). **Version 3** keeps it in `tailwind.config.*`. Add tokens in the right place.
- Prefer scale classes: 16px is `p-4`. Use arbitrary values such as `text-[28px]` only with no near match, and count them: many of the same value means a missing token.
- Responsive classes are mobile first, so start from the narrowest capture and add `md:` and `lg:` upwards.
- Tailwind sets a default line height of 1.5 and a border colour of its own. If heights are off by a few pixels, check line height first.
- Use `cn`, `clsx`, `cva` or `tailwind-variants` only if the project has them. Never build class names by joining strings, because Tailwind cannot find them.

## shadcn/ui

Present when `components.json` exists. Use the project's `ui/` components and its semantic colours (`bg-primary`, `text-muted-foreground`). If a needed one is missing, suggest adding it with the shadcn command rather than writing your own. Do not edit `ui/` files for a single screen.

## CSS Modules, Sass and plain CSS

- One module beside the component, class names in the style already used. Use existing variables (`var(--x)`, `$x`) and mixins for breakpoints.
- Order: layout, box, type, colour, states, then media queries.
- In plain global CSS, prefix classes with the component name to avoid clashes.

## styled-components and Emotion

- Read values from `theme`. Declare styled parts outside the component.
- Pass styling-only props as transient props (`$active`) in styled-components, or filter them with `shouldForwardProp` in Emotion.

## MUI

- Build from MUI components and layout (`Stack`, `Box`, `Grid`). Read the theme first: many differences disappear once the right `variant` and `color` are chosen.
- Spacing is in theme units, normally 8px: 16px is `2`. Colours are theme paths, such as `text.secondary`.
- Use `styled()` or `sx`, whichever the project uses. `Grid` changed its props between major versions.
- Elements captured from an MUI source carry classes such as `MuiButton-containedPrimary`, which name the variant directly.

## Chakra, Mantine, Ant Design, Fluent, React-Bootstrap

Use the library's component and its size and variant props before any custom style. Change the look through the library's theme, not overrides on internal class names. Check the major version: Chakra 3, Mantine 7, Ant Design 5 and Fluent 9 each changed how styles work.

## vanilla-extract, Panda, StyleX

Styles are read at build time, so values must be static. Use the project's existing contract or token file, and recipes or variants for the props found in the spec.

## Next.js and server rendering

- In the `app` router, components are server components by default. Add `'use client'` only to the smallest part with state, effects or handlers.
- Use `next/image`, `next/link` and `next/font` where the project does. `next/image` needs a width and height: the spec has them.
- Do not read `window` while rendering to choose a layout. Use CSS breakpoints.

## JavaScript projects

Write `.jsx`, with PropTypes or JSDoc only if the project uses them. Do not add TypeScript.

## No styling found

Ask. If the user has no preference, use CSS Modules: Vite, Next.js and Create React App support them without a new dependency.
