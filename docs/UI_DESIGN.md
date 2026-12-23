# Interface and visual verification

The desktop editor keeps ordered thumbnails on the left, the document in a central workspace and controls on the right. At narrower widths the panels collapse and crop actions move below the canvas. Color is paired with text, icons and keyboard focus indicators. Native dialogs manage focus. Keyboard alternatives are listed in the [guide](USER_GUIDE.md).

Normalized corner coordinates run from (0,0) at the corrected source's top left to (1,1) at the bottom right, around the perimeter. SVG and buttons share the displayed image rectangle. Pointer positions use CSS pixels relative to that rectangle after zoom and pan, so no physical screen or device-pixel scale enters the API. Convexity and range are checked again on the server. Internal trim is a separate rectangle on the aligned frame. Native PDF crops invert page rotation and convert into unrotated PDF user coordinates.

## Captures from local Chromium

Playwright exercised the actual compiled UI and processing service with synthetic files. Captures hide transient toast notifications. Tests check document width against viewport width. The desktop captures are 1280×800, comparison and export are 1920×1080 and the compact view is 720×680.

| Library | Editing | Review |
|---|---|---|
| [Home](screenshots/home.png) | [Editor](screenshots/editor.png) | [Comparison](screenshots/compare.png) |
| [Recent projects](screenshots/library.png) | [Four-corner crop](screenshots/crop.png) | [Export](screenshots/export.png) |
| [Import](screenshots/upload.png) | [Enhancement](screenshots/enhancement.png) | [Invalid upload](screenshots/error.png) |
| [Dark mode](screenshots/dark.png) | [Page management](screenshots/multipage.png) | [Compact layout](screenshots/small.png) |

![Aligned comparison of a synthetic document](screenshots/compare.png)
