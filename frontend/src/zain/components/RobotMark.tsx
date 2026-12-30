/** The PharmaGuard robot's head: glossy white shell, headset and cyan eyes. */
export function RobotMark() {
  return <svg className="robot" viewBox="0 0 100 100" role="img" aria-label="PharmaGuard smiling robot">
    <path d="M50 17V9" stroke="#69e6c3" strokeWidth="5" strokeLinecap="round" />
    <circle cx="50" cy="8" r="6" fill="#69e6c3" />
    <path d="M16 50C16 26 31 14 50 14s34 12 34 36" fill="none" stroke="#007c78" strokeWidth="5" strokeLinecap="round" />
    <rect x="15" y="21" width="70" height="66" rx="30" fill="#f7fbff" stroke="#b9c8d7" strokeWidth="2" />
    <rect x="24" y="36" width="52" height="37" rx="17" fill="#102743" />
    <ellipse cx="39" cy="51" rx="6" ry="7" fill="#59f0ff" />
    <ellipse cx="61" cy="51" rx="6" ry="7" fill="#59f0ff" />
    <path d="M42 63q8 6 16 0" fill="none" stroke="#69e6c3" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M28 33q9-8 23-7" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
    <rect x="7" y="43" width="13" height="24" rx="6.5" fill="#007c78" />
    <rect x="80" y="43" width="13" height="24" rx="6.5" fill="#007c78" />
    <path d="M14 66q4 18 27 18" fill="none" stroke="#007c78" strokeWidth="4" strokeLinecap="round" />
    <circle cx="44" cy="84" r="5" fill="#007c78" />
  </svg>;
}
