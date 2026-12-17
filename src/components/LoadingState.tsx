// A paper plane flies a dotted route and lands on a seal-red stamp, then the loop restarts.
// SMIL rather than CSS so the plane and its trail share one clock and stay in step.
const ROUTE = "M20 68 C 70 6, 170 6, 220 68";
const DUR = "3.2s";
// Fly for the first 70%, land with a ping, fade out, repeat.
const KEY_TIMES = "0;0.7;0.85;1";
// The landing ping: appears as the plane arrives, grows and fades.
const PING_TIMES = "0;0.69;0.7;0.9;1";
const EASE = "0.45 0 0.55 1;0 0 1 1;0 0 1 1";
const SEAL = "hsl(var(--seal))";

interface LoadingStateProps {
  label?: string;
}

export default function LoadingState({ label = "Unpacking your trips" }: LoadingStateProps) {
  return (
    <div role="status" className="flex h-full w-full items-center justify-center">
      <div className="flex flex-col items-center">
        <svg viewBox="0 0 240 80" className="w-60 overflow-visible" aria-hidden>
          <path
            d={ROUTE}
            fill="none"
            strokeWidth={1.25}
            strokeDasharray="2 5"
            strokeLinecap="round"
            className="stroke-muted-foreground/40"
          />
          <path
            d={ROUTE}
            pathLength={1}
            fill="none"
            strokeWidth={1.5}
            strokeDasharray="1 1"
            strokeDashoffset={1}
            style={{ stroke: SEAL }}
            className="motion-reduce:hidden"
          >
            <animate attributeName="stroke-dashoffset" values="1;0;0;0" keyTimes={KEY_TIMES} calcMode="spline" keySplines={EASE} dur={DUR} repeatCount="indefinite" />
            <animate attributeName="opacity" values="1;1;1;0" keyTimes={KEY_TIMES} dur={DUR} repeatCount="indefinite" />
          </path>

          <circle cx={20} cy={68} r={3} className="fill-muted-foreground/60" />
          <circle cx={220} cy={68} r={3.5} style={{ fill: SEAL }} />
          <circle cx={220} cy={68} r={3.5} fill="none" strokeWidth={1} opacity={0} style={{ stroke: SEAL }} className="motion-reduce:hidden">
            <animate attributeName="r" values="3.5;3.5;3.5;12;12" keyTimes={PING_TIMES} dur={DUR} repeatCount="indefinite" />
            <animate attributeName="opacity" values="0;0;0.9;0;0" keyTimes={PING_TIMES} dur={DUR} repeatCount="indefinite" />
          </circle>

          <g className="motion-reduce:hidden">
            <animateMotion path={ROUTE} rotate="auto" keyPoints="0;1;1;1" keyTimes={KEY_TIMES} calcMode="spline" keySplines={EASE} dur={DUR} repeatCount="indefinite" />
            <animate attributeName="opacity" values="1;1;0;0" keyTimes={KEY_TIMES} dur={DUR} repeatCount="indefinite" />
            <path d="M8 0 L-6 -6 L-3 0 L-6 6 Z" className="fill-foreground" />
          </g>
        </svg>
        <p className="font-mono-label mt-6 text-xs uppercase text-muted-foreground">{label}…</p>
      </div>
    </div>
  );
}
