/**
 * The files of Nodes that could not be read, such as one that a server or a sync tool locks. The
 * watcher of the disk may never tell that a file can be read again, so they are tried again after
 * a pause, which doubles each time some are left.
 */
import type { BatchWait } from './diskBatches';

/** `pause` before the first try, and `longest` between two, in milliseconds. */
const WAIT: BatchWait = { pause: 1000, longest: 60000 };

export class UnreadFiles {
    /** The URI of each file, by its key. */
    private readonly files = new Map<string, string>();
    private pause: number;
    private timer: ReturnType<typeof setTimeout> | undefined;
    private trying = false;
    private disposed = false;

    constructor(
        /** Tries to read the files again, and deletes from here those that need no other try. */
        private readonly tryAgain: () => Promise<void>,
        private readonly wait = WAIT
    ) {
        this.pause = wait.pause;
    }

    isEmpty(): boolean {
        return this.files.size === 0;
    }

    uris(): string[] {
        return [...this.files.values()];
    }

    add(key: string, uri: string): void {
        this.files.set(key, uri);
        this.startTimer();
    }

    delete(key: string): void {
        this.files.delete(key);
    }

    /** Tries no file again from now on. */
    dispose(): void {
        this.disposed = true;
        clearTimeout(this.timer);
    }

    private startTimer(): void {
        if (this.timer !== undefined || this.trying || this.disposed) {
            return;
        }
        this.timer = setTimeout(() => {
            this.timer = undefined;
            this.trying = true;
            const over = () => {
                this.trying = false;
                if (this.isEmpty()) {
                    this.pause = this.wait.pause;
                } else {
                    this.pause = Math.min(this.pause * 2, this.wait.longest);
                    this.startTimer();
                }
            };
            this.tryAgain().then(over, over);
        }, this.pause);
    }
}
