/**
 * Start pictures for the installed app on iPhone and iPad: while it loads, Kalo stands on stone grey instead of an empty
 * page. iOS only takes a picture that has exactly the size of the screen, so there is one per size, upright.
 * Width, height in points and the pixel density. The files come from `node scripts/start-images.mjs`.
 */
export const SCREENS: [number, number, number][] = [
  [375, 667, 2], [414, 896, 2], [375, 812, 3], [390, 844, 3], [393, 852, 3], [402, 874, 3], [414, 896, 3], [420, 912, 3], [428, 926, 3], [430, 932, 3], [440, 956, 3],
  [744, 1133, 2], [768, 1024, 2], [810, 1080, 2], [820, 1180, 2], [834, 1194, 2], [834, 1210, 2], [1024, 1366, 2], [1032, 1376, 2],
];

export const startImage = ([width, height, density]: [number, number, number]) => ({
  url: "/start/" + width * density + "x" + height * density + ".png",
  media: `(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${density}) and (orientation: portrait)`,
});
