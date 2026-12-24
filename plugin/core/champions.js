// League Classic has champions of its own. They have the same names as the others; like the client,
// we tell them apart by their number. The number of a skin starts with that of its champion.
const FIRST = 60_000;
const LAST = 60_999;

export const isClassic = (championId) => championId >= FIRST && championId <= LAST;
