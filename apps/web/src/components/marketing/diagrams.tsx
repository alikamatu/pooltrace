'use client';

import { motion, useReducedMotion } from 'framer-motion';

const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Animated end-to-end architecture SVG showing how PoolTrace moves from Solana
 * DEX pools through CoinGecko Onchain API into PostgreSQL and NestJS analytics.
 */
export function PipelineArchitectureDiagram() {
  const reduced = useReducedMotion();

  const stages = [
    {
      x: 24,
      tag: '01 · SOURCE',
      title: 'Solana DEXs',
      items: ['PumpSwap Pools', 'Meteora DAMM v2', 'SPL Token Mints'],
      accent: 'var(--series-1)',
    },
    {
      x: 282,
      tag: '02 · INGESTION',
      title: 'CoinGecko Onchain',
      items: ['6 Validated Endpoints', 'Server-Side Keys Only', 'Strict Zod Contracts'],
      accent: 'var(--flow-add)',
    },
    {
      x: 540,
      tag: '03 · STORAGE',
      title: 'PostgreSQL 16',
      items: ['Append-Only Snapshots', 'Idempotent LP Events', 'Daily OHLCV Candles'],
      accent: 'var(--series-2)',
    },
    {
      x: 798,
      tag: '04 · ANALYTICS',
      title: 'Activity Engine',
      items: ['7d+ & 30d+ Cohorts', 'Wilson 95% Intervals', 'Event-Time LP Flows'],
      accent: 'var(--accent)',
    },
  ] as const;

  const connectors = [
    { d: 'M 244 150 C 260 150, 266 150, 282 150', color: 'var(--series-1)', delay: 0.25 },
    { d: 'M 502 150 C 518 150, 524 150, 540 150', color: 'var(--flow-add)', delay: 0.45 },
    { d: 'M 760 150 C 776 150, 782 150, 798 150', color: 'var(--series-2)', delay: 0.65 },
  ] as const;

  return (
    <div className="overflow-x-auto rounded-3xl bg-surface p-4 sm:p-8">
      <svg
        viewBox="0 0 1042 300"
        className="h-auto w-full min-w-[740px]"
        role="img"
        aria-label="PoolTrace architecture diagram from Solana DEXs through CoinGecko Onchain API and PostgreSQL to Activity Analytics"
      >
        <defs>
          <radialGradient id="pt-pipe-glow" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.12" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect x="0" y="0" width="1042" height="300" rx="24" fill="url(#pt-pipe-glow)" />

        {/* Subtle ambient baseline flow */}
        <motion.path
          d="M 134 256 C 320 282, 720 282, 908 256"
          fill="none"
          stroke="var(--border-strong)"
          strokeWidth="1.25"
          strokeDasharray="4 6"
          initial={reduced ? false : { pathLength: 0, opacity: 0 }}
          whileInView={{ pathLength: 1, opacity: 0.7 }}
          viewport={{ once: true }}
          transition={{ duration: 1.1, delay: 0.4, ease: EASE }}
        />
        <text
          x="521"
          y="286"
          textAnchor="middle"
          fill="var(--muted)"
          fontSize="11"
          fontFamily="var(--font-mono)"
        >
          Every Derived Rate Traces Back To Stored UTC Observations &amp; Raw Payloads
        </text>

        {/* Connectors */}
        {connectors.map((conn, idx) => (
          <g key={idx}>
            <motion.path
              d={conn.d}
              fill="none"
              stroke={conn.color}
              strokeWidth="2.5"
              strokeLinecap="round"
              initial={reduced ? false : { pathLength: 0, opacity: 0 }}
              whileInView={{ pathLength: 1, opacity: 0.85 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: conn.delay, ease: EASE }}
            />
            {!reduced ? (
              <motion.circle
                r="4"
                fill={conn.color}
                initial={{ cx: 244 + idx * 258, cy: 150, opacity: 0 }}
                animate={{
                  cx: [244 + idx * 258, 282 + idx * 258],
                  opacity: [0, 1, 1, 0],
                }}
                transition={{
                  duration: 1.8,
                  repeat: Number.POSITIVE_INFINITY,
                  delay: idx * 0.55,
                  ease: 'easeInOut',
                }}
              />
            ) : null}
          </g>
        ))}

        {/* Stage Cards */}
        {stages.map((stage, index) => (
          <motion.g
            key={stage.title}
            initial={reduced ? false : { opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay: index * 0.1, ease: EASE }}
          >
            <rect
              x={stage.x}
              y="46"
              width="220"
              height="196"
              rx="20"
              fill="var(--surface-raised)"
            />
            {/* Top accent bar */}
            <rect x={stage.x + 20} y="66" width="36" height="4" rx="2" fill={stage.accent} />
            <text
              x={stage.x + 20}
              y="92"
              fill="var(--muted)"
              fontSize="10.5"
              fontWeight="600"
              letterSpacing="0.08em"
              fontFamily="var(--font-mono)"
            >
              {stage.tag}
            </text>
            <text
              x={stage.x + 20}
              y="118"
              fill="var(--ink)"
              fontSize="17"
              fontWeight="600"
              letterSpacing="-0.02em"
              fontFamily="var(--font-sans)"
            >
              {stage.title}
            </text>
            {stage.items.map((item, i) => (
              <g key={item}>
                <circle
                  cx={stage.x + 25}
                  cy={148 + i * 28}
                  r="3"
                  fill={stage.accent}
                  fillOpacity="0.8"
                />
                <text
                  x={stage.x + 37}
                  y={152 + i * 28}
                  fill="var(--ink-secondary)"
                  fontSize="12.5"
                  fontFamily="var(--font-sans)"
                >
                  {item}
                </text>
              </g>
            ))}
          </motion.g>
        ))}
      </svg>
    </div>
  );
}

/**
 * Publication-style animated SVG diagram illustrating cross-sectional cohort
 * activity rates, 95% confidence bands, and the unclassifiable exclusion rule.
 */
export function CohortDecayDiagram() {
  const reduced = useReducedMotion();

  return (
    <div className="overflow-hidden rounded-3xl bg-surface p-5 sm:p-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] font-semibold tracking-[0.08em] text-muted uppercase">
          Conceptual Cohort Activity Curve
        </p>
        <div className="flex flex-wrap items-center gap-4 text-[12px] text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-series-1" aria-hidden="true" />
            Active Share (95% CI)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-series-2" aria-hidden="true" />
            Mature Liquidity Baseline
          </span>
        </div>
      </div>

      <svg
        viewBox="0 0 680 310"
        className="h-auto w-full"
        role="img"
        aria-label="Conceptual SVG diagram illustrating how Solana pool activity rates are evaluated across 1-day, 7-day-plus, and 30-day-plus cohorts with confidence bands"
      >
        <defs>
          <linearGradient id="pt-ci-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--series-1)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--series-1)" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="pt-curve-grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--series-1)" />
            <stop offset="100%" stopColor="var(--flow-add)" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines */}
        {[
          { y: 48, label: '100%' },
          { y: 108, label: '66%' },
          { y: 168, label: '33%' },
          { y: 228, label: '0%' },
        ].map((line) => (
          <g key={line.label}>
            <line
              x1="56"
              y1={line.y}
              x2="648"
              y2={line.y}
              stroke="var(--border)"
              strokeWidth="1"
              strokeDasharray={line.label === '0%' ? undefined : '3 5'}
            />
            <text
              x="44"
              y={line.y + 4}
              textAnchor="end"
              fill="var(--muted)"
              fontSize="11"
              fontFamily="var(--font-mono)"
            >
              {line.label}
            </text>
          </g>
        ))}

        {/* Shaded 95% confidence envelope */}
        <motion.path
          d="M 76 62 C 170 72, 230 120, 345 144 C 460 166, 540 174, 628 178 L 628 214 C 540 212, 460 206, 345 186 C 230 162, 170 112, 76 92 Z"
          fill="url(#pt-ci-fill)"
          initial={reduced ? false : { opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.9, delay: 0.25, ease: EASE }}
        />

        {/* Secondary DEX / mature baseline curve */}
        <motion.path
          d="M 76 112 C 180 128, 250 158, 345 174 C 450 192, 535 198, 628 202"
          fill="none"
          stroke="var(--series-2)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="6 5"
          initial={reduced ? false : { pathLength: 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 1.2, delay: 0.2, ease: EASE }}
        />

        {/* Main active share curve */}
        <motion.path
          d="M 76 76 C 170 92, 230 140, 345 165 C 460 186, 540 193, 628 196"
          fill="none"
          stroke="url(#pt-curve-grad)"
          strokeWidth="3.5"
          strokeLinecap="round"
          initial={reduced ? false : { pathLength: 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 1.25, ease: EASE }}
        />

        {/* Cohort milestone nodes */}
        {[
          { x: 76, y: 76, axis: 'Launch', note: 'Initial Discovery' },
          { x: 215, y: 124, axis: '1d–7d', note: 'Early Churn' },
          { x: 380, y: 171, axis: '7d+ Cohort', note: 'Active / Classifiable' },
          { x: 590, y: 195, axis: '30d+ Cohort', note: 'Sustained Activity' },
        ].map((pt, idx) => (
          <motion.g
            key={pt.axis}
            initial={reduced ? false : { opacity: 0, scale: 0.8 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.4 + idx * 0.14, ease: EASE }}
          >
            <line
              x1={pt.x}
              y1={pt.y + 8}
              x2={pt.x}
              y2="228"
              stroke="var(--border-strong)"
              strokeWidth="1"
              strokeDasharray="2 4"
            />
            <circle cx={pt.x} cy={pt.y} r="7" fill="var(--surface-raised)" stroke="var(--series-1)" strokeWidth="2.5" />
            <circle cx={pt.x} cy={pt.y} r="2.5" fill="var(--series-1)" />
            <text
              x={pt.x}
              y="252"
              textAnchor="middle"
              fill="var(--ink)"
              fontSize="12"
              fontWeight="600"
              fontFamily="var(--font-sans)"
            >
              {pt.axis}
            </text>
            <text
              x={pt.x}
              y="270"
              textAnchor="middle"
              fill="var(--muted)"
              fontSize="10.5"
              fontFamily="var(--font-mono)"
            >
              {pt.note}
            </text>
          </motion.g>
        ))}

        {/* Floating annotation pill */}
        <motion.g
          initial={reduced ? false : { opacity: 0, y: 8 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6, delay: 0.85, ease: EASE }}
        >
          <rect x="404" y="54" width="234" height="58" rx="14" fill="var(--surface-raised)" />
          <text x="420" y="77" fill="var(--ink)" fontSize="12" fontWeight="600" fontFamily="var(--font-sans)">
            Denominator Transparency
          </text>
          <text x="420" y="96" fill="var(--muted)" fontSize="11" fontFamily="var(--font-mono)">
            Active / Classifiable (Null Excluded)
          </text>
        </motion.g>
      </svg>
    </div>
  );
}

/**
 * Interactive-style animated 3-gate classification flowchart SVG showing how
 * PoolTrace separates Active, Inactive, and Unclassifiable pools.
 */
export function ActivityGateDiagram() {
  const reduced = useReducedMotion();

  const gates = [
    { x: 220, num: 'GATE 01', label: 'Reserve USD', rule: '≥ $5,000' },
    { x: 404, num: 'GATE 02', label: '24h Volume', rule: '≥ $1,000' },
    { x: 588, num: 'GATE 03', label: '24h Txns', rule: '≥ 10' },
  ] as const;

  return (
    <div className="overflow-x-auto rounded-3xl bg-surface p-4 sm:p-8">
      <svg
        viewBox="0 0 1040 300"
        className="h-auto w-full min-w-[740px]"
        role="img"
        aria-label="Three-gate pool activity classification diagram showing Active, Inactive, and Unclassifiable branches"
      >
        {/* Main horizontal spine through all 3 gates */}
        <motion.path
          d="M 180 154 L 220 154 M 364 154 L 404 154 M 548 154 L 588 154"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
          initial={reduced ? false : { pathLength: 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.9, ease: EASE }}
        />

        {/* Pass branch -> Active */}
        <motion.path
          d="M 732 154 C 772 154, 772 126, 816 126"
          fill="none"
          stroke="var(--success)"
          strokeWidth="2.5"
          strokeLinecap="round"
          initial={reduced ? false : { pathLength: 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.65, delay: 0.45, ease: EASE }}
        />

        {/* Miss branches from each gate -> Inactive */}
        <motion.path
          d="M 292 198 C 292 252, 748 256, 816 232 M 476 198 C 476 244, 748 252, 816 232 M 660 198 C 660 236, 756 242, 816 232"
          fill="none"
          stroke="var(--danger)"
          strokeWidth="1.75"
          strokeDasharray="4 5"
          strokeLinecap="round"
          initial={reduced ? false : { pathLength: 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.9, delay: 0.5, ease: EASE }}
        />

        {/* Missing input bypass -> Unclassifiable */}
        <motion.path
          d="M 100 110 C 100 42, 540 42, 816 42"
          fill="none"
          stroke="var(--muted)"
          strokeWidth="1.75"
          strokeDasharray="4 5"
          initial={reduced ? false : { pathLength: 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.95, delay: 0.25, ease: EASE }}
        />
        <text x="456" y="31" textAnchor="middle" fill="var(--muted)" fontSize="11" fontFamily="var(--font-mono)">
          Any Required Input Null Or Expired (&gt;24h) → Never Coerced To Zero
        </text>

        {/* Input node */}
        <g>
          <rect x="20" y="110" width="160" height="88" rx="18" fill="var(--surface-raised)" />
          <text x="36" y="138" fill="var(--muted)" fontSize="10" fontWeight="600" fontFamily="var(--font-mono)">
            SNAPSHOT (UTC)
          </text>
          <text x="36" y="162" fill="var(--ink)" fontSize="14.5" fontWeight="600" fontFamily="var(--font-sans)">
            Pool State
          </text>
          <text x="36" y="182" fill="var(--muted)" fontSize="11.5" fontFamily="var(--font-sans)">
            Latest 24h reading
          </text>
        </g>

        {/* Three horizontal gates */}
        {gates.map((gate, i) => (
          <motion.g
            key={gate.num}
            initial={reduced ? false : { opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.55, delay: 0.12 + i * 0.12, ease: EASE }}
          >
            <rect x={gate.x} y="110" width="144" height="88" rx="18" fill="var(--surface-raised)" />
            <text x={gate.x + 16} y="136" fill="var(--accent)" fontSize="10" fontWeight="600" fontFamily="var(--font-mono)">
              {gate.num}
            </text>
            <text x={gate.x + 16} y="159" fill="var(--ink)" fontSize="14" fontWeight="600" fontFamily="var(--font-sans)">
              {gate.label}
            </text>
            <text x={gate.x + 16} y="181" fill="var(--ink-secondary)" fontSize="13" fontFamily="var(--font-mono)">
              {gate.rule}
            </text>
          </motion.g>
        ))}

        {/* Outcomes */}
        <g>
          {/* Unclassifiable */}
          <rect x="816" y="16" width="204" height="54" rx="16" fill="var(--surface-raised)" />
          <circle cx="836" cy="43" r="5" fill="var(--muted)" />
          <text x="850" y="40" fill="var(--ink)" fontSize="13.5" fontWeight="600" fontFamily="var(--font-sans)">
            Unclassifiable
          </text>
          <text x="850" y="57" fill="var(--muted)" fontSize="11" fontFamily="var(--font-sans)">
            Excluded from denominator
          </text>

          {/* Active */}
          <rect x="816" y="90" width="204" height="74" rx="18" fill="var(--success-soft)" />
          <circle cx="836" cy="118" r="5" fill="var(--success)" />
          <text x="850" y="123" fill="var(--success)" fontSize="15" fontWeight="600" fontFamily="var(--font-sans)">
            Active Pool
          </text>
          <text x="836" y="146" fill="var(--ink-secondary)" fontSize="11.5" fontFamily="var(--font-sans)">
            Clears all 3 gates at once
          </text>

          {/* Inactive */}
          <rect x="816" y="186" width="204" height="74" rx="18" fill="var(--danger-soft)" />
          <circle cx="836" cy="214" r="5" fill="var(--danger)" />
          <text x="850" y="219" fill="var(--danger)" fontSize="15" fontWeight="600" fontFamily="var(--font-sans)">
            Inactive Pool
          </text>
          <text x="836" y="242" fill="var(--ink-secondary)" fontSize="11.5" fontFamily="var(--font-sans)">
            Valid inputs, misses ≥ 1 gate
          </text>
        </g>
      </svg>
    </div>
  );
}

/**
 * Animated diverging LP flow vector diagram showing PumpSwap & Meteora DAMM v2
 * liquidity additions vs removals around a zero axis.
 */
export function LiquidityFlowDiagram() {
  const reduced = useReducedMotion();

  const bars = [
    { x: 64, add: 68, rem: 18, day: 'D1' },
    { x: 118, add: 52, rem: 34, day: 'D3' },
    { x: 172, add: 36, rem: 62, day: 'D5' },
    { x: 226, add: 28, rem: 48, day: 'D7' },
    { x: 280, add: 58, rem: 22, day: 'D10' },
    { x: 334, add: 42, rem: 26, day: 'D14' },
    { x: 388, add: 24, rem: 54, day: 'D18' },
    { x: 442, add: 48, rem: 20, day: 'D21' },
    { x: 496, add: 32, rem: 16, day: 'D25' },
    { x: 550, add: 44, rem: 12, day: 'D30' },
  ];

  const baseline = 128;

  return (
    <div className="overflow-hidden rounded-3xl bg-surface p-5 sm:p-7">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] font-semibold tracking-[0.08em] text-muted uppercase">
          Event-Time Liquidity Flow Signal
        </p>
        <div className="flex items-center gap-4 text-[12px] text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-flow-add" aria-hidden="true" />
            LP Adds
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-flow-remove" aria-hidden="true" />
            LP Removals
          </span>
        </div>
      </div>

      <svg
        viewBox="0 0 640 240"
        className="h-auto w-full"
        role="img"
        aria-label="Diverging SVG diagram showing daily LP additions above zero and LP removals below zero"
      >
        {/* Zero axis */}
        <line x1="36" y1={baseline} x2="604" y2={baseline} stroke="var(--border-strong)" strokeWidth="1.25" />
        <text x="28" y={baseline + 4} textAnchor="end" fill="var(--muted)" fontSize="11" fontFamily="var(--font-mono)">
          $0
        </text>
        <text x="28" y="64" textAnchor="end" fill="var(--flow-add)" fontSize="10.5" fontFamily="var(--font-mono)">
          +Add
        </text>
        <text x="28" y="194" textAnchor="end" fill="var(--flow-remove)" fontSize="10.5" fontFamily="var(--font-mono)">
          −Rem
        </text>

        {bars.map((bar, idx) => (
          <g key={bar.day}>
            {/* Addition bar (up) */}
            <motion.rect
              x={bar.x}
              width="24"
              rx="6"
              fill="var(--flow-add)"
              fillOpacity="0.88"
              initial={reduced ? { y: baseline - bar.add, height: bar.add } : { y: baseline, height: 0 }}
              whileInView={{ y: baseline - bar.add, height: bar.add }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: idx * 0.045, ease: EASE }}
            />
            {/* Removal bar (down) */}
            <motion.rect
              x={bar.x}
              y={baseline + 2}
              width="24"
              rx="6"
              fill="var(--flow-remove)"
              fillOpacity="0.88"
              initial={reduced ? { height: bar.rem } : { height: 0 }}
              whileInView={{ height: bar.rem }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: idx * 0.045 + 0.08, ease: EASE }}
            />
            <text
              x={bar.x + 12}
              y="224"
              textAnchor="middle"
              fill="var(--muted)"
              fontSize="10.5"
              fontFamily="var(--font-mono)"
            >
              {bar.day}
            </text>
          </g>
        ))}

        {/* Net flow spline */}
        <motion.path
          d="M 76 78 C 122 104, 150 152, 184 154 C 216 156, 250 100, 292 92 C 334 84, 368 154, 400 156 C 434 158, 464 98, 508 112 C 534 118, 550 96, 562 96"
          fill="none"
          stroke="var(--ink)"
          strokeWidth="2"
          strokeLinecap="round"
          initial={reduced ? false : { pathLength: 0, opacity: 0 }}
          whileInView={{ pathLength: 1, opacity: 0.85 }}
          viewport={{ once: true }}
          transition={{ duration: 1.1, delay: 0.45, ease: EASE }}
        />
      </svg>
    </div>
  );
}
