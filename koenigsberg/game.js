// Connects the rules (walk.js) and the geometry (map-data.js) to the page.
(() => {
	const $ = selector => document.querySelector(selector);
	const svg = $("#map"), trail = svg.querySelector(".trail");
	const undo = $("#undo"), restart = $("#restart");
	const still = matchMedia("(prefers-reduced-motion: reduce)");

	const { regions, bridges } = MAP;
	const total = Object.keys(bridges).length;
	const walk = new Walk(Object.fromEntries(Object.entries(bridges).map(([id, b]) => [id, b.joins])));

	function element(tag, attributes = {}, parent) {
		const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
		for (const [name, value] of Object.entries(attributes)) e.setAttribute(name, value);
		if (parent) parent.append(e);
		return e;
	}

	/* Shapes */

	const polygon = points => "M" + points.join("L") + "Z";
	const polyline = points => "M" + points.join("L");

	// The point at distance d from p towards q.
	function towards(p, q, d) {
		const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
		return [p[0] + (q[0] - p[0]) * d / length, p[1] + (q[1] - p[1]) * d / length];
	}

	// A path through the points with its corners rounded off.
	function rounded(points, radius) {
		let d = "M" + points[0];
		for (let i = 1; i < points.length - 1; i++) {
			const [a, b, c] = points.slice(i - 1, i + 2);
			const r = Math.min(radius, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, Math.hypot(c[0] - b[0], c[1] - b[1]) / 2);
			d += `L${towards(b, a, r)}Q${b} ${towards(b, c, r)}`;
		}
		return d + "L" + points.at(-1);
	}

	// The outline of a band of the given half-width along the points.
	function band(points, half) {
		const left = [], right = [];
		points.forEach((p, i) => {
			const a = points[Math.max(i - 1, 0)], b = points[Math.min(i + 1, points.length - 1)];
			const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
			const nx = (a[1] - b[1]) / length * half, ny = (b[0] - a[0]) / length * half;
			left.push([p[0] + nx, p[1] + ny]);
			right.unshift([p[0] - nx, p[1] - ny]);
		});
		return polygon([...left, ...right]);
	}

	/* Map layers */

	for (const points of MAP.buildings) element("path", { d: polygon(points), fill: "#333" }, $("#behind"));

	function choice(parent, kind, id, act) {
		const g = element("g", { role: "button", ["data-" + kind]: id }, parent);
		g.addEventListener("click", () => act(id));
		g.addEventListener("keydown", event => {
			if (event.key !== "Enter" && event.key !== " ") return;
			event.preventDefault();
			if (!event.repeat) act(id);
		});
		return g;
	}

	function write({ text, x, y, anchor }, parent) {
		const label = element("text", { class: "label", x, y, "text-anchor": anchor }, parent);
		label.textContent = text;
		return label;
	}

	const regionChoices = {}, bridgeChoices = {}, regionLabels = {};
	for (const [id, region] of Object.entries(regions)) {
		const g = regionChoices[id] = choice(svg.querySelector(".regions"), "region", id, start);
		element("path", { class: "area", d: polygon(region.outline) }, g);
		regionLabels[id] = write(region.label, svg.querySelector(".names"));
	}
	for (const [id, bridge] of Object.entries(bridges)) {
		const g = bridgeChoices[id] = choice(svg.querySelector(".bridges"), "bridge", id, cross);
		element("path", { class: "deck", d: band(bridge.deck, 15) }, g);
		element("path", { class: "hit", d: polyline(bridge.deck) }, g);
		write(bridge.label, g);
	}

	// Keeps bridges at least 46 CSS pixels wide to touch and names readable, however small the map.
	function fitToScale() {
		const scale = svg.getBoundingClientRect().width / MAP.width;
		svg.style.setProperty("--hit", Math.max(56, 46 / scale));
		svg.style.setProperty("--label", `${Math.min(39, Math.max(30, 12 / scale))}px`);
	}
	new ResizeObserver(fitToScale).observe(svg);

	/* Trail */

	const passes = [];
	const walker = element("circle", { class: "walker", r: 9 });
	let finishDrawing = () => {};

	function placeWalker(point) {
		walker.setAttribute("cx", point[0]);
		walker.setAttribute("cy", point[1]);
	}

	function drawPass({ bridge, from }) {
		const { joins, route } = bridges[bridge];
		const d = rounded(from === joins[0] ? route : [...route].reverse(), 12);
		const pass = element("g", { class: "pass" });
		const lines = ["casing", "line"].map(name => element("path", { class: name, d }, pass));
		const [cx, cy] = regions[from].point;
		element("circle", { class: "stop", cx, cy, r: 5 }, pass);
		trail.insertBefore(pass, walker);
		passes.push(pass);
		if (!still.matches) animate(lines);
	}

	function animate(lines) {
		const path = lines[1], length = path.getTotalLength();
		const duration = Math.min(1600, 500 + length);
		let began, frame;
		const show = distance => {
			for (const line of lines) line.style.strokeDasharray = `${distance} ${length + 1}`;
			const { x, y } = path.getPointAtLength(distance);
			placeWalker([x, y]);
		};
		const step = now => {
			began ??= now;
			const t = (now - began) / duration;
			if (t >= 1) return finishDrawing();
			show(length * (t < .5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2));
			frame = requestAnimationFrame(step);
		};
		finishDrawing = () => {
			cancelAnimationFrame(frame);
			for (const line of lines) line.style.strokeDasharray = "";
			placeWalker(regions[walk.region].point);
			finishDrawing = () => {};
		};
		show(0);
		frame = requestAnimationFrame(step);
	}

	/* Actions */

	function start(region) {
		if (walk.start(region)) update();
	}

	function cross(bridge) {
		finishDrawing();
		if (!walk.cross(bridge)) return;
		update();
		drawPass(walk.crossings.at(-1));
	}

	undo.addEventListener("click", () => {
		finishDrawing();
		if (walk.crossings.length) passes.pop().remove();
		walk.undo();
		update();
	});

	restart.addEventListener("click", () => {
		finishDrawing();
		while (passes.length) passes.pop().remove();
		walk.restart();
		update();
	});

	/* Explanation */

	$("#cite").addEventListener("click", () => {
		const reference = $("#reference");
		reference.hidden = !reference.hidden;
		$("#cite").setAttribute("aria-expanded", !reference.hidden);
	});

	/* Page state */

	function setChoice(g, available, label) {
		g.setAttribute("aria-label", label);
		g.setAttribute("aria-disabled", !available);
		if (available) g.setAttribute("tabindex", 0);
		else g.removeAttribute("tabindex");
	}

	function describe() {
		if (!walk.region) return "Choose where to start.";
		const here = `You are ${regions[walk.region].where}.`;
		const last = walk.crossings.at(-1);
		return last ? `${bridges[last.bridge].name} crossed. ${here}` : `${here} Choose a bridge to cross.`;
	}

	function update() {
		const active = document.activeElement;
		const available = walk.available, count = walk.crossings.length;

		for (const [id, g] of Object.entries(regionChoices)) {
			setChoice(g, !walk.region, walk.region ? regions[id].name : `Start ${regions[id].where}`);
			regionLabels[id].classList.toggle("shown", !walk.region || walk.region === id);
		}
		for (const [id, g] of Object.entries(bridgeChoices)) {
			const { name, joins } = bridges[id];
			const used = walk.crossings.some(c => c.bridge === id);
			const far = joins.find(r => r !== walk.region);
			g.classList.toggle("used", used);
			setChoice(g, available.includes(id),
				available.includes(id) ? `Cross ${name} to ${regions[far].name}` : name + (used ? ", crossed" : ""));
		}

		if (walk.region) {
			trail.append(walker);
			placeWalker(regions[walk.region].point);
		} else walker.remove();

		$("#counter").textContent = `${count} of ${total} bridges`;
		$("#status").textContent = describe();

		// Out of bridges: the notice takes the place of the status, which stays for screen readers.
		const stuck = walk.region !== null && !available.length;
		$("#notice").hidden = !stuck;
		$("#status").classList.toggle("unseen", stuck);
		undo.disabled = restart.disabled = !walk.canUndo;

		// Keep the keyboard focus on something that can still be used.
		if ((svg.contains(active) && !active.hasAttribute("tabindex")) || active.disabled) {
			(svg.querySelector("[tabindex]") ?? undo).focus({ preventScroll: true });
		}
	}

	update();
})();
