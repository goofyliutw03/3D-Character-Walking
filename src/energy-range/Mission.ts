const encounter = [
  [{ x: -2.9, z: -0.4 }, { x: 3.4, z: -3.8 }],
  [{ x: -3.8, z: -4.1 }, { x: 0.9, z: -4.5, elite: true }, { x: 3.5, z: 0.1 }],
] as const;
export const waves: readonly (readonly { x: number; z: number; elite?: boolean }[])[] = encounter;
export const extraction = { x: -4, z: 4.5 };
export const relay = { x: 2.7, z: 3.5 };
export const modules = {
  rapid: { name: '疾脈衝', damage: 1, cooldown: 250 },
  heavy: { name: '重脈衝', damage: 2, cooldown: 700 },
} as const;
export type PulseModule = keyof typeof modules;
const standard = { name: '標準脈衝', damage: 1, cooldown: 0 };
const eliteThreshold = 3;
const surgeWindup = 2.25;
const surgeRecovery = 2.8;

export class Mission {
  wave = 0;
  shield = 4;
  outcome: 'active' | 'won' | 'lost' = 'active';
  extracting = false;
  module: PulseModule | undefined;
  readyAt = 0;
  private cooldownDuration = 0;
  loot: { x: number; z: number } | undefined;
  drones = this.spawn();

  private spawn() {
    return waves[this.wave].map(({ elite }, index) => ({
      armor: elite ? 6 : this.wave + 1,
      charge: -index * 0.7,
    }));
  }

  get pulse() {
    return this.module ? modules[this.module] : standard;
  }

  elitePhase(index: number) {
    const drone = this.drones[index];
    if (!waves[this.wave][index]?.elite || !drone?.armor || drone.armor > eliteThreshold) return;
    return drone.charge < 0 ? 'open' : 'warning';
  }

  get surgePhase() {
    const elite = waves[this.wave].findIndex(drone => drone.elite);
    return this.elitePhase(elite);
  }

  equip(module: PulseModule) {
    if (this.outcome === 'active' && this.module) this.module = module;
  }

  fire(time: number, index?: number) {
    if (this.outcome !== 'active' || time < this.readyAt) return false;
    this.cooldownDuration = this.pulse.cooldown;
    this.readyAt = time + this.cooldownDuration;
    if (index !== undefined) this.hit(index);
    return true;
  }

  chargeAt(time: number) {
    if (time >= this.readyAt || this.cooldownDuration === 0) return 1;
    return Math.max(0, 1 - (this.readyAt - time) / this.cooldownDuration);
  }

  private hit(index: number) {
    const drone = this.drones[index];
    if (this.outcome !== 'active' || !drone?.armor || this.elitePhase(index) === 'warning') return;
    const previousArmor = drone.armor;
    drone.armor = Math.max(0, drone.armor - this.pulse.damage);
    if (waves[this.wave][index].elite && previousArmor > eliteThreshold && drone.armor <= eliteThreshold) {
      drone.charge = 0;
    }
    if (this.drones.some(candidate => candidate.armor > 0)) return;
    if (this.wave + 1 === waves.length) {
      this.extracting = true;
      return;
    }
    this.loot = waves[this.wave][index];
  }

  get relayReady() {
    return this.outcome === 'active' && this.wave === 0 && this.module !== undefined;
  }

  canActivateRelay(x: number, z: number) {
    return this.relayReady && Math.hypot(relay.x - x, relay.z - z) < 1.2;
  }

  activateRelay(x: number, z: number) {
    if (!this.canActivateRelay(x, z)) return false;
    this.wave++;
    this.drones = this.spawn();
    return true;
  }

  visit(x: number, z: number) {
    if (this.outcome !== 'active') return false;
    if (this.loot && Math.hypot(this.loot.x - x, this.loot.z - z) < 0.9) {
      this.loot = undefined;
      this.module = 'heavy';
      this.shield = Math.min(4, this.shield + 1);
      return true;
    }
    if (this.extracting && Math.hypot(extraction.x - x, extraction.z - z) < 0.9) {
      this.outcome = 'won';
      return true;
    }
    return false;
  }

  tick(delta: number, exposed: (index: number) => boolean) {
    for (const [index, drone] of this.drones.entries()) {
      if (this.outcome !== 'active' || !drone.armor) continue;
      const surge = this.elitePhase(index) !== undefined;
      drone.charge += delta * (!surge && waves[this.wave][index].elite ? 1.35 : 1);
      if (drone.charge < (surge ? surgeWindup : 5)) continue;
      drone.charge = surge ? drone.charge - surgeWindup - surgeRecovery : 0;
      if (exposed(index) && --this.shield === 0) this.outcome = 'lost';
    }
  }
}
