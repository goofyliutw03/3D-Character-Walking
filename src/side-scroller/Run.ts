// 所有平台以左、右、底、頂座標定義，與場景使用相同尺寸。
export const platforms = [
  { left: 0, right: 8, bottom: -1, top: 0 },
  { left: 9.6, right: 15.4, bottom: -1.1, top: 0.9 },
  { left: 17.1, right: 23, bottom: -0.3, top: 1.7 },
  { left: 24.5, right: 34, bottom: -1, top: 0.7 },
];

export const worldWidth = 34;
export const halfWidth = 0.32;
export const playerHeight = 1.15;
export const stepSeconds = 1 / 120;
const start = { x: 2, y: 0 };
const checkpoint = { x: 12, y: platforms[1].top };

export class Run {
  x = start.x;
  y = start.y;
  vy = 0;
  grounded = true;
  checkpoint = false;
  finished = false;
  falls = 0;
  facing = 1;

  step(direction: number, jump: boolean) {
    if (this.finished) return;

    if (jump && this.grounded) this.vy = 9;
    if (direction) this.facing = direction;

    const previousX = this.x;
    const previousY = this.y;
    let nextX = Math.max(halfWidth, Math.min(worldWidth - halfWidth, this.x + direction * 6 * stepSeconds));
    for (const platform of platforms) {
      if (previousY >= platform.top || previousY + playerHeight <= platform.bottom) continue;
      if (previousX + halfWidth <= platform.left && nextX + halfWidth > platform.left) {
        nextX = platform.left - halfWidth;
      }
      if (previousX - halfWidth >= platform.right && nextX - halfWidth < platform.right) {
        nextX = platform.right + halfWidth;
      }
    }

    this.vy -= 19 * stepSeconds;
    let nextY = previousY + this.vy * stepSeconds;
    this.grounded = false;
    for (const platform of platforms) {
      if (nextX + halfWidth <= platform.left || nextX - halfWidth >= platform.right) continue;
      if (previousY >= platform.top && nextY <= platform.top) {
        nextY = platform.top;
        this.vy = 0;
        this.grounded = true;
      } else if (previousY + playerHeight <= platform.bottom && nextY + playerHeight >= platform.bottom) {
        nextY = platform.bottom - playerHeight;
        this.vy = 0;
      }
    }

    this.x = nextX;
    this.y = nextY;
    if (this.grounded && this.y === checkpoint.y) {
      this.checkpoint = true;
    }
    if (this.grounded && this.x >= 31.5) this.finished = true;
    if (this.y < -5) {
      this.falls++;
      const spawn = this.checkpoint ? checkpoint : start;
      this.x = spawn.x;
      this.y = spawn.y;
      this.vy = 0;
      this.grounded = true;
    }
  }
}

export function cameraFrame(aspect: number, playerX: number) {
  const height = Math.max(7.2, 7 / aspect);
  const width = height * aspect;
  const limit = Math.min(width / 2, worldWidth / 2);
  return { width, height, x: Math.max(limit, Math.min(worldWidth - limit, playerX)) };
}
