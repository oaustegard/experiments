// The two scenes of the Bergen page, without its land: what is drawn, and what casts a shadow.
import * as T from "../vendor/three-lite.js";
export const scene = new T.Scene(), shadowScene = new T.Scene(); scene.matrixWorldAutoUpdate = true; shadowScene.matrixWorldAutoUpdate = false;
export function cast(mesh, dm) { const m = new T.Mesh(mesh.geometry, dm); m.matrixWorld = mesh.matrixWorld; m.matrixAutoUpdate = false; m.frustumCulled = mesh.frustumCulled; mesh.twin = m; shadowScene.add(m); return mesh; }
