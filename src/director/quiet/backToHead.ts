/** Going back from a view that had taken a page's place (DirBack). The page may
 *  load before its head is there, so the head itself looks when it arrives. */
let cameBack = false;
export const backToHead = () => { cameBack = true; };
/** True once per way back. */
export const cameBackNow = () => { const was = cameBack; cameBack = false; return was; };
