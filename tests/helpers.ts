import { JOINTS, type Pose } from '../core/anim/poses';

export const JOINT_COUNT = JOINTS.length;

/** Total absolute joint rotation — a cheap "is the rig actually moving" metric. */
export function joinSafe(pose: Pose): number {
  let sum = Math.abs(pose.hip) * 100 + Math.abs(pose.lean[0]) + Math.abs(pose.lean[2]);
  for (const j of JOINTS) {
    const [x, y, z] = pose.j[j];
    sum += Math.abs(x) + Math.abs(y) + Math.abs(z);
  }
  return sum;
}
