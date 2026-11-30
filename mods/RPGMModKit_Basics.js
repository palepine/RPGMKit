//=============================================================================
// RPGMModKit_Basics.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc v0.1.0 Optional generic utilities and cheat menu for RPGM Mod Kit.
 * @author palepine
 * @orderAfter RPGMModKit
 *
 * @help
 * Requires RPGMModKit. Provides common single-player testing conveniences.
 */

(
  function (root)
  {
    'use strict';

    if (!root.RPGMModKit)
    {
      throw new Error( 'RPGMModKit_Basics must load after RPGMModKit.' );
    }

    RPGMModKit.registerMod(
      {
        id: 'rpgm-basics',
        name: 'Stock',
        version: '0.1.0',
        author: 'palepine',
        description: 'Generic options'
      },
      function (mod)
      {
        var ui = mod.state();
        var ready = RPGMModKit.game.ready;

        function number(value, fallback)
        {
          value = Number(value);
          return isFinite(value) ? value : fallback;
        }

        function positiveId(value)
        {
          return Math.max( 1, Math.floor( number( value, 1 ) ) );
        }

        function ensureUiDefaults()
        {
            if ( ui.itemId === undefined )
            {
              ui.itemId = 1;
            }

            if ( ui.itemAmount === undefined )
            {
              ui.itemAmount = 1;
            }

            if ( ui.variableId === undefined )
            {
              ui.variableId = 1;
            }

            if ( ui.variableValue === undefined )
            {
              ui.variableValue = 0;
            }

            if ( ui.switchId === undefined )
            {
              ui.switchId = 1;
            }

            if ( ui.speedBonus === undefined )
            {
              ui.speedBonus = 0;
            }

            if ( ui.through === undefined )
            {
              ui.through = false;
            }

            if ( ui.noEncounters === undefined )
            {
              ui.noEncounters = false;
            }
        }

        ensureUiDefaults();

        mod.page( 'party', 'Party' )
            .number(
              {
                label: 'Gold',
                hint: 'Set the party gold total.',
                min: 0,
                max: function ()
                {
                  return root.$gameParty && $gameParty.maxGold ? $gameParty.maxGold() : 99999999;
                },
                enabled: ready,
                'get': function ()
                {
                  return ready() ? $gameParty.gold() : 0;
                },
                'set': function (value)
                {
                  var current = $gameParty.gold();
                  $gameParty.gainGold( value - current );
                }
              }
            )
            .action(
              {
                label: 'Recover party',
                hint: 'Restores HP/MP and removes status effects from every member.',
                button: 'Recover',
                enabled: ready,
                run: function ()
                {
                  var members = RPGMModKit.game.actors();
                  for (var i = 0; i < members.length; i += 1)
                  {
                    members[i].recoverAll();
                  }
                  return 'Party recovered.';
                }
              }
            )

            .action(
              {
                label: 'Level up party',
                hint: 'Adds one level to every current party member.',
                button: '+1 level',
                enabled: ready,
                run: function ()
                {
                  var members = RPGMModKit.game.actors();
                  for (var i = 0; i < members.length; i += 1)
                  {
                    var target = Math.min( members[i].maxLevel(), members[i].level + 1 );
                    members[i].changeLevel( target, true );
                  }
                  return 'Party level increased.';
                }
              }
            );

        mod.page( 'inventory', 'Inventory' )
            .number(
              {
                label: 'Item ID',
                hint: 'Database ID from data/Items.json.',
                min: 1,
                'get': function ()
                {
                  return ui.itemId;
                },
                'set': function (value)
                {
                  ui.itemId = positiveId(value);
                }
              }
            )
            .number(
              {
                label: 'Amount',
                min: 1,
                'get': function ()
                {
                  return ui.itemAmount;
                },
                'set': function (value)
                {
                  ui.itemAmount = Math.max( 1, Math.floor(value) );
                }
              }
            )
            .action(
              {
                label: 'Give item',
                button: 'Add',
                enabled: function ()
                {
                  return ready() && root.$dataItems && !!$dataItems[ ui.itemId ];
                },
                run: function ()
                {
                  var item = $dataItems[ ui.itemId ];
                  $gameParty.gainItem( item, ui.itemAmount, false );

                  return 'Added ' + ui.itemAmount + ' × ' + item.name + '.';
                }
              }
            );

        mod.page( 'world', 'World' )
            .select(
              {
                label: 'Movement speed bonus',
                hint: 'Adds to the speed chosen by the game; does not overwrite it.',
                options:
                [
                  { value: -1, label: 'Slower (-1)' },
                  { value: 0, label: 'Normal' },
                  { value: 1, label: 'Fast (+1)' },
                  { value: 2, label: 'Very fast (+2)' },
                  { value: 3, label: 'Extreme (+3)' }
                ],
                'get': function ()
                {
                  return ui.speedBonus;
                },
                'set': function (value)
                {
                  ui.speedBonus = Math.max( -1, Math.min( 3, Number(value) ) );
                }
              }
            )
            .toggle(
              {
                label: 'Walk through obstacles',
                hint: 'Makes the player passable without changing event passability.',
                'get': function ()
                {
                  return !!ui.through;
                },
                'set': function (value)
                {
                  ui.through = value;
                }
              }
            )
            .toggle(
              {
                label: 'Disable random encounters',
                'get': function ()
                {
                  return !!ui.noEncounters;
                },
                'set': function (value)
                {
                  ui.noEncounters = value;
                }
              }
            );

        mod.page( 'battle', 'Battle' )
            .action(
              {
                label: 'Recover party in battle',
                button: 'Recover',
                enabled: function ()
                {
                  return ready() && RPGMModKit.game.inBattle();
                },
                run: function ()
                {
                  var members = RPGMModKit.game.actors();
                
                  for (var i = 0; i < members.length; i += 1)
                  {
                    members[i].recoverAll();
                  }
                  return 'Party recovered.';
                }
              }
            )
            .action(
              {
                label: 'Defeat current troop',
                hint: 'Sets each living enemy to 0 HP.',
                button: 'Defeat',
                enabled: function ()
                {
                  return ready() && RPGMModKit.game.inBattle() && root.$gameTroop;
                },
                run: function ()
                {
                  var enemies = $gameTroop.members();
                
                  for (var i = 0; i < enemies.length; i += 1)
                  {
                    if ( enemies[i].isAlive() )
                    {
                      enemies[i].setHp(0);
                    }
                  }
                  return 'Troop defeated.';
                }
              }
            );

        mod.page( 'data', 'Variables & Switches' )
            .number(
              {
                label: 'Variable ID',
                min: 1,
                'get': function ()
                {
                  return ui.variableId;
                },
                'set': function (value)
                {
                  ui.variableId = positiveId(value);
                }
              }
            )
            .number(
              {
                label: 'Variable value',
                'get': function ()
                {
                  return ready() ? number( RPGMModKit.game.variable( ui.variableId ), 0 ) : ui.variableValue;
                },
                'set': function (value)
                {
                  ui.variableValue = value;
                  if ( ready() )
                  {
                    RPGMModKit.game.variable( ui.variableId, value );
                  }
                }
              }
            )
            .number(
              {
                label: 'Switch ID',
                min: 1,
                'get': function ()
                {
                  return ui.switchId;
                },
                'set': function (value)
                {
                  ui.switchId = positiveId(value);
                }
              }
            )
            .toggle(
              {
                label: 'Switch value',
                enabled: ready,
                'get': function ()
                {
                  return ready() ? !!RPGMModKit.game[ 'switch' ]( ui.switchId ) : false;
                },
                'set': function (value)
                {
                  RPGMModKit.game[ 'switch' ]( ui.switchId, value );
                }
              }
            );

        if ( root.Game_CharacterBase && Game_CharacterBase.prototype.realMoveSpeed )
        {
          mod.hook(
            Game_CharacterBase.prototype,
            'realMoveSpeed',
            'speed-bonus',
            function (next)
            {
              var base = next();
              return root.$gamePlayer && this === $gamePlayer ? base + number( ui.speedBonus, 0 ) : base;
            }
          );
        }

        if ( root.Game_Player && Game_Player.prototype.isThrough )
        {
          mod.hook(
            Game_Player.prototype,
            'isThrough',
            'player-through',
            function (next)
            {
              return ui.through ? true : next();
            }
          );
        }

        if ( root.Game_Player && Game_Player.prototype.executeEncounter )
        {
          mod.hook(
            Game_Player.prototype,
            'executeEncounter',
            'no-encounters',
            function (next)
            {
              return ui.noEncounters ? false : next();
            }
          );
        }
        
      } // mod

    ); // registerMod
  
  } ( typeof window !== 'undefined' ? window : this )
);