// Human-looking cursor paths: a gentle arc, a duration that grows with distance (Fitts),
// a minimum-jerk speed profile (slow start, fast middle, slow end) and, on longer moves,
// a small overshoot that settles back onto the target. Seeded, so a take can be repeated.

export function rng(seed = 1) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const minJerk = (t) => t * t * t * (10 - 15 * t + 6 * t * t);

function bezier(p0, p1, p2, p3, t) {
	const u = 1 - t;
	return [
		u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
		u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
	];
}

// Arc length table so the speed profile applies along the curve, not along t.
function arcLengthSampler(p0, p1, p2, p3) {
	const N = 200;
	const pts = [];
	const len = [0];
	for (let i = 0; i <= N; i++) pts.push(bezier(p0, p1, p2, p3, i / N));
	for (let i = 1; i <= N; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
	const total = len[N];
	return (s) => {
		const target = s * total;
		let lo = 0;
		let hi = N;
		while (hi - lo > 1) {
			const mid = (lo + hi) >> 1;
			if (len[mid] < target) lo = mid;
			else hi = mid;
		}
		const k = len[hi] === len[lo] ? 0 : (target - len[lo]) / (len[hi] - len[lo]);
		return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * k, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * k];
	};
}

/**
 * Returns { points, duration } with points sampled every ~8 ms.
 * opts.speed scales duration (1 = default, <1 faster).
 */
export function humanPath(from, to, rand, opts = {}) {
	const dx = to[0] - from[0];
	const dy = to[1] - from[1];
	const d = Math.hypot(dx, dy);
	if (d < 1) return { points: [from, to], duration: 16 };

	const speed = opts.speed ?? 1;
	let duration = (260 + 165 * Math.log2(1 + d / 28)) * (0.92 + rand() * 0.16) * speed;
	duration = Math.max(220, Math.min(1250, duration));

	// Perpendicular arc: hands move in slight curves, mostly bowing the same way.
	const nx = -dy / d;
	const ny = dx / d;
	const bow = d * (0.05 + rand() * 0.07) * (rand() < 0.8 ? 1 : -1);
	const c1 = [from[0] + dx * 0.28 + nx * bow, from[1] + dy * 0.28 + ny * bow];
	const c2 = [from[0] + dx * 0.72 + nx * bow * 0.55, from[1] + dy * 0.72 + ny * bow * 0.55];

	// Overshoot on longer moves: aim a little past the target, then settle.
	const overshoot = d > 160 ? Math.min(7, d * 0.012) * (0.6 + rand() * 0.6) : 0;
	const end = overshoot ? [to[0] + (dx / d) * overshoot, to[1] + (dy / d) * overshoot] : to;
	const along = arcLengthSampler(from, c1, c2, end);

	const mainShare = overshoot ? 0.86 : 1;
	const dt = 8;
	const n = Math.max(2, Math.round(duration / dt));
	const points = [];
	for (let i = 0; i <= n; i++) {
		const t = i / n;
		if (t <= mainShare) {
			points.push(along(minJerk(t / mainShare)));
		} else {
			const k = minJerk((t - mainShare) / (1 - mainShare));
			points.push([end[0] + (to[0] - end[0]) * k, end[1] + (to[1] - end[1]) * k]);
		}
	}
	return { points, duration };
}
