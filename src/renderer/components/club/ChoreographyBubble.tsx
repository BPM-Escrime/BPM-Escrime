/**
 * BPM - Escrime - Bulle de dialogue au-dessus d'un combattant, en SVG (vue de dessus et 3D).
 * Licensed under GPL-3.0
 */
import React from 'react';
import { bubbleLines } from '../../../shared/domain/choreography/scene';

interface Props {
  /** Pointe de la bulle, en coordonnées du SVG */
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
}

export const ChoreographyBubble: React.FC<Props> = ({ x, y, text, color, fontSize }) => {
  const lines = bubbleLines(text);
  const width = fontSize * (Math.max(...lines.map(l => l.length)) * 0.6 + 1.2);
  const height = fontSize * (lines.length * 1.2 + 0.6);
  const tail = fontSize * 0.6;
  const top = y - tail - height;
  return (
    <g className="choreo-bubble">
      <path
        d={`M${x - tail / 2},${y - tail - 1} L${x},${y} L${x + tail / 2},${y - tail - 1}`}
        fill="#fff"
        stroke={color}
        strokeWidth={fontSize / 8}
      />
      <rect
        x={x - width / 2}
        y={top}
        width={width}
        height={height}
        rx={fontSize / 2}
        fill="#fff"
        stroke={color}
        strokeWidth={fontSize / 8}
      />
      <text textAnchor="middle" fontSize={fontSize} fill="#111">
        {lines.map((line, i) => (
          <tspan key={i} x={x} y={top + fontSize * (i * 1.2 + 1.25)}>
            {line}
          </tspan>
        ))}
      </text>
    </g>
  );
};
