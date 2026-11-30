# Mod creation guide

## 1. Find the game layout

```text
MV: <game>/www/js/plugins.js
MZ: <game>/js/plugins.js
```

Backup save/game.

## 2. Install the framework

Run the single-purpose installer from the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\install-mod.ps1 -GamePath "E:\path\to\target"
```

This installs `RPGMModKit.js` and the stock `RPGMModKit_Basics.js` menu. Use `-CoreOnly` to install the framework without the stock tools:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\install-mod.ps1 -GamePath "E:\path\to\target" -CoreOnly
```

The installer:

- detects the MV or MZ directory layout;
- copies plugins into the correct `js/plugins` directory;
- adds or enables their entries in `plugins.js` without duplicating them;
- preserves the parameters of existing plugin entries;
- installs the core before newly added mods;
- backs up `plugins.js` and overwritten plugin files under `<game>/.rpgm-mod-kit/backups/<timestamp>`.

Launch the game and press **F7** after installation. chage `OpenKey` to reset.

## 3. Create and load a mod

Copy `templates/MyMod.js` to a working file such as `My_Game_Tweaks.js`. Replace these placeholders:

- `{{PLUGIN_NAME}}` with the filename without `.js`, such as `My_Game_Tweaks`;
- `{{MOD_NAME}}` with the display name;
- `{{MOD_ID}}` with a unique lowercase ID such as `my-game-tweaks`;
- `{{AUTHOR}}` with the author name.

Install the finished file with the installer:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\install-mod.ps1 `
  -GamePath "E:\path\to\target" `
  -ModPath ".\My_Game_Tweaks.js"
```

Multiple paths may be separated with commas or semicolons. When `-ModPath` is used, the stock tools are not installed automatically, though an existing installation is left untouched. Include `mods/RPGMModKit_Basics.js` in `-ModPath` if you want it installed at the same time.

Plugin filenames may contain ASCII letters, numbers and underscores. The installer derives the RPG Maker plugin name from the filename, so `My_Game_Tweaks.js` becomes `My_Game_Tweaks` in `plugins.js`.

## 4. Register metadata and pages

Each mod has a globally unique lowercase ID and one or more pages:

```javascript
RPGMModKit.registerMod(
  {
    id: 'some-mod-tools',
    name: 'Some Mod Tools',
    version: '1.0.0',
    author: 'me',
    description: 'Qol changes for Some Game.'
  },
  function (mod)
  {
    mod.page( 'resources', 'Resources' )
        .action(
          {
            label: 'Add 1K gold',
            button: 'Add',
            enabled: RPGMModKit.game.ready,
            run: function ()
            {
              $gameParty.gainGold(1000);
              return '1K gold added.';
            }
          }
        );
  }
);
```

The setup callback runs while plugins are loading. Don't read `$gameParty`/`$gameMap`/`$game*` objects during setup. Do that in a control callback, hook, event or tick handler instead.

## 5. Choose the right storage

`mod.state()` returns an object saved inside each RPG Maker save file:

```javascript
var state = mod.state();
if ( state.damageMultiplier === undefined )
{
  state.damageMultiplier = 1;
}
```

Use it for gameplay values.
Keep its contents serializable: strings, booleans, finite numbers, arrays and plain objects.
Dont store functions, DOM nodes, engine instances or circular structures.

Settings are shared across saves and stored in `localStorage`:

```javascript
var compact = mod.getSetting( 'compact-ui', false );
mod.setSetting( 'compact-ui', true );
```

## 6. Add controls

Controls are declarative.
The callbacks are evaluated whenever the menu renders, so the UI stays in sync with the game.

```javascript
var page = mod.page( 'examples', 'Examples' );

page.separator('Actions')
    .action(
      {
        label: 'Recover party',
        button: 'Recover',
        enabled: RPGMModKit.game.ready,
        run: function ()
        {
          RPGMModKit.game
                      .actors()
                      .forEach(
                        function (actor)
                        {
                          actor.recoverAll();
                        }
                      );
        }
      }
    )
    .toggle(
      {
        label: 'Feature enabled',
        get: function ()
        {
          return state.enabled;
        },
        set: function (value)
        {
          state.enabled = value;
        }
      }
    )
    .number(
      {
        label: 'Multiplier',
        min: 1,
        max: 10,
        step: 1,
        get: function ()
        {
          return state.multiplier;
        },
        set: function (value)
        {
          state.multiplier = value;
        }
      }
    )
    .select(
      {
        label: 'Mode',
        options:
        [
          { value: 'safe', label: 'Safe' },
          { value: 'fast', label: 'Fast' }
        ],
        get: function ()
        {
          return state.mode;
        },
        set: function (value)
        {
          state.mode = value;
        }
      }
    )
    .text(
      'Current map',
      {
        value: function ()
        {
          return RPGMModKit.game.ready() ? $gameMap.mapId() : 'No game loaded';
        }
      }
    );
```

`label`, `hint`, `visible`, `enabled`, `options`, `min`, `max` may be fixed values or functions where documented. Throwing callbacks are isolated, logged to the developer console and shown as a short error notification.

## 7. Modify behavior with hooks

Hooks compose with the engine instead of copying an engine method.
`next()` invokes the function that existed when your hook was installed and preserves `this`:

```javascript
mod.hook(
  Game_Player.prototype,
  'isDashButtonPressed',
  'always-dash',
  function (next)
  {
    if ( state.alwaysDash )
    {
      return true;
    }
    return next();
  }
);
```

Arguments follow `next`:

```javascript
mod.hook(
  Game_Party.prototype,
  'gainGold',
  'gold-multiplier',
  function (next, amount)
  {
    return next( amount * state.goldMultiplier );
  }
);
```

Use a unique hook name within your mod.
Prefer the smallest method that expresses the desired change.
Always call `next()` unless intentionally suppressing the original behavior and keep hooks fast.
