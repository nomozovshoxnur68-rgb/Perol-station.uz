import { useId } from 'react'

interface StationIllustrationProps {
  className?: string
  /** Chap tomonni xiralashtirish (matn ustiga tushganda) */
  fade?: boolean
  /** Mashinalarni chizish */
  cars?: boolean
}

/** Oddiy yengil mashina silueti (old chiroqlari yonib turgan) */
function Car({
  x,
  y,
  scale = 1,
  color = '#e8eefc',
}: {
  x: number
  y: number
  scale?: number
  color?: string
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <ellipse cx="34" cy="27" rx="38" ry="5" fill="#000" opacity="0.45" />
      <path
        d="M2 20 C2 15 6 13 12 12 L20 5 C22 3 25 2 29 2 L45 2 C49 2 52 3 55 6 L62 12 C67 13 70 15 70 20 L70 24 L2 24 Z"
        fill={color}
      />
      <path d="M22 6 L28 4 L44 4 L52 7 L57 12 L17 12 Z" fill="#1b2b52" />
      <circle cx="16" cy="24" r="5" fill="#0b1226" />
      <circle cx="56" cy="24" r="5" fill="#0b1226" />
      <circle cx="16" cy="24" r="2.2" fill="#5b6b90" />
      <circle cx="56" cy="24" r="2.2" fill="#5b6b90" />
      <rect x="64" y="15" width="6" height="3" rx="1.5" fill="#fff7d6" />
      <rect x="2" y="15" width="5" height="3" rx="1.5" fill="#ff5a6a" />
    </g>
  )
}

/**
 * Bezak uchun tungi zapravka rasmi (SVG — har qanday o'lchamda tiniq):
 * neon chiroqli soyabon, "ZAPRAVKA" yozuvi, kolonkalar, mashinalar va yo'ldagi aks.
 * Zapravkangizning haqiqiy suratini qo'ymoqchi bo'lsangiz, shu komponent
 * o'rniga <img> ishlatiladi.
 */
export function StationIllustration({
  className,
  fade = true,
  cars = true,
}: StationIllustrationProps) {
  const id = useId()
  const ref = (name: string) => `${id}-${name}`
  const url = (name: string) => `url(#${ref(name)})`

  const lights = [205, 255, 305, 355, 405, 455, 505, 555]
  const pumps = [250, 380, 510]

  return (
    <svg
      viewBox="0 0 640 260"
      preserveAspectRatio="xMaxYMax slice"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={ref('fade')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" />
          <stop offset="0.32" stopColor="#fff" />
        </linearGradient>
        <mask id={ref('mask')}>
          <rect width="640" height="260" fill={fade ? url('fade') : '#fff'} />
        </mask>
        <linearGradient id={ref('sky')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#081640" />
          <stop offset="1" stopColor="#0d2a6e" />
        </linearGradient>
        <linearGradient id={ref('canopyTop')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#24468f" />
          <stop offset="1" stopColor="#132a63" />
        </linearGradient>
        <linearGradient id={ref('canopyFront')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0f2457" />
          <stop offset="1" stopColor="#091838" />
        </linearGradient>
        <linearGradient id={ref('neon')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#60a5fa" />
          <stop offset="0.5" stopColor="#93c5fd" />
          <stop offset="1" stopColor="#3b82f6" />
        </linearGradient>
        <linearGradient id={ref('cone')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#dbeafe" stopOpacity="0.32" />
          <stop offset="1" stopColor="#93c5fd" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={ref('ground')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a1a44" />
          <stop offset="1" stopColor="#050c22" />
        </linearGradient>
        <radialGradient id={ref('pool')} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#60a5fa" stopOpacity="0.5" />
          <stop offset="1" stopColor="#2563eb" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={ref('pump')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1e4fb8" />
          <stop offset="1" stopColor="#0d2a6b" />
        </linearGradient>
        <filter id={ref('glow')} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id={ref('softGlow')} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>

      <g mask={url('mask')}>
        <rect width="640" height="260" fill={url('sky')} opacity="0.55" />

        {/* Yulduzlar */}
        {[
          [140, 20],
          [210, 36],
          [300, 14],
          [390, 28],
          [470, 10],
          [560, 24],
          [610, 44],
          [250, 52],
        ].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.1" fill="#bfdbfe" opacity="0.6" />
        ))}

        {/* Uzoqdagi shahar va derazalar */}
        <path
          d="M110 180V140h22v-18h18v30h16v-44h26v52h20v-26h18v26h34v-40h16v40h44v-22h26v22h54v-36h22v36h38v-26h26v26h52v-52h24v52h20v40Z"
          fill="#0b1a42"
          opacity="0.9"
        />
        {[
          [118, 150],
          [140, 132],
          [172, 118],
          [178, 130],
          [214, 160],
          [262, 128],
          [346, 150],
          [420, 152],
          [470, 140],
          [560, 126],
          [566, 140],
        ].map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="3" height="3" fill="#fde68a" opacity="0.55" />
        ))}

        {/* Daraxtlar */}
        <g fill="#06122e">
          <ellipse cx="135" cy="182" rx="28" ry="30" />
          <ellipse cx="165" cy="190" rx="22" ry="22" />
          <ellipse cx="620" cy="178" rx="30" ry="36" />
          <rect x="133" y="200" width="4" height="20" />
          <rect x="618" y="200" width="4" height="22" />
        </g>

        {/* Yer (ho'l asfalt) */}
        <rect y="206" width="640" height="54" fill={url('ground')} />
        <ellipse cx="390" cy="214" rx="250" ry="26" fill={url('pool')} />

        {/* Soyabon ostidan tushayotgan yorug'lik */}
        <path d="M190 104H600L632 214H158Z" fill={url('cone')} />
        {lights.map((x) => (
          <path
            key={`cone-${x}`}
            d={`M${x - 6} 104 L${x + 6} 104 L${x + 22} 214 L${x - 22} 214 Z`}
            fill="#e0f2fe"
            opacity="0.05"
          />
        ))}

        {/* Ustunlar */}
        {[214, 586].map((x) => (
          <rect key={x} x={x} y="104" width="12" height="104" fill="#13295f" />
        ))}

        {/* Kolonkalar orolchalari */}
        {pumps.map((x) => (
          <g key={x}>
            <rect x={x - 6} y="203" width="58" height="6" rx="3" fill="#1d3c86" />
            <rect
              x={x}
              y="146"
              width="46"
              height="58"
              rx="6"
              fill={url('pump')}
              stroke="#60a5fa"
              strokeOpacity="0.6"
              strokeWidth="1.2"
            />
            <rect
              x={x + 7}
              y="154"
              width="32"
              height="14"
              rx="2.5"
              fill="#38bdf8"
              filter={url('glow')}
            />
            <rect x={x + 7} y="174" width="32" height="3" rx="1.5" fill="#93c5fd" opacity="0.7" />
            <rect x={x + 7} y="181" width="20" height="3" rx="1.5" fill="#93c5fd" opacity="0.45" />
            <path
              d={`M${x + 46} 158h7v34`}
              fill="none"
              stroke="#60a5fa"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
        ))}

        {/* Mashinalar */}
        {cars && (
          <>
            <Car x={300} y={182} scale={1.05} />
            <Car x={440} y={186} scale={0.95} color="#cfd9ef" />
            <g opacity="0.25" transform="translate(0 420) scale(1 -1)">
              <Car x={300} y={182} scale={1.05} />
            </g>
          </>
        )}

        {/* Yo'ldagi aks (vertikal nur izlari) */}
        {lights.map((x) => (
          <rect
            key={`ref-${x}`}
            x={x - 1.5}
            y="214"
            width="3"
            height="40"
            fill="#93c5fd"
            opacity="0.08"
          />
        ))}

        {/* Soyabon (kanopi) */}
        <path d="M176 70H612L596 92H192Z" fill={url('canopyTop')} />
        <path d="M192 92H596V106H192Z" fill={url('canopyFront')} />
        <rect
          x="192"
          y="104"
          width="404"
          height="3.5"
          rx="1.7"
          fill={url('neon')}
          filter={url('glow')}
        />
        <rect
          x="176"
          y="68"
          width="436"
          height="2.5"
          rx="1.2"
          fill="#93c5fd"
          opacity="0.8"
          filter={url('glow')}
        />
        {lights.map((x) => (
          <rect
            key={`lamp-${x}`}
            x={x - 10}
            y="107"
            width="20"
            height="2.5"
            rx="1.2"
            fill="#f8fafc"
            filter={url('glow')}
          />
        ))}

        {/* Peshtoq: logo va ZAPRAVKA yozuvi */}
        <path d="M430 40H590L600 70H420Z" fill="#0d2258" stroke="#3b82f6" strokeOpacity="0.5" />
        <path
          d="M446 46C446 46 437 56 437 62C437 67 441 70 446 70C451 70 455 67 455 62C455 56 446 46 446 46Z"
          fill="#3b82f6"
          filter={url('glow')}
          transform="translate(0 -6) scale(1)"
        />
        <text
          x="463"
          y="62"
          fill="#e0ecff"
          fontSize="17"
          fontWeight="800"
          letterSpacing="2.5"
          fontFamily="Inter Variable, sans-serif"
          filter={url('glow')}
        >
          ZAPRAVKA
        </text>
        <ellipse
          cx="510"
          cy="55"
          rx="90"
          ry="14"
          fill="#3b82f6"
          opacity="0.18"
          filter={url('softGlow')}
        />
      </g>
    </svg>
  )
}
