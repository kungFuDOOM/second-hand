import { CollisionWorld } from './collision.js';

/**
 * Both eras as one world for the player's own body: either floor carries him and the walls of both stop him.
 * What he already stands in when it opens (a wall, or a floor a little higher, of the other era) is let through
 * until he has left it, so opening never throws him anywhere.
 */
export class UnionCollision extends CollisionWorld {
  constructor() {
    super('union');
    this.worlds = [];
    this.through = new Set();
  }

  open(current, other, pos, radius, height) {
    this.worlds = [current, other];
    this.through.clear();
    for (const box of other.boxes) if (inside(box, pos, radius, height)) this.through.add(box);
    this.refill();
    return this;
  }

  /** Takes in doors and lifts that came or went since the last tick. The boxes themselves are shared, so moves need nothing. */
  refill() {
    const { boxes, through } = this;
    let n = 0;
    for (const world of this.worlds) for (const box of world.boxes) if (!through.has(box)) boxes[n++] = box;
    boxes.length = n;
  }

  moveCapsule(pos, vel, dt, options = {}) {
    for (const box of this.through) if (!inside(box, pos, options.radius ?? 0.38, options.height ?? 1.8)) this.through.delete(box);
    this.refill();
    return super.moveCapsule(pos, vel, dt, options);
  }

  close() {
    this.worlds = [];
    this.through.clear();
    this.boxes.length = 0;
  }
}

function inside(box, pos, radius, height) {
  if (box.maxY <= pos.y + 0.01 || box.minY >= pos.y + height - 0.01) return false;
  const dx = Math.max(box.minX - pos.x, 0, pos.x - box.maxX);
  const dz = Math.max(box.minZ - pos.z, 0, pos.z - box.maxZ);
  return dx * dx + dz * dz < radius * radius;
}
