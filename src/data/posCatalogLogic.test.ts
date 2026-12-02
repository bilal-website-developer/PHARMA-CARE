import assert from 'node:assert/strict';
import test from 'node:test';
import { BatchStatus, DrugClass } from '../types/pharmacy';
import {
  getRequiredSmallestUnits,
  isPosCatalogResponse,
  toPosCatalogProducts,
} from './posCatalogLogic';

const product = {
  id: 'medicine-1',
  code: 'MED-001',
  barcode: null,
  brandName: 'Medicine One',
  genericName: 'Generic One',
  strength: '10 mg',
  category: 'Pain Relief',
  company: 'Example Pharma',
  drugClass: DrugClass.OTC,
  units: [{
    id: 'unit-1',
    name: 'Pack',
    conversionFactor: 10,
    isDefaultSaleUnit: true,
    pricePerUnitPaisa: 5000,
  }],
  batches: [{
    id: 'batch-1',
    batchNumber: 'LOT-1',
    expiryDate: '2027-12-31',
    receivedDate: '2026-10-01',
    quantitySmallestUnit: 20,
    status: BatchStatus.ACTIVE,
  }],
};

test('POS catalog response guard accepts safe catalog rows', () => {
  assert.equal(isPosCatalogResponse([product]), true);
  assert.equal(isPosCatalogResponse([]), true);
});

test('POS catalog response guard accepts empty labels allowed by database columns', () => {
  assert.equal(isPosCatalogResponse([{
    ...product,
    code: '',
    brandName: '',
    units: [{ ...product.units[0], name: '' }],
    batches: [{ ...product.batches[0], batchNumber: '' }],
  }]), true);
});

test('POS catalog response guard accepts additive fields but excludes them from POS data', () => {
  const response: unknown = [{
    ...product,
    costPaisaPerUnit: 100,
    units: [{ ...product.units[0], supplierName: 'Private supplier' }],
    batches: [{ ...product.batches[0], costPaisaPerUnit: 100 }],
  }];

  assert.equal(isPosCatalogResponse(response), true);
  if (!isPosCatalogResponse(response)) throw new Error('Expected catalog rows to pass validation.');
  const result = toPosCatalogProducts(response);
  assert.equal(result.invalidBatchCount, 0);
  assert.deepEqual(result.products, [{
    ...product,
    batches: [{ ...product.batches[0], productId: product.id }],
  }]);
});

test('POS catalog skips invalid-date batches without blocking valid products', () => {
  const response: unknown = [
    {
      ...product,
      batches: [{ ...product.batches[0], expiryDate: '27165-12-12' }],
    },
    product,
  ];

  assert.equal(isPosCatalogResponse(response), true);
  if (!isPosCatalogResponse(response)) throw new Error('Expected catalog rows to pass structural validation.');

  const result = toPosCatalogProducts(response);
  assert.equal(result.invalidBatchCount, 1);
  assert.deepEqual(result.products, [{
    ...product,
    batches: [{ ...product.batches[0], productId: product.id }],
  }]);
});

test('POS catalog response guard rejects malformed required fields', () => {
  assert.equal(isPosCatalogResponse([{ ...product, units: [] }]), false);
  assert.equal(isPosCatalogResponse([{
    batches: [{ ...product.batches[0], quantitySmallestUnit: '20' }],
  }]), false);
});

test('converts POS cart units into base tablet quantities', () => {
  assert.equal(getRequiredSmallestUnits(1, 1), 1);
  assert.equal(getRequiredSmallestUnits(1, 10), 10);
  assert.equal(getRequiredSmallestUnits(1, 100), 100);
  assert.equal(getRequiredSmallestUnits(2, 10), 20);
  assert.throws(() => getRequiredSmallestUnits(0, 10), RangeError);
  assert.throws(() => getRequiredSmallestUnits(2, Number.MAX_SAFE_INTEGER), RangeError);
});
