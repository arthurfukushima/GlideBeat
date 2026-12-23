// Which dance moves each kind of note can trigger. The moves themselves live in src/dancer/moves.ts.
// "L" and "R" are the sides seen on screen.

export const TAP_SIDE = ['point', 'hipPop', 'lunge', 'elbow', 'wave', 'archer', 'shoulder', 'reach'] as const;
export const TAP_UP = ['vHands', 'clapUp', 'heart', 'headphones'] as const;
export const TAP_LOW = ['squat', 'kneeKnock', 'powerFists'] as const;
export const SLIDES = ['bodyWave', 'armWave', 'hipCircle', 'runningMan', 'windmill', 'vogue'] as const;
export const FLICK_UP = ['starJump', 'tuckJump'] as const;
export const FLICK_SIDE = ['spin', 'kick', 'glide'] as const;
export const FLICK_DOWN = ['dropLow', 'floorSlap'] as const;
