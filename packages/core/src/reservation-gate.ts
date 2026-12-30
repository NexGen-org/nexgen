export type Reservation = Readonly<{ fence: number; deadline: number }>;

/** One existing view's synchronous compare/reserve/finalize primitive.
 * Owner isolation, tombstones, total store limits and resync lifecycle belong to M1-04.
 */
export class ReservationGate {
	#revision = 0;
	#reservations = 0;
	#pending: Reservation | undefined;
	#seen = new Set<string>();
	#needsResync = false;

	get revision(): number {
		return this.#revision;
	}
	get needsResync(): boolean {
		return this.#needsResync;
	}

	reserve(
		base: number,
		eventId: string,
		now: number,
		deadline: number,
	): Reservation | undefined {
		this.expire(now);
		if (
			this.#pending ||
			this.#needsResync ||
			base !== this.#revision ||
			this.#seen.has(eventId) ||
			this.#reservations >= 512 ||
			deadline <= now
		)
			return undefined;
		this.#seen.add(eventId);
		++this.#reservations;
		const result = Object.freeze({ fence: ++this.#revision, deadline });
		this.#pending = result;
		return result;
	}

	finalize(reservation: Reservation, now: number): boolean {
		this.expire(now);
		if (this.#pending !== reservation) return false;
		this.#pending = undefined;
		return true;
	}

	fail(reservation: Reservation): boolean {
		if (this.#pending !== reservation) return false;
		this.#pending = undefined;
		this.#needsResync = true;
		return true;
	}

	expire(now: number): void {
		if (this.#pending && now >= this.#pending.deadline)
			this.fail(this.#pending);
	}
}
