/** Original illustration: the robot scanning a medicine carton in front of stocked shelves. */
export function PharmacyScene() {
  const carton = (x: number, y: number, w: number, h: number, fill: string, band: string) => <g key={`c${x}-${y}`}>
    <rect x={x} y={y} width={w} height={h} rx="5" fill={fill} />
    <rect x={x} y={y + h * .42} width={w} height={h * .22} fill={band} />
    <rect x={x + 4} y={y + 6} width={w * .5} height="4" rx="2" fill={band} />
  </g>;
  const bottle = (x: number, y: number, fill: string, cap: string) => <g key={`b${x}-${y}`}>
    <rect x={x + 7} y={y} width="18" height="10" rx="3" fill={cap} />
    <rect x={x} y={y + 9} width="32" height="43" rx="10" fill={fill} />
    <rect x={x} y={y + 24} width="32" height="17" fill="#f3f7fa" opacity=".9" />
    <path d={`M${x + 7} ${y + 16}v-1`} stroke="#fff" strokeWidth="4" strokeLinecap="round" />
  </g>;

  return <svg className="pharmacy-scene" viewBox="0 0 520 440" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="pg-halo"><stop offset="0" stopColor="#14c3b5" stopOpacity=".62" /><stop offset=".65" stopColor="#007c78" stopOpacity=".28" /><stop offset="1" stopColor="#007c78" stopOpacity="0" /></radialGradient>
      <linearGradient id="pg-shell" x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset=".65" stopColor="#eef5fb" /><stop offset="1" stopColor="#b7cade" /></linearGradient>
      <linearGradient id="pg-face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1d3e63" /><stop offset="1" stopColor="#0a1b31" /></linearGradient>
      <linearGradient id="pg-beam" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stopColor="#69e6c3" stopOpacity=".9" /><stop offset="1" stopColor="#69e6c3" stopOpacity=".08" /></linearGradient>
    </defs>
    <circle cx="260" cy="218" r="225" fill="url(#pg-halo)" />

    {/* Shelves and stock */}
    <g opacity=".92">
      {[carton(46, 70, 48, 64, '#2f9e96', '#bff5e6'), bottle(101, 82, '#e9f1f8', '#69e6c3'), carton(141, 92, 40, 42, '#dbe8f4', '#5b86b4'),
        bottle(341, 82, '#4aa9c4', '#f3f7fa'), carton(381, 78, 42, 56, '#eaf2f9', '#2f9e96'), carton(428, 94, 48, 40, '#3c6b9c', '#cfe2f5'),
        carton(34, 177, 58, 44, '#e6eff7', '#3c6b9c'), bottle(99, 169, '#2f9e96', '#dbe8f4'),
        bottle(394, 169, '#e9f1f8', '#e9a23b'), carton(433, 158, 50, 63, '#2f9e96', '#bff5e6'),
        bottle(42, 256, '#4aa9c4', '#f3f7fa'), carton(82, 264, 44, 44, '#e9a23b', '#fff1d0'),
        carton(400, 260, 40, 48, '#dbe8f4', '#5b86b4'), bottle(446, 256, '#2f9e96', '#69e6c3')]}
      {[134, 221, 308].map((y) => <g key={y}><rect x="24" y={y} width="472" height="9" rx="4.5" fill="#3a628c" /><rect x="34" y={y + 9} width="452" height="4" rx="2" fill="#07182c" opacity=".45" /></g>)}
    </g>

    {/* Antenna, body, head */}
    <path d="M260 82V50" stroke="#b7cade" strokeWidth="8" strokeLinecap="round" />
    <circle cx="260" cy="44" r="13" fill="#69e6c3" /><circle cx="256" cy="40" r="4" fill="#fff" />
    <path d="M181 399c0-83 27-122 79-122s79 39 79 122z" fill="url(#pg-shell)" />
    <rect x="232" y="264" width="56" height="26" rx="12" fill="#8fa9c4" />
    <path d="M222 320q38 18 76 0l-8 58h-60z" fill="#007c78" />
    <circle cx="260" cy="347" r="11" fill="#69e6c3" />
    <path d="M208 322q-13 24-13 58" stroke="#fff" strokeWidth="7" strokeLinecap="round" fill="none" opacity=".9" />
    <rect x="164" y="78" width="192" height="194" rx="86" fill="url(#pg-shell)" />
    <path d="M190 134q17-40 70-44" stroke="#fff" strokeWidth="11" strokeLinecap="round" fill="none" />
    <rect x="185" y="129" width="150" height="108" rx="49" fill="url(#pg-face)" />
    <path d="M201 160q13-20 40-22" stroke="#fff" strokeOpacity=".22" strokeWidth="8" strokeLinecap="round" fill="none" />
    <g className="scene-eyes">
      <ellipse cx="228" cy="177" rx="19" ry="22" fill="#59f0ff" opacity=".22" /><ellipse cx="292" cy="177" rx="19" ry="22" fill="#59f0ff" opacity=".22" />
      <ellipse cx="228" cy="177" rx="13" ry="16" fill="#59f0ff" /><ellipse cx="292" cy="177" rx="13" ry="16" fill="#59f0ff" />
      <circle cx="233" cy="171" r="4.5" fill="#fff" /><circle cx="297" cy="171" r="4.5" fill="#fff" />
    </g>
    <path d="M236 207q24 19 48 0" fill="none" stroke="#69e6c3" strokeWidth="7" strokeLinecap="round" />

    {/* Headset */}
    <path d="M160 168c0-130 200-130 200 0" fill="none" stroke="#007c78" strokeWidth="13" strokeLinecap="round" />
    <rect x="143" y="146" width="36" height="70" rx="18" fill="#007c78" /><rect x="152" y="160" width="10" height="42" rx="5" fill="#69e6c3" />
    <rect x="341" y="146" width="36" height="70" rx="18" fill="#007c78" /><rect x="358" y="160" width="10" height="42" rx="5" fill="#69e6c3" />
    <path d="M160 213q5 45 67 42" fill="none" stroke="#007c78" strokeWidth="8" strokeLinecap="round" />
    <circle cx="232" cy="254" r="11" fill="#007c78" />

    {/* Counter */}
    <rect x="42" y="394" width="436" height="18" rx="9" fill="#e9f1f8" />
    <rect x="66" y="412" width="388" height="16" rx="8" fill="#3a628c" />

    {/* Arm holding the carton */}
    <path d="M198 316q-55 2-73 40" fill="none" stroke="#dce8f3" strokeWidth="28" strokeLinecap="round" />
    <g transform="rotate(-7 158 334)">
      <rect x="112" y="291" width="94" height="86" rx="11" fill="#fff" />
      <path d="M112 302a11 11 0 0 1 11-11h72a11 11 0 0 1 11 11v14h-94z" fill="#007c78" />
      <rect x="124" y="325" width="48" height="6" rx="3" fill="#102743" /><rect x="124" y="336" width="34" height="5" rx="2.5" fill="#8fa9c4" />
      <path d="M124 350v18m6-18v18m5-18v18m8-18v18m4-18v18m7-18v18m5-18v18m8-18v18m4-18v18" stroke="#102743" strokeWidth="2.6" />
    </g>
    <circle cx="122" cy="360" r="20" fill="url(#pg-shell)" />

    {/* Arm with the scanner */}
    <path d="M322 316q52-4 66 34" fill="none" stroke="#dce8f3" strokeWidth="28" strokeLinecap="round" />
    <path d="M372 318l20 46-22 8-15-45z" fill="#3a628c" />
    <rect x="340" y="298" width="66" height="42" rx="17" fill="#102743" stroke="#69e6c3" strokeWidth="3" />
    <rect x="342" y="308" width="11" height="22" rx="5.5" fill="#69e6c3" />
    <circle cx="387" cy="349" r="21" fill="url(#pg-shell)" />

    {/* Scanner light falls across the carton */}
    <path className="scene-beam" d="M344 320L168 296v74z" fill="url(#pg-beam)" style={{ mixBlendMode: 'multiply' }} />
  </svg>;
}
