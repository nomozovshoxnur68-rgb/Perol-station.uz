/**
 * Sahifa orqasidagi bezak: ko'k yorug'lik dog'lari va ingichka nur chiziqlari.
 * Faqat ko'rinish uchun — ekran o'quvchilar uni o'qimaydi.
 */
export function BackgroundGlow() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden print:hidden"
    >
      <div className="absolute -top-40 right-[-10%] h-[38rem] w-[52rem] rounded-full bg-blue-600/20 blur-[120px]" />
      <div className="absolute bottom-[-20%] left-[-15%] h-[34rem] w-[44rem] rounded-full bg-indigo-700/20 blur-[120px]" />
      <div className="absolute top-1/3 left-1/3 h-72 w-96 rounded-full bg-sky-500/5 blur-[90px]" />
      <svg
        className="absolute inset-0 size-full opacity-60"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id="bg-streak" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#3b82f6" stopOpacity="0" />
            <stop offset="0.5" stopColor="#60a5fa" stopOpacity="0.55" />
            <stop offset="1" stopColor="#3b82f6" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M-50 760 C 300 640, 620 860, 980 700 S 1500 560, 1520 600"
          fill="none"
          stroke="url(#bg-streak)"
          strokeWidth="1.2"
        />
        <path
          d="M-50 820 C 380 700, 700 900, 1060 760 S 1480 640, 1520 680"
          fill="none"
          stroke="url(#bg-streak)"
          strokeWidth="0.8"
        />
        <path
          d="M200 -20 C 420 160, 820 60, 1100 220 S 1400 300, 1500 260"
          fill="none"
          stroke="url(#bg-streak)"
          strokeWidth="0.6"
        />
      </svg>
    </div>
  )
}
