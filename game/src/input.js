// Keyboard and mouse. Pointer lock turns mouse motion into looking; held keys become a walk
// stick and a sprint flag; presses that must land exactly once (jump, flip, pause, mute, a
// pocket change) are queued and handed over by consume() once a frame.

const LOOK_SPEED = 0.0022;
const PITCH_LIMIT = Math.PI / 2 - 0.03;

export function createInput(canvas) {
  const held = new Set();
  let yaw = 0;
  let pitch = 0;
  let pointerLocked = false;
  let mining = false;
  let building = false;
  let pending = emptyQueue();

  function emptyQueue() {
    return { jump: false, dig: false, place: false, flip: false, pause: false, restart: false, mute: false, slot: -1, wheel: 0 };
  }

  function enqueue(code) {
    if (code === 'Space') pending.jump = true;
    else if (code === 'KeyG') pending.flip = true;
    else if (code === 'KeyR') pending.restart = true;
    else if (code === 'KeyM') pending.mute = true;
    else if (code === 'KeyP' || code === 'Escape') pending.pause = true;
    else if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') pending.slot = Number(code.slice(-1)) - 1;
  }

  function onKeyDown(event) {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(event.code)) event.preventDefault();
    if (!held.has(event.code)) enqueue(event.code);
    held.add(event.code);
  }

  const onKeyUp = (event) => held.delete(event.code);

  function forgetHeld() {
    held.clear();
    mining = false;
    building = false;
  }

  function onMouseMove(event) {
    if (!pointerLocked) return;
    yaw -= event.movementX * LOOK_SPEED;
    pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch - event.movementY * LOOK_SPEED));
  }

  function onMouseDown(event) {
    if (!pointerLocked) return;
    if (event.button === 0) {
      mining = true;
      pending.dig = true;
    } else if (event.button === 2) {
      building = true;
      pending.place = true;
    }
  }

  function onMouseUp(event) {
    if (event.button === 0) mining = false;
    if (event.button === 2) building = false;
  }

  function onWheel(event) {
    if (!pointerLocked) return;
    pending.wheel += Math.sign(event.deltaY);
  }

  function onLockChange() {
    const nowLocked = document.pointerLockElement === canvas;
    // Losing the lock mid-run means the player pressed Escape: pause, never crash.
    if (pointerLocked && !nowLocked) pending.pause = true;
    pointerLocked = nowLocked;
    if (!nowLocked) {
      mining = false;
      building = false;
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', forgetHeld);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mousedown', onMouseDown);
  document.addEventListener('mouseup', onMouseUp);
  document.addEventListener('wheel', onWheel, { passive: true });
  document.addEventListener('pointerlockchange', onLockChange);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    get yaw() {
      return yaw;
    },
    get pitch() {
      return pitch;
    },
    get locked() {
      return pointerLocked;
    },
    get digHeld() {
      return mining;
    },
    get placeHeld() {
      return building;
    },

    /** Forward and strafe in body space, each -1, 0 or 1. */
    move() {
      const forward =
        (held.has('KeyW') || held.has('ArrowUp') ? 1 : 0) -
        (held.has('KeyS') || held.has('ArrowDown') ? 1 : 0);
      const strafe =
        (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0) -
        (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0);
      return { forward, strafe };
    },

    sprinting() {
      return held.has('ShiftLeft') || held.has('ShiftRight');
    },

    /** Ask for pointer lock. Only works inside a user gesture. */
    lock() {
      if (!pointerLocked) canvas.requestPointerLock?.();
    },

    release() {
      if (pointerLocked) document.exitPointerLock?.();
    },

    /** Hand over this frame's one-shot presses, then clear them. */
    consume() {
      const snapshot = pending;
      pending = emptyQueue();
      return snapshot;
    },

    resetLook() {
      yaw = 0;
      pitch = -0.08;
    },
  };
}
