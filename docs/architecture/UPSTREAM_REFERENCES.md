# Historical upstream references

A clean checkout must not require undocumented nested repositories. The following historical entries were Git links (mode 160000), not tracked source directories. At baseline `8ca7e60ba86a2eadf58ae3faceedde8601d46828`, no .gitmodules file defined their repository URLs. Both CI jobs reported missing submodule URL errors during checkout cleanup.

| Historical path | Referenced commit | Introduction commit |
| --- | --- | --- |
| games/knife-hit/upstream | af20ea45bd3791a3c82613213264c2f2b30d3387 | 4e9e0e1edb99c9d754fba5c9c9b141308fd393ea |
| games/mob-multiplier-rush/upstream-mantra | 8a02870da4678e74bd155b6f5e5eac42638f9c4a | fc080ec3d356d5990a9ce1de5714955a3fc8fdbd |
| games/suika-game/upstream | 094cff164edb9214a8cc5f7cda4424f37d6b8e7c | 9d17392f4c02bd27d3114e9d0fb3d24d0fe784f1 |

The active manifests and adapters use first-party tracked implementations rather than these links. The links have been removed from the current tree, not rewritten out of history. The original remote URLs have not been established; do not invent them. If a maintainer has independent local copies, preserve them outside the tracked tree before cleaning a checkout.

Tracked Canvas Arcade upstream code, external reference projects, and the premium game's vendor assets are unchanged. Preserve their licenses. Any future submodule needs explicit maintainer review, a documented remote URL, pinned revision, licensing review, and clean-checkout verification. This repository currently expects zero Git links.
