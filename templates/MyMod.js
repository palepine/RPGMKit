//=============================================================================
// {{PLUGIN_NAME}}.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc v0.1.0 {{MOD_NAME}} for RPGM Mod Kit.
 * @author {{AUTHOR}}
 * @orderAfter RPGMModKit
 *
 * @help
 * Requires RPGMModKit. Press F7 to open the mod menu.
 */

(
  function (root)
  {
    'use strict';

    if ( !root.RPGMModKit )
    {
      throw new Error('{{PLUGIN_NAME}} must load after RPGMModKit.');
    }

    RPGMModKit.registerMod(
      {
        id: '{{MOD_ID}}',
        name: '{{MOD_NAME}}',
        version: '0.1.0',
        author: '{{AUTHOR}}',
        description: 'Describe what this mod changes.'
      },
      function (mod)
      {
        var state = mod.state();
        if ( state.enabled === undefined )
        {
          state.enabled = false;
        }

        mod.page('main', 'Main')
          .toggle(
            {
              label: 'Example toggle',
              hint: 'This value is stored with the save file.',
              'get': function ()
              {
                return state.enabled;
              },
              'set': function (value)
              {
                state.enabled = value;
              }
            }
          )
          .action(
            {
              label: 'Recover the party',
              button: 'Recover',
              enabled: RPGMModKit.game.ready,
              run: function ()
              {
                var actors = RPGMModKit.game.actors();
                
                for (var i = 0; i < actors.length; i += 1)
                {
                  actors[i].recoverAll();
                }

                return 'Party recovered.';
              }
            }
          );

        // Example method hook. next() calls the original implementation.
        // mod.hook(
        //   Game_Player.prototype,
        //   'isDashButtonPressed',
        //   'always-dash',
        //   function (next)
        //   {
        //     return state.enabled ? true : next();
        //   }
        // );
      }
    );
  
  }( typeof window !== 'undefined' ? window : this )

);