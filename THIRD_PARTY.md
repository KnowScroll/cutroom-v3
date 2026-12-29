# Third-party material

| Material                                                                                                                                                                                                                                                                                                                               | Where                                         | Licence                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------- |
| HyperFrames skill guides from `skills/hyperframes/`, `skills/hyperframes-registry/` and `skills/media-use/` of https://github.com/heygen-com/hyperframes, byte-identical copies                                                                                                                                                        | `docs/research/hyperframes-guide/` (25 files) | Apache-2.0, [licence text](docs/research/hyperframes-guide/LICENSE)  |
| Pieces from `registry/blocks/` and `registry/components/` of https://github.com/heygen-com/hyperframes at commit `e3234d152f73953a1b285dc2ac931201b53ca0e0`: 328 pages and 2 licence texts, byte-identical copies. `blocks/index.json` (ours, from their `registry-item.json` files) says for each piece its words, author and licence | `blocks/` (97 blocks, 231 components)         | Apache-2.0, [licence text](blocks/LICENSE); see below for the others |
| HyperFrames' word search, `packages/cli/src/registry/localSearch.ts`, tag v0.8.34, rewritten in our style and cut to what is used                                                                                                                                                                                                      | `src/search.ts`                               | Apache-2.0                                                           |
| How HyperFrames opens a page, goes to a moment, takes frames and makes a video of them, tag v0.8.34: the files named in ours, rewritten in our style for our one kind of page; what we changed is said there                                                                                                                           | `src/chrome.ts`, parts of `src/render.ts`     | Apache-2.0, [licence text](blocks/LICENSE)                           |
| The font Nunito, `ofl/nunito/Nunito[wght].ttf` of https://github.com/google/fonts at commit `8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5`, a byte-identical copy                                                                                                                                                                          | `fonts/Nunito.ttf`                            | OFL-1.1, [licence text](fonts/OFL.txt)                               |

## Pieces with a licence of their own

Each notice is in the page or in a file in `blocks/`, as its row says.

| piece                  | licence                                     | notice                                                                                             |
| ---------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `mark-to-wordmark`     | MIT, Motionboard                            | copyright line in the page; text in [MIT.txt](blocks/MIT.txt)                                      |
| `kinetic-center-build` | MIT, Remocn                                 | in the page                                                                                        |
| `caret-swap`           | MIT (Remocn) and OFL-1.1                    | in the page; `Geist-OFL.txt` beside it (font not copied)                                           |
| `weight-wave`          | OFL-1.1                                     | `assets/fonts/OFL.txt` beside it (font not copied)                                                 |
| `halftone-field`       | MIT noise, Ashima Arts and Stefan Gustavson | credit line in the page; copyright lines and text in [MIT.txt](blocks/MIT.txt)                     |
| `rack-focus`           | Apache-2.0; names three.js (MIT)            | its page: formula read from BokehShader2, "independently written, no code copied"                  |
| `vfx-anamorphic-flare` | Apache-2.0; names three.js (MIT)            | its page: constants read from the anamorphic example, the filter worked out in its own closed form |

## Left out

Of the pieces that can run (design §6). Their words stay in the index, so the order of the others is as HyperFrames gives it.

- Licence unclear: `camera-shake` (its numbers are read from Unity Cinemachine presets, under the Unity Companion License), `text-shimmer` (adapted from an animation by jhey Tan, with no licence named).
- Longer than a scene's writer takes: `avatar-match-cut`, `chatgpt-exchange`, `claude-exchange`, `code-morph`, `code-scroll`, `converge-to-mark`, `cursor-marquee-select`, `notes-reveal`, `shutter-slam`, `spain-map`, `us-map`, `us-map-bubble`, `us-map-flow`, `world-map`.
