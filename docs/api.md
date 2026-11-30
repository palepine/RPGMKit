# API reference

The runtime exposes one frozen global object: `window.RPGMModKit`.

## Core

### `RPGMModKit.version`

Framework semantic version string.

### `RPGMModKit.engine`

Detected engine name, normally `MV` or `MZ`.

### `RPGMModKit.registerMod(metadata, setup)`

Registers one menu entry. Required metadata fields are `id` and `name`;
optional fields are `version`, `author`, and `description`.
Duplicate normalized IDs throw an error.
`setup(mod)` receives the mod context described below.

### `RPGMModKit.hook(object, method, id, wrapper)`

Wraps a method and returns a function that removes the hook if no later code replaced it.
The wrapper signature is `(next, ...originalArguments)`.
Prefer `mod.hook`, which namespaces the ID automatically.

### `RPGMModKit.on(event, handler)`

Subscribes to an event and returns an unsubscribe function.

Current events are:

- `modRegistered` — receives mod metadata;
- `open` and `close` — menu lifecycle;
- `load` — receives restored framework save state;
- `newGame` — emitted after new-game setup.

### Menu methods

- `open()`
- `close()`
- `toggle()`
- `refresh()`
- `isOpen()`
- `notify(message, kind?)` — `kind` may be `error` for red emphasis.

## Mod context

The `setup` callback receives:

### `mod.id`

Normalized mod ID.

### `mod.state()`

Returns this mod's per-save plain object. The framework includes it as `rpgmModKit` in save contents and resets it on a new game.

### `mod.getSetting(key, fallback)` / `mod.setSetting(key, value)`

Read and write JSON-compatible install-wide values using namespaced `localStorage` keys.

### `mod.page(id, title)`

Creates a page and returns a chainable page builder. Page IDs need only be unique within the mod.

### `mod.hook(object, method, id, wrapper)`

Namespaced form of `RPGMModKit.hook`.

### `mod.onTick(handler)`

Runs after every `SceneManager.updateMain`. Use sparingly;
controls and hooks are preferable.
Exceptions are isolated & logged.

### `mod.notify(message, kind?)` / `mod.refresh()`

Context aliases for the global notification and refresh methods.

## Page controls

All builder methods return the builder for chaining.

### `action(options)`

Required: `label`, `run`.
Optional: `button` (default `Run`), `hint`, `enabled`, `visible`.
A non-empty value returned by `run` becomes a toast.

### `toggle(options)`

Required: `label`, `get`, `set`.
Optional: `onLabel`, `offLabel`, `hint`, `enabled`, `visible`.

### `number(options)`

Required: `label`, `get`, `set`.
Optional: `min`, `max`, `step`, `integer` (default `true`), `hint`, `enabled`, `visible`.
Input is clamped before `set` is called.

### `select(options)`

Required: `label`, `get`, `set`, `options`.
Each option may be a primitive or `{ value, label }`.
Values passed to `set` are strings because they come from a DOM `<select>`.

### `text(label, options?)`

Displays read-only text. `options.value` may be a fixed value or function.

### `separator(label?)`

Adds a visual heading within a page.

For controls, `visible` and `enabled` accept booleans or zero-argument functions.
Labels, hints, select options, and numeric bounds may also be functions.

## Game helpers

`RPGMModKit.game` contains null-safe shortcuts:

- `ready()` — whether the core `$game*` objects exist;
- `party()` — `$gameParty` or `null`;
- `player()` — `$gamePlayer` or `null`;
- `map()` — `$gameMap` or `null`;
- `actors()` — current party members or an empty array;
- `inBattle()` — current battle state;
- `variable(id)` / `variable(id, value)` — get or set a game variable;
- `switch(id)` / `switch(id, value)` — get or set a game switch.

The RPG Maker globals remain available for game-specific work (see `data/*.json`)

## Save compatibility

Removing a mod leaves its small namespaced state object in existing saves. reinstalling restores its settings.

```javascript
var state = mod.state();

if ( !state.schema )
{
  state.schema = 1;
  state.enabled = false;
}

if ( state.schema === 1 )
{
  state.schema = 2;
  state.mode = 'normal';
}
```