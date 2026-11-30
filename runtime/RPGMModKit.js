//=============================================================================
// RPGMModKit.js
//=============================================================================
/*:
 * @target MZ
 * @plugindesc v0.1.0 Clean-room modding framework and accessible overlay for RPG Maker MV/MZ.
 * @author palepine
 * @url https://github.com/palepine/RPGMKit
 *
 * @param OpenKey
 * @text Menu key
 * @type string
 * @default F7
 *
 * @param Title
 * @text Menu title
 * @type string
 * @default RPGM Mod Kit
 *
 * @param AccentColor
 * @text Accent color
 * @type string
 * @default #8be9fd
 *
 * @help
 * Put this plugin before every plugin that uses RPGMModKit.
 * Press F7 to open the menu. See docs/api.md for the public API.
 */

(
  function (root)
  {
    'use strict';

    if (root.RPGMModKit)
    {
      console.warn('[RPGMModKit] Core loaded more than once.');
      return;
    }

    var PLUGIN_NAME = 'RPGMModKit';
    var VERSION = '0.1.0';

    var parameters = root.PluginManager && PluginManager.parameters ? PluginManager.parameters(PLUGIN_NAME) : {};

    var config =
    {
      openKey: String( parameters.OpenKey || 'F7' ).toUpperCase(),
      title: String( parameters.Title || 'RPGM Mod Kit | GPL-3.0' ),
      accent: String( parameters.AccentColor || '#8be9fd' )
    };

    var mods = [];
    var modsById = Object.create(null);
    var hooks = Object.create(null);
    var listeners = Object.create(null);
    var tickHandlers = [];
    var saveState = {};
    var settingsPrefix = 'rpgm-mod-kit:';
    var mounted = false;
    var open = false;
    var selectedModId = null;
    var overlay;
    var panel;
    var nav;
    var content;
    var toastLayer;

    function assert(condition, message)
    {
      if ( !condition )
      {
        throw new Error( '[RPGMModKit] ' + message );
      }
    }

    function report(scope, error)
    {
      console.error( '[RPGMModKit:' + scope + ']', error && error.stack ? error.stack : error );
      toast( 'Error in ' + scope + '. See developer console.', 'error' );
    }

    function safeCall(scope, fn, fallback)
    {
      try
      {
        return fn();
      }
      catch (error)
      {
        report( scope, error );
        return fallback;
      }
    }

    function valueOf(value, fallback)
    {
      return typeof value === 'function' ? safeCall( 'control value', value, fallback ) : value;
    }

    function slug(value)
    {
      return String( value || '' )
              .toLowerCase()
              .replace( /[^a-z0-9._-]+/g, '-' )
              .replace( /^-|-$/g, '' );
    }

    function engineName()
    {
      if ( root.Utils && Utils.RPGMAKER_NAME )
      {
        return String( Utils.RPGMAKER_NAME );
      }

      if ( root.ColorManager || root.Window_StatusBase )
      {
        return 'MZ';
      }

      return 'MV';
    }

    function gameReady()
    {
      return !!( root.$gameParty && root.$gamePlayer && root.$gameMap && root.$gameVariables && root.$gameSwitches );
    }

    function emit(name, payload)
    {
      var list = ( listeners[name] || [] ).slice();

      for (var i = 0; i < list.length; i += 1)
      {
        safeCall(
          'event ' + name,
          function ()
          {
            list[i]( payload );
          }
        );
      }
    }

    function on(name, handler)
    {
      assert( typeof handler === 'function', 'Event handler must be a function.' );

      ( listeners[name] = listeners[name] || [] ).push( handler );

      return function ()
      {
        var list = listeners[name] || [];
        var index = list.indexOf(handler);
        if ( index >= 0 )
        {
          list.splice(index, 1);
        }
      };
    }

    function hook(object, method, id, wrapper)
    {
      assert( object && typeof object[method] === 'function', 'Cannot hook missing method "' + method + '".' );
      
      assert( typeof wrapper === 'function', 'Hook wrapper must be a function.' );

      var key = String(id) + ':' + method;

      assert( !hooks[key], 'Hook "' + key + '" is already installed.' );

      var original = object[method];

      var replacement = function ()
      {
        var self = this;
        var args = Array.prototype.slice.call( arguments );

        var next = function ()
        {
          return original.apply( self, arguments.length ? arguments : args );
        };

        return wrapper.apply( self, [next].concat( args ) );
      };

      hooks[key] =
      {
        object: object,
        method: method,
        original: original,
        replacement: replacement
      };

      object[method] = replacement;

      return function ()
      {
        if ( object[method] === replacement )
        {
          object[method] = original;
        }
        delete hooks[key];
      };
    }

    function stateFor(modId)
    {
      if ( !saveState[modId] || typeof saveState[modId] !== 'object' )
      {
        saveState[modId] = {};
      }

      return saveState[modId];
    }

    function replaceSaveState(incoming)
    {
      incoming = incoming && typeof incoming === 'object' ? incoming : {};
      var seen = Object.create(null);
      var id;

      for (id in saveState)
      {
        if ( Object.prototype.hasOwnProperty.call( saveState, id ) )
        {
          seen[id] = true;
        }
      }

      for (id in incoming)
      {
        if ( Object.prototype.hasOwnProperty.call( incoming, id ) )
        {
          seen[id] = true;
        }
      }

      for (id in seen)
      {
        if (!Object.prototype.hasOwnProperty.call(seen, id))
        {
          continue;
        }
        
        var target = stateFor(id);
        var key;

        for (key in target)
        {
          if ( Object.prototype.hasOwnProperty.call( target, key ) )
          {
            delete target[key];
          }
        }

        var source = incoming[id];

        if (source && typeof source === 'object')
        {
          for (key in source)
          {
            if ( Object.prototype.hasOwnProperty.call( source, key ) )
            {
              target[key] = source[key];
            }
          }
        }
      }
    }

    function settingKey(modId, key)
    {
      return settingsPrefix + modId + ':' + key;
    }

    function getSetting(modId, key, fallback)
    {
      try
      {
        var raw = root.localStorage && localStorage.getItem( settingKey( modId, key ) );

        return raw === null || raw === undefined ? fallback : JSON.parse( raw );
      }
      catch (error)
      {
        report( 'settings read', error );
        return fallback;
      }
    }

    function setSetting(modId, key, value)
    {
      try
      {
        if ( root.localStorage )
        {
          localStorage.setItem( settingKey( modId, key ), JSON.stringify( value ) );
        }
      }
      catch (error)
      {
        report( 'settings write', error );
      }

      return value;
    }

    function normalizeControl(control)
    {
      assert( control && typeof control === 'object', 'Control must be an object.' );
      assert( ['action', 'toggle', 'number', 'select', 'text', 'separator' ].indexOf( control.type ) >= 0, 'Unknown control type "' + control.type + '".' );
      
      if ( control.type !== 'separator' )
      {
        assert( control.label, 'Every control needs a label.' );
      }

      if ( control.type === 'action' )
      {
        assert( typeof control.run === 'function', 'Action needs run().' );
      }

      if ( control.type === 'toggle' || control.type === 'number' || control.type === 'select' )
      {
        assert( typeof control.get === 'function' && typeof control.set === 'function', control.type + ' needs get() and set().' );
      }

      return control;
    }

    function pageBuilder(page)
    {
      var chain =
      {
        action: function (options)
        {
          options.type = 'action';
          page.controls.push( normalizeControl( options ) );
          return chain;
        },

        toggle: function (options)
        {
          options.type = 'toggle';
          page.controls.push( normalizeControl( options ) );
          return chain;
        },

        number: function (options)
        {
          options.type = 'number';
          page.controls.push( normalizeControl( options ) );
          return chain;
        },

        select: function (options)
        {
          options.type = 'select';
          page.controls.push( normalizeControl( options ) );
          return chain;
        },

        text: function (label, options)
        {
          page.controls.push(
            normalizeControl(
              {
                type: 'text',
                label: label,
                value: options && options.value
              }
            )
          );

          return chain;
        },

        separator: function (label)
        {
          page.controls.push(
            normalizeControl(
              {
                type: 'separator',
                label: label || ''
              }
            )
          );

          return chain;
        }
      };

      return chain;
    }

    function registerMod(metadata, setup)
    {
      assert( metadata && typeof metadata === 'object', 'registerMod requires metadata.' );
      var id = slug(metadata.id);

      assert( id, 'Mod id is required and must contain letters or numbers.' );
      assert( !modsById[id], 'Mod id "' + id + '" is already registered.' );
      assert( metadata.name, 'Mod name is required.' );

      var mod =
      {
        id: id,
        name: String( metadata.name ),
        version: String( metadata.version || '0.0.0' ),
        author: String( metadata.author || '' ),
        description: String( metadata.description || '' ),
        pages: []
      };

      var context =
      {
        id: id,
        api: api,
        state: function ()
        {
          return stateFor(id);
        },

        getSetting: function (key, fallback)
        {
          return getSetting( id, key, fallback );
        },

        setSetting: function (key, value)
        {
          return setSetting( id, key, value );
        },

        page: function (pageId, title)
        {
          var page =
          {
            id: slug(pageId),
            title: String( title || pageId ),
            controls: []
          };

          assert( page.id, 'Page id is required.' );
          
          mod.pages.push(page);

          return pageBuilder(page);
        },
        onTick: function (handler)
        {
          assert( typeof handler === 'function', 'Tick handler must be a function.' );
          tickHandlers.push(
            {
              id: id,
              handler: handler
            }
          );
        },
        hook: function (object, method, hookId, wrapper)
        {
          return hook( object, method, id + ':' + hookId, wrapper );
        },
        notify: toast,
        refresh: render
      };

      mods.push(mod);
      modsById[id] = mod;

      if (!selectedModId)
      {
        selectedModId = id;
      }

      if ( typeof setup === 'function' )
      {
        safeCall(
          'setup ' + id,
          function ()
          {
            setup(context);
          }
        );
      }

      emit( 'modRegistered', mod );

      if (open)
      {
        render();
      }

      return context;
    }

    function el(tag, className, text)
    {
      var node = document.createElement(tag);
      if (className)
      {
        node.className = className;
      }

      if ( text !== undefined && text !== null )
      {
        node.textContent = String(text);
      }

      return node;
    }

    function button(label, className, click)
    {
      var node = el( 'button', className, label );
      node.type = 'button';
      node.addEventListener(
        'click',
        function (event)
        {
          event.preventDefault();
          safeCall( 'button ' + label, click );
        }
      );

      return node;
    }
    var css = `
      #rmk-root
      {
        position: fixed;
        left: 0;
        top: 0;
        right: 0;
        bottom: 0;
        z-index: 2147483000;
        display: none;
        color: #f8f8f2;
        font: 16px/1.35 Arial, sans-serif;
      }

      #rmk-root *
      {
        box-sizing: border-box;
      }

      #rmk-shade
      {
        position: absolute;
        left: 0;
        top: 0;
        right: 0;
        bottom: 0;
        background: rgba(5, 7, 13, .72);
      }

      #rmk-panel
      {
        position: absolute;
        left: 50%;
        top: 50%;
        transform: translate(-50%, -50%);
        width: 92vw;
        max-width: 920px;
        height: 88vh;
        max-height: 680px;
        display: flex;
        flex-wrap: wrap;
        align-content: flex-start;
        background: #171a26;
        border: 1px solid #414968;
        border-radius: 14px;
        box-shadow: 0 24px 80px #000;
        overflow: hidden;
      }

      .rmk-head
      {
        width: 100%;
        height: 62px;
        display: flex;
        align-items: center;
        padding: 15px 18px;
        background: #202436;
        border-bottom: 1px solid #414968;
      }

      .rmk-title
      {
        font-size: 21px;
        font-weight: 700;
        color: ${config.accent};
        flex: 1;
      }

      .rmk-engine
      {
        font-size: 12px;
        color: #aeb6d1;
        margin-right: 12px;
      }

      .rmk-close,
      .rmk-button,
      .rmk-nav
      {
        border: 1px solid #4c5578;
        background: #282d42;
        color: #f8f8f2;
        border-radius: 7px;
        padding: 9px 12px;
        cursor: pointer;
      }

      .rmk-close:hover,
      .rmk-button:hover,
      .rmk-nav:hover
      {
        background: #343b58;
        border-color: ${config.accent};
      }

      .rmk-navs
      {
        width: 230px;
        height: calc(100% - 62px);
        padding: 12px;
        background: #11141e;
        border-right: 1px solid #414968;
        overflow: auto;
      }

      .rmk-nav
      {
        display: block;
        width: 100%;
        text-align: left;
        margin-bottom: 7px;
      }

      .rmk-nav.active
      {
        color: #11141e;
        background: ${config.accent};
        border-color: ${config.accent};
        font-weight: 700;
      }

      .rmk-content
      {
        flex: 1;
        height: calc(100% - 62px);
        padding: 20px 24px;
        overflow: auto;
      }

      .rmk-mod-title
      {
        font-size: 24px;
        margin: 0;
        color: ${config.accent};
      }

      .rmk-meta
      {
        font-size: 12px;
        color: #aeb6d1;
        margin: 2px 0 4px;
      }

      .rmk-description
      {
        color: #cbd1e5;
        margin: 0 0 18px;
      }

      .rmk-page
      {
        margin: 18px 0 25px;
      }

      .rmk-page h3
      {
        font-size: 17px;
        margin: 0 0 8px;
        border-bottom: 1px solid #363d58;
        padding-bottom: 7px;
      }

      .rmk-row
      {
        min-height: 49px;
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 7px 9px;
        border-radius: 7px;
      }

      .rmk-row:nth-child(odd)
      {
        background: rgba(255, 255, 255, .025);
      }

      .rmk-label
      {
        flex: 1;
      }

      .rmk-hint
      {
        display: block;
        color: #9ba4c2;
        font-size: 12px;
        margin-top: 2px;
      }

      .rmk-number,
      .rmk-select
      {
        width: 155px;
        border: 1px solid #4c5578;
        background: #0f111a;
        color: #f8f8f2;
        border-radius: 7px;
        padding: 8px;
      }

      .rmk-toggle
      {
        min-width: 76px;
      }

      .rmk-toggle.on
      {
        color: #11141e;
        background: ${config.accent};
        border-color: ${config.accent};
      }

      .rmk-note
      {
        color: #cbd1e5;
        white-space: pre-wrap;
      }

      .rmk-separator
      {
        color: ${config.accent};
        font-weight: 700;
        margin: 14px 0 3px;
      }

      #rmk-toasts
      {
        position: absolute;
        right: 22px;
        bottom: 20px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        pointer-events: none;
      }

      .rmk-toast
      {
        background: #252a3e;
        border-left: 4px solid ${config.accent};
        padding: 10px 14px;
        border-radius: 5px;
        box-shadow: 0 5px 20px #000;
      }

      .rmk-toast.error
      {
        border-left-color: #ff5555;
      }

      @media (max-width: 650px)
      {
        .rmk-navs
        {
          display: flex;
          width: 100%;
          height: 54px;
          border-right: 0;
          border-bottom: 1px solid #414968;
          overflow-x: auto;
          padding: 8px;
        }

        .rmk-nav
        {
          min-width: 130px;
          margin: 0 7px 0 0;
        }

        .rmk-content
        {
          width: 100%;
          height: calc(100% - 116px);
          padding: 15px;
        }

        .rmk-row
        {
          align-items: flex-start;
          flex-direction: column;
        }

        .rmk-number,
        .rmk-select,
        .rmk-button
        {
          width: 100%;
        }
      }
    `;

    function mount()
    {
      if (mounted || !root.document || !document.body)
      {
        return;
      }

      var style = el('style');
      style.id = 'rmk-style';
      style.appendChild( document.createTextNode( css ) );

      document.head.appendChild(style);

      overlay = el('div');
      overlay.id = 'rmk-root';
      overlay.setAttribute( 'role', 'dialog' );
      overlay.setAttribute( 'aria-modal', 'true' );
      
      var shade = el('div');
      shade.id = 'rmk-shade';
      shade.addEventListener( 'click', closeMenu );
      
      panel = el('div');
      panel.id = 'rmk-panel';
      
      var head = el( 'div', 'rmk-head' );

      head.appendChild( el( 'div', 'rmk-title', config.title ) );
      head.appendChild( el( 'span', 'rmk-engine', 'RPG Maker ' + engineName() + ' · v' + VERSION ) );
      head.appendChild( button( 'Close', 'rmk-close', closeMenu ) );
      
      nav = el( 'nav', 'rmk-navs' );
      
      content = el( 'main', 'rmk-content' );
      
      toastLayer = el( 'div' );
      toastLayer.id = 'rmk-toasts';
      
      panel.appendChild(head);
      panel.appendChild(nav);
      panel.appendChild(content);
      
      overlay.appendChild(shade);
      overlay.appendChild(panel);
      overlay.appendChild(toastLayer);

      overlay.addEventListener(
        'mousedown',
        function (event)
        {
          event.stopPropagation();
        },
        true
      );
      
      overlay.addEventListener(
        'mouseup',
        function (event)
        {
          event.stopPropagation();
        },
        true
      );
      
      overlay.addEventListener(
        'wheel',
        function (event)
        {
          event.stopPropagation();
        },
        true
      );
      
      document.body.appendChild(overlay);
      
      mounted = true;
    }

    function toast(message, kind)
    {
      mount();
      
      if (!toastLayer)
      {
        return;
      }

      var node = el( 'div', 'rmk-toast ' + (kind || ''), message );
      
      toastLayer.appendChild(node);
      
      root.setTimeout(
        function ()
        {
          if ( node.parentNode )
          {
            node.parentNode.removeChild( node );
          }
        },
        2400
      );
    }

    function clear(node)
    {
      while ( node.firstChild )
      {
        node.removeChild( node.firstChild );
      }
    }

    function controlVisible(control)
    {
      return control.visible === undefined ? true : !!valueOf( control.visible, false );
    }

    function controlEnabled(control)
    {
      return control.enabled === undefined ? true : !!valueOf( control.enabled, false );
    }


    function renderControl(control)
    {
      if ( !controlVisible(control) )
      {
        return null;
      }

      if ( control.type === 'separator' )
      {
        return el( 'div', 'rmk-separator', control.label );
      }

      if ( control.type === 'text' )
      {
        var note = el( 'div', 'rmk-note', control.label );
        
        var dynamic = valueOf( control.value, '' );
        
        if ( dynamic !== '' )
        {
          note.appendChild( document.createTextNode( ': ' + dynamic ) );
        }

        return note;
      }

      var row = el( 'div', 'rmk-row' );

      var label = el( 'div', 'rmk-label', valueOf( control.label, '' ) );

      if ( control.hint )
      {
        label.appendChild( el( 'span', 'rmk-hint', valueOf( control.hint, '' ) ) );
      }

      row.appendChild(label);

      var enabled = controlEnabled(control);

      if ( control.type === 'action' )
      {
        var action = button(
          valueOf( control.button, 'Run' ),
          'rmk-button',
          function ()
          {
            var result = control.run();
            if ( result !== undefined && result !== null && result !== '' )
            {
              toast( String( result ) );
            }
            render();
          }
        );
        
        action.disabled = !enabled;
        
        row.appendChild(action);
      }
      else if ( control.type === 'toggle' )
      {
        var current = !!valueOf( control.get, false );
        
        var toggle = button(
          current ? (control.onLabel || 'ON') : (control.offLabel || 'OFF'),
          'rmk-button rmk-toggle ' + (current ? 'on' : ''),
          function ()
          {
            control.set(!current);
            render();
          }
        );

        toggle.disabled = !enabled;

        toggle.setAttribute( 'aria-pressed', String(current) );
        
        row.appendChild(toggle);
      }
      else if ( control.type === 'number' )
      {
        var input = el( 'input', 'rmk-number' );
        input.type = 'number';

        if ( control.min !== undefined )
        {
          input.min = String( valueOf( control.min, control.min ) );
        }

        if ( control.max !== undefined )
        {
          input.max = String( valueOf( control.max, control.max ) );
        }

        input.step = String( control.step === undefined ? 1 : control.step );
        input.value = String( valueOf( control.get, 0 ) );
        input.disabled = !enabled;

        input.addEventListener(
          'change',
          function ()
          {
            var number = Number( input.value );
            
            if ( !isFinite(number) )
            {
              render();
              return;
            }

            if ( control.integer !== false )
            {
              number = Math.round(number);
            }
            
            if ( control.min !== undefined )
            {
              number = Math.max( Number( valueOf( control.min, control.min ) ), number );
            }
            
            if ( control.max !== undefined )
            {
              number = Math.min( Number( valueOf( control.max, control.max ) ), number );
            }

            control.set(number);
            render();
          }
        );

        row.appendChild(input);
      }
      else if ( control.type === 'select' )
      {
        var select = el( 'select', 'rmk-select' );

        var options = valueOf( control.options, [] );

        var selected = String( valueOf( control.get, '' ) );

        for (var i = 0; i < options.length; i += 1)
        {
          var optionData = typeof options[i] === 'object' ? options[i] : { value: options[i], label: options[i] };
          var option = el( 'option', '', optionData.label );

          option.value = String( optionData.value );
          option.selected = String(optionData.value) === selected;
          
          select.appendChild(option);
        }
        
        select.disabled = !enabled;

        select.addEventListener(
          'change',
          function ()
          {
            control.set( select.value );
            render();
          }
        );

        row.appendChild(select);
      }

      return row;
    }

    function render()
    {
      if ( !mounted || !nav || !content )
      {
        return;
      }

      clear(nav);
      clear(content);

      if ( !mods.length )
      {
        content.appendChild( el( 'p', 'rmk-note', 'No mods registered. Load a mod plugin after RPGMModKit.' ) );
        return;
      }

      if ( !modsById[selectedModId] )
      {
        selectedModId = mods[0].id;
      }

      for (var i = 0; i < mods.length; i += 1)
      {
        (
          function (mod)
          {
            var item = button( mod.name, 'rmk-nav ' + (mod.id === selectedModId ? 'active' : '' ),
              function ()
              {
                selectedModId = mod.id;
                render();
              }
            );
            nav.appendChild(item);

          }( mods[i] )
        );
      }

      var selected = modsById[selectedModId];

      content.appendChild( el( 'h2', 'rmk-mod-title', selected.name ) );

      var meta = 'v' + selected.version + (selected.author ? ' · ' + selected.author : '');

      content.appendChild( el( 'div', 'rmk-meta', meta ) );

      if ( selected.description )
      {
        content.appendChild( el( 'p', 'rmk-description', selected.description ) );
      }

      for (var p = 0; p < selected.pages.length; p += 1)
      {
        var page = selected.pages[p];
        var section = el( 'section', 'rmk-page' );

        section.appendChild( el( 'h3', '', page.title ) );

        for (var c = 0; c < page.controls.length; c += 1)
        {
          var control = renderControl( page.controls[c] );
          if (control)
          {
            section.appendChild(control);
          }
        }
        content.appendChild(section);
      }
    }

    function openMenu()
    {
      mount();

      open = true;
      overlay.style.display = 'block';
      
      render();
      
      var focusTarget = panel.querySelector( 'button, input, select' );
      
      if (focusTarget)
      {
        focusTarget.focus();
      }

      if ( root.Input && Input.clear )
      {
        Input.clear();
      }

      emit('open');
    }

    function closeMenu()
    {
      if (!open || !overlay)
      {
        return;
      }

      open = false;
      overlay.style.display = 'none';

      if ( root.Input && Input.clear )
      {
        Input.clear();
      }
      
      emit('close');
    }

    function toggleMenu()
    {
      if (open)
      {
        closeMenu();
      }
      else
      {
        openMenu();
      }
    }

    function keyMatches(event)
    {
      var key = String( event.key || '' ) .toUpperCase();
      var code = String( event.code || '' ) .toUpperCase();

      return key === config.openKey || code === config.openKey || (code.indexOf('KEY') === 0 && code.slice(3) === config.openKey);
    }

    root.addEventListener(
      'keydown',
      function (event)
      {
        if ( keyMatches(event) )
        {
          event.preventDefault();
          event.stopImmediatePropagation();
          toggleMenu();
        }
        else if ( open && (event.key === 'Escape' || event.keyCode === 27) )
        {
          event.preventDefault();
          event.stopImmediatePropagation();
          closeMenu();
        }
      },
      true
    );

    if (root.DataManager)
    {
      hook(
        DataManager,
        'makeSaveContents',
        'core:save',
        function (next)
        {
          var result = next();
          result.rpgmModKit = saveState;
          return result;
        }
      );

      hook(
        DataManager,
        'extractSaveContents',
        'core:load',
        function (next, contents)
        {
          var result = next(contents);
          
          replaceSaveState( contents && contents.rpgmModKit );
          
          emit( 'load', saveState );
          
          return result;
        }
      );

      if ( typeof DataManager.setupNewGame === 'function' )
      {
        hook(
          DataManager,
          'setupNewGame',
          'core:newGame',
          function (next)
          {
            replaceSaveState({});
            var result = next();
            emit('newGame');
            return result;
          }
        );
      }

    }

    if ( root.SceneManager && typeof SceneManager.updateMain === 'function' )
    {
      hook(
        SceneManager,
        'updateMain',
        'core:tick',
        function (next)
        {
          var result = next();
          
          for (var i = 0; i < tickHandlers.length; i += 1)
          {
            (
              function (entry)
              {
                safeCall( 'tick ' + entry.id, entry.handler );
              
              } ( tickHandlers[i] )
            );
          }
            return result;
        }
      );
    }

    var api =
    {
      version: VERSION,
      engine: engineName(),
      config: config,
      registerMod: registerMod,
      hook: hook,
      on: on,
      open: openMenu,
      close: closeMenu,
      toggle: toggleMenu,
      refresh: render,
      notify: toast,
      isOpen: function ()
      {
        return open;
      },
      game:
      {
        ready: gameReady,
        party: function ()
        {
          return root.$gameParty || null;
        },
        player: function ()
        {
          return root.$gamePlayer || null;
        },
        map: function ()
        {
          return root.$gameMap || null;
        },
        actors: function ()
        {
          return root.$gameParty && $gameParty.members ? $gameParty.members() : [];
        },
        inBattle: function ()
        {
          return !!( root.$gameParty && $gameParty.inBattle && $gameParty.inBattle() );
        },
        variable: function (id, value)
        {
          if ( !root.$gameVariables )
          {
            return undefined;
          }
          if ( arguments.length > 1 )
          {
            $gameVariables.setValue( Number(id), value );
          }
          
          return $gameVariables.value( Number(id) );
        },
        'switch': function (id, value)
        {
          if ( !root.$gameSwitches )
          {
            return undefined;
          }

          if ( arguments.length > 1 )
          {
            $gameSwitches.setValue( Number(id), !!value );
          }
          
          return $gameSwitches.value( Number(id) );
        }
      }
    };

    root.RPGMModKit = Object.freeze(api);
    console.info( '[RPGMModKit] v' + VERSION + ' ready for RPG Maker ' + api.engine + '.' );
  
  } ( typeof window !== 'undefined' ? window : this )
);