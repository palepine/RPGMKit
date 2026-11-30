# RPGM Mod Kit

RPGM Mod Kit is a framework for quickly building mod menus for RPG Maker MV/MZ games.
It provides:

- one runtime plugin for MV & MZ;
- overlay;
- a small declarative API for actions, toggles, numbers, choices, notes, sections;
- namespaced per-save state and per-install settings;
- safe method wrappers, lifecycle events, notifications, common game helpers;
- an optional generic tool pack for party, inventory, movement, encounters, battles, variables, switches;

## Quick start

The target must be unpacked (`www/js/plugins.js` (MV) or `js/plugins.js` (MZ) available). Back up the game and its saves before changing anything.

Run the installer from PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\install-mod.ps1 -GamePath "E:\path\to\target"
```

With no other options, it installs the framework and the stock `RPGMModKit_Basics` tool menu. To install only the framework:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\install-mod.ps1 -GamePath "E:\path\to\target" -CoreOnly
```

The installer detects MV/MZ, copies the files into the correct `js/plugins` directory, enables them in `plugins.js` and keeps existing plugin parameters when updating a mod. Every run creates a timestamped backup under `<game>/.rpgm-mod-kit/backups`.

Start the target and press **F7**

## Install a custom mod

Pass one or more single-file `.js` mods with `-ModPath`:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\install-mod.ps1 `
  -GamePath "E:\path\to\target" `
  -ModPath ".\My_Game_Tweaks.js"
```

When `-ModPath` is present, the installer installs the framework and the supplied mods. It leaves previously installed mods in place. To install the stock tools and a custom mod together, supply both files:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\install-mod.ps1 `
  -GamePath "E:\path\to\target" `
  -ModPath ".\mods\RPGMModKit_Basics.js", ".\My_Game_Tweaks.js"
```

## Create a mod

Copy [templates/MyMod.js](templates/MyMod.js), rename the copy, replace `{{PLUGIN_NAME}}`, `{{MOD_NAME}}`, `{{MOD_ID}}` and `{{AUTHOR}}`.
Once the file is ready, install it with `tools/install-mod.ps1 -ModPath` as shown above.

The core of a mod looks like this:

```javascript
RPGMModKit.registerMod(
  {
    id: 'some-tweaks',
    name: 'Some Tweaks',
    version: '0.1.0'
  },
  function (mod)
  {
    var state = mod.state();

    if ( state.enabled === undefined )
    {
      state.enabled = false;
    }

    mod.page( 'main', 'Main' )
      .toggle(
        {
          label: 'Always dash',
          get: function ()
          {
            return state.enabled;
          },
          set: function (value)
          {
            state.enabled = value;
          }
        }
      );

    mod.hook(
      Game_Player.prototype,
      'isDashButtonPressed',
      'always-dash',
      function (next)
      {
        return state.enabled ? true : next();
      }
    );
  }
);
```

[Mod creation guide](docs/getting-started.md) and [API reference](docs/api.md).

## License

[GPL-3.0](LICENSE)