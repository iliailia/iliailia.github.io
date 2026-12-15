// The rules of the puzzle, independent of the page.
// `bridges` maps a bridge id to the two land areas it joins.
class Walk {
	constructor(bridges) {
		this.bridges = bridges;
		this.restart();
	}

	// Where the walker is now, or null before a start is chosen.
	get region() {
		const last = this.crossings.at(-1);
		return last ? last.to : this.origin;
	}

	// Bridges that touch the current region and have not been used.
	get available() {
		return Object.keys(this.bridges).filter(id =>
			this.bridges[id].includes(this.region) && !this.crossings.some(c => c.bridge === id));
	}

	get canUndo() {
		return this.origin !== null;
	}

	start(region) {
		if (this.origin !== null || !Object.values(this.bridges).flat().includes(region)) return false;
		this.origin = region;
		return true;
	}

	cross(bridge) {
		if (!this.available.includes(bridge)) return false;
		const from = this.region;
		const to = this.bridges[bridge].find(r => r !== from);
		this.crossings.push({ bridge, from, to });
		return true;
	}

	// Takes back the last crossing, or the choice of start when there is none.
	undo() {
		if (!this.canUndo) return false;
		if (!this.crossings.pop()) this.origin = null;
		return true;
	}

	restart() {
		this.origin = null;
		this.crossings = [];
	}
}
