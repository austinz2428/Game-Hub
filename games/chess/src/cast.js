// The two players and how their models are set up. Both are original characters, sculpted for this game.
import cairnPack from './models/cairn.bin';
import duskaPack from './models/duska.bin';
import cairnPic from './portraits/cairn.webp';
import duskaPic from './portraits/duska.webp';

const eye = { roughness: .2, clearcoat: .9, clearcoatRoughness: .1 };
export const CAST = {
  cairn: { // a stack of mossy stones
    id: 'cairn', name: 'Cairn', voice: .55, pack: cairnPack, pic: cairnPic, top: .3, eye: .35, arm: [.25, .24], hand: .92, own: 1, chin: [.12, .05, -.28], wristUp: .045,
    eyes: { white: '#2a1a10', iris: ['#ffd27a', '#ff9a2e'], pupil: '#2a1206', lid: '#59636e', line: '#343c45', size: .62 }, materials: { skin: { ao: 1, roughness: .85 }, eye },
  },
  duska: { // a night moth
    id: 'duska', name: 'Duska', voice: 1.5, pack: duskaPack, pic: duskaPic, top: .37, eye: .335, arm: [.25, .24], hand: .92, own: 1.15, chin: [.1, .04, -.25], wristUp: .032,
    eyes: { white: '#f7efe0', iris: ['#3fb5ad', '#176f78'], pupil: '#140b1c', lid: '#6b3f74', line: '#3b2148', size: .74 }, materials: { skin: { ao: 1, roughness: .8 }, eye },
  },
};
