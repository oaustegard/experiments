// Run in the page (bergen.* debug handle): how many street lamps stand, and how many of them stand in a carriageway.
await bergen.fetchNorth(); const f = (t) => { const u = t.userData; return { standing: u.lamps.length, in_carriageway: u.street }; };
return JSON.stringify({ bergen: f(bergen.home.uLamp.value), flatoy: f(bergen.north.own.uLamp.value) });
