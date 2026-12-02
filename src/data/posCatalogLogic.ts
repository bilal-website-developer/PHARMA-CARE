import { BatchStatus, DrugClass, Product } from '../types/pharmacy';
import type { FefoBatch } from '../utils/fefo';

export interface PosCatalogUnit {
  id: string;
  name: string;
  conversionFactor: number;
  isDefaultSaleUnit: boolean;
  pricePerUnitPaisa: number;
}

export interface PosCatalogBatch extends FefoBatch {
  productId: string;
}

export interface PosCatalogProduct {
  id: string;
  code: string;
  barcode: string | null;
  brandName: string;
  genericName: string;
  strength: string | null;
  category: string;
  company: string;
  drugClass: DrugClass;
  units: PosCatalogUnit[];
  batches: PosCatalogBatch[];
}

export interface PosCatalogLoadResult {
  products: PosCatalogProduct[];
  invalidBatchCount: number;
}

interface RawPosCatalogUnit {
  id: string;
  name: string;
  conversionFactor: number;
  isDefaultSaleUnit: boolean;
  pricePerUnitPaisa: number;
}

interface RawPosCatalogBatch {
  id: string;
  batchNumber: string;
  expiryDate: string;
  receivedDate: string;
  quantitySmallestUnit: number;
  status: BatchStatus.ACTIVE | BatchStatus.NEAR_EXPIRY;
}

interface RawPosCatalogProduct {
  id: string;
  code: string;
  barcode: string | null;
  brandName: string;
  genericName: string;
  strength: string | null;
  category: string;
  company: string;
  drugClass: DrugClass;
  units: RawPosCatalogUnit[];
  batches: RawPosCatalogBatch[];
}

const PRODUCT_REQUIRED_KEYS = [
  'id',
  'code',
  'barcode',
  'brandName',
  'genericName',
  'strength',
  'category',
  'company',
  'drugClass',
  'units',
  'batches',
];
const UNIT_REQUIRED_KEYS = ['id', 'name', 'conversionFactor', 'isDefaultSaleUnit', 'pricePerUnitPaisa'];
const BATCH_REQUIRED_KEYS = [
  'id',
  'batchNumber',
  'expiryDate',
  'receivedDate',
  'quantitySmallestUnit',
  'status',
];
const DRUG_CLASSES = new Set<string>(Object.values(DrugClass));
const BATCH_STATUSES = new Set<string>([BatchStatus.ACTIVE, BatchStatus.NEAR_EXPIRY]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasRequiredKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isUnit(value: unknown): value is RawPosCatalogUnit {
  return isRecord(value)
    && hasRequiredKeys(value, UNIT_REQUIRED_KEYS)
    && isNonEmptyString(value.id)
    && typeof value.name === 'string'
    && Number.isSafeInteger(value.conversionFactor)
    && Number(value.conversionFactor) > 0
    && typeof value.isDefaultSaleUnit === 'boolean'
    && Number.isSafeInteger(value.pricePerUnitPaisa)
    && Number(value.pricePerUnitPaisa) >= 0;
}

function isBatch(value: unknown): value is RawPosCatalogBatch {
  return isRecord(value)
    && hasRequiredKeys(value, BATCH_REQUIRED_KEYS)
    && isNonEmptyString(value.id)
    && typeof value.batchNumber === 'string'
    && typeof value.expiryDate === 'string'
    && typeof value.receivedDate === 'string'
    && Number.isSafeInteger(value.quantitySmallestUnit)
    && Number(value.quantitySmallestUnit) > 0
    && typeof value.status === 'string'
    && BATCH_STATUSES.has(value.status);
}

function isProduct(value: unknown): value is RawPosCatalogProduct {
  return isRecord(value)
    && hasRequiredKeys(value, PRODUCT_REQUIRED_KEYS)
    && isNonEmptyString(value.id)
    && typeof value.code === 'string'
    && (typeof value.barcode === 'string' || value.barcode === null)
    && typeof value.brandName === 'string'
    && typeof value.genericName === 'string'
    && (typeof value.strength === 'string' || value.strength === null)
    && typeof value.category === 'string'
    && typeof value.company === 'string'
    && typeof value.drugClass === 'string'
    && DRUG_CLASSES.has(value.drugClass)
    && Array.isArray(value.units)
    && value.units.length > 0
    && value.units.every(isUnit)
    && Array.isArray(value.batches)
    && value.batches.length > 0
    && value.batches.every(isBatch);
}

export function isPosCatalogResponse(value: unknown): value is RawPosCatalogProduct[] {
  return Array.isArray(value) && value.every(isProduct);
}

export function getRequiredSmallestUnits(quantity: number, conversionFactor: number): number {
  const requiredSmallestUnits = quantity * conversionFactor;
  if (
    !Number.isSafeInteger(quantity)
    || quantity <= 0
    || !Number.isSafeInteger(conversionFactor)
    || conversionFactor <= 0
    || !Number.isSafeInteger(requiredSmallestUnits)
  ) {
    throw new RangeError('Sale quantity must convert to a positive whole number of smallest units.');
  }
  return requiredSmallestUnits;
}

export function toPosCatalogProducts(
  rows: readonly RawPosCatalogProduct[],
): PosCatalogLoadResult {
  let invalidBatchCount = 0;
  const products: PosCatalogProduct[] = [];

  for (const product of rows) {
    const validBatches = product.batches.filter((batch) => {
      const valid = isDate(batch.expiryDate) && isDate(batch.receivedDate);
      if (!valid) invalidBatchCount += 1;
      return valid;
    });
    if (validBatches.length === 0) continue;

    products.push({
      id: product.id,
      code: product.code,
      barcode: product.barcode,
      brandName: product.brandName,
      genericName: product.genericName,
      strength: product.strength,
      category: product.category,
      company: product.company,
      drugClass: product.drugClass,
      units: product.units.map((unit) => ({
        id: unit.id,
        name: unit.name,
        conversionFactor: unit.conversionFactor,
        isDefaultSaleUnit: unit.isDefaultSaleUnit,
        pricePerUnitPaisa: unit.pricePerUnitPaisa,
      })),
      batches: validBatches.map((batch) => ({
        id: batch.id,
        productId: product.id,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        receivedDate: batch.receivedDate,
        quantitySmallestUnit: batch.quantitySmallestUnit,
        status: batch.status,
      })),
    });
  }

  return { products, invalidBatchCount };
}

export function initialProductsToPosCatalog(products: Product[]): PosCatalogProduct[] {
  return products
    .filter((p) => p.batches.some((b) => b.quantitySmallestUnit > 0 && (b.status === BatchStatus.ACTIVE || b.status === BatchStatus.NEAR_EXPIRY)))
    .map((p) => ({
      id: p.id,
      code: p.code,
      barcode: p.barcode || null,
      brandName: p.brandName,
      genericName: p.genericName,
      strength: p.strength ?? null,
      category: p.category,
      company: p.company,
      drugClass: p.drugClass,
      units: p.units.map((u) => ({
        id: u.id,
        name: u.name,
        conversionFactor: u.conversionFactor,
        isDefaultSaleUnit: u.isDefaultSaleUnit,
        pricePerUnitPaisa: u.pricePerUnitPaisa,
      })),
      batches: p.batches
        .filter((b) => b.quantitySmallestUnit > 0 && (b.status === BatchStatus.ACTIVE || b.status === BatchStatus.NEAR_EXPIRY))
        .map((b) => ({
          id: b.id,
          productId: p.id,
          batchNumber: b.batchNumber,
          expiryDate: b.expiryDate,
          receivedDate: b.receivedDate,
          quantitySmallestUnit: b.quantitySmallestUnit,
          status: b.status as BatchStatus.ACTIVE | BatchStatus.NEAR_EXPIRY,
        })),
    }));
}

