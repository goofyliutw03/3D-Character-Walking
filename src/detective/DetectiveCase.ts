export type Room = 'archive' | 'workshop';
type Clue = 'register' | 'receipt';
export type Evidence = Clue | 'cabinet';

export interface Progress {
  readonly version: 1;
  readonly room: Room;
  readonly clues: readonly Clue[];
  readonly solved: boolean;
}

export function initialProgress(): Progress {
  return { version: 1, room: 'archive', clues: [], solved: false };
}

export class DetectiveCase {
  private pending = false;

  constructor(private state: Progress) {}

  get progress(): Progress { return this.state; }
  get loading(): boolean { return this.pending; }

  mergeEvidence(saved: Progress): boolean {
    const clues = [...new Set([...this.state.clues, ...saved.clues])];
    const solved = this.state.solved || saved.solved;
    if (clues.length === this.state.clues.length && solved === this.state.solved) return false;
    this.state = { ...this.state, clues, solved };
    return true;
  }

  async enter(room: Room, prepare: () => Promise<void>): Promise<boolean> {
    if (this.pending) return false;
    this.pending = true;
    try {
      await prepare();
      this.state = { ...this.state, room };
      return true;
    } catch { return false; }
    finally { this.pending = false; }
  }

  inspect(evidence: Evidence): boolean {
    if (this.pending || (this.state.room === 'archive') !== (evidence === 'register')) return false;
    if (evidence === 'cabinet') {
      if (this.state.clues.length !== 2) return false;
      this.state = { ...this.state, solved: true };
    } else if (!this.state.clues.includes(evidence)) {
      this.state = { ...this.state, clues: [...this.state.clues, evidence] };
    }
    return true;
  }
}
