import { V } from './gl.js';
// Three breaks on the same island. Wave heights are the face, trough to crest, in metres.
export const SPOTS = [
  { id: 'kaimana', name: 'Kaimana Point', about: 'Long walls and an open barrel', H: 7, dir: 1, peel: 9.6, hollow: .62, sections: .5, len: 270, wind: 4, land: 3,
    light: { sun: V.norm([-.62, .42, .72]), sunCol: [2.9, 2.55, 2.05], zen: [.055, .17, .50], hor: [.50, .66, .84], cloud: [.92, .93, .97], cov: .40, deep: [.004, .070, .118], scat: [.045, .52, .50], fog: .00016, sand: [.62, .53, .38], green: [.036, .088, .018], rock: [.12, .10, .08] } },
  { id: 'reef', name: 'Glass Reef', about: 'Fast and hollow over shallow coral', H: 4.6, dir: -1, peel: 8.9, hollow: .86, sections: .35, len: 215, wind: 3, land: 11,
    light: { sun: V.norm([-.25, .86, .35]), sunCol: [2.9, 2.75, 2.5], zen: [.045, .20, .58], hor: [.46, .70, .88], cloud: [1, 1, 1], cov: .36, deep: [.005, .10, .145], scat: [.055, .58, .50], fog: .00013, sand: [.78, .70, .54], green: [.042, .100, .020], rock: [.15, .13, .10] } },
  { id: 'outer', name: 'The Outer Ledge', about: 'Ten metres at first light, not for a first wave', H: 10, dir: 1, peel: 11.4, hollow: .5, sections: .7, len: 330, wind: 7, land: 23,
    light: { sun: V.norm([-.55, .13, .80]), sunCol: [3.5, 1.72, .60], zen: [.030, .125, .31], hor: [.95, .50, .22], cloud: [.88, .80, .74], cov: .46, deep: [.006, .045, .080], scat: [.07, .36, .34], fog: .00026, sand: [.5, .38, .28], green: [.05, .08, .022], rock: [.10, .075, .06] } },
];
