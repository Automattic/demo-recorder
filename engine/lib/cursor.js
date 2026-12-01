// In-page cursor overlay. Injected as an init script, so it survives navigation.
// The cursor is drawn in the top document (above the editor iframe) and animated on
// requestAnimationFrame from a precomputed path, so its motion is smooth regardless of
// how fast Playwright's round trips are.
(() => {
	if (window.__demoCursor) return;
	const NS = 'http://www.w3.org/2000/svg';
	const state = { x: -100, y: -100, el: null, inner: null };

	function ensure() {
		if (state.el && document.documentElement.contains(state.el)) return;
		const el = document.createElement('div');
		el.setAttribute('aria-hidden', 'true');
		el.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;will-change:transform;';
		const inner = document.createElement('div');
		inner.style.cssText = 'position:absolute;left:0;top:0;transform-origin:2px 2px;transition:transform 90ms ease-out;';
		// macOS-style arrow: black with a white outline and a soft shadow. Hotspot at (2,2).
		inner.innerHTML = `<svg xmlns="${NS}" width="26" height="34" viewBox="0 0 26 34" style="display:block;filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.35))">
			<path d="M2 2 L2 26.5 L8.1 20.6 L12.2 30.2 L16.4 28.4 L12.4 19 L20.8 19 Z" fill="#000" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>
		</svg>`;
		el.appendChild(inner);
		document.documentElement.appendChild(el);
		state.el = el;
		state.inner = inner;
		place(state.x, state.y);
	}

	function place(x, y) {
		state.x = x;
		state.y = y;
		if (state.el) state.el.style.transform = `translate3d(${x - 2}px, ${y - 2}px, 0)`;
	}

	window.__demoCursor = {
		set(x, y) {
			ensure();
			place(x, y);
		},
		get() {
			return { x: state.x, y: state.y };
		},
		// points: [[x, y], ...] sampled evenly in time across durationMs.
		animate(points, durationMs) {
			ensure();
			return new Promise((resolve) => {
				const t0 = performance.now();
				const n = points.length - 1;
				const ticks = (window.__demoCursorTicks = []); // rAF times, for diagnosing smoothness
				const step = () => {
					ticks.push(performance.now());
					const t = Math.min(1, (performance.now() - t0) / durationMs);
					const f = t * n;
					const i = Math.min(n - 1, Math.floor(f));
					const k = f - i;
					const [x0, y0] = points[i];
					const [x1, y1] = points[i + 1];
					place(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k);
					if (t < 1) requestAnimationFrame(step);
					else resolve();
				};
				requestAnimationFrame(step);
			});
		},
		press(down) {
			ensure();
			state.inner.style.transform = down ? 'scale(0.86)' : 'scale(1)';
		},
		hide() {
			if (state.el) state.el.style.display = 'none';
		},
		show() {
			ensure();
			state.el.style.display = '';
		},
	};

	const boot = () => ensure();
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
	else boot();
})();
