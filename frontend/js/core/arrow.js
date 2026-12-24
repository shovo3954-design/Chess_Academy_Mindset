/** Corner points of an arrow lying along the x axis, in board units (one square is 1). */
export function arrowOutline(length) {
  const neck = length - 0.45;
  return [[0.3, 0.09], [neck, 0.09], [neck, 0.26], [length, 0], [neck, -0.26], [neck, -0.09], [0.3, -0.09]];
}
