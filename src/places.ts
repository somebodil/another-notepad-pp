// The way back: the places that one jumped away from.

/** A place in a file; the line and the column from 0. */
export interface Place {
	path: string;
	line: number;
	column: number;
}

const MOST = 50;

export class Places {
	private readonly behind: Place[] = [];
	private ahead: Place[] = [];

	/** Remembers the place that a jump leaves. */
	leave(place: Place): void {
		const last = this.behind[this.behind.length - 1];
		if (!last || last.path !== place.path || last.line !== place.line) this.behind.push(place);
		if (this.behind.length > MOST) this.behind.shift();
		this.ahead = [];
	}

	/** The place to go back to from `now`, which is then ahead; null when there is none. */
	back(now: Place | null): Place | null {
		return this.step(this.behind, this.ahead, now);
	}

	forward(now: Place | null): Place | null {
		return this.step(this.ahead, this.behind, now);
	}

	/** A file has another path now. */
	renamed(from: string, to: string): void {
		for (const place of [...this.behind, ...this.ahead]) if (place.path === from) place.path = to;
	}

	private step(from: Place[], to: Place[], now: Place | null): Place | null {
		const place = from.pop() ?? null;
		if (place && now) to.push(now);
		return place;
	}
}
