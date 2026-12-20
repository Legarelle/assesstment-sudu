import { ORDER_UNITS, type OrderUnit } from '../types/order';

const ORDER_UNIT_LABELS: Record<OrderUnit, string> = {
  pcs: 'Pieces (pcs)',
  boxes: 'Boxes',
  packs: 'Packs',
  pallets: 'Pallets',
  sets: 'Sets',
  pairs: 'Pairs',
  kg: 'Kilograms (kg)',
  g: 'Grams (g)',
  L: 'Liters (L)',
  mL: 'Milliliters (mL)',
  m: 'Meters (m)',
  cm: 'Centimeters (cm)',
  rolls: 'Rolls',
  sheets: 'Sheets',
  bags: 'Bags',
  drums: 'Drums',
};

export const ORDER_UNIT_OPTIONS: ReadonlyArray<{ value: OrderUnit; label: string }> =
  ORDER_UNITS.map((value) => ({ value, label: ORDER_UNIT_LABELS[value] }));

const quantityFormatter = new Intl.NumberFormat();

export function formatQuantity(quantity: number, unit: OrderUnit): string {
  return `${quantityFormatter.format(quantity)} ${unit}`;
}
