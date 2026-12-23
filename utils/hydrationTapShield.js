/* global module */

const HYDRATION_TAP_SHIELD_SCRIPT_ID = 'metravel-hydration-tap-shield';
/** Потолок ожидания гидратации цели (docs/RULES.md → «Timeout policy»). */
const REPLAY_LIMIT_MS = 1000;

/**
 * Щит раннего нажатия (#3467).
 *
 * React синхронно догидратирует корень и все границы на пути к цели прямо в
 * обработчике дискретного события — на телефоне это сотни миллисекунд внутри
 * одного касания. Щит стоит на `#root` раньше слушателей React и, пока цель
 * остаётся серверной разметкой, не пускает к нему жест целиком. Нажатие
 * повторяется отдельной задачей сразу после ближайшего кадра: React
 * гидратирует путь к цели тогда же, когда и раньше, но уже вне события ввода.
 * Прокрутка, начатая до гидратации, путь к цели больше не гидратирует вовсе.
 *
 * Фабрика самодостаточная и ES5: она встраивается в HTML через `toString()`,
 * поэтому пояснения к ней живут здесь, а не внутри.
 *
 * - `isBlocked` повторяет `findInstanceBlockingTarget` из react-dom 19.3
 *   (`getClosestInstanceFromNode`, `getNearestMountedFiber`). Ключ файбера на
 *   узле появляется в рендере, до коммита, поэтому одного ключа мало.
 *   Незнакомая структура — `false`: события идут в React, как без щита.
 * - Решение принимается на `pointerdown` и держится весь жест, чтобы React не
 *   увидел отпускание без нажатия. `early` — нажали до `hydrateRoot`.
 * - Нативные элементы формы и медиа щит не трогает: у них своё поведение по
 *   умолчанию, которое повтором не воспроизвести.
 * - Ссылку наружу открывает сам браузер: повтор потерял бы жест пользователя.
 * - Повтор начинается со стартового события касания: галерея открывает фото по
 *   `touchend`, а не по `click`. Если после старта цель всё ещё серверная (чанк
 *   границы не загружен), повтор ждёт кадрами до потолка. Где браузер не даёт
 *   создать `Touch`, старт и отпускание повторяются событиями мыши.
 * - `touchend`, отменённый обработчиком, гасит `click`, как в браузере.
 * - Повтор отменяет смена пути, а не query: экраны сами чистят адрес после
 *   гидратации (каталог, секретные ссылки), и нажатие от этого не теряется.
 *
 * @param {Window} win
 * @param {Element} root контейнер, в который гидратируется приложение
 * @param {number} limitMs
 * @param {(event: Event) => boolean} isUserEvent
 */
function createHydrationTapShield(win, root, limitMs, isUserEvent) {
  var PASS = 0, EARLY = 1, HOLD = 2;
  var NATIVE = 'input,textarea,select,option,label,summary,form,iframe,video,audio,[contenteditable]';
  var gesture = PASS;
  var touch = false;
  var slot = null;
  var fiberKey = '';
  var containerKey = '';

  function readKeys() {
    if (containerKey) return true;
    var keys = Object.keys(root);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].indexOf('__reactContainer$') === 0) {
        containerKey = keys[i];
        fiberKey = '__reactFiber$' + containerKey.slice(17);
        return true;
      }
    }
    return false;
  }

  function boundaryBefore(node) {
    var depth = 0;
    for (node = node.previousSibling; node; node = node.previousSibling) {
      if (node.nodeType !== 8) continue;
      var data = node.data;
      if (data === '$' || data === '$!' || data === '$?' || data === '$~' || data === '&') {
        if (depth === 0) return node;
        depth--;
      } else if (data === '/$' || data === '/&') depth++;
    }
    return null;
  }

  function closestFiber(node) {
    if (node[fiberKey]) return node[fiberKey];
    for (var parent = node.parentNode; parent; node = parent, parent = node.parentNode) {
      var fiber = parent[containerKey] || parent[fiberKey];
      if (!fiber) continue;
      if (fiber.child || (fiber.alternate && fiber.alternate.child)) {
        for (var edge = boundaryBefore(node); edge; edge = boundaryBefore(edge)) {
          if (edge[fiberKey]) return edge[fiberKey];
        }
      }
      return fiber;
    }
    return null;
  }

  function nearestMounted(fiber) {
    var mounted = fiber;
    var node = fiber;
    for (var next = node; next && !next.alternate; next = node.return) {
      node = next;
      if (node.flags & 4098) mounted = node.return;
    }
    while (node.return) node = node.return;
    return node.tag === 3 ? mounted : null;
  }

  function isBlocked(target) {
    try {
      if (!readKeys()) return false;
      var fiber = closestFiber(target);
      var mounted = fiber && nearestMounted(fiber);
      if (!mounted) return false;
      if (mounted.tag === 3) return mounted.stateNode.current.memoizedState.isDehydrated === true;
      if (mounted.tag !== 13 && mounted.tag !== 31) return false;
      var state = mounted.memoizedState || (mounted.alternate && mounted.alternate.memoizedState);
      return !!(state && state.dehydrated);
    } catch (_) {
      void _;
      return false;
    }
  }

  function opensOutside(target) {
    var link = target.closest('a[href]');
    if (!link) return false;
    return (link.target && link.target !== '_self') || link.hasAttribute('download') ||
      link.origin !== win.location.origin;
  }

  function build(tap, type) {
    var init = { bubbles: true, cancelable: true, composed: true, view: win, detail: 1 };
    if (type.indexOf('touch') === 0) {
      var points = [new win.Touch({
        identifier: 0, target: tap.target,
        clientX: tap.x, clientY: tap.y, pageX: tap.x + win.pageXOffset, pageY: tap.y + win.pageYOffset
      })];
      init.touches = init.targetTouches = type === 'touchstart' ? points : [];
      init.changedTouches = points;
      return new win.TouchEvent(type, init);
    }
    init.clientX = tap.x;
    init.clientY = tap.y;
    return new win.MouseEvent(type, init);
  }

  function send(tap, touchType, mouseType) {
    var event;
    if (tap.touch) {
      try { event = build(tap, touchType); } catch (_) { void _; tap.touch = false; }
    }
    return tap.target.dispatchEvent(event || build(tap, mouseType)) || !tap.touch;
  }

  function replay() {
    var tap = slot;
    if (!tap) return;
    if (!tap.target.isConnected || tap.path !== win.location.pathname) {
      slot = null;
      return;
    }
    send(tap, 'touchstart', 'mousedown');
    if (isBlocked(tap.target) && win.performance.now() - tap.at < limitMs) {
      win.requestAnimationFrame(replay);
      return;
    }
    slot = null;
    if (send(tap, 'touchend', 'mouseup') && tap.target.isConnected) tap.target.dispatchEvent(build(tap, 'click'));
  }

  function afterPaint() {
    win.setTimeout(replay, 0);
  }

  function onInput(event) {
    if (!isUserEvent(event)) return;
    var target = event.target;
    if (event.type === 'pointerdown' && event.isPrimary !== false) {
      touch = event.pointerType === 'touch';
      if (event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
        target.closest(NATIVE)) gesture = PASS;
      else if (!readKeys()) gesture = EARLY;
      else gesture = isBlocked(target) ? HOLD : PASS;
    }
    if (gesture === EARLY && isBlocked(target)) gesture = HOLD;
    if (gesture !== HOLD) return;
    if (event.type === 'click') {
      if (event.detail === 0) return;
      gesture = PASS;
    }
    event.stopImmediatePropagation();
    if (event.type !== 'click' || opensOutside(target)) return;
    event.preventDefault();
    var waiting = slot;
    slot = {
      target: target, x: event.clientX, y: event.clientY,
      touch: touch, path: win.location.pathname, at: win.performance.now()
    };
    if (!waiting) win.requestAnimationFrame(afterPaint);
  }

  var passive = ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup',
    'touchstart', 'touchmove', 'touchend', 'touchcancel'];
  for (var i = 0; i < passive.length; i++) {
    root.addEventListener(passive[i], onInput, { capture: true, passive: true });
  }
  root.addEventListener('click', onInput, { capture: true, passive: false });
  win.addEventListener('pagehide', function () { slot = null; });
}

function getHydrationTapShieldScript() {
  return `(function(){var root=document.getElementById('root');if(!root||!root.closest)return;(${createHydrationTapShield.toString()})(window,root,${REPLAY_LIMIT_MS},function(e){return e.isTrusted});})();`;
}

module.exports = { HYDRATION_TAP_SHIELD_SCRIPT_ID, createHydrationTapShield, getHydrationTapShieldScript };
