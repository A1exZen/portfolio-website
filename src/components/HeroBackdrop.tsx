import { lazy, Suspense } from "react";

// Keep the decorative WebGL renderer off the first-paint path.
const HeroSky = lazy(() => import("./HeroSky"));

/** Decorative dust sky shared by the homepage and case covers. */
export default function HeroBackdrop({ logo = false }: { logo?: boolean }) {
	return (
		<div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden"
			style={{ background: "radial-gradient(ellipse at 75% 42%, #101c36 0%, #080e1c 45%, #04050a 100%)" }}>
			<Suspense fallback={null}><HeroSky logo={logo} /></Suspense>
			<div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at 65% 42%, transparent 25%, rgba(4,5,10,0.5) 100%)" }} />
		</div>
	);
}
