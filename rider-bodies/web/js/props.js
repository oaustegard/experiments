// The one helper of the Bergen page's props.js that the figures use.
import * as T from "../vendor/three-lite.js";
import { propMat, propDepth } from "./build.js";
import { scene, cast } from "./world.js";
export function prop(b, tint, id, shadow = true) { const m = new T.Mesh(b.geo(), propMat(tint, id)); scene.add(m); if (shadow) cast(m, propDepth); return m; }
