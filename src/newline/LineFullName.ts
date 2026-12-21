export function lineFullName(bullet: string, colorName: string | undefined): string | undefined {
  return colorName === undefined ? undefined : `Line ${bullet} - ${colorName}`;
}
