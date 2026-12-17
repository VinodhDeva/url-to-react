# What the capture contains

```
.url-to-react/
├── stack.json              detected stack of the target project
├── auth.json               saved sign-in, if one was needed. Secret.
├── plan.md                 the agreed plan, so another agent can carry on
├── states.json             steps for menus and dialogs, if any
├── tools/                  the scripts and their dependencies
└── capture/
    ├── design-spec.md      read this first
    ├── design-spec.json    the same, complete
    ├── capture.json        what was captured, and any notes
    ├── assets.json         every icon and image, with its file
    ├── assets/             the files
    ├── default/1440.json   element tree at one width, with 1440.png beside it
    ├── <state>/...         the same for each extra state
    └── compare/            original, new and difference side by side
```

**Paths** such as `1.1.0` are positions: second child of the body, its second child, its first child. `s` steps into a shadow root. They are the same across widths as long as the app renders the same elements.

**Element fields**

| Field | Meaning |
|---|---|
| `box` | x, y, width, height in page pixels |
| `style` | computed values that differ from the default, or from the parent for text styles |
| `authored` | what the stylesheet says, when it is not a plain pixel value |
| `components` | React component names, from development builds only |
| `asset` | id in `assets.json` |
| `before`, `after` | drawn pseudo-elements |
| `scroll` | content size of a scrolling area |
| `screenReaderOnly` | visually hidden text: keep it in the new component |

**Asset kinds:** `icon`, `graphic`, `image`, `background`, `mask` are real files. `icon-font`, `canvas`, `video` and `iframe` are pictures for reference.

**Not recorded:** values typed into fields, query strings of links, and text inside `--mask` elements. Other visible text and the screenshots are recorded as shown, so mask private data.

**Estimates, not facts:** component candidates and their props are found by comparing structure. Similar things may be split in two, and unrelated things may look alike.

**Exit codes:** 1 problem with the command or page, 2 page returned an error, 3 sign-in needed, 4 comparison does not match yet.
