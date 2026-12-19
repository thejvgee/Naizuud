// Нүүр хуудасны чимэглэл: замаар явж буй ачааны машин, ард нь хот ба онгоц
export function TruckScene() {
  return (
    <svg viewBox="0 0 560 320" className="h-auto w-full" role="img" aria-label="Найзууд Каргогийн ачааны машин">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1557c8" stopOpacity=".35" /><stop offset="1" stopColor="#1557c8" stopOpacity="0" /></linearGradient>
        <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#cfe0ff" /><stop offset="1" stopColor="#7fa6ef" /></linearGradient>
      </defs>
      <rect x="0" y="0" width="560" height="260" fill="url(#sky)" rx="24" />
      {/* алс хот */}
      <g fill="#ffffff" opacity=".08">
        <rect x="30" y="120" width="40" height="120" /><rect x="78" y="90" width="30" height="150" /><rect x="116" y="140" width="50" height="100" />
        <rect x="380" y="110" width="36" height="130" /><rect x="424" y="80" width="28" height="160" /><rect x="460" y="130" width="60" height="110" />
      </g>
      {/* онгоц */}
      <g transform="translate(400 46) rotate(-8)" fill="#ffffff" opacity=".85">
        <path d="M0 10 L70 6 C80 6 86 10 86 12 C86 14 80 18 70 18 L0 14 Z" />
        <path d="M30 10 L48 -12 L56 -12 L46 10 Z" /><path d="M30 14 L48 34 L56 34 L46 14 Z" /><path d="M2 10 L-6 -2 L2 -2 L10 10 Z" />
      </g>
      <path d="M330 70 C 250 40, 170 60, 110 40" stroke="#fff" strokeOpacity=".25" strokeWidth="2" strokeDasharray="4 8" fill="none" />
      {/* зам */}
      <rect x="0" y="262" width="560" height="58" fill="#061c45" />
      <g fill="#ffb37a" opacity=".7">{[20, 120, 220, 320, 420, 520].map((x) => <rect key={x} x={x} y="288" width="50" height="5" rx="2.5" />)}</g>
      <ellipse cx="280" cy="268" rx="230" ry="10" fill="#000" opacity=".35" />
      {/* чиргүүл */}
      <rect x="54" y="106" width="300" height="150" rx="10" fill="#ff7a1a" />
      <rect x="54" y="106" width="300" height="20" rx="10" fill="#ff9a4d" />
      <rect x="54" y="226" width="300" height="30" fill="#d9600c" />
      <g stroke="#e86d12" strokeWidth="2">{[114, 174, 234, 294].map((x) => <line key={x} x1={x} y1="128" x2={x} y2="224" />)}</g>
      <text x="204" y="186" textAnchor="middle" fontFamily="Manrope, sans-serif" fontWeight="800" fontSize="36" fill="#fff">НАЙЗУУД</text>
      <text x="204" y="212" textAnchor="middle" fontFamily="Manrope, sans-serif" fontWeight="700" fontSize="15" fill="#ffe2cc">Хятад · Япон · АНУ</text>
      {/* кабин */}
      <path d="M362 146h82c11 0 19 5 24 13l32 46c4 6 6 13 6 20v31H362z" fill="#f2f5fb" />
      <path d="M376 158h64c7 0 12 3 15 8l23 35H376z" fill="url(#glass)" />
      <rect x="362" y="226" width="144" height="30" fill="#c9d2e3" />
      <rect x="490" y="208" width="16" height="11" rx="3" fill="#ffd34d" />
      <rect x="400" y="212" width="20" height="4" rx="2" fill="#9aa6c4" />
      {/* дугуй */}
      <g fill="#1b2235">{[118, 184, 448].map((x) => <circle key={x} cx={x} cy="258" r="26" />)}</g>
      <g fill="#9aa6c4">{[118, 184, 448].map((x) => <circle key={x} cx={x} cy="258" r="11" />)}</g>
      {/* хайрцагнууд */}
      <g transform="translate(4 210)">
        <rect x="0" y="12" width="44" height="40" fill="#c98a4b" /><rect x="0" y="12" width="44" height="8" fill="#b37638" />
        <rect x="18" y="12" width="8" height="40" fill="#e8c08f" />
      </g>
    </svg>
  );
}
