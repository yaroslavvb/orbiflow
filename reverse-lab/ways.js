// ways.js — the ways that the lab sets beside each other. A way is a flow (flows/<flow>.bin: how the wind of both kinds of jets is found) and an ink (how the ink is found in it).
//   traced   painter.js: each pixel goes back along the wind to the jet that its ink came from; the ink to be caught is the same, asked at the mirrored place and moment
//   today    film.js: as Orbiflow has it on Sun 27 Dec 2026: 36 pictures of the ink a period, carried by the flow of the jets that blow, faded into one another
//   wind     film.js: the same pictures, carried by the whole wind
//   one      film.js: one picture at a time, carried by the whole wind, and the ink that is new since then laid on the way
//   drops    drops.js: drops that go with the wind, from the mouth where they come out to where they are gone
export const WAYS = [
  { id: 'today', flow: 'app', ink: 'today', name: 'Orbiflow today' },
  { id: 'wind', flow: 'app', ink: 'wind', name: 'Same film, whole wind' },
  { id: 'one', flow: 'app', ink: 'one', name: 'One picture, new ink on the way' },
  { id: 'traced', flow: 'app', ink: 'traced', name: 'Traced' },
  { id: 'wild', flow: 'wild', ink: 'traced', name: 'Wild water' },
  { id: 'loop', flow: 'loop', ink: 'traced', name: 'The whole loop at once' },
  { id: 'whirls', flow: 'whirls', ink: 'traced', name: 'Whirls' },
  { id: 'honey', flow: 'honey', ink: 'traced', name: 'Honey' },
  { id: 'drawn', flow: 'drawn', ink: 'traced', name: 'Drawn eddies' },
  { id: 'drops', flow: 'app', ink: 'drops', name: 'Drops' },
];
