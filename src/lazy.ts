/**
 * A thing that is made by an `import()` when it is first asked for, and then
 * kept. esbuild puts what is imported into main.js but runs it only then: the
 * languages and the themes are most of main.js, and making them all would slow
 * down the start of the app.
 */
export class Lazy<T> {
	private readonly make: () => Promise<T>;
	private readonly fallback: T;
	private value: T | Promise<T> | null = null;

	constructor(make: () => Promise<T>, fallback: T) {
		this.make = make;
		this.fallback = fallback;
	}

	/** At once when it is made already, else the promise of it, which never fails. */
	get(): T | Promise<T> {
		this.value ??= this.make().then(
			(made) => (this.value = made),
			(error: unknown) => {
				console.error('another-notepad-pp: a language or a theme did not load', error);
				return (this.value = this.fallback);
			},
		);
		return this.value;
	}
}
