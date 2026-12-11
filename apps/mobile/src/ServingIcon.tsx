import Svg, { Path, Rect } from 'react-native-svg';

/** Hot: a cup with steam. Iced: a glass with ice cubes. Cold: a glass with a drop. */
export function ServingIcon({ style, size = 22 }: { style: 'hot' | 'iced' | 'cold'; size?: number }) {
  if (style === 'hot') return <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M8 3q-1.5 1.5 0 3t0 3M12 3q-1.5 1.5 0 3t0 3M16 3q-1.5 1.5 0 3t0 3" fill="none" stroke="#C2552BFF" strokeWidth={1.6} strokeLinecap="round" />
    <Path d="M4 11h14v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" fill="#7A3E22FF" />
    <Path d="M18 12.5h1.5a2.5 2.5 0 0 1 0 5H17.5" fill="none" stroke="#7A3E22FF" strokeWidth={1.6} />
  </Svg>;
  return <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M5 4h14l-1.6 15.2A2 2 0 0 1 15.4 21H8.6a2 2 0 0 1-2-1.8z" fill="#DDF1F6FF" stroke="#1F6F78FF" strokeWidth={1.5} />
    <Path d="M6.2 10h11.6l-1 9H7.2z" fill="#7A3E22CC" />
    {style === 'iced' ? <>
      <Rect x={7.6} y={7.5} width={4.4} height={4.4} rx={1} transform="rotate(-12 9.8 9.7)" fill="#FFFFFFE6" stroke="#1F6F78FF" strokeWidth={1} />
      <Rect x={12} y={9.5} width={4.4} height={4.4} rx={1} transform="rotate(10 14.2 11.7)" fill="#FFFFFFE6" stroke="#1F6F78FF" strokeWidth={1} />
    </> : <Path d="M20.5 3.5q-1.6 2.2-1.6 3.2a1.6 1.6 0 0 0 3.2 0q0-1-1.6-3.2z" fill="#1F6F78FF" />}
  </Svg>;
}
