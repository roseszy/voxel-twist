// The keyboard and the mouse. Pointer lock turns the mouse into a look control; held keys become
// a movement stick and a run flag; presses that must fire once (jump, flip, mute, restart, a slot
// change) are queued as edges and handed over by consume() exactly once per frame.

const LOOK_SPEED = 0.0022;
const PITCH_LIMIT = Math.PI / 2 - 0.03;

const BLOCKS_SCROLL = 1;

export function createInput(canvas) {
  const held = new Set();
  let yaw = 0;
  let pitch = 0;
  let locked = false;
  let digging = false;
  let building = false;

  let edge = emptyEdge();

  function emptyEdge() {
    return { jump: false, dig: false, place: false, flip: false, pause: false, restart: false, mute: false, slot: -1, wheel: 0 };
  }

  function notice(code) {
    if (code === 'Space') edge.jump = true;
    else if (code === 'KeyG') edge.flip = true;
    else if (code === 'KeyR') edge.restart = true;
    else if (code === 'KeyM') edge.mute = true;
    else if (code === 'KeyP' || code === 'Escape') edge.pause = true;
    else if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') edge.slot = Number(code.slice(-1)) - 1;
  }

  function keyDown(event) {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(event.code)) event.preventDefault();
    if (!held.has(event.code)) notice(event.code);
    held.add(event.code);
  }

  function keyUp(event) {
    held.delete(event.code);
  }

  function dropEverything() {
    held.clear();
    digging = false;
    building = false;
  }

  function mouseMove(event) {
    if (!locked) return;
    yaw -= event.movementX * LOOK_SPEED;
    pitch -= event.movementY * LOOK_SPEED;
    pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch));
  }

  function mouseDown(event) {
    if (!locked) return;
    if (event.button === 0) {
      digging = true;
      edge.dig = true;
    } else if (event.button === 2) {
      building = true;
      edge.place = true;
    }
  }

  function mouseUp(event) {
    if (event.button === 0) digging = false;
    if (event.button === 2) building = false;
  }

  function wheel(event) {
    if (!locked) return;
    edge.wheel += Math.sign(event.deltaY) * BLOCKS_SCROLL;
  }

  function lockChanged() {
    const next = document.pointerLockElement === canvas;
    // Losing the lock mid-run means the player pressed Escape: that is a pause, not a crash.
    if (locked && !next) edge.pause = true;
    locked = next;
    if (!locked) {
      digging = false;
      building = false;
    }
  }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', dropEverything);
  document.addEventListener('mousemove', mouseMove);
  document.addEventListener('mousedown', mouseDown);
  document.addEventListener('mouseup', mouseUp);
  document.addEventListener('wheel', wheel, { passive: true });
  document.addEventListener('pointerlockchange', lockChanged);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    get yaw() {
      return yaw;
    },
    get pitch() {
      return pitch;
    },
    get locked() {
      return locked;
    },
    get digHeld() {
      return digging;
    },
    get placeHeld() {
      return building;
    },

    /** Forward/strafe in body space, each -1, 0 or 1. */
    move() {
      const forward = (held.has('KeyW') || held.has('ArrowUp') ? 1 : 0) - (held.has('KeyS') || held.has('ArrowDown') ? 1 : 0);
      const strafe = (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0) - (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0);
      return { forward, strafe };
    },

    sprinting() {
      return held.has('ShiftLeft') || held.has('ShiftRight');
    },

    /** Ask the browser for pointer lock; only works inside a user gesture. */
    lock() {
      if (!locked) canvas.requestPointerLock?.();
    },

    release() {
      if (locked) document.exitPointerLock?.();
    },

    /** Hand over this frame's one-shot presses and clear them. */
    consume() {
      const snapshot = edge;
      edge = emptyEdge();
      return snapshot;
    },

    resetLook() {
      yaw = 0;
      pitch = -0.08;
    },
  };
}
