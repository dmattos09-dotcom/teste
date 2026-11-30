import React from 'react';
import { Composition } from 'remotion';
import { BlackWinnek3D, DURATION, FPS } from './BlackWinnek3D';

export const Root: React.FC = () => (
  <Composition
    id="BlackWinnek3D"
    component={BlackWinnek3D}
    durationInFrames={DURATION}
    fps={FPS}
    width={1080}
    height={1920}
    defaultProps={{ bgm: true }}
  />
);
