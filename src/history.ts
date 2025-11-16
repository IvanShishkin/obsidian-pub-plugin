import { HistoryEntry } from './types';

export class HistoryManager {
  private history: HistoryEntry[] = [];
  private saveCallback: () => Promise<void>;

  constructor(initialHistory: HistoryEntry[], saveCallback: () => Promise<void>) {
    this.history = initialHistory || [];
    this.saveCallback = saveCallback;
  }

  getAll(): HistoryEntry[] {
    return [...this.history].sort((a, b) => 
      new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  getByHash(hash: string): HistoryEntry | undefined {
    return this.history.find(entry => entry.hash === hash);
  }

  getByPath(obsidianPath: string): HistoryEntry | undefined {
    return this.history.find(entry => entry.obsidianPath === obsidianPath);
  }

  getByFilename(filename: string): HistoryEntry[] {
    return this.history.filter(entry => 
      entry.filename.toLowerCase().includes(filename.toLowerCase())
    );
  }

  search(query: string): HistoryEntry[] {
    const lowerQuery = query.toLowerCase();
    return this.history.filter(entry =>
      entry.filename.toLowerCase().includes(lowerQuery) ||
      entry.obsidianPath.toLowerCase().includes(lowerQuery)
    ).sort((a, b) => 
      new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  async addOrUpdate(entry: HistoryEntry): Promise<void> {
    const existingIndex = this.history.findIndex(e => e.hash === entry.hash);
    
    if (existingIndex !== -1) {
      this.history[existingIndex] = entry;
    } else {
      this.history.push(entry);
    }

    await this.saveCallback();
  }

  async remove(id: string): Promise<void> {
    this.history = this.history.filter(entry => entry.id !== id);
    await this.saveCallback();
  }

  async clear(): Promise<void> {
    this.history = [];
    await this.saveCallback();
  }

  getLatest(): HistoryEntry | undefined {
    if (this.history.length === 0) return undefined;
    
    return this.history.reduce((latest, current) => 
      new Date(current.updatedAt) > new Date(latest.updatedAt) ? current : latest
    );
  }

  export(): string {
    return JSON.stringify(this.history, null, 2);
  }

  getCount(): number {
    return this.history.length;
  }

  updateHistory(newHistory: HistoryEntry[]): void {
    this.history = newHistory;
  }
}

export function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}
