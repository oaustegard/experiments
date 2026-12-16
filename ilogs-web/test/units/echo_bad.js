// Planted one-bit difference at flat index 777 (bit 5): the harness must report it and fail.
import { runEcho } from "./echo.js";
export const run = (ctx) => runEcho(ctx, "echo_bad", "select(0u, 32u, i == 777u)");
