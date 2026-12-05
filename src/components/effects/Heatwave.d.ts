import type { CSSProperties } from 'react';

export interface HeatwaveProps {
    colors?: string[];
    backgroundColor?: string;
    source?: 'bottom' | 'top' | 'left' | 'right' | 'center';
    tilt?: number;
    spacing?: number;
    spread?: number;
    stretch?: number;
    sharpness?: number;
    heat?: number;
    fill?: number;
    haze?: number;
    shimmer?: number;
    speed?: number;
    grain?: number;
    fade?: number;
    opacity?: number;
    intro?: boolean;
    mouseInteraction?: boolean;
    mouseStrength?: number;
    clickWave?: boolean;
    paused?: boolean;
    dpr?: number;
    className?: string;
    style?: CSSProperties;
}

declare const Heatwave: (props: HeatwaveProps) => JSX.Element;
export default Heatwave;
export const warmHeatwave: () => void;