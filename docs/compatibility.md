# Compatibility and troubleshooting

## Supported baseline

The runtime targets desktop RPG Maker MV and MZ games that retain the normal browser/NW.js environment and plugin loader.
It uses ES5 syntax and a DOM overlay to avoid the incompatible MV/MZ `Window_*` constructor APIs.

Single protected executable targets are outside the scope.

## Menu doesn't open

1. Press F8, `[RPGMModKit] ... ready` in the developer console should appear.
2. `RPGMModKit.js` should be in `js/plugins`.
3. `plugins.js` entry should be enabled & precedes every mod that uses it.
4. Check for a startup exception from an earlier game plugin. RPG Maker stops loading later plugins after some errors.
5. if F7 is claimed, change the plugin's `OpenKey` parameter in `plugins.js`.

## A control is disabled

Controls that touch `$game*` objects are disabled on the title screen.
Battle-only actions are enabled only while `$gameParty.inBattle()` is true.
For item tools, the selected database ID must exist.

## A hook conflicts with another plugin

Load order matters for wrapped methods.
Put framework mods late in `plugins.js`, after engine extension plugins, unless a particular mod documents another order.
A wrapper's `next` function calls the implementation that was present at registration time.
Plugins loaded later that overwrite the same method without aliasing can bypass earlier hooks.

Give every hook a unique ID, make the smallest possible behavioral change and use the developer console to inspect the current method.
Avoid direct replacement such as `Game_Player.prototype.foo = ...` in framework mods.

## Menu clicks move the player

The overlay captures mouse down/up/wheel events before they reach the canvas.
Customized input plugins that attach capture listeners to `window` before the core loads may still observe them.
In that case, place `RPGMModKit` earlier in load order or configure that plugin to ignore events whose target is below `#rmk-root`.
