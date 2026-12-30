import Svg, { Circle, Path } from "react-native-svg";

/** A note with a keyhole: the same drawing as components/logo.tsx on the website. */
export const LogoMark = ({ size = 32 }: { size?: number }) => (
  <Svg width={size} height={size} viewBox="2 2 28 28" fill="none">
    <Path d="M8.5 2.5H20l8 8V25a4.5 4.5 0 0 1-4.5 4.5h-15A4.5 4.5 0 0 1 4 25V7a4.5 4.5 0 0 1 4.5-4.5z" fill="#7268d6" />
    <Path d="M20 2.5l8 8h-5.5A2.5 2.5 0 0 1 20 8z" fill="#4d43ae" />
    <Circle cx="16" cy="15.3" r="4.1" fill="#fff" />
    <Path d="M16 15.3v7.3" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" />
  </Svg>
);
