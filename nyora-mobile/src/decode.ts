type ImageCell = { uri: string; ratio?: number; failed?: boolean };
export type ImageCells = Record<number, ImageCell | undefined>;

// Resolving the same local URI again does not remount a native Image.
export function pageDecode(cells: ImageCells, page: number, uri: string) {
  const cell = cells[page];
  return cell?.uri === uri ? cell : undefined;
}
export function resolveImage(
  cells: ImageCells,
  page: number,
  uri: string,
): ImageCells {
  return pageDecode(cells, page, uri) ? cells : { ...cells, [page]: { uri } };
}
export function finishImage(
  cells: ImageCells,
  page: number,
  image: ImageCell,
): ImageCells {
  return pageDecode(cells, page, image.uri)
    ? { ...cells, [page]: image }
    : cells;
}
