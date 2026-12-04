import { useEffect, useRef, useState } from 'react';
import { SENTIMENT_META, type CoinGeckoSentiment } from '../lib/mood.ts';

interface PipMascotProps {
  sentiment: CoinGeckoSentiment;
  reducedMotion: boolean;
}

/**
 * Original round mascot "Pip".
 * Rules: off-white body (#F6F7F9) with thick Moon Night (#0D1217) outline.
 * Never a gecko; never uses gecko green or yellow.
 */
export function PipMascot({ sentiment, reducedMotion }: PipMascotProps) {
  const [shivering, setShivering] = useState(false);
  const prevSentiment = useRef<CoinGeckoSentiment | null>(null);

  useEffect(() => {
    if (
      !reducedMotion &&
      sentiment === 'extreme_fear' &&
      prevSentiment.current !== 'extreme_fear'
    ) {
      setShivering(true);
      const timer = setTimeout(() => setShivering(false), 450);
      prevSentiment.current = sentiment;
      return () => clearTimeout(timer);
    }
    prevSentiment.current = sentiment;
  }, [sentiment, reducedMotion]);

  const accentHex = SENTIMENT_META[sentiment].accentHex;

  return (
    <div
      className="relative flex items-center justify-center select-none"
      data-testid="pip-mascot"
      data-sentiment={sentiment}
    >
      {/* Mood ring & soft atmospheric glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute rounded-full mood-transition"
        style={{
          width: 'clamp(120px, 21dvh, 176px)',
          height: 'clamp(120px, 21dvh, 176px)',
          background: `radial-gradient(circle, ${accentHex}29 0%, ${accentHex}0A 55%, transparent 72%)`,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute rounded-full border-2 mood-transition"
        style={{
          width: 'clamp(100px, 17.5dvh, 148px)',
          height: 'clamp(100px, 17.5dvh, 148px)',
          borderColor: `${accentHex}55`,
          boxShadow: `0 0 28px ${accentHex}24`,
        }}
      />

      <svg
        viewBox="0 0 160 160"
        style={{
          width: 'clamp(88px, 15.5dvh, 144px)',
          height: 'clamp(88px, 15.5dvh, 144px)',
        }}
        className={`relative z-10 mood-transition ${
          shivering ? 'anim-pip-shiver' : ''
        }`}
        role="img"
        aria-label={`Pip looks ${SENTIMENT_META[sentiment].label.toLowerCase()}`}
      >
        {/* Subtle ground shadow */}
        <ellipse cx="80" cy="142" rx="40" ry="7" fill="#070A0D" opacity="0.65" />

        {/* Little rounded tuft/antenna nub on top (not a gecko) */}
        <path
          d="M74 28 C73 16, 87 16, 86 28"
          fill="#F6F7F9"
          stroke="#0D1217"
          strokeWidth="5"
          strokeLinecap="round"
        />

        {/* Round plush-pebble body */}
        <path
          d="M32 88 C32 48, 52 28, 80 28 C108 28, 128 48, 128 88 C128 122, 110 136, 80 136 C50 136, 32 122, 32 88 Z"
          fill="#F6F7F9"
          stroke="#0D1217"
          strokeWidth="5.5"
          strokeLinejoin="round"
        />

        {/* Soft inner belly shading */}
        <path
          d="M44 102 C48 122, 62 128, 80 128 C98 128, 112 122, 116 102"
          fill="none"
          stroke="#DCE3EA"
          strokeWidth="4"
          strokeLinecap="round"
          opacity="0.7"
        />

        {/* Subtle coral-rose cheeks (never green or yellow) */}
        <ellipse cx="52" cy="92" rx="7" ry="4" fill="#F4A3A3" opacity="0.55" />
        <ellipse cx="108" cy="92" rx="7" ry="4" fill="#F4A3A3" opacity="0.55" />

        {/* Little stubby feet */}
        <ellipse
          cx="62"
          cy="135"
          rx="10"
          ry="5.5"
          fill="#E5EBF0"
          stroke="#0D1217"
          strokeWidth="4.5"
        />
        <ellipse
          cx="98"
          cy="135"
          rx="10"
          ry="5.5"
          fill="#E5EBF0"
          stroke="#0D1217"
          strokeWidth="4.5"
        />

        {/* Layer 1: extreme_fear — wide startled eyes, two sweat drops, wobbly O mouth */}
        <g opacity={sentiment === 'extreme_fear' ? 1 : 0} className="mood-transition">
          <circle cx="62" cy="76" r="10.5" fill="#FFFFFF" stroke="#0D1217" strokeWidth="4" />
          <circle cx="98" cy="76" r="10.5" fill="#FFFFFF" stroke="#0D1217" strokeWidth="4" />
          <circle cx="62" cy="76" r="3.6" fill="#0D1217" />
          <circle cx="98" cy="76" r="3.6" fill="#0D1217" />
          <path d="M51 61 L69 65" stroke="#0D1217" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M109 61 L91 65" stroke="#0D1217" strokeWidth="3.5" strokeLinecap="round" />
          <ellipse cx="80" cy="99" rx="6.5" ry="8" fill="#0D1217" />
          {/* Two cool-blue sweat drops */}
          <path
            d="M119 52 C119 52, 127 62, 123 68 C120 71, 115 69, 115 65 C115 60, 119 52, 119 52 Z"
            fill="#8ED0FF"
            stroke="#0D1217"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path
            d="M40 58 C40 58, 34 66, 37 70 C39 73, 44 71, 44 68 C44 64, 40 58, 40 58 Z"
            fill="#8ED0FF"
            stroke="#0D1217"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
        </g>

        {/* Layer 2: fear — wary eyes, angled brows, one sweat drop, tense flat/wavy mouth */}
        <g opacity={sentiment === 'fear' ? 1 : 0} className="mood-transition">
          <circle cx="62" cy="77" r="7.5" fill="#FFFFFF" stroke="#0D1217" strokeWidth="3.8" />
          <circle cx="98" cy="77" r="7.5" fill="#FFFFFF" stroke="#0D1217" strokeWidth="3.8" />
          <circle cx="63.5" cy="77" r="3.2" fill="#0D1217" />
          <circle cx="99.5" cy="77" r="3.2" fill="#0D1217" />
          <path d="M53 65 L69 68" stroke="#0D1217" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M107 65 L91 68" stroke="#0D1217" strokeWidth="3.5" strokeLinecap="round" />
          <path
            d="M71 98 Q75.5 94 80 98 T89 98"
            fill="none"
            stroke="#0D1217"
            strokeWidth="3.8"
            strokeLinecap="round"
          />
          <path
            d="M119 54 C119 54, 126 63, 122 68 C119 71, 115 69, 115 65 C115 61, 119 54, 119 54 Z"
            fill="#8ED0FF"
            stroke="#0D1217"
            strokeWidth="3"
            strokeLinejoin="round"
          />
        </g>

        {/* Layer 3: neutral — relaxed eyes, small calm smile */}
        <g opacity={sentiment === 'neutral' ? 1 : 0} className="mood-transition">
          <circle cx="62" cy="77" r="4.8" fill="#0D1217" />
          <circle cx="98" cy="77" r="4.8" fill="#0D1217" />
          <circle cx="63.5" cy="75.3" r="1.4" fill="#FFFFFF" />
          <circle cx="99.5" cy="75.3" r="1.4" fill="#FFFFFF" />
          <path
            d="M71 95 Q80 102 89 95"
            fill="none"
            stroke="#0D1217"
            strokeWidth="3.8"
            strokeLinecap="round"
          />
        </g>

        {/* Layer 4: greed — big happy grin, holding a silver/pearl coin (no green or yellow) */}
        <g opacity={sentiment === 'greed' ? 1 : 0} className="mood-transition">
          <path
            d="M55 78 Q62 70 69 78"
            fill="none"
            stroke="#0D1217"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <path
            d="M91 78 Q98 70 105 78"
            fill="none"
            stroke="#0D1217"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <path
            d="M68 93 Q80 107 92 93 Z"
            fill="#0D1217"
            stroke="#0D1217"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          {/* Small pearl-silver coin held on right side */}
          <g transform="translate(116, 102)">
            <circle cx="0" cy="0" r="14" fill="#D9E2EA" stroke="#0D1217" strokeWidth="4" />
            <circle cx="0" cy="0" r="8" fill="none" stroke="#9AA7B0" strokeWidth="2.5" />
            <path d="M0 -4 L0 4" stroke="#0D1217" strokeWidth="2.5" strokeLinecap="round" />
          </g>
        </g>

        {/* Layer 5: extreme_greed — cool sunglasses, smirk, holding pearl-silver coin */}
        <g opacity={sentiment === 'extreme_greed' ? 1 : 0} className="mood-transition">
          {/* Sunglasses */}
          <rect
            x="45"
            y="68"
            width="28"
            height="17"
            rx="5"
            fill="#0D1217"
            stroke="#0D1217"
            strokeWidth="3"
          />
          <rect
            x="87"
            y="68"
            width="28"
            height="17"
            rx="5"
            fill="#0D1217"
            stroke="#0D1217"
            strokeWidth="3"
          />
          <path d="M73 74 L87 74" stroke="#0D1217" strokeWidth="4" strokeLinecap="round" />
          {/* Crisp white lens glint */}
          <path d="M51 73 L57 73" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" opacity="0.85" />
          <path d="M93 73 L99 73" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" opacity="0.85" />
          {/* Confident smirk */}
          <path
            d="M70 96 Q82 103 93 92"
            fill="none"
            stroke="#0D1217"
            strokeWidth="4"
            strokeLinecap="round"
          />
          {/* Silver-pearl coin */}
          <g transform="translate(118, 100)">
            <circle cx="0" cy="0" r="15" fill="#E6EEF5" stroke="#0D1217" strokeWidth="4" />
            <circle cx="0" cy="0" r="9" fill="none" stroke="#9AA7B0" strokeWidth="2.5" />
            <path d="M0 -4.5 L0 4.5" stroke="#0D1217" strokeWidth="2.5" strokeLinecap="round" />
          </g>
        </g>
      </svg>
    </div>
  );
}
