export function itemAt<Item>(items: ArrayLike<Item>, position: number): Item {
  const item = items[position];
  if (item === undefined) {
    throw new RangeError(`No item at position ${position} of ${items.length}`);
  }

  return item;
}

export function lastItem<Item>(items: ArrayLike<Item>): Item {
  return itemAt(items, items.length - 1);
}
