(function (root) {
  'use strict';
  if (root.BoxWorldAtlas) return;
  const ENTRY_ID = 'worldAtlasEntry';
  function open() {
    const game = root.BoxGame;
    if (!game || typeof game.openFrame !== 'function' || typeof game.stop !== 'function') return false;
    game.stop();
    game.openFrame('world-atlas/index.html', '世界图鉴');
    return true;
  }
  function mount() {
    const map = document.getElementById('worldMap');
    if (!map) return false;
    if (document.getElementById(ENTRY_ID)) return true;
    const button = document.createElement('button');
    button.id = ENTRY_ID; button.type = 'button'; button.textContent = '世界图鉴';
    button.setAttribute('aria-label', '世界图鉴，欣赏场景和经典角色');
    button.addEventListener('click', event => { event.stopPropagation(); open(); });
    map.appendChild(button);
    return true;
  }
  root.BoxWorldAtlas = Object.freeze({open, mount});
  if (!mount() && document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, {once:true});
})(window);
