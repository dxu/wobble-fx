// Where each setting spends its time.
//
//   samples     how many spots of each pixel are looked at, for smooth edges. The mirrored view gets by with one, because the ripples
//               break up its edges, and is larger instead
//   segments    pieces per trail
//   specks      glitter per spark
//   march       steps through the smoke
//   sheet       how wide the texture is that holds the smoke's shade, in pixels
//   mirror, smoke   how large the mirrored view and the smoke are drawn, as a share of the picture
export const qualities = {
  full: {samples: 4, segments: 40, specks: 34, march: 56, sheet: 2048, mirror: .8, smoke: .25},
  phone: {samples: 4, segments: 24, specks: 12, march: 24, sheet: 1024, mirror: .8, smoke: .17},
};
