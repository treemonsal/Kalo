/** «1 Karte», «3 Karten». */
export const plural = (count: number, one: string, many: string) => count + " " + (count === 1 ? one : many);
